"""Optional integration check against a running A4 app and its real scraper.

Run npm start, then: python tests/check-live-link.py
Requires playwright, pymupdf, pillow and zxing-cpp. No mocked source data.
"""
import base64
import json
import os
from pathlib import Path
from PIL import Image
import pymupdf
import zxingcpp
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
output = root / 'output' / 'pdf'
output.mkdir(parents=True, exist_ok=True)
base = os.environ.get('A4_BASE_URL', 'http://127.0.0.1:8123')
link = os.environ.get('A4_REPORT_URL', 'https://cd.leg.br/CDRedes1_Semana47')
chrome = os.environ.get('CHROME_PATH', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=chrome, headless=True)
    page = browser.new_page(viewport={'width': 1200, 'height': 1050})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base)
    page.locator('#url').fill(link)
    with page.expect_response(lambda response: '/api/scrape' in response.url, timeout=120000) as source_response:
        page.locator('#generate').click()
    imported = source_response.value.json()
    assert source_response.value.ok, imported
    assert imported['source']['url'] == link
    page.wait_for_function("document.getElementById('status').classList.contains('error') || !document.getElementById('print').disabled", timeout=30000)
    assert 'error' not in page.locator('#status').get_attribute('class'), page.locator('#status').inner_text()
    assert page.locator('#output .report-page').count() >= 4
    assert len(imported['report']['details']) == 5
    assert page.locator('#output .report-chart-row').count() == 15
    header_links = page.locator('#output .report-page > .report-header[href]')
    assert header_links.count() == page.locator('#output .report-page').count()
    assert all(header_links.nth(index).get_attribute('href') == link for index in range(header_links.count()))
    assert page.locator('#output .report-qr a').count() == 0
    assert page.locator('[data-key="totalEngagement"]').input_value() == str(imported['report']['totalEngagement'])
    assert page.locator('#load-example, input[type=file]').count() == 0
    qr = page.locator('.report-qr img').first.get_attribute('src')
    qr_path = output / 'qr-link-real.png'
    qr_path.write_bytes(base64.b64decode(qr.split(',')[1]))
    decoded = zxingcpp.read_barcode(Image.open(qr_path))
    assert decoded and decoded.text == link, decoded
    page.screenshot(path=str(output / 'interface-importacao-link.png'), full_page=False)
    page.locator('#output .report-page').first.screenshot(path=str(output / 'primeira-pagina-link.png'))
    with page.expect_download(timeout=60000) as pdf_info:
        page.locator('#download-pdf').click()
    pdf_path = output / 'relatorio-extraido-do-link.pdf'
    pdf_info.value.save_as(str(pdf_path))
    with pymupdf.open(pdf_path) as pdf:
        assert len(pdf) == page.locator('#output .report-page').count()
        for index, sheet in enumerate(pdf):
            header_links_in_pdf = [item for item in sheet.get_links() if item.get('uri') == link and item['from'].y1 < 90]
            assert len(header_links_in_pdf) == 1
            assert header_links_in_pdf[0]['from'].width > sheet.rect.width * .98
            assert header_links_in_pdf[0]['from'].height > 80
            sheet.get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5)).save(output / f'link-real-pagina-{index + 1}.png')
        pages = len(pdf)
    assert not errors, errors
    result = {'source': imported['source'], 'engagement': imported['report']['totalEngagement'], 'posts': imported['report']['totalPosts'], 'growth': imported['report']['growth'], 'proposals': 5, 'pages': pages, 'qrDecodedToSource': True, 'browserErrors': errors}
    (output / 'live-checks.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(result, ensure_ascii=False))
    browser.close()
