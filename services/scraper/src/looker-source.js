// Adapter for public Câmara nas Redes reports. No Google credentials are used.
const GOOGLE = 'https://datastudio.google.com';
const INPUT_HOSTS = new Set(['cd.leg.br', 'camara.leg.br', 'www.camara.leg.br', 'datastudio.google.com', 'lookerstudio.google.com']);
const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const folded = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const componentProps = component => component.propertyConfig?.componentProperty || {};
const componentPosition = component => component.attributeConfig?.componentAttribute || {};
const pageProps = page => page.page.propertyConfig?.pageProperty || {};
const primary = (properties, kind) => properties[kind]?.labeledConcepts?.find(item => item.key === 'primary')?.value?.conceptNames || [];
const subset = { datasetNs: 'd0', tableNs: 't0', contextNs: 'c0' };

export class SourceError extends Error {
  constructor(message, status = 422) { super(message); this.name = 'SourceError'; this.status = status; }
}

export function validateSourceUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new SourceError('Informe um link válido do relatório Câmara nas Redes.', 400); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !INPUT_HOSTS.has(url.hostname)) {
    throw new SourceError('Use um link HTTPS de cd.leg.br, camara.leg.br ou de um painel público do Looker Studio.', 400);
  }
  if (url.href.length > 2048) throw new SourceError('O link do relatório é muito longo.', 400);
  return url;
}

// Text is extracted, never evaluated as HTML or used as instructions.
export function plainText(html) {
  const entities = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', ordm: 'º', ordf: 'ª', hellip: '…' };
  return clean(String(html ?? '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, ' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
      if (entity[0] !== '#') return entities[entity.toLowerCase()] ?? match;
      const point = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    }));
}

export function parseGoogleJson(text) {
  try { return JSON.parse(text.replace(/^\)\]\}'\s*/, '')); }
  catch { throw new SourceError('O painel não retornou dados legíveis. Verifique se o link está público.', 502); }
}

async function boundedText(response, maxBytes = 5_000_000) {
  if (Number(response.headers.get('content-length')) > maxBytes) throw new SourceError('O painel excede o tamanho de leitura permitido.');
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) { await reader.cancel(); throw new SourceError('O painel excede o tamanho de leitura permitido.'); }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}

async function request(fetcher, url, options = {}) {
  try {
    const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(25_000) });
    if (!response.ok && !(response.status >= 300 && response.status < 400)) {
      throw new SourceError(response.status === 401 || response.status === 403
        ? 'O relatório exige acesso. Disponibilize o painel para visualização pública por link.'
        : 'Não foi possível consultar o painel agora. Tente novamente em alguns instantes.', 502);
    }
    return response;
  } catch (error) {
    if (error instanceof SourceError) throw error;
    console.error('a4_source_fetch_failed', { host: new URL(url).hostname, name: error.name, message: error.message });
    throw new SourceError('A leitura do link demorou ou não respondeu. Tente novamente.', 504);
  }
}

export async function resolveReportLink(value, fetcher = fetch) {
  let url = validateSourceUrl(value);
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (['datastudio.google.com', 'lookerstudio.google.com'].includes(url.hostname)) {
      const id = url.pathname.match(/\/(?:embed\/)?reporting\/([\da-f-]{36})(?:\/|$)/i)?.[1];
      if (id) return { reportId: id, resolvedUrl: `${GOOGLE}/reporting/${id}` };
    }
    const response = await request(fetcher, url.href, { redirect: 'manual', headers: { Accept: 'text/html' } });
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location || response.status < 300 || response.status >= 400) break;
    url = validateSourceUrl(new URL(location, url).href);
  }
  throw new SourceError('O link não levou a um painel público do Looker Studio. Use o endereço do relatório Câmara nas Redes.');
}

