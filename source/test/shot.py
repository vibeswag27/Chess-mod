# Screenshot a local HTML file. Usage: python3 test/shot.py <file.html> <out.png> [width] [height]
import sys, pathlib
from playwright.sync_api import sync_playwright

src = pathlib.Path(sys.argv[1]).resolve()
out = sys.argv[2]
w = int(sys.argv[3]) if len(sys.argv) > 3 else 1280
h = int(sys.argv[4]) if len(sys.argv) > 4 else 800
with sync_playwright() as p:
    try:
        browser = p.chromium.launch()
    except Exception:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2)
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(src.as_uri())
    page.wait_for_timeout(400)
    page.screenshot(path=out, full_page=True)
    browser.close()
    for e in errors:
        print('console error:', e)
print('wrote', out)
