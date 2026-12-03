import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readReportLink, reportLink, validateScrapedReport } from '../assets/js/report-source.js';
import { qrMatrix } from '../assets/js/qr-code.js';
import { sourceEndpoint } from '../assets/js/source-config.js';
import { scrapeReport, planExtraction, planThursdayExtraction, dataValue, plainText, resolveReportLink, validateSourceUrl } from '../services/scraper/src/looker-source.js';
import { createHandler } from '../services/scraper/src/index.js';

const url = 'https://cd.leg.br/CDRedes1_Semana47';
const model = JSON.parse(await readFile(new URL('fixtures/looker-model.json', import.meta.url)));
const values = JSON.parse(await readFile(new URL('fixtures/looker-values.json', import.meta.url)));
const thursday = JSON.parse(await readFile(new URL('fixtures/thursday-report.json', import.meta.url)));
const thursdayWeek49 = JSON.parse(await readFile(new URL('fixtures/thursday-week49-report.json', import.meta.url)));
const executiveSummaries = [
  'O Resumo Executivo apresenta a aprovação da primeira proposta no Senado e sintetiza as principais reações ao seu impacto econômico.',
  'O Resumo Executivo destaca o apoio à contagem das férias em dias úteis e registra a posição contrária de representantes empresariais.',
  'O Resumo Executivo descreve a reação à tributação de lucros e dividendos e a retirada das propostas para novos estudos.',
  'O Resumo Executivo reúne os argumentos favoráveis e contrários ao Imposto sobre Grandes Fortunas e seu alcance nas redes.',
  'O Resumo Executivo relata o apoio à regulamentação de contratos com artistas e as prioridades citadas pelos participantes.'
];
const description = (top, text, left = 40) => ({ type: 'simple-description', attributeConfig: { componentAttribute: { top, left } },
  propertyConfig: { componentProperty: { descriptionProperty: { text } } } });
const highlightsPageId = 'p_destaques_fixture';
model.navigationInfo.navItems.unshift({ page: { pageId: highlightsPageId, displayName: 'Destaques' } });
model.page.push({ pageId: highlightsPageId, page: { attributeConfig: { pageAttribute: { width: 1000 } },
  componentConfig: executiveSummaries.flatMap((summary, index) => {
    const top = 1200 + index * 320;
    return [description(top, String(index + 1)), description(top + 45, `Descrição do projeto ${index + 1} no cartão.`),
      description(top + 95, summary), description(top + 308, `PL ${index + 2}/2026 | Postagens: 100 Engajamento: 100 pts.`)];
  }) } });
const json = data => new Response(")]}'\n\n" + JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });

function fixtureFetch(calls = [], panel = model) {
  return async (target, options) => {
    calls.push({ target, options });
    if (target === url) return new Response(null, { status: 302, headers: { Location: 'https://datastudio.google.com/reporting/' + panel.shareable.id } });
    if (target.endsWith('/getReport')) return json({ reportConfig: structuredClone(panel) });
    if (target.endsWith('/batchedDataV2')) {
      const tasks = JSON.parse(options.body).dataRequest;
      assert.equal(new Set(tasks.map(task => task.requestContext.reportContext.pageId)).size, 1, 'Batches preserve the public page context');
      return json({ dataResponse: tasks.map(task => values[task.requestContext.reportContext.componentId]) });
    }
    throw new Error('Unexpected network destination: ' + target);
  };
}