async function googleRequest(path, body, fetcher) {
  const response = await request(fetcher, `${GOOGLE}/${path}`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/json', Origin: GOOGLE, Referer: `${GOOGLE}/` },
    body: JSON.stringify(body)
  });
  const json = parseGoogleJson(await boundedText(response));
  if (json.error || json.errorCode) throw new SourceError('O painel não permitiu ler os dados. Verifique o compartilhamento público.', 502);
  return json;
}

function orderedComponents(page) {
  return [...(page.page.componentConfig || [])].sort((a, b) => componentPosition(a).top - componentPosition(b).top || componentPosition(a).left - componentPosition(b).left);
}

function textComponents(page) {
  const width = page.page.attributeConfig?.pageAttribute?.width || 1000;
  return orderedComponents(page).filter(component => (componentPosition(component).left || 0) < width)
    .map(component => ({ ...componentPosition(component), text: plainText(componentProps(component).descriptionProperty?.text) }))
    .filter(component => component.text);
}

function metricByTitle(page, title) {
  const candidates = orderedComponents(page).filter(component => component.type === 'kpi-metric'
    && folded(componentProps(component).kpiMetricProperty?.chartTitleProperty?.chartTitleText) === folded(title));
  const metric = candidates.find(component => componentProps(component).kpiMetricProperty?.chartTitleProperty?.chartTitleShowTitle) || candidates[0];
  if (!metric) throw new SourceError(`O painel não contém o indicador “${title}” no formato esperado.`);
  return metric;
}

function dateRange(config, page, component) {
  const duration = componentProps(component).dateDuration || pageProps(page).dateDuration || config.report?.propertyConfig?.reportProperty?.dateDuration;
  if (!/^\d{8}$/.test(duration?.startAnchor) || !/^\d{8}$/.test(duration?.endAnchor)) {
    throw new SourceError('O painel precisa informar o período do relatório com datas definidas.');
  }
  return { startDate: Number(duration.startAnchor), endDate: Number(duration.endAnchor), dataSubsetNs: { ...subset } };
}

