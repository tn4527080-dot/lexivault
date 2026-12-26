/**
 * Three arcade vocabulary mini-games:
 * 1. Mưa Từ Vựng (Canvas Meteor Word Defense @ 60fps rAF)
 * 2. Lật Thẻ Ghép Cặp (3D Speed Memory Match)
 * 3. Đấu Trường Nghe & Xếp Chữ (Audio Scramble Blitz)
 */

import { playWordAudio } from "./audio.js";
import { getSettings, updateSettings } from "./storage.js";
import { icon } from "./icons.js";

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function recordHighScore(gameKey, score) {
  const cur = getSettings().highScores || { rain: 0, match: 0, scramble: 0 };
  if (score > (cur[gameKey] || 0)) {
    updateSettings({ highScores: { ...cur, [gameKey]: score } });
    return true;
  }
  return false;
}

export class ArcadeController {
  constructor(containerEl, onExit, onToast) {
    this.container = containerEl;
    this.onExit = onExit;
    this.onToast = onToast;
    this.rafId = null;
    this.timerId = null;
    this.keydownHandler = null;
  }

  destroy() {
    if (this.rafId != null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId != null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.keydownHandler) {
      window.removeEventListener("keydown", this.keydownHandler);
      this.keydownHandler = null;
    }
  }

  startGame(gameType, cards, accent = "us") {
    this.destroy();
    const usable = cards.filter((c) => c.word && c.meaning && !c.deletedAt);
    if (usable.length < 4) {
      this.onToast("Cần ít nhất 4 từ vựng trong bộ đã chọn để chơi mini-game.", "error");
      return;
    }
    if (gameType === "rain") this.startMeteorRain(usable, accent);
    else if (gameType === "match") this.startMemoryMatch(usable, accent);
    else if (gameType === "scramble") this.startAudioScramble(usable, accent);
  }

  /* ================= 1. Mưa Từ Vựng (Canvas Meteor Defense) ================= */
  startMeteorRain(cards, accent) {
    let score = 0;
    let lives = 3;
    let combo = 0;
    let frozenUntil = 0;
    let meteors = [];
    let lasers = [];
    let sparks = [];
    let spawnTimer = 0;
    let lastTs = performance.now();
    let ended = false;

    this.container.innerHTML = `
      <div class="game-stage-panel">
        <div class="game-hud">
          <strong>Mưa Từ Vựng</strong>
          <div class="hud-group">
            <span>Điểm: <strong id="rainScore">0</strong></span>
            <span>Combo: <strong id="rainCombo">0</strong>x</span>
            <span id="rainLives" class="lives-strip" aria-label="3 mạng">${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}</span>
          </div>
          <button class="btn btn-sm" id="gameCloseBtn">Đóng trò chơi</button>
        </div>
        <div class="rain-arena">
          <canvas id="rainCanvas" class="rain-canvas"></canvas>
        </div>
        <form id="rainForm" class="rain-input-row" autocomplete="off">
          <input id="rainInput" class="typing-input" type="text" placeholder="Gõ từ tiếng Anh và nhấn Enter..." autocapitalize="off" spellcheck="false" />
          <button class="btn btn-primary" type="submit">Bắn</button>
        </form>
      </div>
    `;

    this.container.querySelector("#gameCloseBtn").addEventListener("click", () => {
      this.destroy();
      this.onExit();
    });

    const canvas = this.container.querySelector("#rainCanvas");
    const ctx = canvas.getContext("2d");
    const input = this.container.querySelector("#rainInput");
    const scoreEl = this.container.querySelector("#rainScore");
    const comboEl = this.container.querySelector("#rainCombo");
    const livesEl = this.container.querySelector("#rainLives");

    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(300, Math.floor(rect.width * dpr));
      canvas.height = Math.max(240, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const width = () => canvas.parentElement.clientWidth || 640;
    const height = () => canvas.parentElement.clientHeight || 360;

    const spawnMeteor = () => {
      const card = cards[Math.floor(Math.random() * cards.length)];
      const isFreeze = Math.random() < 0.12;
      const w = width();
      meteors.push({
        card,
        label: isFreeze ? `[Băng] ${card.meaning}` : card.meaning,
        x: 90 + Math.random() * Math.max(80, w - 180),
        y: -26,
        vy: 30 + Math.min(48, score * 0.08) + Math.random() * 14,
        isFreeze,
      });
    };

    const emitSparks = (x, y, color) => {
      for (let i = 0; i < 14; i++) {
        const ang = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
        const spd = 60 + Math.random() * 110;
        sparks.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 0.45, color });
      }
    };

