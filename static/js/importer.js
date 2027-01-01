/**
 * Vocabulary file parser & batched Oxford audio + image enrichment client.
 */

export const SAMPLE_CSV_CONTENT = [
  "word,meaning,pos,example",
  "tranquil,yên bình tĩnh lặng,adj,The lake looked tranquil at sunrise.",
  "lantern,đèn lồng,n,A paper lantern hung beside the doorway.",
  "tenacious,bền bỉ kiên quyết,adj,She is tenacious when solving hard problems.",
  "vivid,sống động rõ nét,adj,He gave a vivid description of the festival.",
].join("\n");

function parseDelimitedLine(line, delim) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function parseRawTextToRows(text) {
  const cleaned = String(text || "").replace(/^\uFEFF/, "");
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];

  const first = lines[0];
  let delim = null;
  if (first.includes("\t")) delim = "\t";
  else if (first.includes(";") && !first.includes(",")) delim = ";";
  else if (first.includes(",")) delim = ",";

  if (delim) {
    return lines.map((line) => parseDelimitedLine(line, delim)).filter((r) => r.some(Boolean));
  }

  return lines.map((line) => {
    for (const sep of [" - ", " – ", " : ", ": ", " | "]) {
      const idx = line.indexOf(sep);
      if (idx > 0) {
        return line.split(sep).map((p) => p.trim());
      }
    }
    return [line];
  });
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function parseImportFile(file) {
  const name = file.name || "";
  const lower = name.toLowerCase();

  if (lower.endsWith(".xlsx")) {
    const buffer = await file.arrayBuffer();
    const contentBase64 = arrayBufferToBase64(buffer);
    const resp = await fetch("/api/parse-file", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: name, contentBase64 }),
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      throw new Error(
        data.error || "Không đọc được file Excel. Hãy lưu dưới dạng .CSV hoặc dán trực tiếp."
      );
    }
    return data.rows || [];
  }

  const text = await file.text();
  if (lower.endsWith(".json")) {
    const parsed = JSON.parse(text);
    const items = Array.isArray(parsed) ? parsed : parsed.cards || parsed.words || [];
    return items.map((item) => {
      if (Array.isArray(item)) return item.map((c) => String(c || "").trim());
      return [
        String(item.word || item.term || item.en || "").trim(),
        String(item.meaning || item.definition || item.vi || "").trim(),
        String(item.pos || "").trim(),
        String(item.example || "").trim(),
      ];
    });
  }

  return parseRawTextToRows(text);
}

export function guessColumnMapping(rows) {
  if (!rows.length) {
    return { hasHeader: false, wordCol: 0, meaningCol: 1, posCol: -1, exampleCol: -1 };
  }
  const first = rows[0].map((c) => String(c || "").toLowerCase().trim());
  const headerKeywords = [
    "word", "term", "english", "vocab", "từ", "từ vựng",
    "meaning", "definition", "vietnamese", "nghĩa", "pos", "example", "ví dụ",
  ];
  const hasHeader = first.some((cell) => headerKeywords.some((kw) => cell === kw || cell.includes(kw)));
  let wordCol = 0;
  let meaningCol = first.length > 1 ? 1 : 0;
  let posCol = -1;
  let exampleCol = -1;

  if (hasHeader) {
    first.forEach((cell, idx) => {
      if (/^(word|term|english|vocab|từ)/.test(cell)) wordCol = idx;
      else if (/^(meaning|definition|vietnamese|nghĩa)/.test(cell)) meaningCol = idx;
      else if (/^(pos|type|part|từ loại)/.test(cell)) posCol = idx;
      else if (/^(example|sentence|ví dụ)/.test(cell)) exampleCol = idx;
    });
  } else if (first.length >= 3) {
    // Check common format: word, pos, meaning
    const secondSample = rows.slice(0, 5).map((r) => (r[1] || "").toLowerCase().trim());
    const looksLikePos = secondSample.some((v) =>
      ["n", "v", "adj", "adv", "prep", "noun", "verb", "adjective"].includes(v)
    );
    if (looksLikePos) {
      posCol = 1;
      meaningCol = 2;
      exampleCol = first.length >= 4 ? 3 : -1;
    } else {
      exampleCol = 2;
    }
  }

  return { hasHeader, wordCol, meaningCol, posCol, exampleCol };
}

