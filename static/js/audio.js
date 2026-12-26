/**
 * Zero-lag Oxford/Dictionary MP3 preloader with automatic proxy & Web Speech fallback.
 */

const audioCache = new Map();
let activeAudio = null;

function isHttpServerOrigin() {
  return window.location.protocol === "http:" || window.location.protocol === "https:";
}

function getCandidateUrls(card, accent = "us") {
  if (!card) return [];
  const primary = accent === "uk" ? card.audioUk : card.audioUs;
  const secondary = accent === "uk" ? card.audioUs : card.audioUk;
  const raw = [primary, secondary].filter((u) => typeof u === "string" && u.trim());
  const seen = new Set();
  const out = [];
  for (const url of raw) {
    if (!seen.has(url)) {
      seen.add(url);
      out.push(url);
    }
  }
  return out;
}

export function preloadCardAudio(card, accent = "us") {
  const urls = getCandidateUrls(card, accent);
  if (!urls.length) return;
  const url = urls[0];
  if (audioCache.has(url)) return;
  try {
    const audio = new Audio();
    audio.preload = "auto";
    audio.referrerPolicy = "no-referrer";
    audio.src = url;
    audioCache.set(url, audio);
    if (audioCache.size > 40) {
      const oldest = audioCache.keys().next().value;
      audioCache.delete(oldest);
    }
  } catch {
    // Ignore preload failures in restricted environments.
  }
}

function playSingleUrl(url, rate = 1.0) {
  return new Promise((resolve, reject) => {
    let audio = audioCache.get(url);
    if (!audio) {
      audio = new Audio();
      audio.preload = "auto";
      audio.referrerPolicy = "no-referrer";
      audio.src = url;
      audioCache.set(url, audio);
    }
    try {
      audio.currentTime = 0;
      audio.playbackRate = rate;
    } catch {
      // Ignore if metadata not loaded yet.
    }
    activeAudio = audio;
    const onEnded = () => {
      cleanup();
      resolve(true);
    };
    const onError = () => {
      cleanup();
      reject(new Error("audio_load_error"));
    };
    const cleanup = () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
    audio.addEventListener("ended", onEnded, { once: true });
    audio.addEventListener("error", onError, { once: true });
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise.then(() => resolve(true)).catch((err) => {
        cleanup();
        reject(err);
      });
    }
  });
}

function speakFallback(word, accent = "us", rate = 1.0) {
  if (!word || typeof window.speechSynthesis === "undefined") return false;
  try {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(word);
    utt.lang = accent === "uk" ? "en-GB" : "en-US";
    utt.rate = rate < 1 ? 0.68 : 0.94;
    window.speechSynthesis.speak(utt);
    return true;
  } catch {
    return false;
  }
}

export async function playWordAudio(card, accent = "us", rate = 1.0) {
  if (!card) return "none";
  if (activeAudio) {
    try {
      activeAudio.pause();
    } catch {
      // Ignore.
    }
  }

  const urls = getCandidateUrls(card, accent);
  for (const url of urls) {
    try {
      await playSingleUrl(url, rate);
      return "direct";
    } catch {
      if (isHttpServerOrigin() && url.startsWith("https://")) {
        const proxyUrl = `/api/audio-proxy?url=${encodeURIComponent(url)}`;
        try {
          await playSingleUrl(proxyUrl, rate);
          return "proxy";
        } catch {
          // Continue to next candidate or Web Speech fallback.
        }
      }
    }
  }

  return speakFallback(card.word, accent, rate) ? "speech" : "none";
}
