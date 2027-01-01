/**
 * Torisfl Studio Background Music Engine (Zero-RAF, 120 FPS Safe, 100% Offline Built-in Tracks).
 *
 * Features:
 * - Warm felt-piano, mellow Rhodes, nylon acoustic guitar, airy bamboo flute, and stereo rain ambience
 *   routed through a warm low-pass filter + stereo algorithmic room reverb (gentle, never harsh!).
 * - Curated relaxing tracks:
 *     Ambient/Rain: Fall Rain & Felt Piano (default), Mưa Đêm Yên Tĩnh, Góc Học Tập Lo-Fi, Chiều Nắng Nhẹ.
 *     Popular Gentle Vietnamese Ballads (slow instrumental arrangements):
 *       Xe Đạp, Giấc Mơ Trưa, Tháng Tư Là Lời Nói Dối Của Em, Nàng Thơ, Có Hẹn Với Thanh Xuân.
 * - Independent soft Falling Rain overlay toggle that layers smoothly over any track.
 * - Optional Custom Local Audio (.mp3/.wav/.ogg) and YouTube privacy-enhanced mini embed.
 * - Smooth Auto-Ducking whenever Oxford/Dictionary word pronunciation plays!
 */

export const BGM_TRACKS = [
  {
    id: "fall_rain",
    category: "ambient",
    title: "Fall Rain & Felt Piano",
    shortTitle: "Fall Rain",
    subtitle: "Mưa rơi dịu nhẹ • Piano trầm ấm thư giãn",
    badge: "Mưa & Piano",
    bpm: 66,
    nativeRain: 0.72,
    instrument: "feltPiano",
    padInstrument: "softPad",
  },
  {
    id: "rain_night",
    category: "ambient",
    title: "Mưa Đêm Yên Tĩnh",
    shortTitle: "Mưa Đêm",
    subtitle: "Tiếng mưa rơi đều & chuông gió êm dịu",
    badge: "Mưa rơi",
    bpm: 56,
    nativeRain: 0.92,
    instrument: "celesta",
    padInstrument: "softPad",
  },
  {
    id: "lofi_study",
    category: "ambient",
    title: "Góc Học Tập Lo-Fi",
    shortTitle: "Lo-Fi",
    subtitle: "Hòa âm Rhodes ấm áp • Tập trung sâu",
    badge: "Lo-Fi",
    bpm: 74,
    nativeRain: 0.25,
    instrument: "rhodes",
    padInstrument: "softPad",
  },
  {
    id: "sunny_breeze",
    category: "ambient",
    title: "Chiều Nắng Nhẹ",
    shortTitle: "Nắng Nhẹ",
    subtitle: "Guitar mộc nhẹ nhàng & sáo dịu êm",
    badge: "Acoustic",
    bpm: 76,
    nativeRain: 0.0,
    instrument: "nylonGuitar",
    padInstrument: "bambooFlute",
  },
  {
    id: "vn_xe_dap",
    category: "viet",
    title: "Xe Đạp (Piano Nhẹ)",
    shortTitle: "Xe Đạp",
    subtitle: "Giai điệu thanh xuân trong trẻo, êm dịu",
    badge: "Nhạc Việt",
    bpm: 70,
    nativeRain: 0.0,
    instrument: "feltPiano",
    padInstrument: "softPad",
  },
  {
    id: "vn_giac_mo_trua",
    category: "viet",
    title: "Giấc Mơ Trưa (Sáo & Piano)",
    shortTitle: "Giấc Mơ Trưa",
    subtitle: "Ngũ cung nhẹ nhàng, thanh bình buổi trưa",
    badge: "Nhạc Việt",
    bpm: 66,
    nativeRain: 0.0,
    instrument: "bambooFlute",
    padInstrument: "feltPiano",
  },
  {
    id: "vn_thang_tu",
    category: "viet",
    title: "Tháng Tư Là Lời Nói Dối Của Em",
    shortTitle: "Tháng Tư",
    subtitle: "Piano ballad chậm rãi, sâu lắng",
    badge: "Nhạc Việt",
    bpm: 64,
    nativeRain: 0.0,
    instrument: "feltPiano",
    padInstrument: "softPad",
  },
  {
    id: "vn_nang_tho",
    category: "viet",
    title: "Nàng Thơ (Acoustic & Piano)",
    shortTitle: "Nàng Thơ",
    subtitle: "Đệm guitar mộc nhẹ nhàng, thơ mộng",
    badge: "Nhạc Việt",
    bpm: 68,
    nativeRain: 0.0,
    instrument: "nylonGuitar",
    padInstrument: "feltPiano",
  },
  {
    id: "vn_co_hen_thanh_xuan",
    category: "viet",
    title: "Có Hẹn Với Thanh Xuân",
    shortTitle: "Thanh Xuân",
    subtitle: "Lo-Fi Piano dịu ngọt, dễ nghe",
    badge: "Nhạc Việt",
    bpm: 75,
    nativeRain: 0.0,
    instrument: "rhodes",
    padInstrument: "feltPiano",
  },
];

export const VALID_BGM_TRACK_IDS = new Set([
  ...BGM_TRACKS.map((t) => t.id),
  "custom_youtube",
  "custom_file",
]);

export function normalizeBgmTrack(trackId) {
  const t = String(trackId || "").trim();
  return VALID_BGM_TRACK_IDS.has(t) ? t : "fall_rain";
}

