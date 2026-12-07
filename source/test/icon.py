# Draws the home-screen icon from the game's own piece art and saves it at the three sizes the app needs.
# Usage: python3 test/icon.py   (writes icon-512.png, icon-192.png and icon-180.png into the repository root)
import pathlib, subprocess
from playwright.sync_api import sync_playwright

src = pathlib.Path(__file__).resolve().parent.parent
site = src.parent
art = subprocess.run(['node', '-e', "process.stdout.write(require('./src/pieces.js').svg('LI', 'w'))"], cwd=src, capture_output=True, text=True, check=True).stdout
css = (src / 'src' / 'pieces.css').read_text()
html = f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
:root{{--bone:#e9e3d5;--bone-shade:#bbb3a2;--ink:#15121c;--wisp:#8fe5db;--ember:#ff5c4d;--ash:#9b93b2}}
html,body{{margin:0;background:#1f1c2a}}
.icon{{position:relative;width:100vw;height:100vw;overflow:hidden;
  background:radial-gradient(circle at 50% 44%,rgba(143,229,219,.20) 0%,rgba(143,229,219,0) 46%),conic-gradient(#2c2839 0 25%,#1f1c2a 0 50%,#2c2839 0 75%,#1f1c2a 0)}}
.icon svg{{position:absolute;left:7%;top:5%;width:86%;height:86%}}
{css}</style></head><body><div class="icon">{art}</div></body></html>'''
(src / 'out').mkdir(exist_ok=True)
page_file = src / 'out' / 'icon.html'
page_file.write_text(html)
with sync_playwright() as p:
    try: browser = p.chromium.launch()
    except Exception: browser = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    page = browser.new_page(device_scale_factor=1)
    for n in (512, 192, 180):
        page.set_viewport_size({'width': n, 'height': n})
        page.goto(page_file.as_uri())
        page.screenshot(path=str(site / f'icon-{n}.png'), clip={'x': 0, 'y': 0, 'width': n, 'height': n})
        print('wrote', f'icon-{n}.png')
    browser.close()
