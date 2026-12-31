"""LexiVault backend: zero-dependency Python 3.12 server.

Serves static ES modules with proper MIME types on Windows, provides
SQLite-backed cross-device sync, .xlsx/.csv parsing, Oxford audio & image
enrichment with caching, and a strict SSRF-protected audio proxy.
"""

from __future__ import annotations

import argparse
import base64
import concurrent.futures
import contextlib
import csv
import hashlib
import hmac
import http.server
import io
import json
import os
import re
import secrets
import socket
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent
STATIC_DIR = ROOT_DIR / "static"
DATA_DIR = ROOT_DIR / "data"
DB_PATH = Path(os.environ.get("LEXIVAULT_DB_PATH", str(DATA_DIR / "lexivault.sqlite3")))

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
}

AUDIO_PROXY_ALLOWED_SUFFIXES = (
    "oxfordlearnersdictionaries.com",
    "cambridge.org",
    "dictionaryapi.dev",
    "wikimedia.org",
)

USERNAME_RE = re.compile(r"^[a-z0-9_-]{3,40}$")
GOOGLE_CLIENT_ID_RE = re.compile(
    r"^[a-z0-9][a-z0-9._-]{3,160}\.apps\.googleusercontent\.com$", re.IGNORECASE
)
COL_LETTERS_RE = re.compile(r"^([A-Z]+)")
OXFORD_UK_RE = re.compile(
    r"https://www\.oxfordlearnersdictionaries\.com/media/english/uk_pron/[^\"'\s]+\.mp3"
)
OXFORD_US_RE = re.compile(
    r"https://www\.oxfordlearnersdictionaries\.com/media/english/us_pron/[^\"'\s]+\.mp3"
)
OXFORD_IPA_RE = re.compile(r'<span class="phon">([^<]+)</span>')
OXFORD_POS_RE = re.compile(r'<span class="pos"[^>]*>([^<]+)</span>')

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)


def now_ms() -> int:
    return int(time.time() * 1000)


FSRS7_DEFAULT_WEIGHTS = [
    0.1104, 2.2395, 3.9221, 11.7841,
    6.1686, 0.6457, 3.6807,
    1.9795, 0.0, 1.3826, 0.7024, 0.5999, 0.8146, 0.6398, 1.0,
    1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869,
    0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0.0, 0.5667, 0.3734, 0.5333, 0.3048,
]

VALID_PIXEL_THEMES = {"tid", "sky8bit", "cream", "sakura8bit", "cosmos", "arcade"}
VALID_HERO_CAT_MODES = {"random", "yarn", "butterfly", "nap", "scholar", "fishbox"}


def normalize_hero_cat_mode(mode: Any) -> str:
    m = str(mode or "").strip()
    return m if m in VALID_HERO_CAT_MODES else "random"


def normalize_theme_id(theme_id: Any) -> str:
    t = str(theme_id or "").strip()
    if t in VALID_PIXEL_THEMES:
        return t
    if t in ("midnight", "obsidian"):
        return "cosmos"
    if t == "sakura":
        return "sakura8bit"
    if t == "oxford":
        return "cream"
    return "tid"


def empty_snapshot() -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "decks": [],
        "cards": [],
        "reviewLogs": [],
        "settings": {
            "theme": "tid",
            "heroCatMode": "random",
            "enablePixelCursor": True,
            "enablePixelBursts": True,
            "audioAccent": "us",
            "audioVolume": 0.9,
            "autoPlayAudio": True,
            "desiredRetention": 0.9,
            "dailyNewLimit": 30,
            "fsrsVersion": 7,
            "fsrsWeights": list(FSRS7_DEFAULT_WEIGHTS),
            "fsrsOptimizedAt": 0,
            "fsrsMetrics": None,
            "enableFuzz": True,
            "learningSteps": [1, 10],
            "relearningSteps": [10],
            "maxInterval": 36500,
            "keybindings": {},
            "srsReviewFormats": ["flashcard", "typing", "dictation", "quiz"],
            "highScores": {"rain": 0, "catcher": 0, "match": 0, "scramble": 0},
            "updatedAt": 0,
        },
    }