export function getBgmTrackMeta(trackId) {
  const id = normalizeBgmTrack(trackId);
  if (id === "custom_youtube") {
    return {
      id: "custom_youtube",
      category: "custom",
      title: "Nhạc YouTube cá nhân",
      shortTitle: "YouTube",
      subtitle: "Phát từ đường dẫn YouTube bạn chọn",
      badge: "YouTube",
    };
  }
  if (id === "custom_file") {
    return {
      id: "custom_file",
      category: "custom",
      title: customFileName || "File nhạc từ máy tính",
      shortTitle: "Nhạc máy",
      subtitle: "Phát lặp lại mượt mà từ thiết bị của bạn",
      badge: "MP3/WAV",
    };
  }
  return BGM_TRACKS.find((t) => t.id === id) || BGM_TRACKS[0];
}

export function parseYoutubeVideoId(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : "";
    }
    if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      for (const prefix of ["embed", "shorts", "live"]) {
        const idx = parts.indexOf(prefix);
        if (idx >= 0 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1])) {
          return parts[idx + 1];
        }
      }
    }
  } catch {
    // Ignore invalid URL.
  }
  return "";
}

// MIDI note number -> Frequency (Hz)
function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/**
 * Curated gentle 8-bar / 16-bar musical compositions (MIDI numbers, 8th-note steps: 8 steps = 1 bar in 4/4).
 * Each bar has:
 *   chords: array of left-hand warm chord MIDI notes
 *   arp:    4-step or 8-step arpeggio indices/notes
 *   lead:   array of [stepInBar (0..7), midiNote, durationBeats, velocity]
 */
