/** Accept the signed values used in Brazilian reports, including Unicode minus. */
export function growthInfo(input) {
  const source = String(input ?? '').trim().replace(/[−–]/g, '-').replace(/\s/g, '').replace(/%$/, '');
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(source)) return { value: null, direction: null, percent: '' };
  const value = Number(source.replace(',', '.'));
  return {
    value,
    direction: value < 0 ? 'negative' : value > 0 ? 'positive' : 'neutral',
    percent: value.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%',
    magnitude: Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%'
  };
}
