import { scrapeReport, SourceError, validateSourceUrl } from './looker-source.js';
import { handleHistory } from './history.js';

const DEFAULT_ORIGINS = ['https://corip-direx.github.io'];

function allowedOrigin(origin, env) {
  const origins = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(',')).split(',').map(value => value.trim());
  if (origins.includes(origin)) return origin;
  if (/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin || '')) return origin;
  return '';
}

export function createHandler({ scraper = scrapeReport, clock = () => Date.now() } = {}) {
  const pending = new Map(), recent = new Map();
  return async function handle(request, env = {}) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    const allowed = allowedOrigin(origin, env);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
    if (allowed) headers['Access-Control-Allow-Origin'] = allowed;
    const reply = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });
    if (['/', '/health'].includes(url.pathname) && request.method === 'GET') return reply({ status: 'ok', service: 'a4-link-scraper', adapter: 'camara-looker-v1' });
    const historyRoute = url.pathname === '/api/history' || url.pathname.startsWith('/api/history/');
    if (url.pathname !== '/api/scrape' && !historyRoute) return reply({ error: 'Endereço não encontrado.' }, 404);
    if (origin && !allowed) return reply({ error: 'Origem não autorizada.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': historyRoute ? 'GET, POST, PUT, DELETE, OPTIONS' : 'POST, OPTIONS', 'Access-Control-Allow-Headers': historyRoute ? 'Content-Type, X-A4-History-Key' : 'Content-Type', 'Access-Control-Max-Age': '600' } });
    if (historyRoute) return handleHistory(request, env, url.pathname, reply);
    if (request.method !== 'POST') return reply({ error: 'Use POST com o link do relatório.' }, 405, { Allow: 'POST, OPTIONS' });
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) return reply({ error: 'Envie o link em JSON.' }, 415);
    try {
      if (Number(request.headers.get('Content-Length')) > 4096) return reply({ error: 'O link enviado excede o tamanho permitido.' }, 413);
      const reader = request.body?.getReader(), decoder = new TextDecoder();
      let raw = '', size = 0;
      if (reader) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > 4096) { await reader.cancel(); return reply({ error: 'O link enviado excede o tamanho permitido.' }, 413); }
            raw += decoder.decode(value, { stream: true });
          }
          raw += decoder.decode();
        } finally { reader.releaseLock(); }
      }
      let input;
      try { input = JSON.parse(raw); } catch { return reply({ error: 'O corpo da requisição não é um JSON válido.' }, 400); }
      const sourceUrl = validateSourceUrl(input?.url).href;
      const ip = request.headers.get('CF-Connecting-IP') || 'local';
      const now = clock();
      for (const [key, value] of recent) if (now - value.started >= 60000) recent.delete(key);
      const quota = recent.get(ip) || { started: now, count: 0 };
      if (quota.count >= 6 || (pending.size >= 6 && !pending.has(sourceUrl))) return reply({ error: 'Há muitas leituras em andamento. Aguarde um minuto e tente novamente.' }, 429, { 'Retry-After': '60' });
      quota.count++; recent.set(ip, quota);
      if (!pending.has(sourceUrl)) pending.set(sourceUrl, scraper(sourceUrl));
      const operation = pending.get(sourceUrl);
      try { return reply(await operation); }
      finally { if (pending.get(sourceUrl) === operation) pending.delete(sourceUrl); }
    } catch (error) {
      if (error instanceof SourceError) return reply({ error: error.message }, error.status);
      return reply({ error: 'Não foi possível preparar os dados do link. Tente novamente.' }, 502);
    }
  };
}

export default { fetch: createHandler() };