const COMPOSITIONS = {
  // 1. Fall Rain & Felt Piano — gentle contemplative D major / B minor rain ballad
  fall_rain: {
    stepsPerBar: 8,
    bars: [
      { chord: [47, 54, 57, 61], bass: 47, lead: [[0, 66, 2.5, 0.55], [3, 64, 1.5, 0.48], [5, 62, 2.8, 0.52]] },
      { chord: [43, 50, 54, 59], bass: 43, lead: [[0, 61, 2.0, 0.48], [2, 62, 2.2, 0.52], [5, 66, 2.8, 0.55]] },
      { chord: [50, 57, 61, 64], bass: 50, lead: [[0, 69, 2.6, 0.58], [3, 66, 1.8, 0.5], [6, 64, 2.0, 0.46]] },
      { chord: [45, 52, 57, 62], bass: 45, lead: [[0, 64, 3.0, 0.52], [4, 61, 2.6, 0.44]] },
      { chord: [47, 54, 59, 62], bass: 47, lead: [[0, 71, 2.2, 0.54], [2, 69, 1.8, 0.5], [4, 66, 2.4, 0.52], [7, 64, 1.2, 0.42]] },
      { chord: [43, 50, 55, 59], bass: 43, lead: [[0, 62, 2.6, 0.52], [3, 64, 1.8, 0.48], [5, 66, 2.6, 0.5]] },
      { chord: [40, 47, 55, 59], bass: 40, lead: [[0, 64, 2.4, 0.48], [3, 62, 2.0, 0.46], [6, 61, 2.0, 0.44]] },
      { chord: [45, 52, 57, 61], bass: 45, lead: [[0, 62, 3.4, 0.5], [5, 57, 2.6, 0.38]] },
    ],
  },
  // 2. Mưa Đêm Yên Tĩnh — meditative pentatonic raindrops over lush falling rain
  rain_night: {
    stepsPerBar: 8,
    bars: [
      { chord: [48, 55, 60], bass: 48, lead: [[0, 72, 3.5, 0.4], [5, 76, 3.0, 0.35]] },
      { chord: [45, 52, 57], bass: 45, lead: [[1, 74, 3.2, 0.36], [6, 72, 2.8, 0.34]] },
      { chord: [41, 48, 57], bass: 41, lead: [[0, 69, 3.6, 0.38], [4, 72, 3.2, 0.35]] },
      { chord: [43, 50, 55], bass: 43, lead: [[2, 74, 3.8, 0.36]] },
      { chord: [48, 55, 64], bass: 48, lead: [[0, 79, 3.4, 0.38], [4, 76, 3.0, 0.34]] },
      { chord: [45, 52, 60], bass: 45, lead: [[1, 72, 3.6, 0.36], [5, 69, 2.6, 0.32]] },
      { chord: [41, 53, 57], bass: 41, lead: [[0, 67, 3.4, 0.36], [4, 69, 3.0, 0.33]] },
      { chord: [43, 50, 59], bass: 43, lead: [[1, 72, 4.0, 0.34]] },
    ],
  },
  // 3. Góc Học Tập Lo-Fi — cozy Rhodes jazz 7th/9th study chords
  lofi_study: {
    stepsPerBar: 8,
    bars: [
      { chord: [53, 57, 60, 64], bass: 41, lead: [[0, 69, 1.8, 0.5], [3, 67, 1.4, 0.45], [5, 64, 2.2, 0.48]] },
      { chord: [52, 55, 59, 62], bass: 40, lead: [[1, 67, 1.8, 0.48], [4, 64, 1.6, 0.44], [6, 62, 1.8, 0.42]] },
      { chord: [50, 53, 57, 60, 64], bass: 38, lead: [[0, 65, 2.0, 0.5], [3, 64, 1.6, 0.46], [5, 60, 2.2, 0.46]] },
      { chord: [48, 52, 55, 59, 62], bass: 36, lead: [[0, 64, 2.4, 0.5], [4, 67, 2.4, 0.45]] },
      { chord: [53, 57, 60, 64], bass: 41, lead: [[0, 72, 1.8, 0.52], [2, 71, 1.4, 0.46], [4, 69, 2.0, 0.48], [7, 67, 1.2, 0.42]] },
      { chord: [52, 55, 59, 62], bass: 40, lead: [[0, 64, 2.2, 0.48], [4, 67, 1.8, 0.45], [6, 69, 1.6, 0.44]] },
      { chord: [50, 53, 57, 60], bass: 38, lead: [[0, 67, 1.8, 0.48], [3, 65, 1.6, 0.45], [5, 64, 2.2, 0.45]] },
      { chord: [48, 55, 59, 62], bass: 43, lead: [[0, 62, 2.2, 0.46], [4, 60, 2.8, 0.44]] },
    ],
  },
  // 4. Chiều Nắng Nhẹ — peaceful G major nylon guitar & soft flute
  sunny_breeze: {
    stepsPerBar: 8,
    bars: [
      { chord: [43, 50, 55, 59], bass: 43, lead: [[0, 67, 1.8, 0.48], [2, 71, 1.6, 0.5], [4, 74, 2.4, 0.52]] },
      { chord: [40, 47, 52, 59], bass: 40, lead: [[0, 71, 1.8, 0.48], [3, 69, 1.6, 0.46], [5, 67, 2.2, 0.48]] },
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 69, 1.6, 0.48], [2, 71, 1.8, 0.5], [5, 72, 2.4, 0.5]] },
      { chord: [50, 57, 62, 66], bass: 50, lead: [[0, 74, 2.8, 0.52], [4, 69, 2.4, 0.45]] },
      { chord: [43, 50, 55, 59], bass: 43, lead: [[0, 76, 1.8, 0.5], [2, 74, 1.6, 0.48], [4, 71, 2.2, 0.48], [7, 69, 1.2, 0.42]] },
      { chord: [47, 54, 59, 62], bass: 47, lead: [[0, 67, 2.2, 0.48], [3, 69, 1.6, 0.45], [5, 71, 2.2, 0.48]] },
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 72, 2.0, 0.5], [3, 71, 1.8, 0.46], [5, 69, 2.0, 0.46]] },
      { chord: [50, 57, 60, 66], bass: 50, lead: [[0, 67, 3.2, 0.48]] },
    ],
  },
  // 5. Xe Đạp — nostalgic sweet school-day Vietnamese piano progression (C - G/B - Am - Em - F - C - Dm7 - G)
  vn_xe_dap: {
    stepsPerBar: 8,
    bars: [
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 67, 1.6, 0.54], [2, 64, 1.2, 0.5], [3, 67, 1.4, 0.52], [5, 72, 2.4, 0.56]] },
      { chord: [47, 55, 59, 62], bass: 47, lead: [[0, 71, 1.8, 0.54], [2, 67, 1.4, 0.48], [4, 69, 2.0, 0.52], [7, 67, 1.2, 0.44]] },
      { chord: [45, 52, 57, 60], bass: 45, lead: [[0, 64, 2.2, 0.52], [3, 60, 1.4, 0.48], [5, 64, 1.4, 0.5], [6, 67, 1.8, 0.52]] },
      { chord: [40, 47, 55, 59], bass: 40, lead: [[0, 67, 2.6, 0.52], [4, 64, 2.0, 0.48], [6, 62, 1.6, 0.45]] },
      { chord: [41, 48, 53, 57], bass: 41, lead: [[0, 60, 1.8, 0.52], [2, 65, 1.6, 0.54], [4, 69, 2.0, 0.56], [7, 67, 1.2, 0.46]] },
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 67, 1.8, 0.52], [2, 64, 1.8, 0.5], [5, 60, 2.2, 0.48]] },
      { chord: [50, 57, 60, 65], bass: 50, lead: [[0, 62, 1.6, 0.5], [2, 65, 1.6, 0.52], [4, 64, 1.8, 0.5], [6, 62, 1.6, 0.48]] },
      { chord: [43, 50, 55, 59], bass: 43, lead: [[0, 62, 2.8, 0.5], [5, 64, 1.4, 0.46], [7, 67, 1.2, 0.46]] },
    ],
  },
  // 6. Giấc Mơ Trưa — tranquil Vietnamese pentatonic noon dream (bamboo flute + warm piano)
  vn_giac_mo_trua: {
    stepsPerBar: 8,
    bars: [
      { chord: [41, 48, 53, 57], bass: 41, lead: [[0, 69, 2.2, 0.52], [3, 72, 1.8, 0.54], [5, 74, 2.6, 0.55]] },
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 72, 2.0, 0.5], [3, 69, 1.8, 0.48], [5, 67, 2.6, 0.48]] },
      { chord: [50, 57, 62, 65], bass: 50, lead: [[0, 69, 2.4, 0.52], [3, 65, 1.6, 0.48], [5, 62, 2.6, 0.48]] },
      { chord: [45, 52, 57, 60], bass: 45, lead: [[0, 64, 2.6, 0.48], [4, 67, 2.8, 0.46]] },
      { chord: [46, 53, 58, 62], bass: 46, lead: [[0, 69, 2.0, 0.52], [2, 72, 1.8, 0.54], [5, 74, 2.6, 0.56]] },
      { chord: [41, 48, 53, 57], bass: 41, lead: [[0, 77, 2.2, 0.54], [3, 74, 1.8, 0.5], [5, 72, 2.4, 0.5]] },
      { chord: [43, 50, 55, 58], bass: 43, lead: [[0, 69, 2.0, 0.5], [3, 67, 1.8, 0.48], [5, 65, 2.4, 0.48]] },
      { chord: [48, 55, 58, 64], bass: 48, lead: [[0, 67, 3.0, 0.48], [5, 65, 2.4, 0.44]] },
    ],
  },
  // 7. Tháng Tư Là Lời Nói Dối Của Em — tender emotional G major slow piano ballad
  vn_thang_tu: {
    stepsPerBar: 8,
    bars: [
      { chord: [43, 50, 55, 59], bass: 43, lead: [[0, 71, 2.0, 0.54], [2, 69, 1.4, 0.5], [4, 67, 2.0, 0.52], [6, 62, 1.6, 0.46]] },
      { chord: [42, 50, 54, 57], bass: 42, lead: [[0, 69, 2.2, 0.52], [3, 66, 1.6, 0.48], [5, 67, 2.4, 0.5]] },
      { chord: [40, 47, 52, 55], bass: 40, lead: [[0, 67, 1.8, 0.52], [2, 69, 1.6, 0.52], [4, 71, 2.2, 0.55], [7, 74, 1.2, 0.48]] },
      { chord: [47, 54, 59, 62], bass: 47, lead: [[0, 74, 2.8, 0.54], [4, 71, 2.6, 0.48]] },
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 76, 2.0, 0.56], [2, 74, 1.6, 0.52], [4, 72, 2.0, 0.52], [6, 71, 1.6, 0.48]] },
      { chord: [47, 50, 55, 59], bass: 47, lead: [[0, 71, 2.2, 0.52], [3, 69, 1.6, 0.48], [5, 67, 2.4, 0.5]] },
      { chord: [45, 52, 57, 60], bass: 45, lead: [[0, 69, 2.0, 0.52], [3, 67, 1.6, 0.48], [5, 66, 2.2, 0.48]] },
      { chord: [50, 57, 60, 66], bass: 50, lead: [[0, 67, 3.4, 0.5]] },
    ],
  },
  // 8. Nàng Thơ — poetic gentle acoustic guitar & piano ballad (C - Em7 - Am7 - Fmaj7)
  vn_nang_tho: {
    stepsPerBar: 8,
    bars: [
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 64, 1.8, 0.52], [2, 67, 1.6, 0.54], [4, 72, 2.4, 0.56]] },
      { chord: [40, 47, 55, 59], bass: 40, lead: [[0, 71, 2.0, 0.52], [3, 67, 1.6, 0.48], [5, 64, 2.2, 0.5]] },
      { chord: [45, 52, 57, 60], bass: 45, lead: [[0, 69, 1.8, 0.52], [2, 67, 1.6, 0.5], [4, 64, 2.2, 0.5], [7, 60, 1.2, 0.44]] },
      { chord: [41, 48, 53, 64], bass: 41, lead: [[0, 65, 2.4, 0.52], [4, 64, 2.6, 0.48]] },
      { chord: [50, 57, 60, 65], bass: 50, lead: [[0, 62, 1.8, 0.5], [2, 65, 1.6, 0.52], [4, 69, 2.2, 0.54], [7, 67, 1.2, 0.46]] },
      { chord: [43, 50, 55, 59], bass: 43, lead: [[0, 67, 2.2, 0.52], [3, 64, 1.6, 0.48], [5, 62, 2.2, 0.48]] },
      { chord: [41, 48, 53, 57], bass: 41, lead: [[0, 60, 2.0, 0.5], [3, 64, 1.8, 0.5], [5, 67, 2.2, 0.52]] },
      { chord: [48, 55, 60, 64], bass: 48, lead: [[0, 64, 3.2, 0.48]] },
    ],
  },
  // 9. Có Hẹn Với Thanh Xuân — sweet nostalgic Rhodes & piano youth groove
  vn_co_hen_thanh_xuan: {
    stepsPerBar: 8,
    bars: [
      { chord: [53, 57, 60, 64], bass: 41, lead: [[0, 69, 1.4, 0.52], [2, 72, 1.6, 0.54], [4, 71, 1.6, 0.5], [6, 69, 1.8, 0.5]] },
      { chord: [55, 59, 62, 64], bass: 43, lead: [[0, 67, 1.8, 0.52], [3, 64, 1.4, 0.48], [5, 67, 2.2, 0.52]] },
      { chord: [52, 55, 59, 62], bass: 40, lead: [[0, 71, 1.6, 0.52], [2, 69, 1.4, 0.5], [4, 67, 2.0, 0.5], [7, 64, 1.2, 0.45]] },
      { chord: [45, 52, 57, 60], bass: 45, lead: [[0, 64, 2.4, 0.52], [4, 60, 2.2, 0.48]] },
      { chord: [50, 53, 57, 60], bass: 38, lead: [[0, 65, 1.6, 0.52], [2, 67, 1.6, 0.54], [4, 69, 2.0, 0.54], [7, 67, 1.2, 0.46]] },
      { chord: [55, 59, 62, 65], bass: 43, lead: [[0, 67, 1.8, 0.52], [2, 65, 1.6, 0.48], [5, 62, 2.2, 0.48]] },
      { chord: [48, 52, 55, 59], bass: 36, lead: [[0, 64, 1.8, 0.52], [3, 67, 1.8, 0.52], [5, 72, 2.4, 0.55]] },
      { chord: [48, 55, 59, 64], bass: 36, lead: [[0, 71, 2.0, 0.5], [4, 67, 2.8, 0.48]] },
    ],
  },
};

