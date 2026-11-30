export const SOURCE_CONFIG = Object.freeze({
  endpoint: 'https://a4-leitura-relatorios-btg.traco0061.chatgpt.site/api/scrape',
  timeoutMs: 120_000
});

export function sourceEndpoint(location = globalThis.location) {
  if (['localhost', '127.0.0.1'].includes(location?.hostname)) return '/api/scrape';
  return SOURCE_CONFIG.endpoint;
}
