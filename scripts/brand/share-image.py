"""
Renders scripts/brand/share-image.html to public/share/unplayed-share.jpg (1200x630).

Needs Python Playwright and Pillow:
    pip install playwright pillow && python3 -m playwright install chromium
Run from the repo root:
    python3 scripts/brand/share-image.py
"""
from io import BytesIO
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
src = root / 'scripts' / 'brand' / 'share-image.html'
out = root / 'public' / 'share' / 'unplayed-share.jpg'

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 1200, 'height': 630})
    page.goto(src.as_uri())
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(300)
    shot = page.locator('#card').screenshot()
    browser.close()

out.parent.mkdir(parents=True, exist_ok=True)
Image.open(BytesIO(shot)).convert('RGB').save(out, quality=86, optimize=True, progressive=True)
print('wrote', out, out.stat().st_size, 'bytes')