// ==================== ENGINE STATE ====================
let bgmCtx = null;
let bgmMasterGain = null;
let bgmDuckGain = null;
let bgmToneFilter = null;
let bgmReverbSend = null;

let rainSource = null;
let rainGainNode = null;
let rainBuffer = null;

let schedulerTimer = null;
let nextNoteTime = 0;
let stepIndex = 0;
let duckRestoreTimer = null;

let state = {
  enabled: false,
  playing: false,
  pendingAutoStart: false,
  trackId: "fall_rain",
  volume: 0.32,
  rainOverlay: true,
  youtubeUrl: "",
};

let customAudioEl = null;
let customFileUrl = "";
let customFileName = "";
const listeners = new Set();

function notify() {
  const snap = getBgmState();
  listeners.forEach((fn) => {
    try {
      fn(snap);
    } catch {
      // Ignore subscriber errors.
    }
  });
}

export function onBgmStateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getBgmState() {
  return {
    ...state,
    trackMeta: getBgmTrackMeta(state.trackId),
    youtubeVideoId: parseYoutubeVideoId(state.youtubeUrl),
    customFileName,
  };
}

function clamp01(v, fallback = 0.32) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function ensureAudioGraph() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!bgmCtx) {
    bgmCtx = new Ctor();
    bgmMasterGain = bgmCtx.createGain();
    bgmMasterGain.gain.setValueAtTime(state.volume * 0.72, bgmCtx.currentTime);

    bgmDuckGain = bgmCtx.createGain();
    bgmDuckGain.gain.setValueAtTime(1.0, bgmCtx.currentTime);

    // Warm studio felt tone filter (gentle rolloff keeps sound cozy and fatigue-free)
    bgmToneFilter = bgmCtx.createBiquadFilter();
    bgmToneFilter.type = "lowpass";
    bgmToneFilter.frequency.setValueAtTime(3400, bgmCtx.currentTime);
    bgmToneFilter.Q.setValueAtTime(0.55, bgmCtx.currentTime);

    // Stereo warm room echo/reverb network
    const delayL = bgmCtx.createDelay(1.0);
    const delayR = bgmCtx.createDelay(1.0);
    delayL.delayTime.setValueAtTime(0.28, bgmCtx.currentTime);
    delayR.delayTime.setValueAtTime(0.41, bgmCtx.currentTime);

    const fbL = bgmCtx.createGain();
    const fbR = bgmCtx.createGain();
    fbL.gain.setValueAtTime(0.32, bgmCtx.currentTime);
    fbR.gain.setValueAtTime(0.28, bgmCtx.currentTime);

    const damp = bgmCtx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.setValueAtTime(1850, bgmCtx.currentTime);

    const wetGain = bgmCtx.createGain();
    wetGain.gain.setValueAtTime(0.24, bgmCtx.currentTime);

    bgmReverbSend = bgmCtx.createGain();
    bgmReverbSend.gain.setValueAtTime(0.85, bgmCtx.currentTime);

    bgmToneFilter.connect(bgmDuckGain);
    bgmToneFilter.connect(bgmReverbSend);
    bgmReverbSend.connect(damp);
    damp.connect(delayL);
    damp.connect(delayR);
    delayL.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(fbR);
    fbR.connect(delayL);
    delayL.connect(wetGain);
    delayR.connect(wetGain);
    wetGain.connect(bgmDuckGain);

    bgmDuckGain.connect(bgmMasterGain);
    bgmMasterGain.connect(bgmCtx.destination);
  }
  if (bgmCtx.state === "suspended") {
    bgmCtx.resume().catch(() => {});
  }
  return bgmCtx;
}