    const updateHud = () => {
      scoreEl.textContent = String(score);
      comboEl.textContent = String(combo);
      const alive = Math.max(0, lives);
      const dead = Math.max(0, 3 - alive);
      livesEl.innerHTML =
        icon("heart", 15, "heart-full").repeat(alive) +
        icon("heartOff", 15, "heart-empty").repeat(dead);
      livesEl.setAttribute("aria-label", `${alive} mạng`);
    };

    const endGame = () => {
      ended = true;
      const isNew = recordHighScore("rain", score);
      this.destroy();
      this.container.innerHTML = `
        <div class="game-stage-panel complete-card">
          <h2 class="page-title">Kết thúc Mưa Từ Vựng</h2>
          <p class="page-sub">Điểm đạt được: <strong>${score}</strong>${isNew ? " — Kỷ lục mới!" : ""}</p>
          <div class="row-inline">
            <button class="btn btn-primary" id="retryBtn">Chơi lại</button>
            <button class="btn" id="backArcadeBtn">Về danh sách game</button>
          </div>
        </div>
      `;
      this.container.querySelector("#retryBtn").addEventListener("click", () => this.startMeteorRain(cards, accent));
      this.container.querySelector("#backArcadeBtn").addEventListener("click", () => this.onExit());
    };

    this.container.querySelector("#rainForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (ended) return;
      const guess = input.value.trim().toLowerCase();
      input.value = "";
      if (!guess) return;

      // Pick lowest matching meteor first
      const hits = meteors
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => m.card.word.trim().toLowerCase() === guess)
        .sort((a, b) => b.m.y - a.m.y);