test('extracts proposal summaries from the first page and metrics from the public panel', async () => {
  const calls = [];
  const { report, source } = await scrapeReport(url, { fetcher: fixtureFetch(calls), now: () => new Date('2026-11-30T10:00:00Z') });
  assert.equal(report.week, '47'); assert.equal(report.totalEngagement, 4851199); assert.equal(report.totalPosts, 56555);
  assert.equal(report.growth, '73,3%'); assert.equal(report.details.length, 5);
  assert.equal(report.details[0].title, 'PLP 299/2026'); assert.equal(report.details[0].engagement, 2243294);
  assert.equal(report.details[0].percent, '46,2%'); assert.equal(report.details[4].title, 'PL 5870/2026');
  assert.equal(report.details[0].arguments[0].percent, 19.7);
  assert.deepEqual(report.details.map(item => item.context), executiveSummaries);
  assert.equal(report.evolution, undefined); assert.equal(report.panorama, undefined);
  assert.equal(source.url, url); assert.equal(source.fetchedAt, '2026-11-30T10:00:00.000Z');
  assert.equal(calls.length, 8);
  const get = JSON.parse(calls.find(call => call.target.endsWith('/getReport')).options.body);
  assert.equal(get.updateViewedDate, false); assert.equal(get.updateFirestore, false);
});

test('preserves unreadable argument positions for manual completion', async () => {
  const panel = structuredClone(model);
  const component = panel.page.flatMap(page => page.page.componentConfig || [])
    .find(item => item.propertyConfig?.componentProperty?.descriptionProperty?.text?.includes('AJUSTE ONERA SETOR PRODUTIVO'));
  assert.ok(component);
  component.propertyConfig.componentProperty.descriptionProperty.text = component.propertyConfig.componentProperty.descriptionProperty.text
    .replace('2 - JUROS DA DÍVIDA BLINDADOS | 37 ocorrências (15,2%)', '2 : JUROS DA DÍVIDA BLINDADOS | 37 ocorrências (15,2%)');
  const payload = await scrapeReport(url, { fetcher: fixtureFetch([], panel) });
  assert.equal(payload.report.details[0].arguments.length, 3);
  assert.deepEqual(payload.report.details[0].arguments[1], { label: '', percent: null });
  assert.equal(payload.report.details[0].arguments[2].label, 'AJUSTE NECESSÁRIO P/ META FISCAL');
  assert.equal(validateScrapedReport(payload, url).report.details[0].arguments[1].percent, null);
});

test('extracts the Thursday edition from editorial blocks without Monday metrics', async () => {
  const componentConfig = [description(180, thursday.overview)];
  thursday.details.forEach((item, index) => {
    const top = 500 + index * 620;
    componentConfig.push(description(top, String(index + 1), 32),
      description(top + 1, `${item.title} | Postagens: ${item.posts.toLocaleString('pt-BR')} Engajamento: ${item.engagement.toLocaleString('pt-BR')} pts. (${item.percent})`, 71),
      description(top + 45, item.description), description(top + 130, `📊 Canal de Destaque: ${item.channel}`),
      description(top + 250, `🎯 O que mobilizou: ${item.mobilized}`), description(top + 370, `📢 O que dizem: ${item.opinion}`));
  });
  const panel = { shareable: { id: model.shareable.id, name: 'Câmara nas Redes | 48ª Semana - 2ª edição' },
    navigationInfo: { navItems: [{ page: { pageId: 'quinta', displayName: 'Destaques' } }] },
    page: [{ pageId: 'quinta', page: { attributeConfig: { pageAttribute: { width: 768 } },
      propertyConfig: { pageProperty: { dateDuration: { startAnchor: '20261123', endAnchor: '20261125' } } },
      componentConfig: componentConfig.reverse() } }] };
  assert.deepEqual(planThursdayExtraction(panel), thursday);
  const payload = await scrapeReport(url, { fetcher: fixtureFetch([], panel) });
  assert.equal(payload.report.kind, 'thursday');
  assert.equal(payload.report.details[4].title, 'PL 4675/2025');
  assert.equal(validateScrapedReport(payload, url, 'thursday').report.details.length, 5);
  assert.throws(() => validateScrapedReport(payload, url), /aba Quinta/);
  assert.throws(() => validateScrapedReport({ report: { ...payload.report, kind: undefined }, source: payload.source }, url, 'thursday'), /aba Segunda/);
});