export function buildDataRequest(config, page, component) {
  const properties = componentProps(component);
  const pp = pageProps(page), rp = config.report.propertyConfig?.reportProperty || {};
  const datasourceId = properties.dataset?.datasetId || component.datasourceId || pp.dataset?.datasetId || rp.dataset?.datasetId;
  if (!datasourceId) throw new SourceError('A fonte de dados do painel não foi identificada.');
  const definitions = [...(component.conceptDefs || []), ...(page.page.conceptDefs || []), ...(config.report.conceptDefs || [])];
  const field = name => {
    const definition = definitions.find(item => item.name === name || item.id === name);
    const transformation = definition?.queryTimeTransformation?.dataTransformation;
    if (!transformation?.sourceFieldName) throw new SourceError('O painel usa um campo que ainda não pode ser lido.');
    // Calculations stored by Google are requested by name, never executed locally.
    return { name, datasetNs: 'd0', tableNs: definition.namespace || 't0',
      ...(definition.resultTransformation ? { resultTransformation: structuredClone(definition.resultTransformation) } : {}),
      dataTransformation: structuredClone(transformation) };
  };
  const fields = [...primary(properties, 'dimensions'), ...primary(properties, 'metrics')];
  if (!fields.length) throw new SourceError('Um indicador do painel está sem campo de origem.');
  const filterIds = [...(properties.filters || [])];
  if (properties.inheritFilters !== false) {
    filterIds.push(...(pp.filters || []));
    if (pp.inheritFilters !== false) filterIds.push(...(rp.filters || []));
  }
  const definitionsById = new Map((config.report.resource?.filter?.entry || []).map(item => [item.key, item.value]));
  const filters = [...new Set(filterIds)].map(id => {
    const filter = definitionsById.get(id);
    if (!filter) throw new SourceError('Um filtro do painel não foi identificado.');
    if (filter.datasourceId && filter.datasourceId !== datasourceId) return null;
    return { filterDefinition: filter.filterDefinition, dataSubsetNs: { ...subset }, version: filter.version || 3 };
  }).filter(Boolean);
  const range = dateRange(config, page, component);
  const ranges = [range];
  if (properties.compareDateDuration) {
    const comparison = properties.compareDateDuration;
    if (comparison.anchorType !== 1 || comparison.config?.startOffsetUnit !== 9 || comparison.config?.endOffsetUnit !== 9
      || comparison.config?.startOffset !== 1 || comparison.config?.endOffset !== 1) {
      throw new SourceError('A comparação de datas do painel usa um formato ainda não suportado.');
    }
    const fromNumber = value => Date.UTC(Number(String(value).slice(0, 4)), Number(String(value).slice(4, 6)) - 1, Number(String(value).slice(6, 8)));
    const toNumber = value => Number(new Date(value).toISOString().slice(0, 10).replaceAll('-', ''));
    const start = fromNumber(range.startDate), end = fromNumber(range.endDate);
    ranges.push({ startDate: toNumber(start - 7 * 86400000), endDate: toNumber(end - 7 * 86400000), dataSubsetNs: { ...subset, contextNs: 'c1' } });
    filters.push(...filters.map(filter => ({ ...filter, dataSubsetNs: { ...subset, contextNs: 'c1' } })));
  }
  const dateDimension = properties.dateRangeDimension || pp.dateRangeDimension || rp.dateRangeDimension;
  if (!dateDimension) throw new SourceError('O painel não informa o campo de data dos indicadores.');
  return {
    requestContext: { reportContext: { reportId: config.shareable.id, pageId: page.pageId, mode: 1, componentId: component.componentId, displayType: component.type }, requestMode: 0 },
    datasetSpec: {
      dataset: [{ datasourceId, revisionNumber: 0, parameterOverrides: [] }], queryFields: fields.map(field),
      sortData: (properties.sort || []).map(sort => ({ sortColumn: field(sort.sortColumn), sortDir: sort.sortDir })),
      includeRowsCount: component.type === 'simple-table', relatedDimensionMask: { addDisplay: false, addUniqueId: false, addLatLong: false },
      ...(component.type === 'simple-table' ? { paginateInfo: { startRow: 1, rowsCount: properties.row || 1 } } : {}),
      dsFilterOverrides: [], filters, features: [], dateRanges: ranges, contextNsCount: ranges.length,
      dateRangeDimensions: [field(dateDimension)], calculatedField: [], needGeocoding: false, geoFieldMask: [], multipleGeocodeFields: [], timezone: 'America/Sao_Paulo'
    }, role: 'main', retryHints: { useClientControlledRetry: true, isLastRetry: false, retryCount: 0, originalRequestId: component.componentId + '_0_0' }
  };
}

function proposalText(page) {
  const texts = textComponents(page);
  const args = [];
  for (const item of texts) {
    const pattern = /(?:^|\s)([1-5])\s*[-–]\s*([^|]+?)\s*\|\s*\d+[.\d]*\s*ocorr[eê]ncias\s*\(([\d.,]+)%\)/gi;
    for (const match of item.text.matchAll(pattern)) {
      if (!args.some(argument => argument.rank === Number(match[1]))) args.push({ rank: Number(match[1]), label: clean(match[2]), percent: Number(match[3].replace(',', '.')) });
    }
  }
  const analyzed = clean(texts.find(item => /O QUE DIZEM/i.test(item.text))?.text.match(/\d[\d.]*\s*(?:postagens|posts)(?:\s*[+e]\s*\d[\d.]*\s*comentários)?/i)?.[0]);
  // Preserve the ranking positions so an unreadable argument can be completed in the A4 preview.
  return { analyzed, arguments: [1, 2, 3].map(rank => {
    const found = args.find(argument => argument.rank === rank);
    return found ? { label: found.label, percent: found.percent } : { label: '', percent: null };
  }) };
}