// ==================== SOFT FALLING RAIN SYNTH ====================
function createPinkRainBuffer(ctx) {
  if (rainBuffer && rainBuffer.sampleRate === ctx.sampleRate) return rainBuffer;
  const durationSec = 6;
  const len = ctx.sampleRate * durationSec;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      let sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
      // Smooth loop crossfade at edges so zero click on 6s wrap
      const fadeSamples = Math.floor(ctx.sampleRate * 0.25);
      if (i < fadeSamples) sample *= i / fadeSamples;
      else if (i > len - fadeSamples) sample *= (len - i) / fadeSamples;
      out[i] = sample;
    }
  }
  rainBuffer = buf;
  return buf;
}

function desiredRainLevel() {
  if (!state.playing || state.trackId === "custom_youtube") return 0;
  const meta = BGM_TRACKS.find((t) => t.id === state.trackId);
  const nativeLevel = meta ? meta.nativeRain || 0 : 0;
  if (state.rainOverlay) {
    return Math.max(nativeLevel, 0.42);
  }
  // If user explicitly turned rain overlay off, keep gentle rain only for pure rain_night
  return state.trackId === "rain_night" ? 0.55 : 0;
}

function syncRainAmbience() {
  const level = desiredRainLevel();
  if (level <= 0.01) {
    if (rainGainNode && bgmCtx) {
      try {
        rainGainNode.gain.setTargetAtTime(0.0001, bgmCtx.currentTime, 0.18);
      } catch {
        // Ignore.
      }
    }
    return;
  }
  const ctx = ensureAudioGraph();
  if (!ctx) return;

  if (!rainSource) {
    const src = ctx.createBufferSource();
    src.buffer = createPinkRainBuffer(ctx);
    src.loop = true;

    const warmWash = ctx.createBiquadFilter();
    warmWash.type = "bandpass";
    warmWash.frequency.setValueAtTime(680, ctx.currentTime);
    warmWash.Q.setValueAtTime(0.55, ctx.currentTime);

    const dropShimmer = ctx.createBiquadFilter();
    dropShimmer.type = "bandpass";
    dropShimmer.frequency.setValueAtTime(2500, ctx.currentTime);
    dropShimmer.Q.setValueAtTime(0.85, ctx.currentTime);

    const washGain = ctx.createGain();
    washGain.gain.setValueAtTime(0.75, ctx.currentTime);
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.28, ctx.currentTime);

    rainGainNode = ctx.createGain();
    rainGainNode.gain.setValueAtTime(0.0001, ctx.currentTime);

    src.connect(warmWash);
    src.connect(dropShimmer);
    warmWash.connect(washGain);
    dropShimmer.connect(shimmerGain);
    washGain.connect(rainGainNode);
    shimmerGain.connect(rainGainNode);
    rainGainNode.connect(bgmDuckGain);
    src.start(ctx.currentTime);
    rainSource = src;
  }

  rainGainNode.gain.setTargetAtTime(level * 0.44, ctx.currentTime, 0.25);
}