const NON_NOUN_POS = new Set([
  "v", "verb", "adj", "adjective", "adv", "adverb", "prep", "preposition",
  "conj", "conjunction", "pron", "pronoun", "interj", "interjection", "det", "determiner", "aux",
]);
const WIKI_NOISE_RE = /\b(film|movie|song|album|single|band|singer|rapper|actor|actress|politician|footballer|player|cricketer|novel|book|television|tv series|video game|episode|manga|anime|municipality|commune|county|district|village|township|surname|given name|company|corporation|brand|record label|magazine|newspaper|podcast|software|cryptocurrency)\b/i;
const IMG_NOISE_URL_RE = /(\.svg(\?|$)|\.tif|\.pdf|flag_of_|coat_of_arms|locator_map|blank_map|signature|logo|emblem|icon_)/i;

async function fallbackBrowserImageSearch(query, pos = "", limit = 6) {
  const results = [];
  const seen = new Set();
  const add = (url, title, source) => {
    if (!url || !url.startsWith("https://") || seen.has(url) || IMG_NOISE_URL_RE.test(url)) return;
    seen.add(url);
    results.push({ url, title: String(title || query).slice(0, 120), source });
  };

  try {
    const ov = await fetch(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&category=photograph,illustration&mature=false&page_size=10`
    );
    if (ov.ok) {
      const d = await ov.json();
      for (const x of d.results || []) {
        const cand = x.url || "";
        if (cand) add(cand, x.title || query, "Openverse");
        if (results.length >= limit) break;
      }
    }
  } catch {
    // Ignore.
  }

  if (results.length < limit) {
    try {
      const wm = await fetch(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query + " filetype:bitmap")}&gsrlimit=8&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=640&origin=*&format=json`
      );
      if (wm.ok) {
        const d = await wm.json();
        const pages = Object.values(d?.query?.pages || {});
        for (const page of pages) {
          const info = (page.imageinfo || [])[0];
          if (!info) continue;
          const mime = String(info.mime || "").toLowerCase();
          if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) continue;
          const title = String(page.title || "").replace(/^File:/i, "");
          if (IMG_NOISE_URL_RE.test(title)) continue;
          add(info.thumburl || info.url || "", title, "Wikimedia");
          if (results.length >= limit) break;
        }
      }
    } catch {
      // Ignore.
    }
  }

  return results.slice(0, limit);
}

export async function searchWordImages(
  word,
  pos = "",
  customQuery = "",
  limit = 8,
  meaning = "",
  definitionEn = ""
) {
  const q = String(customQuery || "").trim();
  const w = String(word || "").trim();
  const m = String(meaning || "").trim();
  const query = q || w || m;
  if (!query) return [];
  try {
    const params = new URLSearchParams({
      word: w,
      meaning: m,
      pos: String(pos || "").trim(),
      definitionEn: String(definitionEn || "").slice(0, 220),
      q,
      limit: String(limit),
    });
    const resp = await fetch(`/api/search-images?${params.toString()}`);
    if (resp.ok) {
      const data = await resp.json();
      if (data.ok && Array.isArray(data.images)) {
        return data.images;
      }
    }
  } catch {
    // Fall back to direct browser image APIs when backend is unavailable.
  }
  return fallbackBrowserImageSearch(query, pos, limit);
}