function executiveSummaries(page) {
  const texts = textComponents(page);
  const ranks = [1, 2, 3, 4, 5].map(number => texts.find(item => item.text === String(number) && item.left < 120));
  if (ranks.some(rank => !rank) || ranks.some((rank, index) => index && rank.top <= ranks[index - 1].top)) {
    throw new SourceError('A primeira página não contém os cinco projetos do Resumo Executivo na ordem esperada.');
  }
  return ranks.map((rank, index) => {
    const nextTop = ranks[index + 1]?.top ?? Infinity;
    const summary = texts.filter(item => item.left < 120 && item.top > rank.top + 60 && item.top < nextTop - 30
      && item.text.length > 80 && !/postagens\s*:.*engajamento\s*:/i.test(item.text))
      .sort((a, b) => a.top - b.top).at(-1)?.text;
    if (!summary) throw new SourceError(`Não foi possível identificar o texto do projeto ${index + 1} no Resumo Executivo da primeira página.`);
    return summary;
  });
}

export function planExtraction(config) {
  if (!config?.shareable?.id || !config.report || !Array.isArray(config.page)) {
    throw new SourceError('O link não disponibilizou um relatório público legível.');
  }
  const pages = new Map(config.page.map(page => [page.pageId, page]));
  const navigation = config.navigationInfo?.navItems || [];
  const entries = navigation.flatMap(item => item.page ? [item.page] : []);
  const highlights = pages.get(entries.find(item => ['destaques', 'resumo executivo'].includes(folded(item.displayName)))?.pageId);
  const analytics = pages.get(entries.find(item => folded(item.displayName) === 'analitico')?.pageId);
  const proposals = entries.filter(item => /^(projeto|proposta)\s*\d+$/i.test(item.displayName)).map(item => pages.get(item.pageId));
  if (!highlights || !analytics || proposals.length !== 5 || proposals.some(page => !page)) {
    throw new SourceError('O painel precisa conter Destaques, Analítico e as cinco páginas de propostas do Câmara nas Redes.');
  }
  const summaries = executiveSummaries(highlights);
  const tasks = [];
  const add = (key, page, component) => tasks.push({ key, request: buildDataRequest(config, page, component) });
  const engagement = metricByTitle(analytics, 'Engajamento Geral');
  add('totalEngagement', analytics, engagement);
  add('totalPosts', analytics, metricByTitle(analytics, 'Postagens'));
  add('totalReach', analytics, metricByTitle(analytics, 'Alcance'));
  const details = proposals.map((page, index) => {
    const components = orderedComponents(page);
    const title = components.find(component => component.type === 'kpi-metric' && primary(componentProps(component), 'dimensions').length);
    const description = components.find(component => component.type === 'simple-table' && primary(componentProps(component), 'dimensions').length === 1);
    if (!title || !description) throw new SourceError('O título ou a descrição de uma proposta não foi identificado no painel.');
    add(`details.${index}.title`, page, title);
    add(`details.${index}.description`, page, description);
    for (const [key, label] of [['engagement', 'Engajamento'], ['posts', 'Postagens'], ['authors', 'Autores'], ['reach', 'Alcance']]) {
      add(`details.${index}.${key}`, page, metricByTitle(page, label));
    }
    return { ...proposalText(page), context: summaries[index] };
  });
  const range = dateRange(config, analytics, engagement);
  const date = value => {
    const text = String(value);
    return `${Number(text.slice(6, 8))} ${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(text.slice(4, 6)) - 1]}`;
  };
  const startYear = String(range.startDate).slice(0, 4), endYear = String(range.endDate).slice(0, 4);
  const name = config.shareable.name || '';
  const week = name.match(/(\d{1,2})\s*[ªº°]?\s*Semana/i)?.[1];
  if (!week) throw new SourceError('A semana do relatório não foi identificada no nome do painel.');
  return {
    report: { week, edition: `${name.match(/(\d+)\s*[ªº°]?\s*edi[çc][aã]o/i)?.[1] || '1'}ª Edição`,
      period: `${date(range.startDate)}${startYear === endYear ? '' : ' ' + startYear} a ${date(range.endDate)} · ${endYear}`, details }, tasks
  };
}

