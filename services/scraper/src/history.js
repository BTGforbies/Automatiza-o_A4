const ID = /^[0-9a-f]{32}$/;
const KEY = /^[0-9a-f]{64}$/;
const SOURCE_HOSTS = new Set(['cd.leg.br', 'camara.leg.br', 'www.camara.leg.br', 'datastudio.google.com', 'lookerstudio.google.com']);
const encoder = new TextEncoder();

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function ownerHash(request) {
  const key = request.headers.get('X-A4-History-Key') || '';
  if (!KEY.test(key)) throw fail('Chave do histórico inválida.', 401);
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(key));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readBody(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) throw fail('Envie os dados em JSON.', 415);
  if (Number(request.headers.get('Content-Length')) > 120_000) throw fail('O relatório excede o tamanho permitido.', 413);
  const reader = request.body?.getReader(), decoder = new TextDecoder();
  let raw = '', size = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 120_000) { await reader.cancel(); throw fail('O relatório excede o tamanho permitido.', 413); }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
  }
  try { return JSON.parse(raw); } catch { throw fail('JSON inválido.'); }
}

function validReport(input) {
  const { url, report } = input || {};
  let parsed;
  try { parsed = new URL(url); } catch { throw fail('Link do relatório inválido.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || !SOURCE_HOSTS.has(parsed.hostname) || parsed.href.length > 2048) throw fail('Link do relatório inválido.');
  if (!report || typeof report !== 'object' || Array.isArray(report) || !Array.isArray(report.details) || report.details.length !== 5) throw fail('Dados do relatório incompletos.');
  if (typeof report.week !== 'string' || typeof report.period !== 'string' || report.week.length > 100 || report.period.length > 160) throw fail('Semana ou período inválido.');
  return { url, report };
}

const summary = row => ({ id: row.id, url: row.url, week: row.week, period: row.period,
  kind: JSON.parse(row.report_json).kind === 'thursday' ? 'thursday' : 'monday',
  createdAt: row.created_at, updatedAt: row.updated_at });

export async function handleHistory(request, env, pathname, reply) {
  if (!env.DB) return reply({ error: 'Banco do histórico indisponível.' }, 503);
  try {
    const owner = await ownerHash(request);
    if (pathname === '/api/history') {
      if (request.method === 'GET') {
        const rows = await env.DB.prepare('SELECT id, url, week, period, report_json, created_at, updated_at FROM reports WHERE owner_hash = ? ORDER BY updated_at DESC').bind(owner).all();
        return reply({ reports: (rows.results || []).map(summary) });
      }
      if (request.method === 'POST') {
        const { url, report } = validReport(await readBody(request));
        const id = crypto.randomUUID().replaceAll('-', ''), now = new Date().toISOString();
        await env.DB.prepare('INSERT INTO reports (id, owner_hash, url, week, period, report_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, owner, url, report.week, report.period, JSON.stringify(report), now, now).run();
        return reply({ report: { id, url, week: report.week, period: report.period, kind: report.kind === 'thursday' ? 'thursday' : 'monday', createdAt: now, updatedAt: now } }, 201);
      }
      return reply({ error: 'Método não permitido.' }, 405, { Allow: 'GET, POST, OPTIONS' });
    }
    const id = pathname.slice('/api/history/'.length);
    if (!ID.test(id)) return reply({ error: 'Relatório não encontrado.' }, 404);
    if (request.method === 'GET') {
      const row = await env.DB.prepare('SELECT * FROM reports WHERE id = ? AND owner_hash = ?').bind(id, owner).first();
      return row ? reply({ ...summary(row), report: JSON.parse(row.report_json) }) : reply({ error: 'Relatório não encontrado.' }, 404);
    }
    if (request.method === 'PUT') {
      const { url, report } = validReport(await readBody(request));
      const now = new Date().toISOString();
      const result = await env.DB.prepare('UPDATE reports SET url = ?, week = ?, period = ?, report_json = ?, updated_at = ? WHERE id = ? AND owner_hash = ?')
        .bind(url, report.week, report.period, JSON.stringify(report), now, id, owner).run();
      return result.meta?.changes ? reply({ report: { id, url, week: report.week, period: report.period, kind: report.kind === 'thursday' ? 'thursday' : 'monday', updatedAt: now } }) : reply({ error: 'Relatório não encontrado.' }, 404);
    }
    if (request.method === 'DELETE') {
      const result = await env.DB.prepare('DELETE FROM reports WHERE id = ? AND owner_hash = ?').bind(id, owner).run();
      return result.meta?.changes ? reply({ deleted: true }) : reply({ error: 'Relatório não encontrado.' }, 404);
    }
    return reply({ error: 'Método não permitido.' }, 405, { Allow: 'GET, PUT, DELETE, OPTIONS' });
  } catch (error) {
    if (error.status) return reply({ error: error.message }, error.status);
    console.error('a4_history_failed', { name: error.name, message: error.message });
    return reply({ error: 'Não foi possível acessar o histórico. Tente novamente.' }, 503);
  }
}
