/**
 * Cross-device sync manager supporting:
 * 1. LexiVault SQLite Account Sync (/api/auth/* & /api/sync)
 * 2. GitHub Gist Serverless Cloud Sync (private gist JSON)
 */

import { getSnapshot, applyRemoteSnapshot, mergeSnapshots } from "./storage.js";

const SYNC_CONFIG_KEY = "lexivault_sync_config_v1";

export function loadSyncConfig() {
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) return defaultConfig();
    return { ...defaultConfig(), ...JSON.parse(raw) };
  } catch {
    return defaultConfig();
  }
}

function defaultConfig() {
  return {
    autoSync: true,
    serverUrl: "",
    username: "",
    token: "",
    githubToken: "",
    gistId: "",
    lastSyncedAt: 0,
  };
}

export function saveSyncConfig(partial) {
  const next = { ...loadSyncConfig(), ...partial };
  try {
    localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues.
  }
  return next;
}

function normalizeServerBase(serverUrl) {
  const clean = String(serverUrl || "").trim().replace(/\/+$/, "");
  return clean;
}

let statusListeners = [];
let syncTimer = null;
let inFlight = false;
let pendingSync = false;

export async function fetchWithTimeout(url, options = {}, timeoutMs = 22000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function parseJsonSafely(resp) {
  const text = await resp.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      const err = new Error("Máy chủ đang khởi động lại, đang thử kết nối lại...");
      err.retryable = true;
      throw err;
    }
  }
  if (resp.status === 401) {
    const err = new Error(
      "Phiên đồng bộ đã hết hạn — hãy đăng nhập lại trong mục Đồng bộ."
    );
    err.authError = true;
    err.retryable = false;
    throw err;
  }
  if (resp.status >= 500 || resp.status === 408 || resp.status === 429) {
    const err = new Error(
      data?.error || "Máy chủ tạm thời bận hoặc đang thức dậy, đang thử lại..."
    );
    err.retryable = true;
    throw err;
  }
  if (!resp.ok || (data && data.ok === false)) {
    const err = new Error(data?.error || "Đồng bộ máy chủ thất bại.");
    err.retryable = false;
    throw err;
  }
  return data || {};
}

export async function runWithRetry(fn, retryDelays = [2000, 5000], onRetry = null) {
  const maxAttempts = retryDelays.length + 1;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      if (onRetry) onRetry(attempt + 1, maxAttempts, lastErr);
      const delay = retryDelays[attempt - 1];
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    }
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      const shouldRetry =
        !err?.authError &&
        (err?.retryable === true || err?.name === "AbortError" || err instanceof TypeError);
      if (!shouldRetry || attempt === maxAttempts - 1) {
        throw err;
      }
    }
  }
  throw lastErr;
}

export function onSyncStatus(listener) {
  statusListeners.push(listener);
  return () => {
    statusListeners = statusListeners.filter((fn) => fn !== listener);
  };
}

function emitStatus(state, message) {
  for (const fn of statusListeners) {
    try {
      fn({ state, message, config: loadSyncConfig() });
    } catch {
      // Ignore listener errors.
    }
  }
}

export async function fetchServerHealth() {
  const cfg = loadSyncConfig();
  const base = normalizeServerBase(cfg.serverUrl);
  try {
    const r = await fetch(`${base}/api/health`);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export async function registerAccount(username, pin, serverUrl = "") {
  const base = normalizeServerBase(serverUrl);
  const resp = await fetchWithTimeout(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, pin, clientSnapshot: getSnapshot() }),
  });
  const data = await parseJsonSafely(resp);
  saveSyncConfig({
    serverUrl: base,
    username: data.username,
    token: data.token,
    lastSyncedAt: data.syncedAt || Date.now(),
  });
  await applyRemoteSnapshot(data.snapshot);
  emitStatus("synced", `@${data.username}`);
  return data;
}

export async function loginAccount(username, pin, serverUrl = "") {
  const base = normalizeServerBase(serverUrl);
  const resp = await fetchWithTimeout(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, pin, clientSnapshot: getSnapshot() }),
  });
  const data = await parseJsonSafely(resp);
  saveSyncConfig({
    serverUrl: base,
    username: data.username,
    token: data.token,
    lastSyncedAt: data.syncedAt || Date.now(),
  });
  await applyRemoteSnapshot(data.snapshot);
  emitStatus("synced", `@${data.username}`);
  return data;
}

export function logoutAccount() {
  saveSyncConfig({ username: "", token: "" });
  emitStatus("local", "Đã lưu trên máy");
}