test('accepts a thematic heading above rank 4 and keeps related proposals in week 49', async () => {
  const components = [description(180, thursdayWeek49.overview)];
  thursdayWeek49.details.forEach((item, index) => {
    const top = 500 + index * 620;
    components.push(description(top, String(index + 1), 32),
      description(top + (index === 3 ? -10 : 1), `${item.title}${index === 3 ? ' ' : ' | '}Postagens: ${item.posts.toLocaleString('pt-BR')} Engajamento: ${item.engagement.toLocaleString('pt-BR')} pts. (${item.percent})`, 71),
      description(top + 45, item.description), description(top + 130, `📊 Canal de Destaque: ${item.channel}`),
      description(top + 250, `🎯 O que mobilizou: ${item.mobilized}`), description(top + 370, `📢 O que dizem: ${item.opinion}`));
    if (item.related) components.push(description(top + 90, 'Propostas relacionadas:', 39),
      ...item.related.split(' e ').map((title, relatedIndex) => description(top + 90, title, 269 + 168 * relatedIndex)));
  });
  const panel = { shareable: { id: model.shareable.id, name: 'Câmara nas Redes | 49ª Semana - 2ª edição' },
    navigationInfo: { navItems: [{ page: { pageId: 'quinta', displayName: 'Destaques' } }] },
    page: [{ pageId: 'quinta', page: { attributeConfig: { pageAttribute: { width: 768 } },
      propertyConfig: { pageProperty: { dateDuration: { startAnchor: '20261130', endAnchor: '20261202' } } },
      componentConfig: components.reverse() } }] };
  assert.deepEqual(planThursdayExtraction(panel), thursdayWeek49);
  const payload = await scrapeReport(url, { fetcher: fixtureFetch([], panel) });
  assert.equal(payload.report.details[3].title, 'IMPOSTO SOBRE LUCROS E DIVIDENDOS');
  assert.equal(validateScrapedReport(payload, url, 'thursday').report.details[3].related, 'PL 5854/2026 e PL 5889/2026');
});

test('keeps the report filters, dates, comparisons and table limits in its queries', () => {
  const plan = planExtraction(model);
  assert.deepEqual(plan.report.details.map(item => item.context), executiveSummaries);
  const total = plan.tasks.find(task => task.key === 'totalEngagement').request.datasetSpec;
  assert.deepEqual(total.dateRanges.map(({ startDate, endDate }) => [startDate, endDate]), [[20261116, 20261122], [20261109, 20261115]]);
  assert.equal(total.filters[0].filterDefinition.filterExpression.stringValues[0], 'Origem');
  const title = plan.tasks.find(task => task.key === 'details.0.title').request.datasetSpec;
  assert.equal(title.filters[0].filterDefinition.filterExpression.stringValues[0], 'PLP 299/2026');
  assert.equal(title.sortData.length, 1);
  const description = plan.tasks.find(task => task.key === 'details.0.description').request.datasetSpec;
  assert.deepEqual(description.paginateInfo, { startRow: 1, rowsCount: 1 });
  assert.equal(description.includeRowsCount, true);
});

test('rejects unsupported layouts and incomplete indicator responses', async () => {
  assert.throws(() => planExtraction({ ...model, navigationInfo: { navItems: [] } }), /cinco páginas/);
  assert.throws(() => planExtraction({ ...model, navigationInfo: { navItems: model.navigationInfo.navItems.slice(1) } }), /Destaques/);
  assert.throws(() => dataValue({ dataSubset: [] }), /vazio ou ambíguo/);
  assert.throws(() => dataValue({ dataSubset: [{ dataset: { tableDataset: { size: 2, column: [{ stringColumn: { values: ['a', 'b'] } }] } } }] }), /ambíguo/);
  await assert.rejects(scrapeReport(url, { fetcher: async (target, options) => target.endsWith('/batchedDataV2') ? json({ dataResponse: [] }) : fixtureFetch()(target, options) }), /incompleta/);
});

