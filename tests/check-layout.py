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
import pymupdf
from PIL import Image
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
    for mode in ['normal', 'long', 'hostile', 'uppercase', 'wide']:
        page.emulate_media(media='screen')
        page.goto(base + '/tests/layout.html' + (f'?mode={mode}' if mode != 'normal' else ''))
        page.wait_for_function("document.body.dataset.ready !== undefined")
        result = json.loads(page.locator('#result').inner_text())
        assert not result['overflows'], result
        for key in ['fixedIntroduction', 'fixedMethodology', 'evolutionMatchesBoundedText', 'panoramaMatchesBoundedText', 'contextsComplete', 'textEscaped', 'coverOnFirstPage', 'coverCharsWithinLimits', 'coverFitsRules']:
            assert result[key], (mode, key, result)
        assert not result['emptyPages'], result
        assert result['chartRows'] == 15, result
        assert result['qrCodes'] == result['pageCount'], result
        if mode in ['normal', 'uppercase', 'wide']:
            assert result['pageCount'] == 4, result
        page.emulate_media(media='print')
        page.pdf(path=str(output / ('previa-modelo-a4.pdf' if mode == 'normal' else f'teste-{mode}.pdf')), print_background=True, prefer_css_page_size=True)
        results[mode] = {key: value for key, value in result.items() if key != 'blocks'}

    # Exercise the actual editor and preview using the same UI that the user uses.
    page.emulate_media(media='screen')
    page.goto(base + '/index.html')
    page.get_by_role('button', name='Testar com dados do modelo').click()
    page.locator('#editor').wait_for(state='visible')
    page.locator('#render').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('#output .report-page').count() == 4
    assert 'concentrou a maior participação' in page.locator('.report-evolution .report-section-copy').inner_text()
    assert 'mediana' not in page.locator('.report-evolution .report-section-copy').inner_text()
    assert 'PL 5870/2026' in page.locator('.report-panorama .report-section-copy').inner_text()
    assert page.locator('.report-evolution .report-section-copy').get_attribute('contenteditable') == 'plaintext-only'
    assert not page.locator('.report-intro [contenteditable], .report-methodology [contenteditable]').count()
    assert page.locator('[data-key="evolution"]').get_attribute('maxlength') == '300'
    assert page.locator('[data-key="panorama"]').get_attribute('maxlength') == '900'
    # Paste through the in-report editor: both character and physical limits apply immediately.
    page.locator('#output [data-field="evolution"]').fill('TEXTO MUITO LARGO PARA EVOLUÇÃO. ' * 40)
    page.locator('#output [data-field="panorama"]').fill('ARGUMENTOS LONGOS EM CAIXA ALTA PARA TESTAR O ESPAÇO DO PANORAMA. ' * 60)
    limits = page.evaluate('''() => ['evolution','panorama'].map(field => {
      const node=document.querySelector(`#output [data-field="${field}"]`);
      const range=document.createRange(); range.selectNodeContents(node);
      return { field, length:node.textContent.length, bottom:range.getBoundingClientRect().bottom, ruleEnd:node.getBoundingClientRect().bottom, onFirstPage:node.closest('.report-page')===document.querySelector('#output .report-page') };
    })''')
    for item in limits:
        assert item['length'] <= (300 if item['field']=='evolution' else 900), item
        assert item['bottom'] <= item['ruleEnd'] + 1, item
        assert item['onFirstPage'], item
    page.locator('#apply-preview').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('#output .report-page').count() == 4
    assert page.locator('#output [data-field="panorama"]').inner_text() == page.locator('[data-key="panorama"]').input_value()
    edition = page.locator('.report-edition').first
    assert edition.evaluate("node => getComputedStyle(node).backgroundColor") == 'rgba(0, 0, 0, 0)'
    assert edition.bounding_box()['width'] < page.locator('.report-header').first.bounding_box()['width'] * .4
    qr = Image.open(root / 'assets/data/example-qr.png').convert('RGB')
    assert all(qr.getpixel(point) == (255, 255, 255) for point in [(0,0), (qr.width-1,0), (0,qr.height-1), (qr.width-1,qr.height-1)])
    page.locator('.report-header').first.screenshot(path=str(output / 'cabecalho-corrigido.png'))
    assert page.locator('#download-actions').is_visible()
    assert page.locator('#download-actions').bounding_box()['y'] >= page.locator('#output').bounding_box()['y'] + page.locator('#output').bounding_box()['height']
    page.evaluate("() => { window.printCalls = []; window.print = () => window.printCalls.push(new Error().stack); }")
    with page.expect_download(timeout=60000) as download_info:
        page.get_by_role('button', name='Salvar PDF automaticamente', exact=True).click()
    download = download_info.value
    assert download.suggested_filename == 'A4-nas-Redes-Semana-47.pdf'
    download.save_as(str(output / download.suggested_filename))
    page.wait_for_function("!document.getElementById('download-pdf').disabled")
    print_calls = page.evaluate('window.printCalls')
    assert not print_calls, f'Print calls: {print_calls!r}'
    direct_pdf = pymupdf.open(output / download.suggested_filename)
    assert len(direct_pdf) == 4
    assert all(abs(p.rect.width - 595.28) < 1 and abs(p.rect.height - 841.89) < 1 for p in direct_pdf)
    assert all(any(link.get('uri') == 'https://cd.leg.br/CDRedes1_Semana47' for link in p.get_links()) for p in direct_pdf)
    direct_pdf.close()
    page.emulate_media(media='print')
    page.pdf(path=str(output / 'previa-modelo-a4.pdf'), print_background=True, prefer_css_page_size=True)
    page.emulate_media(media='screen')
    page.locator('#output [data-field="evolution"]').fill('Evolução revisada diretamente na folha A4.')
    page.locator('#output [data-field="panorama"]').fill('Panorama corrigido na própria página de destaques.')
    page.locator('#output [data-field="details.0.context"]').fill('Texto revisado pelo usuário para verificar o fluxo da saída.')
    page.locator('#apply-preview').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert 'Texto revisado pelo usuário' in page.locator('#output').inner_text()
    assert page.locator('#output [data-field="evolution"]').inner_text() == 'Evolução revisada diretamente na folha A4.'
    assert page.locator('#output [data-field="panorama"]').inner_text() == 'Panorama corrigido na própria página de destaques.'
    assert page.locator('[data-key="evolution"]').input_value() == 'Evolução revisada diretamente na folha A4.'
    page.locator('#output [data-field="growth"]').fill('−15,2%')
    page.locator('#apply-preview').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('.report-growth-symbol.negative').inner_text() == '↓'
    assert page.locator('.report-growth-symbol.negative').evaluate('node => getComputedStyle(node).backgroundColor') == 'rgb(217, 63, 63)'
    assert page.locator('#output [data-field="evolution"]').inner_text() == 'Evolução revisada diretamente na folha A4.'
    # Saving while a field is focused must apply pending edits before capture.
    page.locator('#output [data-field="panorama"]').fill('Correção final incluída ao salvar o PDF.')
    with page.expect_download(timeout=60000) as corrected_info:
        page.locator('#download-pdf').click()
    corrected_info.value.save_as(str(output / 'relatorio-corrigido-no-a4.pdf'))
    page.wait_for_function("!document.getElementById('download-pdf').disabled")
    assert page.locator('#output [data-field="panorama"]').inner_text() == 'Correção final incluída ao salvar o PDF.'
    assert page.locator('#output [contenteditable="plaintext-only"]').count() > 0
    # Invalid inline metrics cannot be saved or printed; a valid correction recovers.
    metric = page.locator('#output [data-field="details.0.posts"]')
    metric.fill('-1')
    assert metric.get_attribute('aria-invalid') == 'true'
    page.locator('#download-pdf').click()
    page.wait_for_function("document.getElementById('status').classList.contains('error')")
    assert 'zero' in page.locator('#status').inner_text()
    metric.fill('200')
    page.locator('#apply-preview').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('#output [data-field="details.0.posts"]').inner_text() == '200'

    # The second route downloads without ever opening the visible preview.
    page.goto(base + '/index.html')
    page.locator('#load-example').click()
    page.locator('#editor').wait_for(state='visible')
    page.locator('.data-review summary').click()
    page.locator('[data-key="growth"]').fill('-12,5%')
    with page.expect_download(timeout=60000) as direct_info:
        page.locator('#save-no-preview').click()
    direct_info.value.save_as(str(output / 'relatorio-sem-visualizar.pdf'))
    page.wait_for_function("!document.getElementById('save-no-preview').disabled")
    assert page.locator('#output').is_hidden()
    assert not page.locator('#output .report-page').count()
    assert not page.locator('#export-stage .report-page').count()
    assert 'PL 5870/2026' in page.locator('[data-key="panorama"]').input_value()
    direct = pymupdf.open(output / 'relatorio-sem-visualizar.pdf')
    assert len(direct) == 4
    assert len(direct[0].get_images()) > 0
    direct.close()

    # Upload flow: original overview prose is not used as generated text.
    fixture = pymupdf.open()
    pages = ['12ª Semana\n1 de janeiro de 2026\n7 de janeiro de 2026\n-15,2%\nO engajamento diminuiu.\nEVOLUCAO ORIGINAL NAO COPIAR\nPANORAMA ORIGINAL NAO COPIAR',
             'Engajamento Geral 100.000\nPostagens 1.000\nAlcance 200.000']
    pages += [f'PL {i+1}/2026\nPROPOSTAS\nEngajamento {10000-i*1000}\nPostagens 100\nAutores 100\nAlcance 50.000\nO QUE MOBILIZOU\nA proposta gerou debate sobre os critérios da medida.\n1 - Argumento da proposta | 100 ocorrências (30,0%)' for i in range(5)]
    for text in pages:
        fixture.new_page().insert_text((40, 50), text, fontsize=12)
    source = output / 'fixture-upload.pdf'
    fixture.save(source)
    fixture.close()
    page.goto(base + '/index.html')
    page.locator('#source').set_input_files(source)
    page.locator('#qr').set_input_files(root / 'assets/data/example-qr.png')
    page.locator('#url').fill('https://example.com/relatorio')
    page.locator('#generate').click()
    page.wait_for_function("!document.getElementById('print').disabled", timeout=45000)
    assert page.locator('.report-growth-symbol.negative').count() == 1
    assert 'queda de 15,2%' in page.locator('.report-evolution .report-section-copy').inner_text()
    assert 'ORIGINAL NAO COPIAR' not in page.locator('#output').inner_text()
    assert not errors, errors
    results['application'] = {'exampleLoaded': True, 'newNarratives': True, 'inlineEditing': True, 'coverLimitsEnforced': True, 'overviewStaysOnFirstPage': True, 'manualCorrectionsPreserved': True, 'negativeArrowRed': True, 'saveWithoutPreview': True, 'uploadFlow': True, 'headerUncovered': True, 'qrCornersClean': True, 'downloadAtEnd': True, 'automaticDownload': download.suggested_filename, 'downloadPages': 4, 'printDialogOpened': False, 'browserErrors': errors}
    print(json.dumps(results, ensure_ascii=False, indent=2))
    (output / 'checks.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
    browser.close()
server.shutdown()
