/**
 * Custom Keybinding Engine — matched on event.code for Vietnamese IME (Unikey/EVKey) safety.
 */

export const DEFAULT_KEYBINDINGS = Object.freeze({
  flip: "Space",
  rateAgain: "Digit1",
  rateHard: "Digit2",
  rateGood: "Digit3",
  rateEasy: "Digit4",
  playUk: "KeyR",
  playUs: "KeyE",
  slowAudio: "KeyS",
  pronounce: "KeyM",
  bury: "KeyB",
  suspend: "KeyH",
  undo: "KeyZ",
  hint: "Tab",
  revealAnswer: "F2",
  exitSession: "Escape",
});

export const KEYBINDING_LABELS = Object.freeze({
  flip: "Lật thẻ Flashcard",
  rateAgain: "Đánh giá: Học lại (Again)",
  rateHard: "Đánh giá: Khó (Hard)",
  rateGood: "Đánh giá: Tốt (Good)",
  rateEasy: "Đánh giá: Dễ (Easy)",
  playUk: "Nghe phát âm Anh–Anh (UK)",
  playUs: "Nghe phát âm Anh–Mỹ (US)",
  slowAudio: "Nghe chậm 0.75x (Chép chính tả)",
  pronounce: "Luyện phát âm bằng Micro",
  bury: "Hoãn thẻ đến ngày mai (Bury)",
  suspend: "Tạm ẩn thẻ (Suspend)",
  undo: "Hoàn tác thẻ vừa đánh giá",
  hint: "Gợi ý chữ cái (Điền từ / Chép chính tả)",
  revealAnswer: "Xem đáp án (Điền từ / Chép chính tả)",
  exitSession: "Thoát phiên học",
});

export function normalizeKeybindings(raw) {
  return { ...DEFAULT_KEYBINDINGS, ...(raw || {}) };
}

export function formatKeyCode(code) {
  if (!code) return "—";
  if (code === "Space") return "Space";
  if (code === "Escape") return "Esc";
  if (code === "ArrowLeft") return "←";
  if (code === "ArrowRight") return "→";
  if (code === "ArrowUp") return "↑";
  if (code === "ArrowDown") return "↓";
  if (code === "Enter") return "Enter";
  if (code === "Tab") return "Tab";
  if (code === "Backspace") return "Bksp";
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num" + code.slice(6);
  if (code.startsWith("Key")) return code.slice(3);
  return code;
}

/**
 * Assign a new event.code to an action. If another action already uses that code,
 * swap their codes cleanly so no action becomes silently shadowed.
 */
export function rebindAction(bindings, action, newCode) {
  const next = normalizeKeybindings(bindings);
  const oldCode = next[action];
  let swappedWith = null;

  for (const [k, v] of Object.entries(next)) {
    if (k !== action && v === newCode) {
      next[k] = oldCode;
      swappedWith = k;
      break;
    }
  }
  next[action] = newCode;
  return { bindings: next, swappedWith };
}

export function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function emitKeybindingsChanged() {
  window.dispatchEvent(new CustomEvent("lexivault:keybindings-changed"));
}
