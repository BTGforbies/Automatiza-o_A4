"""Browser checks for the A4 output. Requires playwright and a local Chrome/Chromium.

Run from the project root: python tests/check-layout.py
The script serves the project locally and writes review artifacts under output/.
"""
import functools
import http.server
import json
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
output = root / 'output' / 'pdf'
output.mkdir(parents=True, exist_ok=True)
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}'
chrome = os.environ.get('CHROME_PATH', r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe')

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=chrome, headless=True)
    page = browser.new_page(viewport={'width': 1100, 'height': 1000}, device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    results = {}
    for mode in ['normal', 'long', 'hostile']:
        page.emulate_media(media='screen')
        page.goto(base + '/tests/layout.html' + (f'?mode={mode}' if mode != 'normal' else ''))
        page.wait_for_function("document.body.dataset.ready !== undefined")
        result = json.loads(page.locator('#result').inner_text())
        assert not result['overflows'], result
        for key in ['fixedIntroduction', 'fixedMethodology', 'evolutionComplete', 'panoramaComplete', 'contextsComplete', 'textEscaped']:
            assert result[key], (mode, key, result)
        assert not result['emptyPages'], result
        assert result['chartRows'] == 15, result
        assert result['qrCodes'] == result['pageCount'], result
        if mode == 'normal':
            assert result['pageCount'] == 4, result
        page.emulate_media(media='print')
        page.pdf(path=str(output / ('previa-modelo-a4.pdf' if mode == 'normal' else f'teste-{mode}.pdf')), print_background=True, prefer_css_page_size=True)
        results[mode] = {key: value for key, value in result.items() if key != 'blocks'}

    # Exercise the actual editor and preview using the same UI that the user uses.
    page.emulate_media(media='screen')
    page.goto(base + '/index.html')
    page.get_by_role('button', name='Testar com dados do modelo').click()
    page.locator('#editor').wait_for(state='visible')
    page.get_by_role('button', name='Atualizar prévia A4').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('#output .report-page').count() == 4
    page.emulate_media(media='print')
    page.pdf(path=str(output / 'previa-modelo-a4.pdf'), print_background=True, prefer_css_page_size=True)
    page.emulate_media(media='screen')
    page.locator('[data-key="details.0.context"]').fill('Texto revisado pelo usuário para verificar o fluxo da saída.')
    assert page.locator('#print').is_disabled()
    page.get_by_role('button', name='Atualizar prévia A4').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert 'Texto revisado pelo usuário' in page.locator('#output').inner_text()
    assert not errors, errors
    results['application'] = {'exampleLoaded': True, 'textEdited': True, 'previewUpdated': True, 'browserErrors': errors}
    print(json.dumps(results, ensure_ascii=False, indent=2))
    (output / 'checks.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
    browser.close()
server.shutdown()