def _safe_num(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def merge_snapshots(a: dict[str, Any] | None, b: dict[str, Any] | None) -> dict[str, Any]:
    """Deterministic CRDT-style merge shared identically with static/js/storage.js."""
    snap_a = a if isinstance(a, dict) else empty_snapshot()
    snap_b = b if isinstance(b, dict) else empty_snapshot()

    # 1. Decks: LWW by updatedAt, preserving tombstones
    decks_map: dict[str, dict[str, Any]] = {}
    for src in (snap_a.get("decks") or [], snap_b.get("decks") or []):
        for deck in src:
            if not isinstance(deck, dict) or not deck.get("id"):
                continue
            did = str(deck["id"])
            existing = decks_map.get(did)
            if existing is None or _safe_num(deck.get("updatedAt")) >= _safe_num(
                existing.get("updatedAt")
            ):
                decks_map[did] = dict(deck)

    # 2. Cards: LWW by updatedAt, keeping enrichment fields and max(flashcardSeenCount)
    cards_map: dict[str, dict[str, Any]] = {}
    enrich_fields = (
        "audioUk",
        "audioUs",
        "ipa",
        "imageUrl",
        "audioSource",
        "pos",
        "example",
        "definitionEn",
        "synonyms",
        "examples",
    )
    for src in (snap_a.get("cards") or [], snap_b.get("cards") or []):
        for card in src:
            if not isinstance(card, dict) or not card.get("id"):
                continue
            cid = str(card["id"])
            existing = cards_map.get(cid)
            if existing is None:
                cards_map[cid] = dict(card)
                continue
            if _safe_num(card.get("updatedAt")) >= _safe_num(existing.get("updatedAt")):
                winner, loser = dict(card), existing
            else:
                winner, loser = dict(existing), card
            for field in enrich_fields:
                if not winner.get(field) and loser.get(field):
                    winner[field] = loser[field]
            if winner.get("deletedAt") is None:
                winner["flashcardSeenCount"] = max(
                    _safe_num(winner.get("flashcardSeenCount")),
                    _safe_num(loser.get("flashcardSeenCount")),
                )
            cards_map[cid] = winner

    # 3. Review logs: set union by id, sorted by reviewedAt, capped at 20,000 most recent
    logs_map: dict[str, dict[str, Any]] = {}
    for src in (snap_a.get("reviewLogs") or [], snap_b.get("reviewLogs") or []):
        for log in src:
            if not isinstance(log, dict) or not log.get("id"):
                continue
            logs_map[str(log["id"])] = log
    merged_logs = sorted(
        logs_map.values(), key=lambda x: _safe_num(x.get("reviewedAt"))
    )
    if len(merged_logs) > 20_000:
        merged_logs = merged_logs[-20_000:]

    # 4. Settings: LWW by updatedAt, merging highScores by max per game
    set_a = snap_a.get("settings") if isinstance(snap_a.get("settings"), dict) else {}
    set_b = snap_b.get("settings") if isinstance(snap_b.get("settings"), dict) else {}
    if _safe_num(set_b.get("updatedAt")) >= _safe_num(set_a.get("updatedAt")):
        winner_set, loser_set = dict(set_b), set_a
    else:
        winner_set, loser_set = dict(set_a), set_b
    hs_a = set_a.get("highScores") if isinstance(set_a.get("highScores"), dict) else {}
    hs_b = set_b.get("highScores") if isinstance(set_b.get("highScores"), dict) else {}
    merged_hs = {}
    for key in set(hs_a.keys()) | set(hs_b.keys()) | {"rain", "catcher", "match", "scramble"}:
        merged_hs[key] = max(_safe_num(hs_a.get(key)), _safe_num(hs_b.get(key)))
    merged_settings = {**empty_snapshot()["settings"], **loser_set, **winner_set}
    merged_settings["highScores"] = merged_hs
    raw_vol = merged_settings.get("audioVolume", 0.9)
    try:
        vol_num = float(raw_vol)
    except (TypeError, ValueError):
        vol_num = 0.9
    merged_settings["audioVolume"] = max(0.0, min(1.0, vol_num))
    merged_settings["autoPlayAudio"] = merged_settings.get("autoPlayAudio") is not False
    merged_settings["theme"] = normalize_theme_id(merged_settings.get("theme"))
    merged_settings["heroCatMode"] = normalize_hero_cat_mode(merged_settings.get("heroCatMode"))
    merged_settings["enablePixelCursor"] = merged_settings.get("enablePixelCursor") is not False
    merged_settings["enablePixelBursts"] = merged_settings.get("enablePixelBursts") is not False
    merged_settings["fsrsVersion"] = 7
    raw_weights = merged_settings.get("fsrsWeights")
    if not isinstance(raw_weights, list) or len(raw_weights) != 34:
        merged_settings["fsrsWeights"] = list(FSRS7_DEFAULT_WEIGHTS)
    else:
        clean_w: list[float] = []
        for idx, val in enumerate(raw_weights):
            try:
                num = float(val)
                clean_w.append(num if (num == num) else FSRS7_DEFAULT_WEIGHTS[idx])
            except (TypeError, ValueError):
                clean_w.append(FSRS7_DEFAULT_WEIGHTS[idx])
        merged_settings["fsrsWeights"] = clean_w
    allowed_fmts = ("flashcard", "typing", "dictation", "quiz")
    raw_fmts = merged_settings.get("srsReviewFormats")
    if isinstance(raw_fmts, list):
        clean_fmts = []
        for fmt in raw_fmts:
            if fmt in allowed_fmts and fmt not in clean_fmts:
                clean_fmts.append(fmt)
        merged_settings["srsReviewFormats"] = clean_fmts if clean_fmts else list(allowed_fmts)
    else:
        merged_settings["srsReviewFormats"] = list(allowed_fmts)
    for obsolete_key in ("shaderGradient", "liquidLogo", "glassParams", "enableShader3d"):
        merged_settings.pop(obsolete_key, None)

    return {
        "schemaVersion": 1,
        "decks": sorted(decks_map.values(), key=lambda x: _safe_num(x.get("createdAt"))),
        "cards": sorted(cards_map.values(), key=lambda x: _safe_num(x.get("createdAt"))),
        "reviewLogs": merged_logs,
        "settings": merged_settings,
    }


def _col_index_from_ref(cell_ref: str) -> int:
    match = COL_LETTERS_RE.match(cell_ref or "")
    if not match:
        return -1
    idx = 0
    for ch in match.group(1):
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def parse_xlsx_bytes(raw: bytes) -> list[list[str]]:
    """Parse the first worksheet of an .xlsx file using Python stdlib only."""
    ns_main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sst_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst_root.findall(f"{{{ns_main}}}si"):
                parts = [t.text or "" for t in si.iter(f"{{{ns_main}}}t")]
                shared_strings.append("".join(parts))

        sheet_name = "xl/worksheets/sheet1.xml"
        if sheet_name not in zf.namelist():
            candidates = sorted(
                n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
            )
            if not candidates:
                raise ValueError("File Excel không có trang tính nào.")
            sheet_name = candidates[0]

        sheet_root = ET.fromstring(zf.read(sheet_name))
        rows: list[list[str]] = []
        for row_el in sheet_root.iter(f"{{{ns_main}}}row"):
            row_cells: dict[int, str] = {}
            next_col = 0
            max_col = -1
            for cell in row_el.findall(f"{{{ns_main}}}c"):
                ref = cell.attrib.get("r", "")
                col_idx = _col_index_from_ref(ref)
                if col_idx < 0:
                    col_idx = next_col
                next_col = col_idx + 1
                ctype = cell.attrib.get("t", "")
                val = ""
                if ctype == "s":
                    v_el = cell.find(f"{{{ns_main}}}v")
                    if v_el is not None and v_el.text is not None:
                        s_idx = int(v_el.text)
                        if 0 <= s_idx < len(shared_strings):
                            val = shared_strings[s_idx]
                elif ctype == "inlineStr":
                    is_el = cell.find(f"{{{ns_main}}}is")
                    if is_el is not None:
                        val = "".join(t.text or "" for t in is_el.iter(f"{{{ns_main}}}t"))
                else:
                    v_el = cell.find(f"{{{ns_main}}}v")
                    if v_el is not None and v_el.text is not None:
                        val = v_el.text
                row_cells[col_idx] = val.strip()
                if col_idx > max_col:
                    max_col = col_idx
            if max_col >= 0:
                row_list = [row_cells.get(i, "") for i in range(max_col + 1)]
                if any(cell for cell in row_list):
                    rows.append(row_list)
        return rows


def parse_uploaded_file(filename: str, content_bytes: bytes) -> list[list[str]]:
    ext = Path(filename or "").suffix.lower()
    if ext == ".xlsx":
        return parse_xlsx_bytes(content_bytes)
    text = content_bytes.decode("utf-8-sig", errors="replace")
    if ext == ".json":
        parsed = json.loads(text)
        items = parsed if isinstance(parsed, list) else parsed.get("cards", parsed.get("words", []))
        rows: list[list[str]] = []
        for item in items:
            if isinstance(item, dict):
                rows.append(
                    [
                        str(item.get("word") or item.get("term") or item.get("en") or "").strip(),
                        str(item.get("meaning") or item.get("definition") or item.get("vi") or "").strip(),
                        str(item.get("pos") or "").strip(),
                        str(item.get("example") or "").strip(),
                    ]
                )
            elif isinstance(item, list):
                rows.append([str(c).strip() for c in item])
        return rows

    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return []
    sample = lines[0]
    if ext == ".tsv" or "\t" in sample:
        delim = "\t"
    elif ";" in sample and "," not in sample:
        delim = ";"
    elif "," in sample:
        delim = ","
    else:
        rows = []
        for ln in lines:
            for sep in (" - ", " – ", " : ", ": ", " | "):
                if sep in ln:
                    parts = [p.strip() for p in ln.split(sep)]
                    rows.append(parts)
                    break
            else:
                rows.append([ln.strip()])
        return rows
    reader = csv.reader(io.StringIO(text), delimiter=delim)
    return [[c.strip() for c in row] for row in reader if any(c.strip() for c in row)]


def is_allowed_audio_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
    except Exception:
        return False
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    return any(host == suffix or host.endswith("." + suffix) for suffix in AUDIO_PROXY_ALLOWED_SUFFIXES)


def _fetch_text(url: str, timeout: float = 5.0, headers: dict[str, str] | None = None) -> str:
    req_headers = {"User-Agent": BROWSER_UA, "Accept-Language": "en-US,en;q=0.9"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def parse_dictionaryapi_entries(data: Any, word: str = "") -> dict[str, Any]:
    parsed: dict[str, Any] = {
        "ipa": "",
        "pos": "",
        "audioUk": "",
        "audioUs": "",
        "definitionEn": "",
        "examples": [],
        "synonyms": [],
    }
    if not isinstance(data, list) or not data:
        return parsed

    word_low = (word or "").strip().lower()
    defs: list[str] = []
    seen_pos_for_def: set[str] = set()
    examples: list[str] = []
    seen_examples: set[str] = set()
    synonyms: list[str] = []
    seen_syns: set[str] = set()

    def add_syn(cand: Any) -> None:
        s = str(cand or "").strip()
        if not s:
            return
        low = s.lower()
        if low == word_low or low in seen_syns or len(synonyms) >= 6:
            return
        seen_syns.add(low)
        synonyms.append(s)

    for entry in data:
        if not isinstance(entry, dict):
            continue
        for ph in entry.get("phonetics") or []:
            if not isinstance(ph, dict):
                continue
            text = str(ph.get("text") or "").strip()
            audio = str(ph.get("audio") or "").strip()
            if text and not parsed["ipa"]:
                parsed["ipa"] = text
            if audio.startswith("http"):
                low = audio.lower()
                if "-uk" in low or "_gb" in low:
                    if not parsed["audioUk"]:
                        parsed["audioUk"] = audio
                elif "-us" in low or "_us" in low:
                    if not parsed["audioUs"]:
                        parsed["audioUs"] = audio
                elif not parsed["audioUs"]:
                    parsed["audioUs"] = audio

        for meaning in entry.get("meanings") or []:
            if not isinstance(meaning, dict):
                continue
            pos = str(meaning.get("partOfSpeech") or "").strip()
            if pos and not parsed["pos"]:
                parsed["pos"] = pos
            for s in meaning.get("synonyms") or []:
                add_syn(s)
            for defn in meaning.get("definitions") or []:
                if not isinstance(defn, dict):
                    continue
                d_text = str(defn.get("definition") or "").strip()
                if d_text and len(defs) < 3 and pos.lower() not in seen_pos_for_def:
                    seen_pos_for_def.add(pos.lower())
                    defs.append(f"({pos}) {d_text}" if pos else d_text)
                ex = str(defn.get("example") or "").strip()
                if ex and ex.lower() not in seen_examples and len(examples) < 4:
                    seen_examples.add(ex.lower())
                    examples.append(ex)
                for s in defn.get("synonyms") or []:
                    add_syn(s)

    parsed["definitionEn"] = "\n".join(defs)
    parsed["examples"] = examples
    parsed["synonyms"] = synonyms
    return parsed


WIKIPEDIA_NOISE_RE = re.compile(
    r"\b(film|movie|song|album|single|band|singer|rapper|actor|actress|politician|"
    r"footballer|player|cricketer|novel|book|television|tv series|video game|episode|"
    r"manga|anime|municipality|commune|county|district|village|township|surname|"
    r"given name|company|corporation|brand|record label|magazine|newspaper|podcast|"
    r"software|cryptocurrency)\b",
    re.IGNORECASE,
)
IMAGE_NOISE_URL_RE = re.compile(
    r"(\.svg(\?|$)|\.tif|\.pdf|flag_of_|coat_of_arms|locator_map|blank_map|signature|logo|emblem|icon_)",
    re.IGNORECASE,
)
OPENVERSE_NOISE_TITLE_RE = re.compile(
    r"\b(logo|screenshot|diagram|map|flag|document|poster|flyer|receipt|scan|chart|table|text|page)\b",
    re.IGNORECASE,
)
NON_NOUN_POS_SET = {
    "v",
    "verb",
    "adj",
    "adjective",
    "adv",
    "adverb",
    "prep",
    "preposition",
    "conj",
    "conjunction",
    "pron",
    "pronoun",
    "interj",
    "interjection",
    "det",
    "determiner",
    "aux",
}


def is_relevant_wikipedia_summary(
    summary: dict[str, Any] | None, word: str, pos: str = ""
) -> bool:
    if not isinstance(summary, dict) or summary.get("type") == "disambiguation":
        return False
    pos_clean = str(pos or "").strip().lower().rstrip(".")
    if pos_clean in NON_NOUN_POS_SET:
        return False
    thumb = (summary.get("thumbnail") or {}).get("source")
    if not isinstance(thumb, str) or not thumb.startswith("https://"):
        return False
    if IMAGE_NOISE_URL_RE.search(thumb):
        return False
    desc_text = f"{summary.get('description') or ''} {str(summary.get('extract') or '')[:220]}"
    if WIKIPEDIA_NOISE_RE.search(desc_text):
        return False
    return True


def score_openverse_item(
    item: dict[str, Any], query_words: list[str]
) -> tuple[int, str] | None:
    if not isinstance(item, dict):
        return None
    url = str(item.get("url") or "").strip()
    if not url.startswith("https://") or IMAGE_NOISE_URL_RE.search(url):
        return None
    width = item.get("width")
    height = item.get("height")
    w_num = int(width) if isinstance(width, (int, float)) and width > 0 else 0
    h_num = int(height) if isinstance(height, (int, float)) and height > 0 else 0
    if (w_num and w_num < 150) or (h_num and h_num < 120):
        return None

    title = str(item.get("title") or "").lower()
    tags = " ".join(
        str(t.get("name") or "") for t in (item.get("tags") or []) if isinstance(t, dict)
    ).lower()
    score = 0
    for tok in query_words:
        if re.search(rf"\b{re.escape(tok)}\b", title):
            score += 4
            break
    for tok in query_words:
        if re.search(rf"\b{re.escape(tok)}\b", tags):
            score += 3
            break
    if str(item.get("category") or "").lower() == "photograph":
        score += 2
    if w_num and h_num and 0.6 <= (w_num / h_num) <= 2.2:
        score += 1
    if OPENVERSE_NOISE_TITLE_RE.search(title):
        score -= 4
    if score < 0:
        return None
    return score, url


def search_image_candidates(
    word: str, pos: str = "", query_override: str = "", limit: int = 6
) -> list[dict[str, str]]:
    search_q = (query_override or word or "").strip()
    if not search_q:
        return []
    clean = search_q.lower()
    tokens = [t for t in re.findall(r"[a-z0-9]+", clean) if len(t) >= 2]
    max_items = max(1, min(12, int(limit or 6)))
    candidates: list[tuple[int, dict[str, str]]] = []
    seen_urls: set[str] = set()

    def add_cand(score: int, url: str, title: str, source: str) -> None:
        if not url or not url.startswith("https://") or url in seen_urls:
            return
        seen_urls.add(url)
        candidates.append((score, {"url": url, "title": title[:120], "source": source}))

    # 0. Optional Pexels API (high-quality photographic matches when configured)
    pexels_key = os.environ.get("PEXELS_API_KEY", "").strip()
    if pexels_key:
        try:
            px_url = f"https://api.pexels.com/v1/search?query={urllib.parse.quote(search_q)}&per_page={max(6, max_items)}"
            px_data = json.loads(
                _fetch_text(
                    px_url,
                    timeout=4.5,
                    headers={"Authorization": pexels_key, "User-Agent": "LexiVault/1.0"},
                )
            )
            for idx, photo in enumerate(px_data.get("photos") or []):
                src = (photo.get("src") or {}).get("medium") or ""
                if isinstance(src, str) and src.startswith("https://"):
                    add_cand(20 - min(idx, 5), src, str(photo.get("alt") or search_q), "Pexels")
        except Exception:
            pass

    # 1. Filtered Wikipedia REST summary (only for concrete nouns / non-override lookups)
    pos_clean = str(pos or "").strip().lower().rstrip(".")
    if not query_override and pos_clean not in NON_NOUN_POS_SET:
        try:
            w_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(clean)}"
            w_data = json.loads(
                _fetch_text(w_url, timeout=4.5, headers={"User-Agent": "LexiVault/1.0"})
            )
            if is_relevant_wikipedia_summary(w_data, clean, pos):
                thumb = str((w_data.get("thumbnail") or {}).get("source") or "")
                add_cand(12, thumb, str(w_data.get("title") or search_q), "Wikipedia")
        except Exception:
            pass

    # 2. Openverse (photographs & illustrations, ranked by title/tag relevance)
    try:
        ov_url = (
            f"https://api.openverse.org/v1/images/?q={urllib.parse.quote(search_q)}"
            "&category=photograph,illustration&mature=false&page_size=12"
        )
        ov_data = json.loads(
            _fetch_text(ov_url, timeout=4.5, headers={"User-Agent": "LexiVault/1.0"})
        )
        for item in ov_data.get("results") or []:
            scored = score_openverse_item(item, tokens)
            if scored:
                score, url = scored
                add_cand(score, url, str(item.get("title") or search_q), "Openverse")
    except Exception:
        pass

    # 3. Wikimedia Commons bitmap fallback
    if len(candidates) < max_items:
        try:
            wm_query = f"{search_q} filetype:bitmap"
            wm_url = (
                "https://commons.wikimedia.org/w/api.php?action=query&generator=search"
                f"&gsrnamespace=6&gsrsearch={urllib.parse.quote(wm_query)}"
                "&gsrlimit=8&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=640&format=json"
            )
            wm_data = json.loads(
                _fetch_text(wm_url, timeout=4.5, headers={"User-Agent": "LexiVault/1.0"})
            )
            pages = (wm_data.get("query") or {}).get("pages") or {}
            for page in pages.values():
                info_list = page.get("imageinfo") or []
                if not info_list:
                    continue
                info = info_list[0]
                mime = str(info.get("mime") or "").lower()
                if mime not in ("image/jpeg", "image/png", "image/webp"):
                    continue
                cand_url = str(info.get("thumburl") or info.get("url") or "").strip()
                raw_title = str(page.get("title") or "").replace("File:", "")
                if not cand_url.startswith("https://"):
                    continue
                if IMAGE_NOISE_URL_RE.search(cand_url) or IMAGE_NOISE_URL_RE.search(raw_title):
                    continue
                low_title = raw_title.lower()
                score = 9 if any(tok in low_title for tok in tokens) else 6
                add_cand(score, cand_url, raw_title, "Wikimedia")
        except Exception:
            pass

    candidates.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in candidates[:max_items]]