function stopRainAmbience() {
  if (rainSource) {
    try {
      rainSource.stop();
      rainSource.disconnect();
    } catch {
      // Ignore.
    }
    rainSource = null;
  }
  if (rainGainNode) {
    try {
      rainGainNode.disconnect();
    } catch {
      // Ignore.
    }
    rainGainNode = null;
  }
}

// ==================== STUDIO INSTRUMENT VOICES ====================
function triggerNote(ctx, instrument, midi, time, durSec, vel = 0.5) {
  const freq = midiToHz(midi);
  const v = Math.max(0.03, Math.min(0.85, vel));
  const out = bgmToneFilter;
  if (!out) return;

  if (instrument === "feltPiano") {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc1.type = "triangle";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.14, time);

    filt.type = "lowpass";
    filt.frequency.setValueAtTime(Math.min(2600, freq * 5.5), time);
    filt.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.65), time + durSec * 0.85);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(v * 0.34, time + 0.018);
    env.gain.exponentialRampToValueAtTime(v * 0.12, time + durSec * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, time + durSec + 0.35);

    osc1.connect(filt);
    osc2.connect(g2);
    g2.connect(filt);
    filt.connect(env);
    env.connect(out);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + durSec + 0.38);
    osc2.stop(time + durSec + 0.38);
    return;
  }

  if (instrument === "rhodes") {
    const osc1 = ctx.createOscillator();
    const tine = ctx.createOscillator();
    const tineGain = ctx.createGain();
    const env = ctx.createGain();

    osc1.type = "sine";
    tine.type = "sine";
    osc1.frequency.setValueAtTime(freq, time);
    tine.frequency.setValueAtTime(freq * 3, time);

    tineGain.gain.setValueAtTime(v * 0.08, time);
    tineGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(v * 0.3, time + 0.014);
    env.gain.exponentialRampToValueAtTime(v * 0.14, time + durSec * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, time + durSec + 0.4);

    osc1.connect(env);
    tine.connect(tineGain);
    tineGain.connect(env);
    env.connect(out);

    osc1.start(time);
    tine.start(time);
    osc1.stop(time + durSec + 0.44);
    tine.stop(time + 0.24);
    return;
  }

  if (instrument === "nylonGuitar") {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc1.type = "triangle";
    osc2.type = "sawtooth";
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.11, time);

    filt.type = "lowpass";
    filt.frequency.setValueAtTime(Math.min(2800, freq * 6.5), time);
    filt.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.4), time + durSec * 0.7);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(v * 0.32, time + 0.009);
    env.gain.exponentialRampToValueAtTime(0.0001, time + durSec + 0.24);

    osc1.connect(filt);
    osc2.connect(g2);
    g2.connect(filt);
    filt.connect(env);
    env.connect(out);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + durSec + 0.28);
    osc2.stop(time + durSec + 0.28);
    return;
  }

  if (instrument === "bambooFlute") {
    const osc = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const env = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, time);
    vib.type = "sine";
    vib.frequency.setValueAtTime(4.8, time);
    vibGain.gain.setValueAtTime(freq * 0.006, time);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(v * 0.24, time + 0.14);
    env.gain.setValueAtTime(v * 0.22, time + Math.max(0.18, durSec * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0001, time + durSec + 0.32);

    osc.connect(env);
    env.connect(out);
    osc.start(time);
    vib.start(time);
    osc.stop(time + durSec + 0.36);
    vib.stop(time + durSec + 0.36);
    return;
  }

  if (instrument === "celesta") {
    const osc = ctx.createOscillator();
    const bell = ctx.createOscillator();
    const bellG = ctx.createGain();
    const env = ctx.createGain();

    osc.type = "sine";
    bell.type = "sine";
    osc.frequency.setValueAtTime(freq, time);
    bell.frequency.setValueAtTime(freq * 2, time);
    bellG.gain.setValueAtTime(0.12, time);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(v * 0.22, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + durSec + 0.65);

    osc.connect(env);
    bell.connect(bellG);
    bellG.connect(env);
    env.connect(out);

    osc.start(time);
    bell.start(time);
    osc.stop(time + durSec + 0.7);
    bell.stop(time + durSec + 0.7);
    return;
  }

  // softPad (warm gentle sustained string/pad)
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, time);
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(v * 0.14, time + 0.45);
  env.gain.exponentialRampToValueAtTime(0.0001, time + durSec + 0.8);
  osc.connect(env);
  env.connect(out);
  osc.start(time);
  osc.stop(time + durSec + 0.85);
}