async function syncWithServer(cfg) {
  const base = normalizeServerBase(cfg.serverUrl);
  const resp = await fetchWithTimeout(`${base}/api/sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.token}`,
    },
    body: JSON.stringify({ snapshot: getSnapshot() }),
  });
  const data = await parseJsonSafely(resp);
  await applyRemoteSnapshot(data.snapshot);
  const ts = data.syncedAt || Date.now();
  saveSyncConfig({ lastSyncedAt: ts });
  return ts;
}

async function syncWithGist(cfg) {
  const token = String(cfg.githubToken || "").trim();
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  };

  let gistId = String(cfg.gistId || "").trim();
  let remoteSnap = null;

  if (!gistId) {
    const listResp = await fetch("https://api.github.com/gists?per_page=30", { headers });
    if (!listResp.ok) throw new Error("Token GitHub không hợp lệ hoặc thiếu quyền gist.");
    const gists = await listResp.json();
    const found = gists.find((g) => g.files && g.files["lexivault-sync.json"]);
    if (found) {
      gistId = found.id;
    }
  }

  if (gistId) {
    const getResp = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
    if (!getResp.ok) throw new Error("Không tìm thấy GitHub Gist đồng bộ.");
    const gist = await getResp.json();
    const file = gist.files?.["lexivault-sync.json"];
    if (file?.content) {
      try {
        remoteSnap = JSON.parse(file.content);
      } catch {
        remoteSnap = null;
      }
    }
  }

  const merged = remoteSnap ? mergeSnapshots(getSnapshot(), remoteSnap) : getSnapshot();
  const payload = JSON.stringify({
    description: "LexiVault Vocabulary Cloud Sync",
    public: false,
    files: {
      "lexivault-sync.json": {
        content: JSON.stringify(merged),
      },
    },
  });

  if (gistId) {
    const patchResp = await fetch(`https://api.github.com/gists/${gistId}`, {
      method: "PATCH",
      headers,
      body: payload,
    });
    if (!patchResp.ok) throw new Error("Không cập nhật được GitHub Gist.");
  } else {
    const createResp = await fetch("https://api.github.com/gists", {
      method: "POST",
      headers,
      body: payload,
    });
    if (!createResp.ok) throw new Error("Không tạo được GitHub Gist mới.");
    const created = await createResp.json();
    gistId = created.id;
  }

  await applyRemoteSnapshot(merged);
  const ts = Date.now();
  saveSyncConfig({ gistId, lastSyncedAt: ts });
  return { gistId, ts };
}

export async function syncNow(options = {}) {
  const cfg = loadSyncConfig();
  const hasServer = Boolean(cfg.token);
  const hasGist = Boolean(cfg.githubToken);

  if (!hasServer && !hasGist) {
    emitStatus("local", "Đã lưu trên máy");
    return { ok: false, reason: "not_configured" };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    emitStatus("local", "Ngoại tuyến • Đã lưu trên máy");
    return { ok: false, reason: "offline" };
  }
  if (inFlight) {
    pendingSync = true;
    return { ok: false, reason: "queued" };
  }

  inFlight = true;
  let hadAuthError = false;
  const retryDelays = Array.isArray(options.retryDelays) ? options.retryDelays : [2000, 5000];
  emitStatus("syncing", "Đang đồng bộ...");
  try {
    const ts = await runWithRetry(
      async () => {
        let latestTs = Date.now();
        if (hasServer) latestTs = await syncWithServer(cfg);
        if (hasGist) {
          const res = await syncWithGist(cfg);
          latestTs = res.ts;
        }
        return latestTs;
      },
      retryDelays,
      (attempt, total) => {
        emitStatus("syncing", `Đang kết nối lại (${attempt}/${total})...`);
      }
    );
    const clock = new Date(ts).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
    emitStatus("synced", `Đã đồng bộ • ${clock}`);
    return { ok: true, syncedAt: ts };
  } catch (err) {
    if (err?.authError) {
      hadAuthError = true;
      pendingSync = false;
    }
    emitStatus("error", err?.message || "Lỗi đồng bộ");
    return { ok: false, error: err?.message, authError: Boolean(err?.authError) };
  } finally {
    inFlight = false;
    if (pendingSync && !hadAuthError) {
      pendingSync = false;
      setTimeout(() => {
        syncNow();
      }, 350);
    }
  }
}

export function scheduleDebouncedSync(delayMs = 1500) {
  const cfg = loadSyncConfig();
  if (!cfg.autoSync || (!cfg.token && !cfg.githubToken)) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    syncNow();
  }, delayMs);
}
