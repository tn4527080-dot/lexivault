import base64
import io
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import deploy_to_github  # noqa: E402
import server  # noqa: E402


def build_minimal_xlsx_with_empty_middle_cell() -> bytes:
    """Create a valid .xlsx where A1='ephemeral', B1 is omitted (empty), C1='phù du'."""
    content_types = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>"""
    rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"""
    workbook = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Sheet1" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>"""
    wb_rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>"""
    shared_strings = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="2" uniqueCount="2">
  <si><t>ephemeral</t></si>
  <si><t>phù du</t></si>
</sst>"""
    sheet1 = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="C1" t="s"><v>1</v></c>
    </row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>lantern</t></is></c>
      <c r="B2" t="inlineStr"><is><t>n</t></is></c>
      <c r="C2" t="inlineStr"><is><t>đèn lồng</t></is></c>
    </row>
  </sheetData>
</worksheet>"""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("xl/workbook.xml", workbook)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/sharedStrings.xml", shared_strings)
        zf.writestr("xl/worksheets/sheet1.xml", sheet1)
    return buf.getvalue()


class LexiVaultBackendTests(unittest.TestCase):
    def setUp(self) -> None:
        os.environ["LEXIVAULT_QUIET"] = "1"
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "test.sqlite3"
        self.db = server.VaultDatabase(self.db_path, enable_cloud_backup=False)

    def tearDown(self) -> None:
        self.tmpdir.cleanup()

    def test_auth_register_login_and_wrong_pin(self) -> None:
        reg = self.db.register("Minh_Test", "2468")
        self.assertTrue(reg["ok"])
        self.assertEqual(reg["username"], "minh_test")
        self.assertTrue(len(reg["token"]) > 16)

        with self.assertRaises(FileExistsError):
            self.db.register("minh_test", "9999")

        ok_login = self.db.login("minh_test", "2468")
        self.assertEqual(ok_login["token"], reg["token"])

        with self.assertRaises(PermissionError):
            self.db.login("minh_test", "0000")

        with self.assertRaises(ValueError):
            self.db.register("a", "123")

    def test_merge_snapshots_preserves_enrichment_tombstones_and_seen_count(self) -> None:
        snap_a = {
            "schemaVersion": 1,
            "decks": [
                {"id": "d1", "name": "Old", "createdAt": 1, "updatedAt": 10, "deletedAt": None},
                {"id": "d2", "name": "Temp", "createdAt": 2, "updatedAt": 50, "deletedAt": 50},
            ],
            "cards": [
                {
                    "id": "c1",
                    "deckId": "d1",
                    "word": "resilient",
                    "meaning": "kiên cường",
                    "audioUs": "https://www.oxfordlearnersdictionaries.com/us.mp3",
                    "imageUrl": "https://example.org/img.jpg",
                    "flashcardSeenCount": 2,
                    "createdAt": 1,
                    "updatedAt": 10,
                    "deletedAt": None,
                }
            ],
            "reviewLogs": [{"id": "r1", "cardId": "c1", "reviewedAt": 10}],
            "settings": {"theme": "fjord", "highScores": {"rain": 120, "match": 10, "scramble": 0}, "updatedAt": 10},
        }
        snap_b = {
            "schemaVersion": 1,
            "decks": [
                {"id": "d1", "name": "New", "createdAt": 1, "updatedAt": 20, "deletedAt": None},
                {"id": "d2", "name": "Temp", "createdAt": 2, "updatedAt": 20, "deletedAt": None},
            ],
            "cards": [
                {
                    "id": "c1",
                    "deckId": "d1",
                    "word": "resilient",
                    "meaning": "bền bỉ, kiên cường",
                    "audioUs": "",
                    "imageUrl": "",
                    "flashcardSeenCount": 1,
                    "createdAt": 1,
                    "updatedAt": 30,
                    "deletedAt": None,
                }
            ],
            "reviewLogs": [
                {"id": "r1", "cardId": "c1", "reviewedAt": 10},
                {"id": "r2", "cardId": "c1", "reviewedAt": 30},
            ],
            "settings": {"theme": "oxford", "highScores": {"rain": 80, "match": 50, "scramble": 30}, "updatedAt": 25},
        }

        merged = server.merge_snapshots(snap_a, snap_b)
        decks = {d["id"]: d for d in merged["decks"]}
        self.assertEqual(decks["d1"]["name"], "New")
        self.assertEqual(decks["d2"]["deletedAt"], 50)

        card = merged["cards"][0]
        self.assertEqual(card["meaning"], "bền bỉ, kiên cường")
        self.assertEqual(card["audioUs"], "https://www.oxfordlearnersdictionaries.com/us.mp3")
        self.assertEqual(card["imageUrl"], "https://example.org/img.jpg")
        self.assertEqual(card["flashcardSeenCount"], 2)
        self.assertEqual([r["id"] for r in merged["reviewLogs"]], ["r1", "r2"])
        self.assertEqual(merged["settings"]["theme"], "cream")
        self.assertEqual(merged["settings"]["highScores"], {"rain": 120, "catcher": 0, "match": 50, "scramble": 30})

    def test_xlsx_parser_preserves_column_alignment_with_empty_cells(self) -> None:
        raw = build_minimal_xlsx_with_empty_middle_cell()
        rows = server.parse_uploaded_file("vocab.xlsx", raw)
        self.assertEqual(rows, [["ephemeral", "", "phù du"], ["lantern", "n", "đèn lồng"]])

    def test_csv_and_text_parser(self) -> None:
        csv_bytes = "word,meaning,pos\n\"resilient, strong\",\"kiên cường, bền bỉ\",adj\n".encode("utf-8")
        rows = server.parse_uploaded_file("list.csv", csv_bytes)
        self.assertEqual(rows[1], ["resilient, strong", "kiên cường, bền bỉ", "adj"])

        txt_bytes = "tranquil - yên bình\nlantern : đèn lồng\n".encode("utf-8")
        rows_txt = server.parse_uploaded_file("list.txt", txt_bytes)
        self.assertEqual(rows_txt, [["tranquil", "yên bình"], ["lantern", "đèn lồng"]])

    def test_parse_dictionaryapi_entries_extracts_definitions_examples_synonyms(self) -> None:
        fixture = [
            {
                "word": "vivid",
                "phonetics": [
                    {"text": "/ˈvɪvɪd/", "audio": "https://api.dictionaryapi.dev/media/pronunciations/en/vivid-us.mp3"}
                ],
                "meanings": [
                    {
                        "partOfSpeech": "adjective",
                        "synonyms": ["bright", "vivid"],
                        "definitions": [
                            {"definition": "Bright, intense.", "example": "vivid colours", "synonyms": ["brilliant"]},
                            {"definition": "Second sense.", "example": "a vivid memory"},
                        ],
                    },
                    {"partOfSpeech": "noun", "definitions": [{"definition": "A noun sense."}]},
                ],
            }
        ]
        parsed = server.parse_dictionaryapi_entries(fixture, "vivid")
        self.assertEqual(parsed["definitionEn"], "(adjective) Bright, intense.\n(noun) A noun sense.")
        self.assertEqual(parsed["examples"], ["vivid colours", "a vivid memory"])
        self.assertEqual(parsed["synonyms"], ["bright", "brilliant"])
        self.assertEqual(parsed["ipa"], "/ˈvɪvɪd/")
        self.assertTrue(parsed["audioUs"].endswith("vivid-us.mp3"))
        self.assertEqual(parsed["pos"], "adjective")

        empty = server.parse_dictionaryapi_entries({"title": "No Definitions Found"}, "zzz")
        self.assertEqual(empty["definitionEn"], "")
        self.assertEqual(empty["synonyms"], [])

    def test_merge_keeps_definition_fields_from_older_copy(self) -> None:
        older = {"cards": [{"id": "c1", "definitionEn": "(adj) calm", "synonyms": ["calm"], "examples": ["x"], "updatedAt": 1}]}
        newer = {"cards": [{"id": "c1", "definitionEn": "", "synonyms": [], "examples": [], "updatedAt": 2}]}
        merged = server.merge_snapshots(older, newer)
        card = merged["cards"][0]
        self.assertEqual(card["definitionEn"], "(adj) calm")
        self.assertEqual(card["synonyms"], ["calm"])
        self.assertEqual(card["examples"], ["x"])

    def test_merge_preserves_fsrs7_settings_and_bury_suspend_fields(self) -> None:
        custom_w = [round(v + 0.01, 4) for v in server.FSRS7_DEFAULT_WEIGHTS]
        snap_a = {
            "cards": [{"id": "c1", "suspended": False, "buriedUntil": None, "updatedAt": 10}],
            "settings": {"enableFuzz": True, "updatedAt": 10},
        }
        snap_b = {
            "cards": [{"id": "c1", "suspended": True, "buriedUntil": 999999999, "updatedAt": 20}],
            "settings": {
                "fsrsWeights": custom_w,
                "enableFuzz": False,
                "learningSteps": [1, 10, 30],
                "maxInterval": 365,
                "updatedAt": 20,
            },
        }
        merged = server.merge_snapshots(snap_a, snap_b)
        self.assertTrue(merged["cards"][0]["suspended"])
        self.assertEqual(merged["cards"][0]["buriedUntil"], 999999999)
        self.assertEqual(merged["settings"]["fsrsVersion"], 7)
        self.assertEqual(len(merged["settings"]["fsrsWeights"]), 34)
        self.assertEqual(merged["settings"]["fsrsWeights"], custom_w)
        self.assertFalse(merged["settings"]["enableFuzz"])
        self.assertEqual(merged["settings"]["learningSteps"], [1, 10, 30])
        self.assertEqual(merged["settings"]["maxInterval"], 365)

        # Legacy 21-param FSRS-6 arrays auto-migrate to 34-param FSRS-7 defaults
        migrated = server.merge_snapshots({}, {"settings": {"fsrsWeights": [0.3] * 21, "updatedAt": 30}})
        self.assertEqual(len(migrated["settings"]["fsrsWeights"]), 34)
        self.assertEqual(migrated["settings"]["fsrsWeights"], server.FSRS7_DEFAULT_WEIGHTS)

    def test_audio_proxy_ssrf_allowlist(self) -> None:
        self.assertTrue(
            server.is_allowed_audio_url(
                "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/a/app/apple/apple__us_1.mp3"
            )
        )
        self.assertTrue(server.is_allowed_audio_url("https://api.dictionaryapi.dev/media/a.mp3"))
        self.assertFalse(server.is_allowed_audio_url("http://127.0.0.1:8765/api/health"))
        self.assertFalse(server.is_allowed_audio_url("https://evil.example.com/a.mp3"))
        self.assertFalse(server.is_allowed_audio_url("https://oxfordlearnersdictionaries.com.evil.com/a.mp3"))

    def test_http_endpoints_end_to_end(self) -> None:
        static_dir = Path(self.tmpdir.name) / "static"
        static_dir.mkdir()
        (static_dir / "app.js").write_text("export const x = 1;", encoding="utf-8")
        (static_dir / "manifest.webmanifest").write_text('{"name":"LexiVault"}', encoding="utf-8")
        handler = server.make_handler(self.db, static_dir, 0)
        httpd = server.http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        try:
            # Verify MIME header for ES module .js and .webmanifest on Windows
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app.js") as r:
                self.assertIn("application/javascript", r.headers.get("Content-Type", ""))
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/manifest.webmanifest") as r:
                self.assertIn("application/manifest+json", r.headers.get("Content-Type", ""))

            # Verify Render HEAD /api/health returns 200
            head_req = urllib.request.Request(f"http://127.0.0.1:{port}/api/health", method="HEAD")
            with urllib.request.urlopen(head_req) as r:
                self.assertEqual(r.status, 200)

            # Verify SSRF returns 403 over HTTP
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(
                    f"http://127.0.0.1:{port}/api/audio-proxy?url=http://127.0.0.1:80/secret"
                )
            self.assertEqual(ctx.exception.code, 403)

            # Verify parse-file endpoint with xlsx
            b64 = base64.b64encode(build_minimal_xlsx_with_empty_middle_cell()).decode("ascii")
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/parse-file",
                data=json.dumps({"filename": "v.xlsx", "contentBase64": b64}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req) as r:
                body = json.loads(r.read().decode("utf-8"))
                self.assertEqual(body["rows"][0], ["ephemeral", "", "phù du"])

            # Verify register + sync
            req_reg = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/auth/register",
                data=json.dumps({"username": "learner1", "pin": "1234"}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req_reg) as r:
                reg = json.loads(r.read().decode("utf-8"))
            req_sync = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/sync",
                data=json.dumps({"snapshot": {"schemaVersion": 1, "decks": [], "cards": [], "reviewLogs": [], "settings": {"updatedAt": 1}}}).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {reg['token']}",
                },
                method="POST",
            )
            with urllib.request.urlopen(req_sync) as r:
                synced = json.loads(r.read().decode("utf-8"))
                self.assertTrue(synced["ok"])
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_accounts_backup_roundtrip_survives_ephemeral_restart(self) -> None:
        snap = {
            "schemaVersion": 1,
            "decks": [{"id": "d1", "name": "Cloud Deck", "createdAt": 1, "updatedAt": 10, "deletedAt": None}],
            "cards": [],
            "reviewLogs": [],
            "settings": {"theme": "midnight", "updatedAt": 10},
        }
        reg = self.db.register("cloud_user", "9876", snap)
        backup = self.db.export_accounts_payload()
        self.assertEqual(len(backup["accounts"]), 1)

        # Simulate brand-new empty SQLite container on Render restart
        db2_path = Path(self.tmpdir.name) / "fresh_container.sqlite3"
        db2 = server.VaultDatabase(db2_path, enable_cloud_backup=False)
        imported = db2.import_accounts_payload(backup)
        self.assertEqual(imported, 1)

        logged = db2.login("cloud_user", "9876")
        self.assertEqual(logged["token"], reg["token"])
        self.assertEqual(logged["snapshot"]["decks"][0]["name"], "Cloud Deck")

        synced = db2.sync_by_token(reg["token"], None)
        self.assertEqual(synced["username"], "cloud_user")

    def test_deploy_file_collector_allowlist_and_exclusions(self) -> None:
        files = deploy_to_github.collect_deploy_files(server.ROOT_DIR)
        for required in (
            "server.py",
            "render.yaml",
            "requirements.txt",
            "Procfile",
            "static/index.html",
            "static/sw.js",
            "static/manifest.webmanifest",
            "static/icon.svg",
            "static/img/logo-app.webp",
            "static/img/mascots/mascot-cat-hero.webp",
            "static/img/mascots/mascot-cat-hero-sheet.webp",
            "static/img/mascots/mascot-srs.webp",
            "static/img/mascots/mascot-decks.webp",
            "static/img/mascots/mascot-import.webp",
            "static/img/mascots/mascot-stats.webp",
            "static/img/mascots/mascot-arcade.webp",
            "static/js/hero_cat.js",
            "static/js/tori_brand.js",
            "static/cursor/tid-arrow.svg",
            "static/cursor/tid-hand.svg",
            "static/cursor/tid-text.svg",
            "static/js/scene3d.js",
            "static/js/bgm.js",
            "static/js/game_sfx.js",
            "static/js/motion.js",
        ):
            self.assertIn(required, files, f"Missing deploy file: {required}")
        for removed in (
            "static/js/glass.js",
            "static/js/shader3d.js",
            "static/js/shader_gradient.js",
            "static/js/liquid_logo.js",
            "static/js/r3f_studio.js",
            "static/vendor/liquid-glass-js/glass.css",
        ):
            self.assertNotIn(removed, files, f"Obsolete heavy file must not be deployed: {removed}")
        for rel_path in files:
            self.assertFalse(rel_path.startswith("data/"), f"Must never upload data/: {rel_path}")
            self.assertFalse(rel_path.endswith(".sqlite3"), f"Must never upload sqlite3: {rel_path}")
            self.assertFalse(rel_path.endswith(".pyc"), f"Must never upload .pyc: {rel_path}")
            self.assertNotIn("\\", rel_path, f"Paths must use POSIX forward slashes: {rel_path}")

    def test_sanitize_token_strips_ctrl_v_and_quotes(self) -> None:
        self.assertEqual(
            deploy_to_github.sanitize_token("\x16 'ghp_Abc123' \r\n"),
            "ghp_Abc123",
        )
        self.assertEqual(
            deploy_to_github.sanitize_token('Bearer "ghp_XYZ789"'),
            "ghp_XYZ789",
        )

    def test_wikipedia_image_relevance_filters_noise_and_non_nouns(self) -> None:
        good = {
            "type": "standard",
            "title": "Lantern",
            "description": "Portable lighting device",
            "extract": "A lantern is a source of lighting, often portable.",
            "thumbnail": {"source": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/lantern.jpg"},
        }
        self.assertTrue(server.is_relevant_wikipedia_summary(good, "lantern", "noun"))
        self.assertFalse(server.is_relevant_wikipedia_summary(good, "lantern", "adjective"))
        self.assertFalse(server.is_relevant_wikipedia_summary(good, "lantern", "verb"))
        self.assertFalse(
            server.is_relevant_wikipedia_summary({**good, "type": "disambiguation"}, "lantern", "noun")
        )
        self.assertFalse(
            server.is_relevant_wikipedia_summary(
                {**good, "description": "2019 American horror film"}, "lantern", "noun"
            )
        )
        self.assertFalse(
            server.is_relevant_wikipedia_summary(
                {**good, "description": "Song by a British band"}, "lantern", "noun"
            )
        )
        self.assertFalse(
            server.is_relevant_wikipedia_summary(
                {**good, "thumbnail": {"source": "https://upload.wikimedia.org/wikipedia/commons/Flag_of_Japan.svg"}},
                "lantern",
                "noun",
            )
        )

    def test_openverse_scoring_prefers_relevant_photograph_and_skips_noise(self) -> None:
        photo = {
            "url": "https://images.example.org/red-lantern.jpg",
            "thumbnail": "https://api.openverse.org/v1/images/123/thumb/",
            "title": "Red lantern at night",
            "tags": [{"name": "lantern"}, {"name": "light"}],
            "category": "photograph",
            "width": 1200,
            "height": 800,
        }
        untitled = {
            "url": "https://images.example.org/misc.png",
            "title": "Untitled",
            "tags": [],
            "category": "illustration",
            "width": 600,
            "height": 600,
        }
        logo_noise = {
            "url": "https://images.example.org/company-logo.png",
            "title": "Lantern logo diagram",
            "tags": [],
            "category": "illustration",
            "width": 600,
            "height": 600,
        }
        tiny = {
            "url": "https://images.example.org/tiny.jpg",
            "title": "lantern",
            "category": "photograph",
            "width": 80,
            "height": 80,
        }

        scored_photo = server.score_openverse_item(photo, ["lantern"])
        scored_untitled = server.score_openverse_item(untitled, ["lantern"])
        self.assertIsNotNone(scored_photo)
        self.assertIsNotNone(scored_untitled)
        assert scored_photo is not None and scored_untitled is not None
        self.assertEqual(scored_photo[1], "https://images.example.org/red-lantern.jpg")
        self.assertGreater(scored_photo[0], scored_untitled[0])
        self.assertIsNone(server.score_openverse_item(logo_noise, ["lantern"]))
        self.assertIsNone(server.score_openverse_item(tiny, ["lantern"]))

    def test_http_search_images_validation(self) -> None:
        static_dir = Path(self.tmpdir.name) / "static_img"
        static_dir.mkdir()
        handler = server.make_handler(self.db, static_dir, 0)
        httpd = server.http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        try:
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/api/search-images")
            self.assertEqual(ctx.exception.code, 400)
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_sync_recovers_from_gist_when_accounts_empty(self) -> None:
        # Prepare a backup snapshot from a populated database
        src_db_path = Path(self.tmpdir.name) / "src.sqlite3"
        src_db = server.VaultDatabase(src_db_path, enable_cloud_backup=False)
        reg = src_db.register("recover_user", "1234", {"decks": [], "cards": [], "reviewLogs": [], "settings": {"updatedAt": 1}})
        payload = src_db.export_accounts_payload()

        # Simulate a fresh container whose initial boot restore failed transiently
        fresh_db_path = Path(self.tmpdir.name) / "fresh_recover.sqlite3"
        fresh_db = server.VaultDatabase(fresh_db_path, enable_cloud_backup=False)
        fresh_db._backup_token = "fake_token_for_test"
        restore_calls = 0

        def fake_restore() -> None:
            nonlocal restore_calls
            restore_calls += 1
            fresh_db.import_accounts_payload(payload)

        fresh_db._restore_from_gist_if_empty = fake_restore  # type: ignore[method-assign]
        res = fresh_db.sync_by_token(reg["token"], None)
        self.assertTrue(res["ok"])
        self.assertEqual(res["username"], "recover_user")
        self.assertEqual(restore_calls, 1)

    def test_merge_preserves_audio_volume_and_autoplay_settings(self) -> None:
        older = {"settings": {"audioVolume": 0.9, "autoPlayAudio": True, "updatedAt": 10}}
        newer = {"settings": {"audioVolume": 0.35, "autoPlayAudio": False, "updatedAt": 25}}
        merged = server.merge_snapshots(older, newer)
        self.assertAlmostEqual(merged["settings"]["audioVolume"], 0.35)
        self.assertFalse(merged["settings"]["autoPlayAudio"])

        # Clamp out-of-range volume values cleanly
        clamped = server.merge_snapshots({}, {"settings": {"audioVolume": 2.4, "updatedAt": 30}})
        self.assertAlmostEqual(clamped["settings"]["audioVolume"], 1.0)
        clamped_low = server.merge_snapshots({}, {"settings": {"audioVolume": -0.5, "updatedAt": 30}})
        self.assertAlmostEqual(clamped_low["settings"]["audioVolume"], 0.0)

    def test_merge_preserves_srs_formats_pixel_toggles_and_strips_obsolete_fx(self) -> None:
        merged = server.merge_snapshots(
            {
                "settings": {
                    "theme": "fjord",
                    "srsReviewFormats": ["flashcard"],
                    "enablePixelCursor": True,
                    "enablePixelBursts": True,
                    "enableShader3d": True,
                    "shaderGradient": {"preset": "auto"},
                    "liquidLogo": {"patternScale": 2},
                    "glassParams": {"blurRadius": 3.2},
                    "updatedAt": 10,
                }
            },
            {
                "settings": {
                    "theme": "midnight",
                    "srsReviewFormats": ["typing", "quiz", "invalid", "typing"],
                    "enablePixelCursor": False,
                    "enablePixelBursts": False,
                    "enableShader3d": False,
                    "shaderGradient": {"preset": "aurora"},
                    "liquidLogo": {"speed": 0.6},
                    "glassParams": {"blurRadius": 2.2},
                    "updatedAt": 20,
                }
            },
        )
        self.assertEqual(merged["settings"]["theme"], "cosmos")
        self.assertEqual(merged["settings"]["srsReviewFormats"], ["typing", "quiz"])
        self.assertFalse(merged["settings"]["enablePixelCursor"])
        self.assertFalse(merged["settings"]["enablePixelBursts"])
        self.assertNotIn("enableShader3d", merged["settings"])
        self.assertNotIn("shaderGradient", merged["settings"])
        self.assertNotIn("liquidLogo", merged["settings"])
        self.assertNotIn("glassParams", merged["settings"])

    def test_hero_cat_mode_normalization_and_merge(self) -> None:
        merged = server.merge_snapshots(
            {"settings": {"heroCatMode": "yarn", "updatedAt": 10}},
            {"settings": {"heroCatMode": "butterfly", "updatedAt": 25}},
        )
        self.assertEqual(merged["settings"]["heroCatMode"], "butterfly")
        fallback = server.merge_snapshots(
            {}, {"settings": {"heroCatMode": "invalid_cat", "updatedAt": 5}}
        )
        self.assertEqual(fallback["settings"]["heroCatMode"], "random")

    def test_google_config_and_multi_device_google_login_preserves_token(self) -> None:
        cid = "1234567890-abcdef.apps.googleusercontent.com"
        saved = self.db.set_google_client_id(cid)
        self.assertEqual(saved, cid)
        self.assertEqual(self.db.get_google_client_id(), cid)

        with self.assertRaises(ValueError):
            self.db.set_google_client_id("not-a-valid-client-id")

        # Export & import roundtrip preserves google_client_id in meta
        payload = self.db.export_accounts_payload()
        self.assertEqual(payload["meta"]["google_client_id"], cid)
        db2_path = Path(self.tmpdir.name) / "fresh_google_meta.sqlite3"
        db2 = server.VaultDatabase(db2_path, enable_cloud_backup=False)
        db2.import_accounts_payload(payload)
        self.assertEqual(db2.get_google_client_id(), cid)

        # Device 1 (Laptop) signs in with Google
        profile = {
            "sub": "109876543210987654321",
            "email": "learner@gmail.com",
            "name": "Minh Learner",
            "picture": "https://lh3.googleusercontent.com/a/avatar",
            "aud": cid,
        }
        res_laptop = self.db.login_with_google(
            profile,
            {"decks": [{"id": "d_lap", "name": "Laptop Deck", "createdAt": 1, "updatedAt": 10, "deletedAt": None}]},
        )
        self.assertTrue(res_laptop["ok"])
        self.assertEqual(res_laptop["authProvider"], "google")
        self.assertEqual(res_laptop["email"], "learner@gmail.com")
        laptop_token = res_laptop["token"]

        # Device 2 (Phone) signs in with same Google account -> merges decks & keeps same token!
        res_phone = self.db.login_with_google(
            profile,
            {"decks": [{"id": "d_mob", "name": "Mobile Deck", "createdAt": 2, "updatedAt": 20, "deletedAt": None}]},
        )
        self.assertEqual(res_phone["token"], laptop_token)
        deck_ids = {d["id"] for d in res_phone["snapshot"]["decks"]}
        self.assertEqual(deck_ids, {"d_lap", "d_mob"})

    def test_gist_restore_merges_missing_account_even_when_db_not_empty(self) -> None:
        # Source backup contains user_a and user_b
        src_db = server.VaultDatabase(Path(self.tmpdir.name) / "src_multi.sqlite3", enable_cloud_backup=False)
        reg_a = src_db.register("user_a", "1111")
        reg_b = src_db.register("user_b", "2222")
        payload = src_db.export_accounts_payload()

        # Target DB already has user_a (COUNT(*) == 1 > 0), but is missing user_b
        dst_db = server.VaultDatabase(Path(self.tmpdir.name) / "dst_multi.sqlite3", enable_cloud_backup=False)
        dst_db.register("user_a", "1111")
        dst_db._backup_token = "fake_token"
        dst_db._restore_from_gist_if_empty = lambda: dst_db.import_accounts_payload(payload)  # type: ignore[method-assign]

        # Syncing user_b must trigger Gist merge even though COUNT(*) > 0!
        res_b = dst_db.sync_by_token(reg_b["token"], None)
        self.assertTrue(res_b["ok"])
        self.assertEqual(res_b["username"], "user_b")
        self.assertEqual(reg_a["username"], "user_a")

    def test_bilingual_image_plan_disambiguates_homonyms_and_adjectives(self) -> None:
        vi_p, vi_all = server.clean_vietnamese_meaning("(n) bờ sông, bờ hồ (nghĩa đen)")
        self.assertEqual(vi_p, "bờ sông")
        self.assertIn("bờ hồ", vi_all)

        # Homonym disambiguation: "bank" + "bờ sông" (vi_en="riverside") must NOT query "bank riverside"
        plan_river = server.build_bilingual_image_plan(
            word="bank", meaning="bờ sông", pos="noun", vi_en_override="riverside"
        )
        self.assertTrue(plan_river["disambiguated"])
        self.assertIn("riverside", plan_river["primary_en"])
        self.assertNotIn("bank", plan_river["primary_en"])
        self.assertIn("bờ sông", plan_river["vi_query"])

        # Same word with financial meaning keeps "bank"
        plan_fin = server.build_bilingual_image_plan(
            word="bank", meaning="ngân hàng", pos="noun", vi_en_override="bank"
        )
        self.assertFalse(plan_fin["disambiguated"])
        self.assertIn("bank", plan_fin["primary_en"])
        self.assertIn("ngân hàng", plan_fin["vi_query"])

        # Adjective visual enrichment combines EN word + VI translation + synonyms/definition cues
        plan_adj = server.build_bilingual_image_plan(
            word="tranquil",
            meaning="yên bình, thanh bình",
            pos="adjective",
            definition_en="(adjective) Calm peaceful lake waters.",
            synonyms=["calm", "serene"],
            vi_en_override="peaceful",
        )
        self.assertIn("tranquil", plan_adj["primary_en"])
        self.assertIn("peaceful", plan_adj["primary_en"])
        self.assertIn("scene", plan_adj["primary_en"])
        self.assertIn("yên bình", plan_adj["vi_query"])

    def test_merge_preserves_bgm_and_ui_sfx_settings(self) -> None:
        merged = server.merge_snapshots(
            {
                "settings": {
                    "bgmEnabled": False,
                    "bgmTrack": "fall_rain",
                    "bgmVolume": 0.3,
                    "bgmRainOverlay": True,
                    "enableUiSfx": True,
                    "updatedAt": 10,
                }
            },
            {
                "settings": {
                    "bgmEnabled": True,
                    "bgmTrack": "vn_thang_tu",
                    "bgmVolume": 0.55,
                    "bgmRainOverlay": False,
                    "bgmYoutubeUrl": "https://youtu.be/dQw4w9WgXcQ",
                    "enableUiSfx": False,
                    "updatedAt": 30,
                }
            },
        )
        self.assertTrue(merged["settings"]["bgmEnabled"])
        self.assertEqual(merged["settings"]["bgmTrack"], "vn_thang_tu")
        self.assertAlmostEqual(merged["settings"]["bgmVolume"], 0.55)
        self.assertFalse(merged["settings"]["bgmRainOverlay"])
        self.assertEqual(merged["settings"]["bgmYoutubeUrl"], "https://youtu.be/dQw4w9WgXcQ")
        self.assertFalse(merged["settings"]["enableUiSfx"])

        # Invalid track falls back cleanly to fall_rain and clamps volume
        clamped = server.merge_snapshots(
            {}, {"settings": {"bgmTrack": "unknown_song", "bgmVolume": 9.9, "updatedAt": 5}}
        )
        self.assertEqual(clamped["settings"]["bgmTrack"], "fall_rain")
        self.assertAlmostEqual(clamped["settings"]["bgmVolume"], 1.0)


if __name__ == "__main__":
    unittest.main()
