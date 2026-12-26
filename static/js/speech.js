/**
 * Microphone Pronunciation Evaluator using Web Speech Recognition API.
 * Works best in Chrome and Edge; fails cleanly in unsupported or headless browsers.
 */

let activeRecognition = null;

export function isSpeechRecognitionSupported() {
  return Boolean(
    typeof window !== "undefined" &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

function normalizePhrase(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

export function scorePronunciation(targetWord, alternatives) {
  const target = normalizePhrase(targetWord);
  const list = Array.isArray(alternatives) ? alternatives : [];
  if (!target || !list.length) {
    return {
      score: 0,
      grade: "retry",
      label: "Chưa nghe rõ — hãy thử đọc lại gần micro hơn",
      heard: "",
    };
  }

  let bestScore = -1;
  let bestHeard = String(list[0]?.transcript || "").trim();

  for (const alt of list) {
    const raw = String(alt?.transcript || "").trim();
    const spoken = normalizePhrase(raw);
    if (!spoken) continue;
    const conf = typeof alt?.confidence === "number" && alt.confidence > 0 ? alt.confidence : 0.92;

    let candidateScore = 0;
    const targetTokens = target.split(" ");
    const spokenTokens = spoken.split(" ");

    if (spoken === target) {
      candidateScore = conf >= 0.9 ? 100 : Math.max(92, Math.round(conf * 100));
    } else if (targetTokens.length === 1 && spokenTokens.includes(target)) {
      candidateScore = Math.max(90, Math.round(conf * 96));
    } else {
      const maxLen = Math.max(target.length, spoken.length);
      const dist = levenshtein(target, spoken);
      const sim = Math.max(0, 1 - dist / maxLen);
      // Compare best single token too if learner spoke a short phrase
      let tokenSim = 0;
      if (targetTokens.length === 1) {
        for (const tok of spokenTokens) {
          const d = levenshtein(target, tok);
          tokenSim = Math.max(tokenSim, Math.max(0, 1 - d / Math.max(target.length, tok.length)));
        }
      }
      candidateScore = Math.round(Math.max(sim, tokenSim * 0.96) * 100);
    }

    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestHeard = raw;
    }
  }

  const finalScore = Math.max(0, Math.min(100, bestScore < 0 ? 0 : bestScore));
  let grade = "retry";
  let label = "Chưa khớp — nghe mẫu rồi đọc lại nhé";
  if (finalScore >= 85) {
    grade = "excellent";
    label = "Phát âm chuẩn!";
  } else if (finalScore >= 65) {
    grade = "close";
    label = "Khá giống — thử nhấn rõ âm cuối/trọng âm";
  }

  return { score: finalScore, grade, label, heard: bestHeard };
}

export function stopActiveRecognition() {
  if (activeRecognition) {
    try {
      activeRecognition.abort();
    } catch {
      // Ignore abort errors.
    }
    activeRecognition = null;
  }
}

export function listenAndEvaluate(targetWord, accent = "us", options = {}) {
  const timeoutMs = options.timeoutMs ?? 6000;
  const onInterim = typeof options.onInterim === "function" ? options.onInterim : null;

  return new Promise((resolve, reject) => {
    if (!isSpeechRecognitionSupported()) {
      reject(
        new Error("Trình duyệt này chưa hỗ trợ nhận diện giọng nói (hãy dùng Chrome hoặc Edge).")
      );
      return;
    }

    stopActiveRecognition();
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRec();
    activeRecognition = rec;
    rec.lang = accent === "uk" ? "en-GB" : "en-US";
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.continuous = false;

    let settled = false;
    let latestInterim = "";

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeRecognition === rec) activeRecognition = null;
      fn(value);
    };

    const timer = setTimeout(() => {
      try {
        rec.stop();
      } catch {
        // Ignore.
      }
      if (latestInterim) {
        finish(resolve, scorePronunciation(targetWord, [{ transcript: latestInterim, confidence: 0.85 }]));
      } else {
        finish(reject, new Error("Không nghe thấy giọng nói. Hãy thử nói gần micro hơn."));
      }
    }, timeoutMs);

    rec.onresult = (event) => {
      const res = event.results?.[event.results.length - 1];
      if (!res) return;
      const alts = [];
      for (let i = 0; i < res.length; i++) {
        alts.push({ transcript: res[i].transcript, confidence: res[i].confidence });
      }
      if (alts[0]?.transcript) {
        latestInterim = alts[0].transcript;
        if (onInterim) onInterim(latestInterim);
      }
      if (res.isFinal) {
        finish(resolve, scorePronunciation(targetWord, alts));
      }
    };

    rec.onerror = (event) => {
      const code = event?.error || "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        finish(reject, new Error("Trình duyệt chưa được cấp quyền Micro."));
      } else if (code === "no-speech") {
        finish(reject, new Error("Không nghe thấy giọng nói. Hãy thử nói gần micro hơn."));
      } else if (code === "audio-capture") {
        finish(reject, new Error("Không tìm thấy thiết bị Micro trên máy."));
      } else if (code === "aborted") {
        finish(reject, new Error("Đã hủy thu âm."));
      } else {
        finish(reject, new Error("Không thể nhận diện giọng nói lúc này. Hãy thử lại."));
      }
    };

    rec.onend = () => {
      if (!settled) {
        if (latestInterim) {
          finish(resolve, scorePronunciation(targetWord, [{ transcript: latestInterim, confidence: 0.85 }]));
        } else {
          finish(reject, new Error("Không nghe thấy giọng nói. Hãy thử nói gần micro hơn."));
        }
      }
    };

    try {
      rec.start();
    } catch {
      finish(reject, new Error("Không thể khởi động Micro. Hãy kiểm tra quyền truy cập."));
    }
  });
}
