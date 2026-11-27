"""Render the vector header with browser filters intact, without editing its pixels.

Requires playwright and Chrome/Chromium; CHROME_PATH overrides the executable.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
chrome = os.environ.get('CHROME_PATH', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe')
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=chrome, headless=True)
    page = browser.new_page(viewport={'width': 1229, 'height': 178}, device_scale_factor=2)
    page.goto((root / 'assets/templates/header.svg').as_uri())
    page.screenshot(path=str(root / 'assets/templates/header-print.png'))
    browser.close()
