export const clean = (value) => String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
export const number = (value) => Number(String(value || '').replace(/\./g, '').replace(',', '.')) || 0;
export const fmt = (value) => new Intl.NumberFormat('pt-BR').format(value || 0);
export const short = (value) => value >= 1000000 ? (value / 1000000).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' mi' : value >= 1000 ? (value / 1000).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' mil' : fmt(value);
export const match = (text, expression, fallback = '') => clean((text.match(expression) || [])[1] || fallback);