/** The Thursday edition keeps its five proposals as editorial text on Destaques. */
export function planThursdayExtraction(config) {
  const name = clean(config?.shareable?.name);
  const entry = config?.navigationInfo?.navItems?.find(item => folded(item.page?.displayName) === 'destaques')?.page;
  const page = config?.page?.find(item => item.pageId === entry?.pageId);
  if (!/2\s*[ªº°]?\s*edi[çc][aã]o/i.test(name) || !page) throw new SourceError('O link não contém a página de destaques da edição de quinta.');
  const texts = textComponents(page);
  const ranks = [1, 2, 3, 4, 5].map(rank => texts.find(item => item.text === String(rank) && item.left < 100));
  if (ranks.some(rank => !rank) || ranks.some((rank, index) => index > 0 && rank.top <= ranks[index - 1].top)) {
    throw new SourceError('Não foi possível identificar as cinco propostas da edição de quinta.');
  }
  const overview = texts.find(item => item.top < ranks[0].top && item.text.length > 100 && !/espaçamento/i.test(item.text))?.text;
  const duration = pageProps(page).dateDuration;
  const date = value => {
    const digits = String(value ?? '');
    if (!/^\d{8}$/.test(digits)) throw new SourceError('O período da edição de quinta não foi identificado.');
    return `${Number(digits.slice(6, 8))} de ${['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'][Number(digits.slice(4, 6)) - 1]} de ${digits.slice(0, 4)}`;
  };
  const week = name.match(/(\d{1,2})\s*[ªº°]?\s*Semana/i)?.[1];
  if (!week || !overview || !duration?.startAnchor || !duration?.endAnchor) throw new SourceError('Os destaques ou o período da edição de quinta estão incompletos.');
  const details = ranks.map((rank, index) => {
    // The heading can sit slightly above the rank, and some headings name a theme instead of one PL.
    const block = texts.filter(item => item.top >= rank.top - 30 && item.top < (ranks[index + 1]?.top ?? Infinity));
    const heading = block.find(item => Math.abs(item.top - rank.top) <= 30 && item.left > rank.left
      && /\bPostagens\s*:/i.test(item.text) && /\bEngajamento\s*:/i.test(item.text));
    const marker = heading?.text.search(/\bPostagens\s*:/i) ?? -1;
    const title = marker > 0 ? heading.text.slice(0, marker).replace(/\|\s*$/, '').trim() : '';
    const metrics = marker > 0 ? heading.text.slice(marker).match(/^Postagens\s*:\s*([\d.]+)\s+Engajamento\s*:\s*([\d.]+)\s*pts?\.?\s*\(\s*([\d.,]+)\s*%\s*\)/i) : null;
    const description = block.find(item => item.top > (heading?.top ?? rank.top) && item.text.length > 30
      && !/^(?:📊|🎯|📢)/u.test(item.text) && !/espaçamento/i.test(item.text) && !/\bPostagens\s*:/i.test(item.text))?.text;
    const relatedHeading = block.find(item => /^Propostas relacionadas\s*:/i.test(item.text));
    const related = relatedHeading ? block.filter(item => item.top === relatedHeading.top && item.left > relatedHeading.left
      && /^(?:PLP?|PEC)\s*\d+\s*\/\s*\d{4}$/i.test(item.text)).sort((a, b) => a.left - b.left).map(item => item.text).join(' e ') : '';
    const section = prefix => block.find(item => folded(item.text).includes(prefix))?.text.replace(/^[^:]+:\s*/u, '').trim();
    const channel = section('canal de destaque');
    const mobilized = section('o que mobilizou');
    const opinion = section('o que dizem');
    if (!title || !metrics || !description || !channel || !mobilized || !opinion) {
      throw new SourceError(`Os dados da proposta ${index + 1} da edição de quinta estão incompletos.`);
    }
    return { title: clean(title), description, related, posts: Number(metrics[1].replaceAll('.', '')),
      engagement: Number(metrics[2].replaceAll('.', '')), percent: metrics[3].replace('.', ',') + '%', channel, mobilized, opinion };
  });
  return { kind: 'thursday', week, edition: '2ª Edição', period: `${date(duration.startAnchor)} a ${date(duration.endAnchor)}`, overview, details };
}

