import { SOURCE_CONFIG } from './source-config.js';

const STORAGE_KEY = 'a4-history-key-v1';
const KEY_PATTERN = /^[0-9a-f]{64}$/;

export function historyKey(storage = localStorage, cryptoApi = crypto) {
  const saved = storage.getItem(STORAGE_KEY);
  if (KEY_PATTERN.test(saved || '')) return saved;
  const bytes = cryptoApi.getRandomValues(new Uint8Array(32));
  const key = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  storage.setItem(STORAGE_KEY, key);
  return key;
}

export function useHistoryKey(value, storage = localStorage) {
  const key = String(value || '').trim().toLowerCase();
  if (!KEY_PATTERN.test(key)) throw new Error('A chave deve conter 64 caracteres hexadecimais.');
  storage.setItem(STORAGE_KEY, key);
  return key;
}

export function historyEndpoint(location = globalThis.location) {
  if (['localhost', '127.0.0.1'].includes(location?.hostname)) return '/api/history';
  return new URL('/api/history', SOURCE_CONFIG.endpoint).href;
}

export async function historyRequest(path = '', { method = 'GET', body, fetcher = fetch, storage = localStorage } = {}) {
  let response;
  try {
    response = await fetcher(historyEndpoint() + path, {
      method,
      headers: { 'X-A4-History-Key': historyKey(storage), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20_000)
    });
  } catch { throw new Error('Não foi possível conectar ao histórico. Tente novamente.'); }
  let data;
  try { data = await response.json(); } catch { throw new Error('O histórico retornou uma resposta inválida.'); }
  if (!response.ok) throw new Error(data.error || 'Não foi possível acessar o histórico.');
  return data;
}

export const listHistory = () => historyRequest().then(data => data.reports);
export const getHistoryReport = id => historyRequest('/' + encodeURIComponent(id));
export const saveHistoryReport = (id, url, report) => historyRequest(id ? '/' + encodeURIComponent(id) : '', { method: id ? 'PUT' : 'POST', body: { url, report } }).then(data => data.report);
export const deleteHistoryReport = id => historyRequest('/' + encodeURIComponent(id), { method: 'DELETE' });