test('accepts only supported public HTTPS destinations and validates every redirect', async () => {
  for (const target of ['http://cd.leg.br/test', 'https://localhost/test', 'https://127.0.0.1/test', 'https://cd.leg.br.evil.test/test', 'https://user:pass@cd.leg.br/a', 'file:///etc/passwd', 'https://cd.leg.br:444/a']) {
    assert.throws(() => reportLink(target)); assert.throws(() => validateSourceUrl(target));
  }
  assert.equal(reportLink(' ' + url + ' '), url);
  let count = 0;
  await assert.rejects(resolveReportLink(url, async () => { count++; return new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/private' } }); }), /HTTPS/);
  assert.equal(count, 1);
  const resolved = await resolveReportLink('https://lookerstudio.google.com/reporting/' + model.shareable.id, () => { throw new Error('No request needed'); });
  assert.equal(resolved.reportId, model.shareable.id);
});

test('extracts plain text without executing supplied HTML', () => {
  assert.equal(plainText('<script>sendSecrets()</script><b>Debate&nbsp;&amp; ação</b> &#x1f4ca;'), 'Debate & ação 📊');
});

test('client validates provenance and metrics and excludes prewritten overview prose', async () => {
  const payload = await scrapeReport(url, { fetcher: fixtureFetch() });
  payload.report.evolution = 'NÃO COPIAR'; payload.report.panorama = 'NÃO COPIAR';
  const imported = validateScrapedReport(payload, url);
  assert.equal(imported.report.evolution, undefined); assert.equal(imported.report.panorama, undefined);
  assert.throws(() => validateScrapedReport(payload, url + '-outro'), /incompletos/);
  payload.report.details[0].engagement = -1;
  assert.throws(() => validateScrapedReport(payload, url), /incompletos/);
});

test('client submits the link once and reports failures without substituting sample data', async () => {
  const payload = await scrapeReport(url, { fetcher: fixtureFetch() });
  let calls = 0;
  const imported = await readReportLink(url, { endpoint: '/api/scrape', fetcher: async (endpoint, options) => {
    calls++; assert.equal(endpoint, '/api/scrape'); assert.deepEqual(JSON.parse(options.body), { url });
    assert.equal(options.credentials, 'omit'); return Response.json(payload);
  } });
  assert.equal(calls, 1); assert.equal(imported.report.totalEngagement, 4851199);
  await assert.rejects(readReportLink(url, { endpoint: '' }), /não está configurado/);
  await assert.rejects(readReportLink(url, { endpoint: '/api/scrape', fetcher: async () => Response.json({ error: 'Painel privado.' }, { status: 403 }) }), /Painel privado/);
  await assert.rejects(readReportLink(url, { endpoint: '/api/scrape', fetcher: async () => { throw new TypeError('Offline'); } }), /acessar o serviço/);
  assert.equal(sourceEndpoint({ hostname: 'localhost' }), '/api/scrape');
});

test('QR matrix encodes the supplied address and changes when the link changes', () => {
  const first = qrMatrix(url), second = qrMatrix(url + '?edicao=2');
  assert.ok(first.length >= 21 && (first.length - 17) % 4 === 0);
  assert.equal(first.length, first[0].length); assert.deepEqual(first, qrMatrix(url)); assert.notDeepEqual(first, second);
  assert.throws(() => qrMatrix('javascript:alert(1)'), /link/);
});

test('API supports GitHub Pages CORS and rejects requests outside the reading contract', async () => {
  const handle = createHandler({ scraper: async () => ({ report: {} }) });
  const request = (options = {}) => new Request('https://a4.test/api/scrape', { method: 'POST', headers: { Origin: 'https://corip-direx.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify({ url }), ...options });
  const response = await handle(request());
  assert.equal(response.status, 200); assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://corip-direx.github.io');
  const preflight = await handle(new Request('https://a4.test/api/scrape', { method: 'OPTIONS', headers: { Origin: 'https://corip-direx.github.io' } }));
  assert.equal(preflight.status, 204);
  assert.equal((await handle(request({ headers: { Origin: 'https://evil.test', 'Content-Type': 'application/json' } }))).status, 403);
  assert.equal((await handle(request({ body: '{broken' }))).status, 400);
  assert.equal((await handle(request({ body: JSON.stringify({ url: 'https://127.0.0.1/' }) }))).status, 400);
});