def lookup_word_enrichment(word: str) -> dict[str, Any]:
    clean = word.strip().lower()
    result: dict[str, Any] = {
        "ipa": "",
        "pos": "",
        "audioUk": "",
        "audioUs": "",
        "audioSource": "",
        "imageUrl": "",
        "definitionEn": "",
        "examples": [],
        "synonyms": [],
    }
    if not clean:
        return result

    slug = re.sub(r"\s+", "-", re.sub(r"[^a-z0-9\s'-]", "", clean)).strip("-")
    if not slug:
        return result

    # 1. Oxford Learner's Dictionaries (primary high-reliability audio + IPA)
    try:
        ox_url = f"https://www.oxfordlearnersdictionaries.com/definition/english/{urllib.parse.quote(slug)}"
        html = _fetch_text(ox_url, timeout=5.0)
        uk_match = OXFORD_UK_RE.search(html)
        us_match = OXFORD_US_RE.search(html)
        ipa_match = OXFORD_IPA_RE.search(html)
        pos_match = OXFORD_POS_RE.search(html)
        if uk_match:
            result["audioUk"] = uk_match.group(0)
        if us_match:
            result["audioUs"] = us_match.group(0)
        if ipa_match:
            result["ipa"] = ipa_match.group(1).strip()
        if pos_match:
            result["pos"] = pos_match.group(1).strip()
        if result["audioUk"] or result["audioUs"]:
            result["audioSource"] = "Oxford"
    except Exception:
        pass

    # 2. Always query Free Dictionary API for definitions, synonyms, multiple examples + audio/IPA fallback
    try:
        d_url = f"https://api.dictionaryapi.dev/api/v2/entries/en/{urllib.parse.quote(clean)}"
        data = json.loads(_fetch_text(d_url, timeout=4.5))
        parsed = parse_dictionaryapi_entries(data, clean)
        result["definitionEn"] = parsed["definitionEn"]
        result["examples"] = parsed["examples"]
        result["synonyms"] = parsed["synonyms"]
        if not result["pos"] and parsed["pos"]:
            result["pos"] = parsed["pos"]
        if not result["ipa"] and parsed["ipa"]:
            result["ipa"] = parsed["ipa"]
        if not result["audioUk"] and parsed["audioUk"]:
            result["audioUk"] = parsed["audioUk"]
        if not result["audioUs"] and parsed["audioUs"]:
            result["audioUs"] = parsed["audioUs"]
        if not result["audioSource"] and (result["audioUk"] or result["audioUs"]):
            result["audioSource"] = "DictionaryAPI"
    except Exception:
        pass

    # 3. Smart ranked image lookup (Pexels optional -> filtered Wikipedia -> Openverse -> Wikimedia)
    candidates = search_image_candidates(clean, pos=result["pos"], limit=1)
    if candidates:
        result["imageUrl"] = candidates[0]["url"]
    result["imageVersion"] = 2

    return result