export function dataValue(response, previous = false) {
  const datasets = (response?.dataSubset || []).filter(item => Boolean(item.isCompare) === previous && !item.isTotals).map(item => item.dataset?.tableDataset).filter(Boolean);
  const table = datasets[0], column = table?.column?.[0];
  if (response?.error || response?.errorStatus || !table || !column || table.size !== 1 || column.nullIndex?.includes(0)) {
    throw new SourceError('Um indicador retornou vazio ou ambíguo. Confira se o painel está completo e público.');
  }
  for (const kind of ['doubleColumn', 'stringColumn', 'int64Column', 'int32Column', 'boolColumn']) {
    if (column[kind]?.values?.length) return column[kind].values[0];
  }
  throw new SourceError('Um indicador do painel não retornou um valor válido.');
}

export async function scrapeReport(value, { fetcher = fetch, now = () => new Date() } = {}) {
  const url = validateSourceUrl(value).href;
  const source = await resolveReportLink(url, fetcher);
  const model = await googleRequest('getReport', { reportId: source.reportId, includePages: true, updateViewedDate: false, updateFirestore: false, draftRequestMode: 0, mobileFriendlyView: false }, fetcher);
  if (/2\s*[ªº°]?\s*edi[çc][aã]o/i.test(model.reportConfig?.shareable?.name || '')) {
    return { report: planThursdayExtraction(model.reportConfig), source: { url, resolvedUrl: source.resolvedUrl,
      title: clean(model.reportConfig.shareable.name), fetchedAt: now().toISOString(), adapter: 'camara-looker-thursday-v1' } };
  }
  const plan = planExtraction(model.reportConfig);
  // Google validates each batch in the context of one visible report page.
  const groups = Map.groupBy(plan.tasks, task => task.request.requestContext.reportContext.pageId);
  for (const tasks of groups.values()) {
    for (let offset = 0; offset < tasks.length; offset += 10) {
    const batch = tasks.slice(offset, offset + 10);
    const data = await googleRequest('batchedDataV2', { dataRequest: batch.map(task => task.request) }, fetcher);
    if (data.dataResponse?.length !== batch.length) throw new SourceError('A leitura dos indicadores ficou incompleta. Tente novamente.', 502);
    batch.forEach((task, index) => {
      const path = task.key.split('.');
      let object = plan.report;
      for (const part of path.slice(0, -1)) object = object[part];
      const field = path.at(-1), value = dataValue(data.dataResponse[index]);
      if (task.key === 'totalEngagement') plan.report.previousEngagement = Number(dataValue(data.dataResponse[index], true));
      if (['title', 'description'].includes(field)) {
        object[field] = clean(value);
        if (!object[field]) throw new SourceError('Uma proposta retornou sem título ou descrição.');
      } else {
        object[field] = Number(value);
        if (!Number.isFinite(object[field]) || object[field] < 0) throw new SourceError('O painel retornou uma métrica inválida.');
      }
    });
    }
  }
  const report = plan.report;
  if (!report.totalEngagement || !report.totalPosts) throw new SourceError('O painel não contém engajamento e postagens para o período.');
  if (!report.previousEngagement) throw new SourceError('O painel não contém engajamento da semana anterior para calcular a variação.');
  report.growth = ((report.totalEngagement / report.previousEngagement - 1) * 100).toFixed(1).replace('.', ',') + '%';
  for (const item of report.details) item.percent = (item.engagement / report.totalEngagement * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  delete report.previousEngagement;
  return { report, source: { url, resolvedUrl: source.resolvedUrl, title: clean(model.reportConfig.shareable.name), fetchedAt: now().toISOString(), adapter: 'camara-looker-v1' } };
}