      if (hits.length) {
        const { m, idx } = hits[0];
        meteors.splice(idx, 1);
        combo += 1;
        score += 10 + Math.min(30, combo * 2);
        if (m.isFreeze) frozenUntil = performance.now() + 4500;
        lasers.push({ x1: width() / 2, y1: height() - 16, x2: m.x, y2: m.y, life: 0.22 });
        emitSparks(m.x, m.y, m.isFreeze ? "#38bdf8" : "#22c55e");
        playWordAudio(m.card, accent);
        updateHud();
      } else {
        combo = 0;
        updateHud();
      }
    });

    spawnMeteor();
    setTimeout(() => input.focus(), 40);

    const tick = (ts) => {
      if (ended) return;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const w = width();
      const h = height();
      const styles = getComputedStyle(document.documentElement);
      const accentColor = styles.getPropertyValue("--accent").trim() || "#1d5d9b";
      const cardBg = styles.getPropertyValue("--card").trim() || "#fff";
      const inkColor = styles.getPropertyValue("--ink").trim() || "#16202e";
      const borderColor = styles.getPropertyValue("--border-strong").trim() || "#b6c5d6";
      const frozen = ts < frozenUntil;

      ctx.clearRect(0, 0, w, h);

      // Shield base
      ctx.fillStyle = frozen ? "rgba(56, 189, 248, 0.28)" : "rgba(29, 93, 155, 0.14)";
      ctx.fillRect(0, h - 18, w, 18);
      ctx.beginPath();
      ctx.arc(w / 2, h - 14, 14, Math.PI, 0);
      ctx.fillStyle = accentColor;
      ctx.fill();

      spawnTimer += dt;
      const spawnInterval = Math.max(1.5, 3.1 - score * 0.008);
      if (spawnTimer >= spawnInterval && meteors.length < 6) {
        spawnTimer = 0;
        spawnMeteor();
      }

      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.y += m.vy * dt * (frozen ? 0.28 : 1);
        if (m.y >= h - 22) {
          meteors.splice(i, 1);
          lives -= 1;
          combo = 0;
          emitSparks(m.x, h - 24, "#ef4444");
          updateHud();
          if (lives <= 0) {
            endGame();
            return;
          }
          continue;
        }
        ctx.font = "600 13.5px 'Be Vietnam Pro', system-ui, sans-serif";
        const shortLabel = m.label.length > 26 ? m.label.slice(0, 25) + "…" : m.label;
        const tw = Math.max(90, ctx.measureText(shortLabel).width + 24);
        const rx = m.x - tw / 2;
        const ry = m.y - 16;
        ctx.fillStyle = m.isFreeze ? "#e0f2fe" : cardBg;
        ctx.strokeStyle = m.isFreeze ? "#0284c7" : borderColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(rx, ry, tw, 32, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = m.isFreeze ? "#0c4a6e" : inkColor;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(shortLabel, m.x, m.y);
      }

      for (let i = lasers.length - 1; i >= 0; i--) {
        const l = lasers[i];
        l.life -= dt;
        if (l.life <= 0) {
          lasers.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = l.life / 0.22;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life -= dt;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        ctx.globalAlpha = Math.max(0, s.life / 0.45);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /* ================= 2. Lật Thẻ Ghép Cặp (Speed Memory Match) ================= */
  startMemoryMatch(cards, accent) {
    const pairCount = Math.min(6, cards.length);
    const selected = shuffle(cards).slice(0, pairCount);
    const tiles = shuffle(
      selected.flatMap((card) => [
        { pairId: card.id, kind: "en", card },
        { pairId: card.id, kind: "vi", card },
      ])
    );

    let openIndexes = [];
    const matchedIds = new Set();
    let moves = 0;
    let locked = false;
    const startMs = Date.now();

    this.container.innerHTML = `
      <div class="game-stage-panel">
        <div class="game-hud">
          <strong>Lật Thẻ Ghép Cặp</strong>
          <div class="hud-group">
            <span>Cặp: <strong id="matchPairs">0/${pairCount}</strong></span>
            <span>Lượt: <strong id="matchMoves">0</strong></span>
            <span>Thời gian: <strong id="matchTime">0s</strong></span>
          </div>
          <button class="btn btn-sm" id="gameCloseBtn">Đóng trò chơi</button>
        </div>
        <div class="match-grid" id="matchGrid"></div>
      </div>
    `;

    this.container.querySelector("#gameCloseBtn").addEventListener("click", () => {
      this.destroy();
      this.onExit();
    });

    const grid = this.container.querySelector("#matchGrid");
    const pairsEl = this.container.querySelector("#matchPairs");
    const movesEl = this.container.querySelector("#matchMoves");
    const timeEl = this.container.querySelector("#matchTime");

    this.timerId = setInterval(() => {
      timeEl.textContent = `${Math.floor((Date.now() - startMs) / 1000)}s`;
    }, 500);

    tiles.forEach((tile, idx) => {
      const btn = document.createElement("button");
      btn.className = "match-tile";
      btn.type = "button";
      btn.dataset.index = String(idx);
      const backHtml =
        tile.kind === "en"
          ? `<strong style="font-family:var(--font-display);font-size:18px">${escapeHtml(tile.card.word)}</strong><span class="ipa" style="font-size:11.5px">${escapeHtml(tile.card.ipa || "")}</span>`
          : `${tile.card.imageUrl ? `<img src="${escapeHtml(tile.card.imageUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}<span>${escapeHtml(tile.card.meaning)}</span>`;

      btn.innerHTML = `
        <div class="match-inner">
          <div class="match-face match-front">?</div>
          <div class="match-face match-back">${backHtml}</div>
        </div>
      `;

      btn.addEventListener("click", () => {
        if (locked || openIndexes.includes(idx) || matchedIds.has(tile.pairId)) return;
        btn.classList.add("is-open");
        if (tile.kind === "en") playWordAudio(tile.card, accent);
        openIndexes.push(idx);

        if (openIndexes.length === 2) {
          moves += 1;
          movesEl.textContent = String(moves);
          const [i1, i2] = openIndexes;
          const t1 = tiles[i1];
          const t2 = tiles[i2];
          if (t1.pairId === t2.pairId && t1.kind !== t2.kind) {
            matchedIds.add(t1.pairId);
            grid.children[i1].classList.add("is-matched");
            grid.children[i2].classList.add("is-matched");
            openIndexes = [];
            pairsEl.textContent = `${matchedIds.size}/${pairCount}`;
            if (matchedIds.size === pairCount) {
              const sec = Math.max(1, Math.floor((Date.now() - startMs) / 1000));
              const score = Math.max(50, Math.round(1000 - sec * 10 - moves * 15));
              const isNew = recordHighScore("match", score);
              this.destroy();
              setTimeout(() => {
                this.container.innerHTML = `
                  <div class="game-stage-panel complete-card">
                    <h2 class="page-title">Hoàn thành Lật Thẻ Ghép Cặp</h2>
                    <p class="page-sub">Điểm: <strong>${score}</strong> • Thời gian: ${sec}s • Lượt lật: ${moves}${isNew ? " — Kỷ lục mới!" : ""}</p>
                    <div class="row-inline">
                      <button class="btn btn-primary" id="retryBtn">Chơi lại</button>
                      <button class="btn" id="backArcadeBtn">Về danh sách game</button>
                    </div>
                  </div>
                `;
                this.container.querySelector("#retryBtn").addEventListener("click", () => this.startMemoryMatch(cards, accent));
                this.container.querySelector("#backArcadeBtn").addEventListener("click", () => this.onExit());
              }, 350);
            }
          } else {
            locked = true;
            setTimeout(() => {
              grid.children[i1]?.classList.remove("is-open");
              grid.children[i2]?.classList.remove("is-open");
              openIndexes = [];
              locked = false;
            }, 680);
          }
        }
      });
      grid.appendChild(btn);
    });
  }

  /* ================= 3. Đấu Trường Nghe & Xếp Chữ (Audio Scramble Blitz) ================= */
  startAudioScramble(cards, accent) {
    const totalRounds = Math.min(10, cards.length);
    const pool = shuffle(cards).slice(0, totalRounds);
    let round = 0;
    let score = 0;
    let chosen = [];
    let tiles = [];

    const renderRound = () => {
      if (round >= pool.length) {
        const isNew = recordHighScore("scramble", score);
        this.destroy();
        this.container.innerHTML = `
          <div class="game-stage-panel complete-card">
            <h2 class="page-title">Hoàn thành Nghe & Xếp Chữ</h2>
            <p class="page-sub">Điểm đạt được: <strong>${score}/${totalRounds * 20}</strong>${isNew ? " — Kỷ lục mới!" : ""}</p>
            <div class="row-inline">
              <button class="btn btn-primary" id="retryBtn">Chơi lại</button>
              <button class="btn" id="backArcadeBtn">Về danh sách game</button>
            </div>
          </div>
        `;
        this.container.querySelector("#retryBtn").addEventListener("click", () => this.startAudioScramble(cards, accent));
        this.container.querySelector("#backArcadeBtn").addEventListener("click", () => this.onExit());
        return;
      }

      const card = pool[round];
      const cleanWord = card.word.trim().toLowerCase();
      tiles = shuffle(cleanWord.split("").map((ch, i) => ({ ch, id: i, used: false })));
      chosen = [];

      const paint = (feedback = "") => {
        this.container.innerHTML = `
          <div class="game-stage-panel">
            <div class="game-hud">
              <strong>Nghe & Xếp Chữ</strong>
              <div class="hud-group">
                <span>Vòng: <strong>${round + 1}/${totalRounds}</strong></span>
                <span>Điểm: <strong>${score}</strong></span>
              </div>
              <button class="btn btn-sm" id="gameCloseBtn">Đóng trò chơi</button>
            </div>
            <div class="scramble-box">
              ${card.imageUrl ? `<div class="card-image-wrap"><img src="${escapeHtml(card.imageUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.parentElement.remove()" /></div>` : ""}
              <div class="meaning-vi">${escapeHtml(card.meaning)}</div>
              <button class="btn btn-soft btn-sm" id="scrambleAudioBtn" type="button">${icon("volume", 15)} Nghe phát âm Oxford <span class="kbd">R</span></button>
              <div class="letter-slots" id="scrambleSlots">
                ${cleanWord
                  .split("")
                  .map((_, i) => {
                    const t = chosen[i];
                    return `<button type="button" class="letter-slot ${t ? "is-filled" : ""}" data-slot="${i}">${t ? escapeHtml(t.ch) : ""}</button>`;
                  })
                  .join("")}
              </div>
              <div class="letter-pool" id="scramblePool">
                ${tiles
                  .map(
                    (t, idx) =>
                      `<button type="button" class="letter-tile" data-tile="${idx}" ${t.used ? "disabled" : ""}>${escapeHtml(t.ch)}</button>`
                  )
                  .join("")}
              </div>
              ${feedback ? `<div class="info-box">${feedback}</div>` : `<div class="page-sub">Nhấn chữ cái hoặc gõ trực tiếp trên bàn phím (Backspace để xoá).</div>`}
              <div class="row-inline">
                <button class="btn btn-sm" id="scrambleClearBtn" type="button">Xếp lại</button>
                <button class="btn btn-sm" id="scrambleSkipBtn" type="button">Bỏ qua</button>
              </div>
            </div>
          </div>
        `;

        this.container.querySelector("#gameCloseBtn").addEventListener("click", () => {
          this.destroy();
          this.onExit();
        });
        this.container.querySelector("#scrambleAudioBtn").addEventListener("click", () => playWordAudio(card, accent));
        this.container.querySelector("#scrambleClearBtn").addEventListener("click", () => {
          chosen = [];
          tiles.forEach((t) => (t.used = false));
          paint();
        });
        this.container.querySelector("#scrambleSkipBtn").addEventListener("click", () => {
          round += 1;
          renderRound();
        });

        this.container.querySelectorAll("[data-tile]").forEach((btn) => {
          btn.addEventListener("click", () => pickTile(Number(btn.dataset.tile)));
        });
        this.container.querySelectorAll("[data-slot]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const si = Number(btn.dataset.slot);
            if (si >= 0 && si < chosen.length) {
              const removed = chosen.splice(si, 1)[0];
              removed.used = false;
              paint();
            }
          });
        });
      };

      const pickTile = (tileIdx) => {
        const tile = tiles[tileIdx];
        if (!tile || tile.used) return;
        tile.used = true;
        chosen.push(tile);
        const attempt = chosen.map((t) => t.ch).join("");
        if (attempt.length === cleanWord.length) {
          if (attempt === cleanWord) {
            score += 20;
            playWordAudio(card, accent);
            paint(`<strong style="color:var(--rating-good)">Chính xác!</strong> ${escapeHtml(card.word)} ${escapeHtml(card.ipa || "")}`);
            setTimeout(() => {
              round += 1;
              renderRound();
            }, 720);
          } else {
            paint(`<strong style="color:var(--rating-again)">Chưa đúng:</strong> "${escapeHtml(attempt)}" — hãy bấm ô chữ để sửa lại.`);
          }
        } else {
          paint();
        }
      };

      if (this.keydownHandler) window.removeEventListener("keydown", this.keydownHandler);
      this.keydownHandler = (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === "KeyR" && !tiles.some((t) => t.ch === "r" && !t.used)) {
          e.preventDefault();
          playWordAudio(card, accent);
          return;
        }
        if (e.key === "Backspace") {
          if (chosen.length) {
            e.preventDefault();
            const last = chosen.pop();
            last.used = false;
            paint();
          }
          return;
        }
        if (e.key.length === 1) {
          const ch = e.key.toLowerCase();
          const idx = tiles.findIndex((t) => !t.used && t.ch === ch);
          if (idx >= 0) {
            e.preventDefault();
            pickTile(idx);
          }
        }
      };
      window.addEventListener("keydown", this.keydownHandler);

      paint();
      playWordAudio(card, accent);
    };

    renderRound();
  }
}