async function fallbackBrowserEnrich(word) {
  const result = {
    ipa: "",
    pos: "",
    audioUk: "",
    audioUs: "",
    audioSource: "",
    imageUrl: "",
    definitionEn: "",
    examples: [],
    synonyms: [],
  };
  const wordLow = String(word || "").trim().toLowerCase();
  try {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
    if (r.ok) {
      const data = await r.json();
      if (Array.isArray(data) && data.length) {
        const defs = [];
        const seenPos = new Set();
        const seenEx = new Set();
        const seenSyn = new Set();
        const addSyn = (cand) => {
          const s = String(cand || "").trim();
          const low = s.toLowerCase();
          if (!s || low === wordLow || seenSyn.has(low) || result.synonyms.length >= 6) return;
          seenSyn.add(low);
          result.synonyms.push(s);
        };
        for (const entry of data) {
          for (const ph of entry.phonetics || []) {
            if (!result.ipa && ph.text) result.ipa = ph.text;
            if (ph.audio && ph.audio.startsWith("http")) {
              const low = ph.audio.toLowerCase();
              if ((low.includes("-uk") || low.includes("_gb")) && !result.audioUk) result.audioUk = ph.audio;
              else if ((low.includes("-us") || low.includes("_us")) && !result.audioUs) result.audioUs = ph.audio;
              else if (!result.audioUs) result.audioUs = ph.audio;
            }
          }
          for (const meaning of entry.meanings || []) {
            const pos = String(meaning.partOfSpeech || "").trim();
            if (!result.pos && pos) result.pos = pos;
            for (const s of meaning.synonyms || []) addSyn(s);
            for (const defn of meaning.definitions || []) {
              const dText = String(defn.definition || "").trim();
              if (dText && defs.length < 3 && !seenPos.has(pos.toLowerCase())) {
                seenPos.add(pos.toLowerCase());
                defs.push(pos ? `(${pos}) ${dText}` : dText);
              }
              const ex = String(defn.example || "").trim();
              if (ex && !seenEx.has(ex.toLowerCase()) && result.examples.length < 4) {
                seenEx.add(ex.toLowerCase());
                result.examples.push(ex);
              }
              for (const s of defn.synonyms || []) addSyn(s);
            }
          }
        }
        result.definitionEn = defs.join("\n");
        if (result.audioUk || result.audioUs) result.audioSource = "DictionaryAPI";
      }
    }
  } catch {
    // Ignore fallback error.
  }

  const posClean = String(result.pos || "").trim().toLowerCase().replace(/\.$/, "");
  if (!NON_NOUN_POS.has(posClean)) {
    try {
      const w = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(word)}`);
      if (w.ok) {
        const d = await w.json();
        const thumb = d?.thumbnail?.source || "";
        const desc = `${d?.description || ""} ${String(d?.extract || "").slice(0, 220)}`;
        if (
          d?.type !== "disambiguation" &&
          thumb.startsWith("https://") &&
          !IMG_NOISE_URL_RE.test(thumb) &&
          !WIKI_NOISE_RE.test(desc)
        ) {
          result.imageUrl = thumb;
        }
      }
    } catch {
      // Ignore.
    }
  }

  if (!result.imageUrl) {
    try {
      const ov = await fetch(
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(word)}&category=photograph,illustration&mature=false&page_size=6`
      );
      if (ov.ok) {
        const d = await ov.json();
        const hit = (d.results || []).find(
          (x) => (x.url || "").startsWith("https://") && !IMG_NOISE_URL_RE.test(x.url)
        );
        if (hit) result.imageUrl = hit.url;
      }
    } catch {
      // Ignore.
    }
  }

  result.imageVersion = 3;
  return result;
}

export async function enrichWordsBatched(wordsOrItems, onProgress) {
  const seen = new Set();
  const uniqueItems = [];
  for (const entry of wordsOrItems || []) {
    const obj =
      typeof entry === "string"
        ? { word: entry.trim(), meaning: "", pos: "" }
        : {
            word: String(entry?.word || "").trim(),
            meaning: String(entry?.meaning || "").trim(),
            pos: String(entry?.pos || "").trim(),
          };
    if (!obj.word) continue;
    const dedupeKey = `${obj.word.toLowerCase()}||${obj.meaning.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    uniqueItems.push(obj);
  }
  const map = {};
  const batchSize = 8;
  let done = 0;

  for (let i = 0; i < uniqueItems.length; i += batchSize) {
    const batch = uniqueItems.slice(i, i + batchSize);
    let backendOk = false;
    try {
      const resp = await fetch("/api/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: batch,
          words: batch.map((x) => x.word),
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.ok && data.results) {
          Object.assign(map, data.results);
          for (const item of batch) {
            const found = data.results[item.word] || data.results[item.word.toLowerCase()];
            if (found) {
              map[item.word.toLowerCase()] = found;
              if (item.meaning) {
                map[`${item.word.toLowerCase()}||${item.meaning.toLowerCase()}`] = found;
              }
            }
          }
          backendOk = true;
        }
      }
    } catch {
      // Fall back to direct browser lookup when running statically.
    }
    if (!backendOk) {
      const entries = await Promise.all(
        batch.map(async (item) => [item, await fallbackBrowserEnrich(item.word)])
      );
      for (const [item, res] of entries) {
        map[item.word] = res;
        map[item.word.toLowerCase()] = res;
        if (item.meaning) {
          map[`${item.word.toLowerCase()}||${item.meaning.toLowerCase()}`] = res;
        }
      }
    }
    done += batch.length;
    if (onProgress) onProgress(done, uniqueItems.length);
  }
  return map;
}
