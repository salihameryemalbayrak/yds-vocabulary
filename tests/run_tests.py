"""Web uygulamasının otomatik testleri (WebKit = Safari motoru + Chrome).

Kullanım (proje kökünden):
  python3 -m http.server 8766 --bind 127.0.0.1 &      # proje kökünü yayınla
  .venv/bin/python tests/run_tests.py
  kill %1

Gerekenler: .venv içinde playwright + `python -m playwright install webkit`; Chrome /Applications'ta.
tests/test.html uygulamayı (docs/index.html) bir iframe içinde açar ve tıklamaları kodla yapar.
"""
import sys
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8766/tests/test.html"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

failed = 0
with sync_playwright() as p:
    for name, launch in [("WebKit (Safari)", lambda: p.webkit.launch()),
                         ("Chrome", lambda: p.chromium.launch(executable_path=CHROME))]:
        b = launch(); pg = b.new_page()
        pg.goto(URL)
        pg.wait_for_function("document.getElementById('out').textContent !== 'running'", timeout=180000)
        lines = pg.inner_text("#out").splitlines()
        print(f"== {name}: {lines[0]}")
        for l in lines[1:]:
            if l.startswith("FAIL"):
                failed += 1
                print("  ", l[:300])
        b.close()
sys.exit(1 if failed else 0)
