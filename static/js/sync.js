/**
 * Cross-device sync manager for Torisfl supporting:
 * 1. Google Account Sign-In + Google Drive appDataFolder permanent cloud backup (Desktop & Mobile)
 * 2. Torisfl Server SQLite Sync (/api/auth/* & /api/sync) with self-healing ephemeral restart recovery
 * 3. GitHub Gist Serverless Cloud Sync (private gist JSON)
 */

import { getSnapshot, applyRemoteSnapshot, mergeSnapshots } from "./storage.js";

const SYNC_CONFIG_KEY = "lexivault_sync_config_v1";
const DRIVE_SYNC_FILENAME = "torisfl-sync.json";
const GOOGLE_SCOPES = "openid email profile https://www.googleapis.com/auth/drive.appdata";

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
    authProvider: "", // "google" | "pin" | ""
    username: "",
    token: "",
    savedPin: "",
    rememberLogin: true,
    googleClientId: "",
    googleEmail: "",
    googleName: "",
    googlePicture: "",
    googleAccessToken: "",
    googleTokenExpiresAt: 0,
    googleDriveFileId: "",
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
  return String(serverUrl || "").trim().replace(/\/+$/, "");
}

let statusListeners = [];
let syncTimer = null;
let inFlight = false;
let pendingSync = false;
let gisLoadPromise = null;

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
    const err = new Error("Phiên đồng bộ đã hết hạn — đang kiểm tra khôi phục...");
    err.authError = true;
    err.status = 401;
    err.retryable = false;
    throw err;
  }
  if (resp.status === 404) {
    const err = new Error(data?.error || "Không tìm thấy tài khoản trên máy chủ.");
    err.notFound = true;
    err.status = 404;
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
    const data = await r.json();
    if (data?.googleClientId && !cfg.googleClientId) {
      saveSyncConfig({ googleClientId: data.googleClientId });
    }
    return data;
  } catch {
    return null;
  }
}

export async function saveGoogleClientIdToServer(clientId) {
  const clean = String(clientId || "").trim();
  const cfg = loadSyncConfig();
  const base = normalizeServerBase(cfg.serverUrl);
  const resp = await fetchWithTimeout(`${base}/api/auth/google-config`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ googleClientId: clean }),
  });
  const data = await parseJsonSafely(resp);
  saveSyncConfig({ googleClientId: data.googleClientId || clean });
  return data.googleClientId || "";
}

export function loadGoogleGisSdk() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Môi trường không hỗ trợ trình duyệt."));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve(window.google);
  }
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", () => {
        if (window.google?.accounts?.oauth2) resolve(window.google);
        else reject(new Error("Không khởi tạo được Google Identity Services."));
      });
      existing.addEventListener("error", () => {
        gisLoadPromise = null;
        reject(new Error("Không tải được Google Sign-In SDK (kiểm tra kết nối mạng)."));
      });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.oauth2) resolve(window.google);
      else {
        gisLoadPromise = null;
        reject(new Error("Không khởi tạo được Google Identity Services."));
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error("Không tải được Google Sign-In SDK (kiểm tra kết nối mạng)."));
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

