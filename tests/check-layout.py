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
import base64
import uuid
from datetime import datetime, timezone
import pymupdf
from PIL import Image
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
output = root / 'output' / 'pdf'
output.mkdir(parents=True, exist_ok=True)
report_url = 'https://cd.leg.br/CDRedes1_Semana47'
source_fixture = json.loads((root / 'assets/data/example-report.json').read_text(encoding='utf-8'))
thursday_fixture = json.loads((root / 'tests/fixtures/thursday-report.json').read_text(encoding='utf-8'))
thursday_week49_fixture = json.loads((root / 'tests/fixtures/thursday-week49-report.json').read_text(encoding='utf-8'))
class TestHandler(http.server.SimpleHTTPRequestHandler):
    reports = {}

    def history(self, method):
        key = self.headers.get('X-A4-History-Key', '')
        if len(key) != 64:
            return self.json_response(401, {'error': 'Chave inválida.'})
        report_id = self.path.removeprefix('/api/history/').split('/')[0] if self.path.startswith('/api/history/') else None
        if method == 'GET' and report_id is None:
            items = [{**{k: v for k, v in item.items() if k not in ('report', 'owner')}, 'kind': item['report'].get('kind', 'monday')} for item in self.reports.values() if item['owner'] == key]
            return self.json_response(200, {'reports': items})
        if method == 'GET':
            item = self.reports.get(report_id)
            return self.json_response(200, {k: v for k, v in item.items() if k != 'owner'}) if item and item['owner'] == key else self.json_response(404, {'error': 'Não encontrado.'})
        if method == 'DELETE':
            item = self.reports.get(report_id)
            if not item or item['owner'] != key:
                return self.json_response(404, {'error': 'Não encontrado.'})
            del self.reports[report_id]
            return self.json_response(200, {'deleted': True})
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if method == 'POST':
            report_id = uuid.uuid4().hex
        elif report_id not in self.reports or self.reports[report_id]['owner'] != key:
            return self.json_response(404, {'error': 'Não encontrado.'})
        now = datetime.now(timezone.utc).isoformat()
        item = {'id': report_id, 'owner': key, 'url': body['url'], 'report': body['report'], 'week': body['report']['week'], 'period': body['report']['period'], 'createdAt': self.reports[report_id]['createdAt'] if method == 'PUT' else now, 'updatedAt': now}
        self.reports[report_id] = item
        return self.json_response(200 if method == 'PUT' else 201, {'report': {k: v for k, v in item.items() if k not in ('owner', 'report')}})

    def json_response(self, status, data):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def do_GET(self):
        if self.path.startswith('/api/history'):
            return self.history('GET')
        return super().do_GET()

    def do_PUT(self):
        return self.history('PUT') if self.path.startswith('/api/history/') else self.send_error(404)

    def do_DELETE(self):
        return self.history('DELETE') if self.path.startswith('/api/history/') else self.send_error(404)

    def do_POST(self):
        if self.path == '/api/history':
            return self.history('POST')
        if self.path != '/api/scrape':
            self.send_error(404)
            return
        request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if 'indisponivel' in request['url']:
            self.send_response(502)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': 'Painel indisponível para leitura.'}).encode())
            return
        source = thursday_week49_fixture if 'CDRedes2_Semana49' in request['url'] else thursday_fixture if 'CDRedes2_' in request['url'] else source_fixture
        data = json.loads(json.dumps(source))
        data['evolution'] = 'EVOLUCAO ORIGINAL NAO COPIAR'
        data['panorama'] = 'PANORAMA ORIGINAL NAO COPIAR'
        if 'queda=1' in request['url']:
            data['growth'] = '-12,5%'
        if 'argumento=ausente' in request['url']:
            data['details'][0]['arguments'][1] = {'label': '', 'percent': None}
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps({'report': data, 'source': {'url': request['url'], 'title': 'Câmara nas Redes | 47ª Semana'}}).encode())
handler = functools.partial(TestHandler, directory=str(root))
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
    for mode in ['normal', 'week48', 'expanded', 'long', 'hostile', 'uppercase', 'wide']:
        page.emulate_media(media='screen')
        page.goto(base + '/tests/layout.html' + (f'?mode={mode}' if mode != 'normal' else ''))
        page.wait_for_function("document.body.dataset.ready !== undefined")
        result = json.loads(page.locator('#result').inner_text())
        if mode == 'long':
            assert page.locator('body').get_attribute('data-ready') == 'error', result
            assert 'projetos 1 e 2 excedem o espaço da página A4' in result['error'], result
            results[mode] = result
            continue
        assert not result['overflows'], result
        for key in ['fixedIntroduction', 'fixedMethodology', 'evolutionMatchesBoundedText', 'panoramaMatchesBoundedText', 'contextsComplete', 'textEscaped', 'coverOnFirstPage', 'coverCharsWithinLimits', 'coverFitsRules']:
            assert result[key], (mode, key, result)
        assert not result['emptyPages'], result
        expected_rows = 3 * len((json.loads((root / 'tests/fixtures/week48-report.json').read_text(encoding='utf-8')) if mode == 'week48' else source_fixture)['details'])
        assert result['chartRows'] == expected_rows, result
        assert result['qrCodes'] == result['pageCount'], result
        assert result['proposalPages'] == [[0, 1], [2, 3], [4]], (mode, result)
        assert result['proposalsFit'], (mode, result)
        assert result['titleSeparators'], (mode, result)
        if mode == 'week48':
            assert result['wrappedTitleSeparator'], result
        if mode == 'expanded':
            assert result['compactPages'] >= 1, result
        if mode in ['normal', 'week48', 'expanded', 'uppercase', 'wide']:
            assert result['pageCount'] == 4, result
        page.emulate_media(media='print')
        page.pdf(path=str(output / ('previa-modelo-a4.pdf' if mode == 'normal' else f'teste-{mode}.pdf')), print_background=True, prefer_css_page_size=True)
        if mode == 'normal':
            print_pdf = pymupdf.open(output / 'previa-modelo-a4.pdf')
            assert 'PLP 299/2026' in print_pdf[1].get_text() and 'PL 5858/2026' in print_pdf[1].get_text()
            assert 'Imposto sobre Lucros e Dividendos' in print_pdf[2].get_text() and 'Imposto sobre Grandes Fortunas' in print_pdf[2].get_text()
            assert 'PL 5870/2026' in print_pdf[3].get_text()
            print_pdf.close()
        results[mode] = {key: value for key, value in result.items() if key != 'blocks'}

    # Exercise the actual editor and preview using the same UI that the user uses.
    page.emulate_media(media='screen')
    page.goto(base + '/index.html')
    assert page.locator('#load-example, #source, #qr, input[type=file]').count() == 0
    assert page.get_by_role('button', name='Testar com dados do modelo').count() == 0
    page.locator('#url').fill(report_url)
    page.locator('#generate').click()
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
    qr_data = page.locator('.report-qr img').first.get_attribute('src')
    assert qr_data.startswith('data:image/png;base64,')
    qr_path = output / 'qr-gerado-pelo-link.png'
    qr_path.write_bytes(base64.b64decode(qr_data.split(',')[1]))
    qr = Image.open(qr_path).convert('RGB')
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
    page.locator('#url').fill(report_url + '?queda=1')
    page.evaluate("() => { window.previewOpened = false; new MutationObserver(() => { if (!document.getElementById('output').hidden) window.previewOpened = true; }).observe(document.getElementById('output'), {attributes:true, attributeFilter:['hidden']}); }")
    with page.expect_download(timeout=60000) as direct_info:
        page.locator('#save-direct').click()
    direct_info.value.save_as(str(output / 'relatorio-sem-visualizar.pdf'))
    page.wait_for_function("!document.getElementById('save-no-preview').disabled")
    assert page.locator('#output').is_hidden()
    assert not page.evaluate('window.previewOpened')
    assert not page.locator('#output .report-page').count()
    assert not page.locator('#export-stage .report-page').count()
    assert 'PL 5870/2026' in page.locator('[data-key="panorama"]').input_value()
    direct = pymupdf.open(output / 'relatorio-sem-visualizar.pdf')
    assert len(direct) == 4
    assert len(direct[0].get_images()) > 0
    direct.close()

    # The URL import excludes old overview prose and still allows opening the editor.
    page.locator('#render').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('.report-growth-symbol.negative').count() == 1
    assert 'queda de 12,5%' in page.locator('.report-evolution .report-section-copy').inner_text()
    assert 'ORIGINAL NAO COPIAR' not in page.locator('#output').inner_text()
    # The generated reports survive a reload and can be edited and deleted from history.
    assert page.locator('#history-list .history-item').count() == 2
    page.reload()
    page.wait_for_function("document.querySelectorAll('#history-list .history-item').length === 2")
    page.locator('#history-list .history-item').first.get_by_role('button', name='Abrir e editar').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    page.locator('#output [data-field="evolution"]').fill('Evolução guardada no histórico.')
    page.locator('#apply-preview').click()
    page.wait_for_function("document.getElementById('apply-preview').disabled")
    page.reload()
    page.wait_for_function("document.querySelectorAll('#history-list .history-item').length === 2")
    page.locator('#history-list .history-item').first.get_by_role('button', name='Abrir e editar').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('#output [data-field="evolution"]').inner_text() == 'Evolução guardada no histórico.'
    page.on('dialog', lambda dialog: dialog.accept())
    page.locator('#history-list .history-item').first.get_by_role('button', name='Excluir').click()
    page.wait_for_function("document.querySelectorAll('#history-list .history-item').length === 1")
    # A failed read is shown explicitly; no example data or report are opened.
    page.goto(base + '/index.html')
    page.locator('#url').fill('https://cd.leg.br/indisponivel')
    page.locator('#generate').click()
    page.wait_for_function("document.getElementById('status').classList.contains('error')")
    assert 'indisponível' in page.locator('#status').inner_text()
    assert page.locator('#editor').is_hidden()
    # A missing ranked argument remains in place and requires a manual value before export.
    page.goto(base + '/index.html')
    page.locator('#url').fill(report_url + '?argumento=ausente')
    page.locator('#save-direct').click()
    page.wait_for_function("document.getElementById('status').classList.contains('error')")
    assert 'argumento precisa de texto e percentual' in page.locator('#status').inner_text()
    assert page.locator('#editor').is_visible()
    page.locator('#render').click()
    page.locator('[data-fill-argument="0.1"]').wait_for()
    assert page.locator('#output .report-chart-row').count() == 15
    assert page.locator('#download-pdf').is_disabled()
    page.locator('[data-fill-argument="0.1"]').click()
    page.locator('#argument-label').fill('ARGUMENTO INSERIDO MANUALMENTE')
    page.locator('#argument-percent').fill('15.2')
    page.get_by_role('button', name='Aplicar no A4').click()
    page.wait_for_function("!document.getElementById('download-pdf').disabled")
    assert page.locator('[data-fill-argument]').count() == 0
    assert page.locator('[data-field="details.0.arguments.1.label"]').inner_text() == 'ARGUMENTO INSERIDO MANUALMENTE'
    assert page.locator('[data-field="details.0.arguments.1.percent"]').inner_text() == '15,2%'
    with page.expect_download(timeout=60000) as filled_info:
        page.locator('#download-pdf').click()
    filled_info.value.save_as(str(output / 'argumento-preenchido.pdf'))
    filled_pdf = pymupdf.open(output / 'argumento-preenchido.pdf')
    assert len(filled_pdf) == 4 and filled_pdf[1].get_images()
    filled_pdf.close()
    # The second tab imports the Thursday edition and uses its text-only A4 layout.
    page.goto(base + '/index.html')
    page.locator('#tab-thursday').click()
    assert page.locator('#tab-thursday').get_attribute('aria-selected') == 'true'
    page.locator('#url').fill('https://cd.leg.br/CDRedes2_Semana48')
    page.locator('#generate').click()
    page.wait_for_function("!document.getElementById('print').disabled")
    assert page.locator('#output .thursday-page').count() == 3
    assert page.evaluate("[...document.querySelectorAll('#output .thursday-page')].map(p=>[...p.querySelectorAll('.thursday-proposal')].map(x=>x.dataset.proposalIndex)).every((group,i)=>JSON.stringify(group)===JSON.stringify(i===0?['0']:i===1?['1','2']:['3','4']))")
    assert page.evaluate("[...document.querySelectorAll('#output .thursday-body')].every(body=>body.lastElementChild.getBoundingClientRect().bottom<=body.getBoundingClientRect().bottom+1)")
    assert page.locator('#output .thursday-proposal').count() == 5
    assert page.locator('#output .report-chart').count() == 0
    assert 'PARCIAL DA SEMANA' in page.locator('#output').inner_text()
    assert page.locator('#output .thursday-proposal').first.locator('.thursday-title').inner_text() == 'PLP 299/2026'
    assert page.locator('#output .thursday-proposal').last.locator('.thursday-title').inner_text() == 'PL 4675/2025'
    page.emulate_media(media='print')
    page.pdf(path=str(output / 'quinta-previa-a4.pdf'), print_background=True, prefer_css_page_size=True)
    page.emulate_media(media='screen')
    page.locator('#output [data-field="details.0.opinion"]').fill('Texto de quinta corrigido diretamente no A4.')
    page.locator('#apply-preview').click()
    page.wait_for_function("!document.getElementById('download-pdf').disabled")
    assert page.locator('#output [data-field="details.0.opinion"]').inner_text() == 'Texto de quinta corrigido diretamente no A4.'
    with page.expect_download(timeout=60000) as thursday_info:
        page.locator('#download-pdf').click()
    assert thursday_info.value.suggested_filename == 'A4-nas-Redes-Semana-48-Quinta.pdf'
    thursday_info.value.save_as(str(output / 'quinta-corrigida-a4.pdf'))
    thursday_pdf = pymupdf.open(output / 'quinta-corrigida-a4.pdf')
    assert len(thursday_pdf) == 3
    assert all(abs(p.rect.width - 595.28) < 1 and abs(p.rect.height - 841.89) < 1 for p in thursday_pdf)
    assert all(any(link.get('uri') == 'https://cd.leg.br/CDRedes2_Semana48' for link in p.get_links()) for p in thursday_pdf)
    thursday_pdf.close()
    page.reload()
    page.locator('#history-list .history-item').filter(has_text='CDRedes2_Semana48').first.get_by_role('button', name='Abrir e editar').click()
    page.wait_for_function("document.querySelector('#tab-thursday').getAttribute('aria-selected') === 'true' && document.querySelectorAll('#output .thursday-page').length === 3")
    assert page.locator('#output [data-field="details.0.opinion"]').inner_text() == 'Texto de quinta corrigido diretamente no A4.'
    page.goto(base + '/index.html')
    page.locator('#tab-thursday').click()
    page.locator('#url').fill('https://cd.leg.br/CDRedes2_Semana48?direto=1')
    with page.expect_download(timeout=60000) as thursday_direct_info:
        page.locator('#save-direct').click()
    assert thursday_direct_info.value.suggested_filename == 'A4-nas-Redes-Semana-48-Quinta.pdf'
    assert page.locator('#output').is_hidden()
    page.goto(base + '/index.html')
    page.locator('#url').fill('https://cd.leg.br/CDRedes2_Semana48')
    page.locator('#generate').click()
    page.wait_for_function("document.getElementById('status').classList.contains('error')")
    assert 'aba Quinta' in page.locator('#status').inner_text()
    assert page.locator('#editor').is_hidden()
    page.goto(base + '/index.html')
    page.locator('#tab-thursday').click()
    page.locator('#url').fill('https://cd.leg.br/CDRedes2_Semana49')
    page.locator('#generate').click()
    page.wait_for_function("document.getElementById('status').classList.contains('error') || !document.getElementById('print').disabled")
    assert 'error' not in page.locator('#status').get_attribute('class'), page.locator('#status').inner_text()
    assert page.locator('#output .thursday-proposal').count() == 5
    assert page.locator('#output [data-field="details.3.title"]').inner_text() == 'IMPOSTO SOBRE LUCROS E DIVIDENDOS'
    assert page.locator('#output [data-field="details.3.related"]').inner_text() == 'PL 5854/2026 e PL 5889/2026'
    assert page.evaluate("[...document.querySelectorAll('#output .thursday-body')].every(body=>body.lastElementChild.getBoundingClientRect().bottom<=body.getBoundingClientRect().bottom+1)")
    week49_pages = page.locator('#output .thursday-page').count()
    page.emulate_media(media='print')
    page.pdf(path=str(output / 'quinta-49-previa.pdf'), print_background=True, prefer_css_page_size=True)
    page.emulate_media(media='screen')
    with pymupdf.open(output / 'quinta-49-previa.pdf') as week49_pdf:
        assert len(week49_pdf) == week49_pages
        assert any('IMPOSTO SOBRE LUCROS E DIVIDENDOS' in sheet.get_text() and 'PL 5854/2026' in sheet.get_text() for sheet in week49_pdf)
    assert not errors, errors
    results['application'] = {'urlImport': True, 'exampleButtonRemoved': True, 'automaticQr': True, 'failedReadWithoutFallback': True, 'newNarratives': True, 'inlineEditing': True, 'coverLimitsEnforced': True, 'overviewStaysOnFirstPage': True, 'manualCorrectionsPreserved': True, 'negativeArrowRed': True, 'saveWithoutPreview': True, 'historyEditDelete': True, 'thursdayTab': True, 'thursdayPages': 3, 'thursdayDirectDownload': True, 'thursdayHistory': True, 'headerUncovered': True, 'qrCornersClean': True, 'downloadAtEnd': True, 'automaticDownload': download.suggested_filename, 'downloadPages': 4, 'printDialogOpened': False, 'browserErrors': errors}
    print(json.dumps(results, ensure_ascii=False, indent=2))
    (output / 'checks.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
    browser.close()
server.shutdown()