GIST_BACKUP_FILENAME = "lexivault-render-db.json"


def validate_google_client_id(raw: Any) -> str:
    cid = str(raw or "").strip()
    if not cid:
        return ""
    if not GOOGLE_CLIENT_ID_RE.match(cid):
        raise ValueError(
            "Google Client ID không hợp lệ (cần có đuôi .apps.googleusercontent.com)."
        )
    return cid


def verify_google_identity(
    id_token: str = "", access_token: str = "", expected_client_id: str = ""
) -> dict[str, str]:
    """Verify a Google ID token or OAuth2 access token against Google's official endpoints."""
    expected = str(expected_client_id or "").strip()
    id_tok = str(id_token or "").strip()
    acc_tok = str(access_token or "").strip()

    if id_tok:
        url = (
            "https://oauth2.googleapis.com/tokeninfo?id_token="
            + urllib.parse.quote(id_tok, safe="")
        )
        try:
            raw = _fetch_text(url, timeout=8.0)
            info = json.loads(raw)
        except Exception as ex:
            raise PermissionError(f"Không xác thực được phiên Google: {ex}") from ex
        iss = str(info.get("iss") or "")
        if iss not in ("https://accounts.google.com", "accounts.google.com"):
            raise PermissionError("Nguồn phát hành token Google không hợp lệ.")
        aud = str(info.get("aud") or "").strip()
        if expected and aud != expected:
            raise PermissionError("Google Client ID không khớp với cấu hình máy chủ.")
        if not expected and not GOOGLE_CLIENT_ID_RE.match(aud):
            raise PermissionError("Google Client ID trong token không hợp lệ.")
        sub = str(info.get("sub") or "").strip()
        if not sub:
            raise PermissionError("Token Google thiếu mã người dùng.")
        exp = _safe_num(info.get("exp"), 0)
        if exp and exp < int(time.time()) - 30:
            raise PermissionError("Phiên đăng nhập Google đã hết hạn.")
        return {
            "sub": sub,
            "email": str(info.get("email") or "").strip(),
            "name": str(info.get("name") or info.get("given_name") or "").strip(),
            "picture": str(info.get("picture") or "").strip(),
            "aud": aud,
        }

    if acc_tok:
        ti_url = (
            "https://oauth2.googleapis.com/tokeninfo?access_token="
            + urllib.parse.quote(acc_tok, safe="")
        )
        try:
            ti = json.loads(_fetch_text(ti_url, timeout=8.0))
        except Exception as ex:
            raise PermissionError(f"Token Google không hợp lệ hoặc đã hết hạn: {ex}") from ex
        aud = str(ti.get("aud") or ti.get("azp") or "").strip()
        if expected and aud != expected and str(ti.get("azp") or "").strip() != expected:
            raise PermissionError("Google Client ID không khớp với cấu hình máy chủ.")
        if not expected and not GOOGLE_CLIENT_ID_RE.match(aud):
            raise PermissionError("Google Client ID trong token không hợp lệ.")
        expires_in = _safe_num(ti.get("expires_in"), 0)
        if expires_in <= 0:
            raise PermissionError("Token Google đã hết hạn.")
        try:
            ui = json.loads(
                _fetch_text(
                    "https://www.googleapis.com/oauth2/v3/userinfo",
                    timeout=8.0,
                    headers={"Authorization": f"Bearer {acc_tok}"},
                )
            )
        except Exception as ex:
            raise PermissionError(f"Không lấy được thông tin tài khoản Google: {ex}") from ex
        sub = str(ui.get("sub") or ti.get("sub") or "").strip()
        if not sub:
            raise PermissionError("Không xác định được tài khoản Google.")
        return {
            "sub": sub,
            "email": str(ui.get("email") or ti.get("email") or "").strip(),
            "name": str(ui.get("name") or ui.get("given_name") or "").strip(),
            "picture": str(ui.get("picture") or "").strip(),
            "aud": aud,
        }

    raise ValueError("Thiếu token xác thực Google.")