export async function syncWithGoogleDrive(accessToken) {
  const token = String(accessToken || "").trim();
  if (!token) throw new Error("Thiếu mã truy cập Google Drive.");
  const headers = { Authorization: `Bearer ${token}` };

  let fileId = String(loadSyncConfig().googleDriveFileId || "").trim();
  let remoteSnap = null;

  if (!fileId) {
    const q = encodeURIComponent(`name='${DRIVE_SYNC_FILENAME}' and trashed=false`);
    const listResp = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=5`,
      { headers }
    );
    if (listResp.status === 401) {
      const err = new Error("Phiên Google Drive đã hết hạn.");
      err.authError = true;
      throw err;
    }
    if (!listResp.ok) {
      throw new Error("Không truy cập được Google Drive (hãy chắc chắn đã bật Google Drive API).");
    }
    const listData = await listResp.json();
    const found = (listData.files || [])[0];
    if (found?.id) fileId = found.id;
  }

  if (fileId) {
    const getResp = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers }
    );
    if (getResp.status === 404) {
      fileId = "";
    } else if (getResp.status === 401) {
      const err = new Error("Phiên Google Drive đã hết hạn.");
      err.authError = true;
      throw err;
    } else if (getResp.ok) {
      try {
        remoteSnap = await getResp.json();
      } catch {
        remoteSnap = null;
      }
    }
  }

  const merged = remoteSnap ? mergeSnapshots(getSnapshot(), remoteSnap) : getSnapshot();
  const contentJson = JSON.stringify(merged);

  if (fileId) {
    const patchResp = await fetchWithTimeout(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: contentJson,
      }
    );
    if (!patchResp.ok) {
      throw new Error("Không cập nhật được bản sao lưu trên Google Drive.");
    }
  } else {
    const boundary = `torisfl_sync_${Date.now().toString(36)}`;
    const metadata = JSON.stringify({
      name: DRIVE_SYNC_FILENAME,
      parents: ["appDataFolder"],
      mimeType: "application/json",
    });
    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${contentJson}\r\n` +
      `--${boundary}--`;
    const createResp = await fetchWithTimeout(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    if (!createResp.ok) {
      throw new Error("Không tạo được bản sao lưu trên Google Drive.");
    }
    const created = await createResp.json();
    if (created?.id) fileId = created.id;
  }

  await applyRemoteSnapshot(merged);
  const ts = Date.now();
  saveSyncConfig({ googleDriveFileId: fileId, lastSyncedAt: ts });
  return { fileId, ts };
}

async function completeGoogleServerAuth(accessToken, clientId) {
  const cfg = loadSyncConfig();
  const base = normalizeServerBase(cfg.serverUrl);
  const resp = await fetchWithTimeout(`${base}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      accessToken,
      clientId,
      clientSnapshot: getSnapshot(),
    }),
  });
  const data = await parseJsonSafely(resp);
  await applyRemoteSnapshot(data.snapshot);
  return data;
}

export async function signInWithGoogle(options = {}) {
  let cfg = loadSyncConfig();
  let clientId = String(options.clientId || cfg.googleClientId || "").trim();
  if (!clientId) {
    const health = await fetchServerHealth();
    clientId = String(health?.googleClientId || "").trim();
  }
  if (!clientId) {
    throw new Error("Chưa cấu hình Google Client ID.");
  }

  const googleObj = await loadGoogleGisSdk();
  emitStatus("syncing", "Đang mở đăng nhập Google...");

  const tokenResp = await new Promise((resolve, reject) => {
    let settled = false;
    const client = googleObj.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES,
      hint: cfg.googleEmail || undefined,
      callback: (resp) => {
        if (settled) return;
        settled = true;
        if (!resp || resp.error || !resp.access_token) {
          reject(
            new Error(
              resp?.error === "access_denied"
                ? "Bạn đã hủy cấp quyền Google."
                : resp?.error_description || resp?.error || "Đăng nhập Google thất bại."
            )
          );
          return;
        }
        resolve(resp);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        reject(
          new Error(
            err?.type === "popup_closed"
              ? "Đã đóng cửa sổ đăng nhập Google."
              : "Không thể mở cửa sổ đăng nhập Google (hãy cho phép popup)."
          )
        );
      },
    });
    client.requestAccessToken({
      prompt: options.silent ? "" : cfg.googleEmail ? "" : "select_account",
    });
  });

  const accessToken = tokenResp.access_token;
  const expiresIn = Math.max(300, Number(tokenResp.expires_in) || 3500);
  const expiresAt = Date.now() + (expiresIn - 60) * 1000;

  // 1. Pull & merge Google Drive AppData first so cloud Drive history merges into local
  let driveSynced = false;
  try {
    await syncWithGoogleDrive(accessToken);
    driveSynced = true;
  } catch {
    // Continue even if Drive API is not enabled yet; Server Google auth still works.
  }

  // 2. Verify with Torisfl backend and merge across Server + Local + Drive
  const serverData = await completeGoogleServerAuth(accessToken, clientId);

  // 3. Push final merged snapshot back to Google Drive AppData if Drive is active
  if (driveSynced) {
    try {
      await syncWithGoogleDrive(accessToken);
    } catch {
      // Non-fatal; already merged on server & local.
    }
  }

  const ts = serverData.syncedAt || Date.now();
  saveSyncConfig({
    authProvider: "google",
    googleClientId: clientId,
    username: serverData.username,
    token: serverData.token,
    googleEmail: serverData.email || "",
    googleName: serverData.name || serverData.email || "Google",
    googlePicture: serverData.picture || "",
    googleAccessToken: accessToken,
    googleTokenExpiresAt: expiresAt,
    lastSyncedAt: ts,
  });

  const label = serverData.name || serverData.email || "Google";
  emitStatus("synced", label);
  return { ...serverData, driveSynced };
}

export async function registerAccount(username, pin, serverUrl = "", rememberLogin = true) {
  const base = normalizeServerBase(serverUrl);
  const resp = await fetchWithTimeout(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, pin, clientSnapshot: getSnapshot() }),
  });
  const data = await parseJsonSafely(resp);
  saveSyncConfig({
    serverUrl: base,
    authProvider: "pin",
    username: data.username,
    token: data.token,
    savedPin: rememberLogin ? String(pin) : "",
    rememberLogin: Boolean(rememberLogin),
    lastSyncedAt: data.syncedAt || Date.now(),
  });
  await applyRemoteSnapshot(data.snapshot);
  emitStatus("synced", `@${data.username}`);
  return data;
}

export async function loginAccount(username, pin, serverUrl = "", rememberLogin = true) {
  const base = normalizeServerBase(serverUrl);
  const resp = await fetchWithTimeout(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, pin, clientSnapshot: getSnapshot() }),
  });
  const data = await parseJsonSafely(resp);
  saveSyncConfig({
    serverUrl: base,
    authProvider: "pin",
    username: data.username,
    token: data.token,
    savedPin: rememberLogin ? String(pin) : "",
    rememberLogin: Boolean(rememberLogin),
    lastSyncedAt: data.syncedAt || Date.now(),
  });
  await applyRemoteSnapshot(data.snapshot);
  emitStatus("synced", `@${data.username}`);
  return data;
}

export function logoutAccount() {
  saveSyncConfig({
    authProvider: "",
    username: "",
    token: "",
    savedPin: "",
    googleEmail: "",
    googleName: "",
    googlePicture: "",
    googleAccessToken: "",
    googleTokenExpiresAt: 0,
    googleDriveFileId: "",
  });
  emitStatus("local", "Cục bộ");
}

export async function recoverExpiredServerSession(cfg, fetchFn = fetchWithTimeout) {
  const base = normalizeServerBase(cfg.serverUrl);

  // Case 1: Google session with a still-fresh access token -> silently re-verify & rehydrate server
  if (
    cfg.authProvider === "google" &&
    cfg.googleAccessToken &&
    Date.now() < Number(cfg.googleTokenExpiresAt || 0)
  ) {
    const resp = await fetchFn(`${base}/api/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accessToken: cfg.googleAccessToken,
        clientId: cfg.googleClientId || "",
        clientSnapshot: getSnapshot(),
      }),
    });
    const data = await parseJsonSafely(resp);
    saveSyncConfig({
      username: data.username || cfg.username,
      token: data.token || cfg.token,
      lastSyncedAt: data.syncedAt || Date.now(),
    });
    await applyRemoteSnapshot(data.snapshot);
    return { recovered: true, ts: data.syncedAt || Date.now() };
  }

  // Case 2: PIN session with rememberLogin -> silently re-login, or re-register if ephemeral DB was wiped
  if (
    cfg.authProvider !== "google" &&
    cfg.username &&
    cfg.rememberLogin !== false &&
    cfg.savedPin
  ) {
    try {
      const loginResp = await fetchFn(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cfg.username,
          pin: cfg.savedPin,
          clientSnapshot: getSnapshot(),
        }),
      });
      const data = await parseJsonSafely(loginResp);
      saveSyncConfig({
        token: data.token,
        lastSyncedAt: data.syncedAt || Date.now(),
      });
      await applyRemoteSnapshot(data.snapshot);
      return { recovered: true, ts: data.syncedAt || Date.now() };
    } catch (loginErr) {
      if (loginErr?.notFound) {
        const regResp = await fetchFn(`${base}/api/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: cfg.username,
            pin: cfg.savedPin,
            clientSnapshot: getSnapshot(),
          }),
        });
        const regData = await parseJsonSafely(regResp);
        saveSyncConfig({
          token: regData.token,
          lastSyncedAt: regData.syncedAt || Date.now(),
        });
        await applyRemoteSnapshot(regData.snapshot);
        return { recovered: true, ts: regData.syncedAt || Date.now() };
      }
      throw loginErr;
    }
  }

  return { recovered: false };
}

async function syncWithServer(cfg) {
  const base = normalizeServerBase(cfg.serverUrl);
  try {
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
  } catch (err) {
    if (err?.authError) {
      const rec = await recoverExpiredServerSession(cfg);
      if (rec.recovered) return rec.ts;
    }
    throw err;
  }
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
    description: "Torisfl Vocabulary Cloud Sync",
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
  const hasDrive =
    cfg.authProvider === "google" &&
    Boolean(cfg.googleAccessToken) &&
    Date.now() < Number(cfg.googleTokenExpiresAt || 0);
  const hasGist = Boolean(cfg.githubToken);

  if (!hasServer && !hasDrive && !hasGist) {
    if (cfg.authProvider === "google" && cfg.googleEmail) {
      emitStatus("local", `${cfg.googleName || cfg.googleEmail}`);
    } else {
      emitStatus("local", "Cục bộ");
    }
    return { ok: false, reason: "not_configured" };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    emitStatus("local", "Ngoại tuyến");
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
        if (hasDrive) {
          try {
            const drv = await syncWithGoogleDrive(cfg.googleAccessToken);
            latestTs = drv.ts;
          } catch {
            // Keep syncing server even if Drive token expired transiently.
          }
        }
        if (hasServer) latestTs = await syncWithServer(loadSyncConfig());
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
    const latestCfg = loadSyncConfig();
    const who =
      latestCfg.authProvider === "google"
        ? latestCfg.googleName || latestCfg.googleEmail || "Google"
        : "Đã đồng bộ";
    emitStatus("synced", `${who} • ${clock}`);
    return { ok: true, syncedAt: ts };
  } catch (err) {
    if (err?.authError) {
      hadAuthError = true;
      pendingSync = false;
      const latestCfg = loadSyncConfig();
      if (latestCfg.authProvider === "google") {
        emitStatus("local", `${latestCfg.googleName || "Google"} • Bấm đồng bộ`);
        return { ok: false, error: "Cần làm mới phiên Google — bấm Đồng bộ ngay.", authError: true };
      }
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
  if (!cfg.autoSync || (!cfg.token && !cfg.githubToken && !cfg.googleAccessToken)) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    syncNow();
  }, delayMs);
}
