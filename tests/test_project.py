import http.client
import json
import re
import sys
import threading
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import server  # noqa: E402


def parse_i18n_tables():
    source = (ROOT / "i18n.js").read_text(encoding="utf-8")
    iface = re.search(r"const interfaceMessages = `([\s\S]*?)`;", source).group(1)
    stat = re.search(r"const statusMessages = `([\s\S]*?)`;", source).group(1)
    rows = [line.split("|") for line in (iface + stat).strip().splitlines() if line.strip()]
    return rows, iface, stat


class ServerHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        class TestHandler(server.Handler):
            ui_languages = ('ru-RU', 'en"x<y>&z')

        cls.httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), TestHandler)
        cls.port = cls.httpd.server_port
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def request(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request("GET", path)
            resp = conn.getresponse()
            body = resp.read()
            return resp.status, dict(resp.headers), body
        finally:
            conn.close()

    def test_all_assets_served_with_security_headers(self):
        for route, (_, expected_type) in server.ASSETS.items():
            with self.subTest(route=route):
                status, headers, body = self.request(route)
                self.assertEqual(status, 200)
                self.assertEqual(headers.get("Content-Type"), expected_type)
                self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")
                csp = headers.get("Content-Security-Policy", "")
                self.assertIn("default-src 'none'", csp)
                self.assertIn("worker-src 'self'", csp)
                self.assertGreater(len(body), 0)

    def test_query_strings_work(self):
        for route in ("/?v=123", "/app.js?cache=1", "/photo-worker.js?t=2", "/locale-packs.js?v=1"):
            with self.subTest(route=route):
                status, _, _ = self.request(route)
                self.assertEqual(status, 200)

    def test_locale_packs_wrapper_and_system_language_escaping(self):
        status, _, js_body = self.request("/locale-packs.js")
        self.assertEqual(status, 200)
        text = js_body.decode("utf-8")
        self.assertTrue(text.startswith("const expandedLocales = "))
        self.assertTrue(text.endswith(";"))

        status, _, html_body = self.request("/")
        self.assertEqual(status, 200)
        html_text = html_body.decode("utf-8")
        self.assertIn('name="scriptor-system-languages" content="ru-RU en&quot;x&lt;y&gt;&amp;z"', html_text)

    def test_unknown_and_traversal_paths_return_404(self):
        for route in ("/missing.js", "/../README.md", "/%2e%2e/README.md", "/version.json"):
            with self.subTest(route=route):
                status, _, _ = self.request(route)
                self.assertEqual(status, 404)


class AssetAndVersionTests(unittest.TestCase):
    def test_asset_parity_across_targets(self):
        index_html = (ROOT / "index.html").read_text(encoding="utf-8")
        refs = re.findall(r'<script\s+src="(/[^"]+)"', index_html) + re.findall(
            r'<link\s+rel="(?:stylesheet|icon)"\s+href="(/[^"]+)"', index_html
        )
        self.assertIn("/photo-worker.js", refs)

        for ref in refs:
            self.assertIn(ref, server.ASSETS, f"Missing in server.py ASSETS: {ref}")

        build_desktop = (ROOT / "build-desktop.ps1").read_text(encoding="utf-8")
        build_android = (ROOT / "build-android.ps1").read_text(encoding="utf-8")
        main_activity = (ROOT / "android/src/com/cybergamepire/scriptor/MainActivity.java").read_text(encoding="utf-8")

        for ref in refs:
            name = ref.lstrip("/")
            if name != "locale-packs.js":
                self.assertIn(f"'{name}'", build_desktop, f"Missing in build-desktop.ps1: {name}")
            if name not in ("locale-packs.js", "favicon.ico", "index.html"):
                self.assertIn(f"'{name}'", build_android, f"Missing in build-android.ps1: {name}")
            self.assertIn(f'"{name}"', main_activity, f"Missing in MainActivity.java assetType: {name}")

    def test_version_consistency(self):
        version_data = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
        version = version_data["version"]
        version_code = str(version_data["androidVersionCode"])

        iss = (ROOT / "Scriptor.iss").read_text(encoding="utf-8")
        self.assertIn(f'#define AppVersion "{version}"', iss)

        win_manifest = ET.fromstring((ROOT / "windows/Scriptor.manifest").read_text(encoding="utf-8"))
        ident = win_manifest.find("{urn:schemas-microsoft-com:asm.v1}assemblyIdentity")
        self.assertIsNotNone(ident)
        self.assertEqual(ident.attrib.get("version"), f"{version}.0")

        android_manifest = ET.fromstring((ROOT / "android/AndroidManifest.xml").read_text(encoding="utf-8"))
        ns = "{http://schemas.android.com/apk/res/android}"
        self.assertEqual(android_manifest.attrib.get(f"{ns}versionName"), version)
        self.assertEqual(android_manifest.attrib.get(f"{ns}versionCode"), version_code)


class I18nIntegrityTests(unittest.TestCase):
    def test_i18n_tables_and_locale_packs(self):
        rows, iface, stat = parse_i18n_tables()
        keys = [r[0] for r in rows]
        self.assertEqual(len(keys), len(set(keys)), "Duplicate keys found in i18n.js")
        for row in rows:
            self.assertEqual(len(row), 6, f"Expected 6 columns for key: {row[0]}")

        packs = json.loads((ROOT / "locale-packs.json").read_text(encoding="utf-8"))
        key_set = set(keys)
        placeholder_re = re.compile(r"\{(\w+)\}")

        for row in rows:
            expected = set(placeholder_re.findall(row[0]))
            for idx, translation in enumerate(row[1:], start=1):
                self.assertEqual(
                    set(placeholder_re.findall(translation)),
                    expected,
                    f"Placeholder mismatch in built-in translation col {idx} for {row[0]}",
                )

        for lang, pack in packs.items():
            msgs = pack.get("messages", {})
            extra = set(msgs.keys()) - key_set
            self.assertEqual(extra, set(), f"Extra unused keys in locale {lang}: {extra}")
            for key, translation in msgs.items():
                self.assertEqual(
                    set(placeholder_re.findall(translation)),
                    set(placeholder_re.findall(key)),
                    f"Placeholder mismatch in locale {lang} for {key}",
                )

        js_files = ["app.js", "photo.js", "printing.js", "profiles.js", "android/assets/android.js"]
        for fn in js_files:
            src = (ROOT / fn).read_text(encoding="utf-8")
            for match in re.finditer(r'(?:^|[^\w$])t\(\s*"([^"]+)"|\bsetUiMessage\([^,]+,\s*"([^"]+)"', src):
                key = match.group(1) or match.group(2)
                if key:
                    self.assertIn(key, key_set, f"Missing i18n key in {fn}: {key}")

        corpus_files = [
            "index.html",
            "app.js",
            "photo.js",
            "photo-worker.js",
            "printing.js",
            "profiles.js",
            "notebook.js",
            "i18n.js",
            "android/assets/android.js",
        ]
        corpus = "\n".join((ROOT / f).read_text(encoding="utf-8") for f in corpus_files)
        corpus = corpus.replace(iface, "").replace(stat, "")
        unused = [k for k in keys if k not in corpus]
        self.assertEqual(unused, [], f"Unused i18n keys remain: {unused}")


class SecurityAndRegressionTests(unittest.TestCase):
    def test_notebook_null_safety_guards(self):
        src = (ROOT / "notebook.js").read_text(encoding="utf-8")
        self.assertIn("if (count < 2 || extent <= 0 || !parts.length) return null;", src)
        self.assertIn("if (!x || !y) return null;", src)

    def test_app_and_printing_optimizations(self):
        app_src = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("const glyphAnchors = new WeakMap();", app_src)
        self.assertIn("glyphAnchors.set(glyph.image", app_src)
        self.assertIn("function scheduleSaveDraft()", app_src)
        self.assertIn("scheduleSaveDraft();", app_src)
        self.assertIn("pagehide", app_src)

        printing_src = (ROOT / "printing.js").read_text(encoding="utf-8")
        self.assertIn("scheduleSaveDraft();", printing_src)

    def test_photo_worker_and_streaming_zip(self):
        photo_src = (ROOT / "photo.js").read_text(encoding="utf-8")
        self.assertIn('new Worker("/photo-worker.js")', photo_src)
        self.assertIn("scriptorAndroidOpenStream", photo_src)
        # Ensure reusable warp TypedArrays are not transferred/detached.
        self.assertNotIn("horizontalWarp.buffer", photo_src)
        self.assertNotIn("verticalWarp.buffer", photo_src)

    def test_windows_and_android_hardening(self):
        cs = (ROOT / "windows/Scriptor.cs").read_text(encoding="utf-8")
        self.assertIn("Content-Security-Policy:", cs)
        self.assertIn("worker-src 'self'", cs)
        self.assertIn("HashesEqual", cs)
        self.assertIn("EscapeAttribute", cs)
        self.assertNotIn("[assembly: AssemblyVersion(", cs)
        self.assertNotIn("[assembly: AssemblyFileVersion(", cs)

        manifest = (ROOT / "android/AndroidManifest.xml").read_text(encoding="utf-8")
        self.assertIn(
            'android:configChanges="keyboardHidden|orientation|screenSize|screenLayout|smallestScreenSize|uiMode"',
            manifest,
        )

        java = (ROOT / "android/src/com/cybergamepire/scriptor/MainActivity.java").read_text(encoding="utf-8")
        self.assertIn("worker-src 'self';", java)
        self.assertIn('case "photo-worker.js":', java)

    def test_realism_and_open_source_infrastructure(self):
        license_text = (ROOT / "LICENSE").read_text(encoding="utf-8")
        self.assertIn("GNU GENERAL PUBLIC LICENSE", license_text)
        self.assertIn("Version 3, 29 June 2007", license_text)

        build_all = (ROOT / "build-all.ps1").read_text(encoding="utf-8")
        self.assertIn("SHA256SUMS.txt", build_all)
        self.assertIn("build-desktop.ps1", build_all)
        self.assertIn("build-installer.ps1", build_all)
        self.assertIn("build-android.ps1", build_all)

        ci_yml = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        self.assertIn("build-desktop.ps1", ci_yml)
        self.assertIn("build-installer.ps1", ci_yml)
        self.assertIn("build-android.ps1", ci_yml)

        rel_yml = (ROOT / ".github/workflows/release.yml").read_text(encoding="utf-8")
        self.assertIn("attest-build-provenance", rel_yml)
        self.assertIn("SHA256SUMS.txt", rel_yml)

        app_src = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("const glyphDeforms = new WeakMap();", app_src)
        self.assertIn("function deformGlyph(", app_src)
        self.assertIn("profile-active", app_src)

        worker_src = (ROOT / "photo-worker.js").read_text(encoding="utf-8")
        self.assertIn("function estimatePhotoOptics(", worker_src)
        self.assertIn("baseData", worker_src)

        index_html = (ROOT / "index.html").read_text(encoding="utf-8")
        for control_id in (
            "editor-zoom-out",
            "editor-zoom-reset",
            "editor-zoom-in",
            "photo-mark-zoom-out",
            "photo-mark-zoom-reset",
            "photo-mark-zoom-in",
            "photo-zoom-out",
            "photo-zoom-reset",
            "photo-zoom-in",
        ):
            self.assertIn(f'id="{control_id}"', index_html)

        self.assertIn("applyEditorZoom", app_src)
        photo_src = (ROOT / "photo.js").read_text(encoding="utf-8")
        self.assertIn("applyPhotoZoom", photo_src)
        css_src = (ROOT / "style.css").read_text(encoding="utf-8")
        self.assertIn("--editor-cols", css_src)
        self.assertIn("--editor-max-width", css_src)
        self.assertIn("--photo-zoom", css_src)


if __name__ == "__main__":
    unittest.main()