function scheduleStep(ctx, trackMeta, comp, stepNum, time) {
  const spb = comp.stepsPerBar || 8;
  const barIdx = Math.floor(stepNum / spb) % comp.bars.length;
  const stepInBar = stepNum % spb;
  const bar = comp.bars[barIdx];
  const stepSec = 60 / trackMeta.bpm / 2; // 8th note

  // Left-hand gentle broken-chord accompaniment
  if (stepInBar === 0) {
    // Deep warm bass note
    triggerNote(ctx, "feltPiano", bar.bass, time, stepSec * 6.5, 0.36);
    if (trackMeta.padInstrument === "softPad" && bar.chord.length >= 2) {
      triggerNote(ctx, "softPad", bar.chord[1], time + 0.02, stepSec * 7.2, 0.28);
      if (bar.chord[2]) {
        triggerNote(ctx, "softPad", bar.chord[2], time + 0.05, stepSec * 7.2, 0.22);
      }
    }
  }

  // Gentle arpeggio pulse on alternating 8th notes
  if (stepInBar === 1 || stepInBar === 2 || stepInBar === 4 || stepInBar === 6) {
    const chordIdx = stepInBar === 1 ? 0 : stepInBar === 2 ? 1 : stepInBar === 4 ? 2 : bar.chord.length - 1;
    const note = bar.chord[Math.min(chordIdx, bar.chord.length - 1)];
    const accompInst =
      trackMeta.instrument === "bambooFlute"
        ? "feltPiano"
        : trackMeta.instrument === "celesta"
          ? "feltPiano"
          : trackMeta.instrument;
    if (note && (trackMeta.id !== "rain_night" || stepInBar === 2 || stepInBar === 6)) {
      triggerNote(ctx, accompInst, note, time, stepSec * 3.6, 0.26);
    }
  }

  // Expressive right-hand melody
  for (const ev of bar.lead || []) {
    if (ev[0] === stepInBar) {
      const [, midi, beats, vel] = ev;
      triggerNote(ctx, trackMeta.instrument, midi, time + 0.008, beats * stepSec * 1.15, vel);
    }
  }
}

function startSynthScheduler() {
  stopSynthScheduler();
  const trackMeta = BGM_TRACKS.find((t) => t.id === state.trackId) || BGM_TRACKS[0];
  const comp = COMPOSITIONS[trackMeta.id] || COMPOSITIONS.fall_rain;
  const ctx = ensureAudioGraph();
  if (!ctx) return;

  stepIndex = 0;
  nextNoteTime = ctx.currentTime + 0.06;
  const stepSec = 60 / trackMeta.bpm / 2;

  const lookahead = () => {
    if (!state.playing || !bgmCtx) return;
    while (nextNoteTime < bgmCtx.currentTime + 0.42) {
      scheduleStep(bgmCtx, trackMeta, comp, stepIndex, nextNoteTime);
      nextNoteTime += stepSec;
      stepIndex += 1;
    }
  };

  lookahead();
  schedulerTimer = setInterval(lookahead, 160);
  syncRainAmbience();
}

function stopSynthScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

function stopCustomAudio() {
  if (customAudioEl) {
    try {
      customAudioEl.pause();
    } catch {
      // Ignore.
    }
  }
}

function startCustomFilePlayback() {
  if (!customFileUrl) return false;
  if (!customAudioEl) {
    customAudioEl = new Audio();
    customAudioEl.loop = true;
  }
  if (customAudioEl.src !== customFileUrl) {
    customAudioEl.src = customFileUrl;
  }
  customAudioEl.volume = clamp01(state.volume, 0.32);
  customAudioEl.play().catch(() => {});
  syncRainAmbience();
  return true;
}

// ==================== FLOATING YOUTUBE MINI PLAYER (ONLY WHEN YOUTUBE TRACK ACTIVE) ====================
function syncYoutubeMiniHost() {
  const existing = document.getElementById("bgmYoutubeHost");
  const vid = parseYoutubeVideoId(state.youtubeUrl);
  const shouldShow = state.playing && state.trackId === "custom_youtube" && Boolean(vid);

  if (!shouldShow) {
    if (existing) existing.remove();
    return;
  }

  if (existing && existing.dataset.vid === vid) return;
  if (existing) existing.remove();

  const host = document.createElement("div");
  host.id = "bgmYoutubeHost";
  host.className = "bgm-yt-float";
  host.dataset.vid = vid;
  host.innerHTML = `
    <div class="bgm-yt-head">
      <span>YouTube Nhạc nền</span>
      <button type="button" class="bgm-yt-close" aria-label="Tắt nhạc YouTube">×</button>
    </div>
    <iframe
      width="260"
      height="146"
      src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&loop=1&playlist=${encodeURIComponent(vid)}&rel=0"
      title="Nhạc nền YouTube Torisfl"
      frameborder="0"
      allow="autoplay; encrypted-media; picture-in-picture"
      referrerpolicy="strict-origin-when-cross-origin"
    ></iframe>
  `;
  host.querySelector(".bgm-yt-close")?.addEventListener("click", () => {
    stopBgm();
  });
  document.body.appendChild(host);
}