class VaultDatabase:
    def __init__(self, db_path: Path = DB_PATH, enable_cloud_backup: bool = True) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._backup_lock = threading.Lock()
        self._backup_timer: threading.Timer | None = None
        self._last_gist_restore_ms = 0
        self._backup_token = (
            os.environ.get("LEXIVAULT_BACKUP_GIST_TOKEN", "").strip()
            if enable_cloud_backup
            else ""
        )
        self._backup_gist_id = (
            os.environ.get("LEXIVAULT_BACKUP_GIST_ID", "").strip()
            if enable_cloud_backup
            else ""
        )
        self._init_schema()
        if self._backup_token:
            self._restore_from_gist(force=True)

    @contextlib.contextmanager
    def _connect(self):
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        try:
            yield conn
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS accounts (
                    username TEXT PRIMARY KEY,
                    password_hash TEXT NOT NULL,
                    salt TEXT NOT NULL,
                    token TEXT NOT NULL,
                    snapshot_json TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS dict_cache (
                    word TEXT PRIMARY KEY,
                    data_json TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS server_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            conn.commit()

    def get_google_client_id(self) -> str:
        env_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT value FROM server_meta WHERE key = 'google_client_id'"
            ).fetchone()
            if row and str(row["value"] or "").strip():
                return str(row["value"]).strip()
        return env_id

    def set_google_client_id(self, raw_client_id: str) -> str:
        clean = validate_google_client_id(raw_client_id)
        ts = now_ms()
        with self._lock, self._connect() as conn:
            if clean:
                conn.execute(
                    """
                    INSERT INTO server_meta (key, value, updated_at)
                    VALUES ('google_client_id', ?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                    """,
                    (clean, ts),
                )
            else:
                conn.execute("DELETE FROM server_meta WHERE key = 'google_client_id'")
            conn.commit()
        self._schedule_cloud_backup(0.5)
        return self.get_google_client_id()

    def export_accounts_payload(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT username, password_hash, salt, token, snapshot_json, updated_at FROM accounts ORDER BY username"
            ).fetchall()
            meta_rows = conn.execute("SELECT key, value FROM server_meta").fetchall()
        accounts = [
            {
                "username": r["username"],
                "password_hash": r["password_hash"],
                "salt": r["salt"],
                "token": r["token"],
                "snapshot_json": r["snapshot_json"],
                "updated_at": int(r["updated_at"]),
            }
            for r in rows
        ]
        meta = {str(r["key"]): str(r["value"]) for r in meta_rows if r["value"]}
        return {
            "schemaVersion": 1,
            "exportedAt": now_ms(),
            "accounts": accounts,
            "meta": meta,
        }

    def import_accounts_payload(self, payload: dict[str, Any] | None) -> int:
        if not isinstance(payload, dict) or not isinstance(payload.get("accounts"), list):
            return 0
        count = 0
        with self._lock, self._connect() as conn:
            for item in payload["accounts"]:
                if not isinstance(item, dict) or not item.get("username"):
                    continue
                uname = str(item["username"])
                existing = conn.execute(
                    "SELECT password_hash, salt, token, snapshot_json, updated_at FROM accounts WHERE username = ?",
                    (uname,),
                ).fetchone()
                in_ts = _safe_num(item.get("updated_at"), 0)
                if existing is None:
                    conn.execute(
                        """
                        INSERT INTO accounts (username, password_hash, salt, token, snapshot_json, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            uname,
                            str(item.get("password_hash") or ""),
                            str(item.get("salt") or ""),
                            str(item.get("token") or ""),
                            str(item.get("snapshot_json") or json.dumps(empty_snapshot())),
                            in_ts,
                        ),
                    )
                    count += 1
                else:
                    local_snap = json.loads(existing["snapshot_json"])
                    remote_snap = json.loads(str(item.get("snapshot_json") or "{}"))
                    merged = merge_snapshots(local_snap, remote_snap)
                    use_remote_auth = in_ts >= int(existing["updated_at"])
                    conn.execute(
                        """
                        UPDATE accounts
                        SET password_hash = ?, salt = ?, token = ?, snapshot_json = ?, updated_at = ?
                        WHERE username = ?
                        """,
                        (
                            str(item["password_hash"]) if use_remote_auth else existing["password_hash"],
                            str(item["salt"]) if use_remote_auth else existing["salt"],
                            str(item["token"]) if use_remote_auth else existing["token"],
                            json.dumps(merged, ensure_ascii=False),
                            max(in_ts, int(existing["updated_at"])),
                            uname,
                        ),
                    )
                    count += 1
            meta = payload.get("meta")
            if isinstance(meta, dict):
                gcid = str(meta.get("google_client_id") or "").strip()
                if gcid and GOOGLE_CLIENT_ID_RE.match(gcid):
                    conn.execute(
                        """
                        INSERT INTO server_meta (key, value, updated_at)
                        VALUES ('google_client_id', ?, ?)
                        ON CONFLICT(key) DO NOTHING
                        """,
                        (gcid, now_ms()),
                    )
            conn.commit()
        return count

    def _gist_headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._backup_token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "LexiVault-Server/1.0",
        }

    def _restore_from_gist(self, force: bool = False) -> None:
        if not self._backup_token:
            return
        now = now_ms()
        if not force and (now - self._last_gist_restore_ms) < 15_000:
            return
        self._last_gist_restore_ms = now
        try:
            headers = self._gist_headers()
            gist_id = self._backup_gist_id
            if not gist_id:
                req = urllib.request.Request(
                    "https://api.github.com/gists?per_page=30", headers=headers
                )
                with urllib.request.urlopen(req, timeout=8.0) as resp:
                    gists = json.loads(resp.read().decode("utf-8"))
                for g in gists:
                    if isinstance(g, dict) and GIST_BACKUP_FILENAME in (g.get("files") or {}):
                        gist_id = str(g["id"])
                        self._backup_gist_id = gist_id
                        break
            if not gist_id:
                return
            req = urllib.request.Request(
                f"https://api.github.com/gists/{gist_id}", headers=headers
            )
            with urllib.request.urlopen(req, timeout=8.0) as resp:
                gist = json.loads(resp.read().decode("utf-8"))
            file_info = (gist.get("files") or {}).get(GIST_BACKUP_FILENAME)
            if not file_info:
                return
            content = file_info.get("content")
            if file_info.get("truncated") and file_info.get("raw_url"):
                raw_req = urllib.request.Request(file_info["raw_url"], headers=headers)
                with urllib.request.urlopen(raw_req, timeout=8.0) as raw_resp:
                    content = raw_resp.read().decode("utf-8")
            if content:
                self.import_accounts_payload(json.loads(content))
        except Exception:
            pass

    def _restore_from_gist_if_empty(self) -> None:
        """Backwards-compatible entry point that merges missing accounts from Gist."""
        self._restore_from_gist(force=True)

    def _push_backup_to_gist(self) -> None:
        if not self._backup_token:
            return
        try:
            headers = self._gist_headers()
            payload = self.export_accounts_payload()
            body = json.dumps(
                {
                    "description": "LexiVault Server Accounts Backup (Auto-Persisted)",
                    "public": False,
                    "files": {
                        GIST_BACKUP_FILENAME: {
                            "content": json.dumps(payload, ensure_ascii=False)
                        }
                    },
                },
                ensure_ascii=False,
            ).encode("utf-8")
            if self._backup_gist_id:
                req = urllib.request.Request(
                    f"https://api.github.com/gists/{self._backup_gist_id}",
                    data=body,
                    headers=headers,
                    method="PATCH",
                )
                with urllib.request.urlopen(req, timeout=10.0):
                    pass
            else:
                req = urllib.request.Request(
                    "https://api.github.com/gists",
                    data=body,
                    headers=headers,
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=10.0) as resp:
                    created = json.loads(resp.read().decode("utf-8"))
                    if created.get("id"):
                        self._backup_gist_id = str(created["id"])
        except Exception:
            pass

    def _ensure_restored_if_missing(self) -> None:
        if not self._backup_token:
            return
        now = now_ms()
        if (now - self._last_gist_restore_ms) < 15_000:
            return
        self._restore_from_gist_if_empty()

    def _schedule_cloud_backup(self, delay_sec: float = 2.0) -> None:
        if not self._backup_token:
            return
        with self._backup_lock:
            if self._backup_timer is not None:
                self._backup_timer.cancel()
            timer = threading.Timer(delay_sec, self._push_backup_to_gist)
            timer.daemon = True
            self._backup_timer = timer
            timer.start()

    @staticmethod
    def _hash_pin(pin: str, salt: bytes) -> str:
        return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, 120_000).hex()

    @staticmethod
    def _validate_credentials(username: str, pin: str) -> tuple[str, str]:
        uname = (username or "").strip().lower()
        pin_str = str(pin or "")
        if not USERNAME_RE.match(uname):
            raise ValueError("Tên tài khoản cần 3–40 ký tự (chữ thường, số, _ hoặc -).")
        if len(pin_str) < 4:
            raise ValueError("Mã PIN cần ít nhất 4 ký tự.")
        return uname, pin_str

    def register(
        self, username: str, pin: str, client_snapshot: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        uname, pin_str = self._validate_credentials(username, pin)
        salt = secrets.token_bytes(16)
        pw_hash = self._hash_pin(pin_str, salt)
        token = secrets.token_urlsafe(32)
        merged = merge_snapshots(empty_snapshot(), client_snapshot)
        ts = now_ms()
        with self._lock, self._connect() as conn:
            existing = conn.execute(
                "SELECT username FROM accounts WHERE username = ?", (uname,)
            ).fetchone()
            if existing:
                raise FileExistsError("Tên tài khoản đã tồn tại. Hãy chuyển sang Đăng nhập.")
            conn.execute(
                """
                INSERT INTO accounts (username, password_hash, salt, token, snapshot_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (uname, pw_hash, salt.hex(), token, json.dumps(merged, ensure_ascii=False), ts),
            )
            conn.commit()
        self._schedule_cloud_backup(0.5)
        return {"ok": True, "username": uname, "token": token, "snapshot": merged, "syncedAt": ts}

    def login(
        self, username: str, pin: str, client_snapshot: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        uname, pin_str = self._validate_credentials(username, pin)
        with self._connect() as conn:
            has_user = conn.execute(
                "SELECT 1 FROM accounts WHERE username = ?", (uname,)
            ).fetchone()
        if has_user is None:
            self._ensure_restored_if_missing()
        ts = now_ms()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT username, password_hash, salt, token, snapshot_json FROM accounts WHERE username = ?",
                (uname,),
            ).fetchone()
            if row is None:
                raise LookupError("Không tìm thấy tài khoản này.")
            expected = row["password_hash"]
            actual = self._hash_pin(pin_str, bytes.fromhex(row["salt"]))
            if not hmac.compare_digest(expected, actual):
                raise PermissionError("Mã PIN không chính xác.")
            server_snap = json.loads(row["snapshot_json"])
            merged = merge_snapshots(server_snap, client_snapshot) if client_snapshot else server_snap
            token = row["token"] or secrets.token_urlsafe(32)
            conn.execute(
                "UPDATE accounts SET snapshot_json = ?, token = ?, updated_at = ? WHERE username = ?",
                (json.dumps(merged, ensure_ascii=False), token, ts, uname),
            )
            conn.commit()
        self._schedule_cloud_backup(0.5)
        return {"ok": True, "username": uname, "token": token, "snapshot": merged, "syncedAt": ts}

    def login_with_google(
        self, profile: dict[str, str], client_snapshot: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        sub_clean = re.sub(r"[^a-z0-9_-]", "", str(profile.get("sub") or "").lower())[:32]
        if not sub_clean:
            raise ValueError("Thiếu định danh tài khoản Google.")
        uname = f"google_{sub_clean}"
        with self._connect() as conn:
            has_user = conn.execute(
                "SELECT 1 FROM accounts WHERE username = ?", (uname,)
            ).fetchone()
        if has_user is None:
            self._ensure_restored_if_missing()
        ts = now_ms()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT username, token, snapshot_json FROM accounts WHERE username = ?",
                (uname,),
            ).fetchone()
            if row is None:
                token = secrets.token_urlsafe(32)
                merged = merge_snapshots(empty_snapshot(), client_snapshot)
                salt = secrets.token_bytes(16).hex()
                conn.execute(
                    """
                    INSERT INTO accounts (username, password_hash, salt, token, snapshot_json, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        uname,
                        "google_oauth_only",
                        salt,
                        token,
                        json.dumps(merged, ensure_ascii=False),
                        ts,
                    ),
                )
            else:
                server_snap = json.loads(row["snapshot_json"])
                merged = (
                    merge_snapshots(server_snap, client_snapshot)
                    if client_snapshot
                    else server_snap
                )
                # Preserve existing token so logging in on Phone never disconnects Laptop!
                token = row["token"] or secrets.token_urlsafe(32)
                conn.execute(
                    "UPDATE accounts SET snapshot_json = ?, token = ?, updated_at = ? WHERE username = ?",
                    (json.dumps(merged, ensure_ascii=False), token, ts, uname),
                )
            conn.commit()
        self._schedule_cloud_backup(0.5)
        return {
            "ok": True,
            "authProvider": "google",
            "username": uname,
            "email": str(profile.get("email") or ""),
            "name": str(profile.get("name") or ""),
            "picture": str(profile.get("picture") or ""),
            "token": token,
            "snapshot": merged,
            "syncedAt": ts,
        }

    def sync_by_token(self, token: str, client_snapshot: dict[str, Any] | None) -> dict[str, Any]:
        tok = (token or "").strip()
        if not tok:
            raise PermissionError("Thiếu token xác thực.")
        ts = now_ms()
        with self._connect() as conn:
            found = conn.execute(
                "SELECT 1 FROM accounts WHERE token = ?", (tok,)
            ).fetchone()
        if found is None:
            self._ensure_restored_if_missing()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT username, snapshot_json FROM accounts WHERE token = ?", (tok,)
            ).fetchone()
            if row is None:
                raise PermissionError("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")
            server_snap = json.loads(row["snapshot_json"])
            merged = merge_snapshots(server_snap, client_snapshot)
            conn.execute(
                "UPDATE accounts SET snapshot_json = ?, updated_at = ? WHERE username = ?",
                (json.dumps(merged, ensure_ascii=False), ts, row["username"]),
            )
            conn.commit()
            username = row["username"]
        self._schedule_cloud_backup()
        return {"ok": True, "username": username, "snapshot": merged, "syncedAt": ts}

    def get_cached_word(self, word: str) -> dict[str, str] | None:
        key = word.strip().lower()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT data_json FROM dict_cache WHERE word = ?", (key,)
            ).fetchone()
            if row:
                return json.loads(row["data_json"])
        return None

    def set_cached_word(self, word: str, data: dict[str, str]) -> None:
        key = word.strip().lower()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO dict_cache (word, data_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(word) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at
                """,
                (key, json.dumps(data, ensure_ascii=False), now_ms()),
            )
            conn.commit()


def detect_lan_urls(port: int) -> list[str]:
    urls: list[str] = []
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127.") and ip not in urls:
                urls.append(f"http://{ip}:{port}")
    except Exception:
        pass
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            candidate = f"http://{ip}:{port}"
            if not ip.startswith("127.") and candidate not in urls:
                urls.insert(0, candidate)
    except Exception:
        pass
    return urls


def make_handler(db: VaultDatabase, static_dir: Path, port: int):
    static_root = static_dir.resolve()

    class LexiVaultHandler(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **MIME_TYPES}

        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(static_root), **kwargs)

        def log_message(self, format: str, *args: Any) -> None:
            # Keep server stdout concise.
            if os.environ.get("LEXIVAULT_QUIET") != "1":
                super().log_message(format, *args)

        def _send_cors_headers(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

        def _send_json(self, payload: dict[str, Any], status: int = 200) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(body)

        def _read_json(self) -> dict[str, Any]:
            length = _safe_num(self.headers.get("Content-Length"), 0)
            if length > 25 * 1024 * 1024:
                raise ValueError("Dữ liệu gửi lên quá lớn (tối đa 25MB).")
            raw = self.rfile.read(length) if length > 0 else b"{}"
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else {}

        def end_headers(self) -> None:
            if not self.path.startswith("/api/"):
                self.send_header("Cache-Control", "no-cache")
                self._send_cors_headers()
            super().end_headers()

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._send_cors_headers()
            self.end_headers()

        def do_HEAD(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path == "/api/health":
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self._send_cors_headers()
                self.end_headers()
                return
            if parsed.path == "/favicon.ico" and not (static_root / "favicon.ico").exists():
                self.send_response(204)
                self.end_headers()
                return
            super().do_HEAD()

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path == "/api/health":
                self._send_json(
                    {
                        "ok": True,
                        "version": 3,
                        "cloudPersisted": bool(
                            os.environ.get("LEXIVAULT_BACKUP_GIST_TOKEN")
                            or os.environ.get("LEXIVAULT_DB_PATH")
                        ),
                        "googleClientId": db.get_google_client_id(),
                        "lanUrls": detect_lan_urls(port),
                    }
                )
                return
            if parsed.path == "/api/audio-proxy":
                self._handle_audio_proxy(parsed.query)
                return
            if parsed.path == "/api/search-images":
                params = urllib.parse.parse_qs(parsed.query)
                word = (params.get("word") or [""])[0].strip()
                pos = (params.get("pos") or [""])[0].strip()
                q = (params.get("q") or [""])[0].strip()
                raw_limit = (params.get("limit") or ["6"])[0]
                try:
                    limit = max(1, min(12, int(raw_limit)))
                except ValueError:
                    limit = 6
                if not word and not q:
                    self._send_json({"ok": False, "error": "Thiếu từ khóa tìm ảnh."}, 400)
                    return
                images = search_image_candidates(word, pos=pos, query_override=q, limit=limit)
                self._send_json({"ok": True, "images": images}, 200)
                return
            # Avoid serving missing /favicon.ico with noisy 404 HTML
            if parsed.path == "/favicon.ico" and not (static_root / "favicon.ico").exists():
                self.send_response(204)
                self.end_headers()
                return
            super().do_GET()

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            try:
                if parsed.path == "/api/auth/register":
                    body = self._read_json()
                    res = db.register(
                        str(body.get("username") or ""),
                        str(body.get("pin") or ""),
                        body.get("clientSnapshot"),
                    )
                    self._send_json(res, 201)
                elif parsed.path == "/api/auth/login":
                    body = self._read_json()
                    res = db.login(
                        str(body.get("username") or ""),
                        str(body.get("pin") or ""),
                        body.get("clientSnapshot"),
                    )
                    self._send_json(res, 200)
                elif parsed.path == "/api/auth/google-config":
                    body = self._read_json()
                    saved = db.set_google_client_id(str(body.get("googleClientId") or ""))
                    self._send_json({"ok": True, "googleClientId": saved}, 200)
                elif parsed.path == "/api/auth/google":
                    body = self._read_json()
                    expected_cid = db.get_google_client_id() or str(body.get("clientId") or "").strip()
                    profile = verify_google_identity(
                        id_token=str(body.get("idToken") or ""),
                        access_token=str(body.get("accessToken") or ""),
                        expected_client_id=expected_cid,
                    )
                    if not db.get_google_client_id() and profile.get("aud"):
                        try:
                            db.set_google_client_id(profile["aud"])
                        except ValueError:
                            pass
                    res = db.login_with_google(profile, body.get("clientSnapshot"))
                    self._send_json(res, 200)
                elif parsed.path == "/api/sync":
                    auth = self.headers.get("Authorization") or ""
                    token = auth[7:].strip() if auth.startswith("Bearer ") else ""
                    body = self._read_json()
                    res = db.sync_by_token(token, body.get("snapshot"))
                    self._send_json(res, 200)
                elif parsed.path == "/api/parse-file":
                    body = self._read_json()
                    filename = str(body.get("filename") or "")
                    b64 = str(body.get("contentBase64") or "")
                    raw = base64.b64decode(b64)
                    rows = parse_uploaded_file(filename, raw)
                    self._send_json({"ok": True, "rows": rows}, 200)
                elif parsed.path == "/api/enrich":
                    body = self._read_json()
                    raw_words = body.get("words") or []
                    if not isinstance(raw_words, list):
                        raise ValueError("Danh sách từ không hợp lệ.")
                    words = [str(w).strip() for w in raw_words if str(w).strip()][:15]
                    results = self._enrich_batch(words)
                    self._send_json({"ok": True, "results": results}, 200)
                else:
                    self._send_json({"ok": False, "error": "Không tìm thấy API."}, 404)
            except ValueError as ex:
                self._send_json({"ok": False, "error": str(ex)}, 400)
            except FileExistsError as ex:
                self._send_json({"ok": False, "error": str(ex)}, 409)
            except LookupError as ex:
                self._send_json({"ok": False, "error": str(ex)}, 404)
            except PermissionError as ex:
                self._send_json({"ok": False, "error": str(ex)}, 401)
            except Exception as ex:
                self._send_json({"ok": False, "error": f"Lỗi máy chủ: {ex}"}, 500)

        def _enrich_batch(self, words: list[str]) -> dict[str, dict[str, Any]]:
            results: dict[str, dict[str, Any]] = {}
            missing: list[str] = []
            for word in words:
                cached = db.get_cached_word(word)
                if cached is not None and "definitionEn" in cached and cached.get("imageVersion") == 2:
                    results[word] = cached
                else:
                    missing.append(word)
            if missing:
                with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
                    future_map = {
                        pool.submit(lookup_word_enrichment, w): w for w in missing
                    }
                    for fut in concurrent.futures.as_completed(future_map):
                        word = future_map[fut]
                        try:
                            data = fut.result()
                        except Exception:
                            data = {
                                "ipa": "",
                                "pos": "",
                                "audioUk": "",
                                "audioUs": "",
                                "audioSource": "",
                                "imageUrl": "",
                                "definitionEn": "",
                                "examples": [],
                                "synonyms": [],
                            }
                        results[word] = data
                        # Cache only if we retrieved something meaningful (so transient offline doesn't poison cache)
                        if any(data.values()):
                            db.set_cached_word(word, data)
            return results

        def _handle_audio_proxy(self, query_string: str) -> None:
            params = urllib.parse.parse_qs(query_string)
            target = (params.get("url") or [""])[0].strip()
            if not is_allowed_audio_url(target):
                self._send_json(
                    {"ok": False, "error": "URL âm thanh không nằm trong danh sách cho phép."},
                    403,
                )
                return
            try:
                req = urllib.request.Request(target, headers={"User-Agent": BROWSER_UA})
                with urllib.request.urlopen(req, timeout=8.0) as resp:
                    audio_bytes = resp.read(5 * 1024 * 1024)
                    ctype = resp.headers.get("Content-Type") or "audio/mpeg"
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(audio_bytes)))
                self.send_header("Cache-Control", "public, max-age=86400")
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(audio_bytes)
            except Exception as ex:
                self._send_json({"ok": False, "error": f"Không tải được âm thanh: {ex}"}, 502)

    return LexiVaultHandler


def run_server(host: str = "0.0.0.0", port: int = 8765) -> None:
    db = VaultDatabase(DB_PATH)
    handler = make_handler(db, STATIC_DIR, port)
    server = http.server.ThreadingHTTPServer((host, port), handler)
    lan_urls = detect_lan_urls(port)
    print(f"Torisfl đang chạy tại: http://127.0.0.1:{port}", flush=True)
    if lan_urls:
        print(f"Mở trên điện thoại (cùng Wi-Fi): {', '.join(lan_urls)}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã dừng máy chủ LexiVault.", flush=True)
    finally:
        server.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run LexiVault vocabulary server")
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    args = parser.parse_args()
    run_server(args.host, args.port)
