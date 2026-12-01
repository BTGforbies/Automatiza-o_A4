import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from '../services/scraper/src/index.js';
import { historyKey, useHistoryKey } from '../assets/js/report-history.js';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../services/scraper/drizzle/0000_history.sql', import.meta.url), 'utf8').replace('--> statement-breakpoint', ''));
  return {
    prepare(sql) {
      return { bind(...params) {
        const query = sqlite.prepare(sql);
        return {
          all: async () => ({ results: query.all(...params) }),
          first: async () => query.get(...params),
          run: async () => ({ meta: { changes: Number(query.run(...params).changes) } })
        };
      } };
    }
  };
}

const KEY_A = 'a'.repeat(64), KEY_B = 'b'.repeat(64);
const report = { week: '47ª Semana', period: '16 a 22 nov. 2026', details: Array.from({ length: 5 }, (_, i) => ({ title: `PL ${i}` })) };
const url = 'https://cd.leg.br/CDRedes1_Semana47';
const handler = createHandler();
const db = database();
const request = (method, path, key = KEY_A, body) => handler(new Request('https://a4.test' + path, {
  method, headers: { Origin: 'https://corip-direx.github.io', 'X-A4-History-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {})
}), { DB: db });

test('histórico persiste, isola por chave, edita e exclui', async () => {
  const created = await request('POST', '/api/history', KEY_A, { url, report });
  assert.equal(created.status, 201);
  const id = (await created.json()).report.id;
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal((await (await request('GET', '/api/history', KEY_A)).json()).reports.length, 1);
  assert.equal((await (await request('GET', '/api/history', KEY_B)).json()).reports.length, 0);
  assert.equal((await request('GET', `/api/history/${id}`, KEY_B)).status, 404);
  assert.equal((await request('PUT', `/api/history/${id}`, KEY_B, { url, report })).status, 404);
  assert.equal((await request('DELETE', `/api/history/${id}`, KEY_B)).status, 404);
  const edited = { ...report, week: '48ª Semana' };
  assert.equal((await request('PUT', `/api/history/${id}`, KEY_A, { url, report: edited })).status, 200);
  assert.equal((await (await request('GET', `/api/history/${id}`, KEY_A)).json()).report.week, '48ª Semana');
  assert.equal((await request('DELETE', `/api/history/${id}`, KEY_A)).status, 200);
  assert.equal((await request('GET', `/api/history/${id}`, KEY_A)).status, 404);
});

test('histórico rejeita chave, fonte, origem e método inválidos', async () => {
  assert.equal((await request('GET', '/api/history', 'abc')).status, 401);
  assert.equal((await request('POST', '/api/history', KEY_A, { url: 'https://example.com', report })).status, 400);
  assert.equal((await request('POST', '/api/history', KEY_A, { url, report: { ...report, details: [] } })).status, 400);
  assert.equal((await request('PATCH', '/api/history', KEY_A)).status, 405);
  const forbidden = await handler(new Request('https://a4.test/api/history', { headers: { Origin: 'https://example.com', 'X-A4-History-Key': KEY_A } }), { DB: db });
  assert.equal(forbidden.status, 403);
  const preflight = await handler(new Request('https://a4.test/api/history', { method: 'OPTIONS', headers: { Origin: 'https://corip-direx.github.io' } }), { DB: db });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /X-A4-History-Key/);
});

test('histórico identifica a edição de quinta mesmo com link direto do Looker', async () => {
  const directUrl = 'https://lookerstudio.google.com/reporting/db9738ab-13fa-4594-b105-fd05b849c46d';
  const thursday = { ...report, kind: 'thursday', week: '48', period: '23 a 25 nov. 2026' };
  assert.equal((await request('POST', '/api/history', KEY_B, { url: directUrl, report: thursday })).status, 201);
  const list = (await (await request('GET', '/api/history', KEY_B)).json()).reports;
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, 'thursday');
});

test('chave do navegador é estável e pode ser transferida', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const first = historyKey(storage, crypto);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(historyKey(storage, crypto), first);
  assert.equal(useHistoryKey(KEY_B, storage), KEY_B);
  assert.equal(historyKey(storage, crypto), KEY_B);
  assert.throws(() => useHistoryKey('bad', storage));
});