// ==================== PUBLIC API ====================
let autoStartArmed = false;

function armFirstGestureAutoStart() {
  if (autoStartArmed || typeof window === "undefined") return;
  autoStartArmed = true;
  state.pendingAutoStart = true;
  const trigger = () => {
    autoStartArmed = false;
    state.pendingAutoStart = false;
    window.removeEventListener("pointerdown", trigger);
    window.removeEventListener("keydown", trigger);
    if (state.enabled && !state.playing) {
      startBgm();
    }
  };
  window.addEventListener("pointerdown", trigger, { passive: true });
  window.addEventListener("keydown", trigger, { passive: true });
}

export function initBgmFromSettings(settings = {}) {
  state.trackId = normalizeBgmTrack(settings.bgmTrack);
  state.volume = clamp01(settings.bgmVolume, 0.32);
  state.rainOverlay = settings.bgmRainOverlay !== false;
  state.youtubeUrl = String(settings.bgmYoutubeUrl || "").trim();
  state.enabled = Boolean(settings.bgmEnabled);

  // If saved track was custom_file (blob URL doesn't persist across reloads), default gracefully to fall_rain
  if (state.trackId === "custom_file" && !customFileUrl) {
    state.trackId = "fall_rain";
  }

  if (state.enabled && !state.playing) {
    armFirstGestureAutoStart();
  }
  notify();
}

export function startBgm(trackIdOverride = null) {
  if (trackIdOverride) {
    state.trackId = normalizeBgmTrack(trackIdOverride);
  }
  state.enabled = true;
  state.playing = true;
  state.pendingAutoStart = false;

  stopSynthScheduler();
  stopCustomAudio();

  if (state.trackId === "custom_youtube") {
    stopRainAmbience();
    syncYoutubeMiniHost();
  } else if (state.trackId === "custom_file") {
    syncYoutubeMiniHost();
    if (!startCustomFilePlayback()) {
      state.trackId = "fall_rain";
      startSynthScheduler();
    }
  } else {
    syncYoutubeMiniHost();
    startSynthScheduler();
  }
  notify();
  return true;
}

export function stopBgm() {
  state.enabled = false;
  state.playing = false;
  state.pendingAutoStart = false;
  stopSynthScheduler();
  stopCustomAudio();
  stopRainAmbience();
  syncYoutubeMiniHost();
  notify();
  return false;
}

export function toggleBgm() {
  return state.playing ? stopBgm() : startBgm();
}

export function selectBgmTrack(trackId, autoPlay = true) {
  state.trackId = normalizeBgmTrack(trackId);
  if (autoPlay || state.playing) {
    startBgm(state.trackId);
  } else {
    syncYoutubeMiniHost();
    notify();
  }
  return state.trackId;
}

export function setBgmVolume(volume) {
  state.volume = clamp01(volume, 0.32);
  if (bgmMasterGain && bgmCtx) {
    try {
      bgmMasterGain.gain.setTargetAtTime(state.volume * 0.72, bgmCtx.currentTime, 0.06);
    } catch {
      // Ignore.
    }
  }
  if (customAudioEl) {
    try {
      customAudioEl.volume = state.volume;
    } catch {
      // Ignore.
    }
  }
  notify();
  return state.volume;
}

export function setBgmRainOverlay(enabled) {
  state.rainOverlay = Boolean(enabled);
  if (state.playing) {
    syncRainAmbience();
  }
  notify();
  return state.rainOverlay;
}

export function setBgmYoutubeUrl(url) {
  state.youtubeUrl = String(url || "").trim();
  if (state.playing && state.trackId === "custom_youtube") {
    syncYoutubeMiniHost();
  }
  notify();
  return parseYoutubeVideoId(state.youtubeUrl);
}

export function setCustomBgmFile(file) {
  if (!file) return false;
  if (customFileUrl) {
    try {
      URL.revokeObjectURL(customFileUrl);
    } catch {
      // Ignore.
    }
  }
  customFileUrl = URL.createObjectURL(file);
  customFileName = file.name || "File nhạc cá nhân";
  startBgm("custom_file");
  return true;
}

/**
 * Smoothly ducks BGM down to ~26% while Oxford English pronunciation plays,
 * then gently swells back up so vocabulary pronunciation is always crystal-clear!
 */
export function duckBgm(durationMs = 1500) {
  if (!state.playing) return;
  if (duckRestoreTimer) {
    clearTimeout(duckRestoreTimer);
    duckRestoreTimer = null;
  }
  if (bgmDuckGain && bgmCtx) {
    try {
      bgmDuckGain.gain.setTargetAtTime(0.26, bgmCtx.currentTime, 0.05);
    } catch {
      // Ignore.
    }
  }
  if (customAudioEl) {
    try {
      customAudioEl.volume = state.volume * 0.26;
    } catch {
      // Ignore.
    }
  }
  duckRestoreTimer = setTimeout(() => {
    duckRestoreTimer = null;
    if (bgmDuckGain && bgmCtx) {
      try {
        bgmDuckGain.gain.setTargetAtTime(1.0, bgmCtx.currentTime, 0.25);
      } catch {
        // Ignore.
      }
    }
    if (customAudioEl) {
      try {
        customAudioEl.volume = state.volume;
      } catch {
        // Ignore.
      }
    }
  }, Math.max(400, Number(durationMs) || 1500));
}
