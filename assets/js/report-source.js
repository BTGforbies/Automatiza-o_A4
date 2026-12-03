import { SOURCE_CONFIG, sourceEndpoint } from './source-config.js';

const SOURCE_HOSTS = new Set(['cd.leg.br', 'camara.leg.br', 'www.camara.leg.br', 'datastudio.google.com', 'lookerstudio.google.com']);

export function reportLink(value) {
  let url;
  try { url = new URL(String(value).trim()); } catch { throw new Error('Informe o link do relatório Câmara nas Redes.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !SOURCE_HOSTS.has(url.hostname) || url.href.length > 2048) {
    throw new Error('Use um link HTTPS de cd.leg.br, camara.leg.br ou de um painel público do Looker Studio.');
  }
  return url.href;
}

export function validateScrapedReport(payload, requestedUrl, expectedKind = 'monday') {
  const input = payload?.report;
  const fail = () => { throw new Error('A leitura do link retornou dados incompletos. Confira o painel e tente novamente.'); };
  if (!input || !Array.isArray(input.details) || input.details.length !== 5 || payload.source?.url !== requestedUrl) fail();
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const numeric = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (expectedKind === 'thursday') {
    if (input.kind !== 'thursday') throw new Error('Este link é da edição de segunda. Abra a aba Segunda para importá-lo.');
    if (!text(input.week) || !text(input.period) || !text(input.overview) || !input.details.every(item =>
      ['title', 'description', 'percent', 'channel', 'mobilized', 'opinion'].every(key => text(item[key]))
      && (item.related == null || typeof item.related === 'string') && numeric(item.posts) && numeric(item.engagement))) fail();
    return { report: { kind: 'thursday', week: input.week, edition: '2ª Edição', period: input.period,
      overview: input.overview, details: input.details.map(item => ({ title: item.title, description: item.description, related: item.related || '',
        posts: item.posts, engagement: item.engagement, percent: item.percent,
        channel: item.channel, mobilized: item.mobilized, opinion: item.opinion })) }, source: payload.source };
  }
  if (input.kind === 'thursday') throw new Error('Este link é da edição de quinta. Abra a aba Quinta para importá-lo.');
  if (!text(input.week) || !text(input.period) || !text(input.growth) || !['totalEngagement', 'totalPosts', 'totalReach'].every(key => numeric(input[key]))) fail();
  if (!input.totalEngagement || !input.totalPosts) fail();
  const details = input.details.map(item => {
    if (!['title', 'description', 'context'].every(key => text(item[key])) || !['engagement', 'posts', 'authors', 'reach'].every(key => numeric(item[key]))
      || !Array.isArray(item.arguments) || item.arguments.length > 3
      || item.arguments.some(argument => !argument || (argument.label != null && typeof argument.label !== 'string')
        || (argument.percent != null && (!numeric(argument.percent) || argument.percent > 100)))) fail();
    return { title: item.title, description: item.description, context: item.context, related: typeof item.related === 'string' ? item.related : '',
      analyzed: typeof item.analyzed === 'string' ? item.analyzed : '', engagement: item.engagement, posts: item.posts, authors: item.authors, reach: item.reach,
      percent: typeof item.percent === 'string' ? item.percent : '', arguments: item.arguments.map(({ label, percent }) => ({ label, percent })) };
  });
  // Prewritten Evolution and Panorama are excluded; the per-project executive summaries remain.
  return { report: { week: input.week, edition: input.edition, period: input.period, growth: input.growth,
    totalEngagement: input.totalEngagement, totalPosts: input.totalPosts, totalReach: input.totalReach, details }, source: payload.source };
}

export async function readReportLink(value, { endpoint = sourceEndpoint(), fetcher = fetch, timeoutMs = SOURCE_CONFIG.timeoutMs, expectedKind = 'monday' } = {}) {
  const url = reportLink(value);
  if (!endpoint) throw new Error('O serviço de leitura de links ainda não está configurado. Consulte as instruções de execução do projeto.');
  let response;
  try {
    response = await fetcher(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }), signal: AbortSignal.timeout(timeoutMs), credentials: 'omit', cache: 'no-store' });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' || error.name === 'AbortError'
      ? 'A leitura do painel demorou mais que o esperado. Tente novamente.'
      : 'Não foi possível acessar o serviço de leitura do link. Tente novamente em alguns instantes.');
  }
  let payload;
  try { payload = await response.json(); } catch { throw new Error('O serviço de leitura não retornou uma resposta válida.'); }
  if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Não foi possível ler o relatório pelo link.');
  return validateScrapedReport(payload, url, expectedKind);
}
