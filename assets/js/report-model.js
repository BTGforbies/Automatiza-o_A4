import { short } from './utils.js';

const text = (value) => String(value ?? '').trim();
const numeric = (value) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;

export function normalizeReport(input = {}) {
  const report = {
    week: text(input.week), edition: text(input.edition) || '1ª Edição',
    period: text(input.period), growth: text(input.growth),
    totalEngagement: numeric(input.totalEngagement), totalPosts: numeric(input.totalPosts),
    totalReach: numeric(input.totalReach), details: (input.details || []).map((item) => ({
      title: text(item.title), description: text(item.description), context: text(item.context),
      related: text(item.related), analyzed: text(item.analyzed),
      engagement: numeric(item.engagement), posts: numeric(item.posts),
      authors: numeric(item.authors), reach: numeric(item.reach), percent: text(item.percent),
      arguments: (item.arguments || []).map((argument) => ({
        label: text(argument.label), percent: Math.min(100, numeric(argument.percent))
      }))
    }))
  };
  for (const item of report.details) {
    if (!item.percent && report.totalEngagement) {
      item.percent = (item.engagement / report.totalEngagement * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
    }
  }
  report.evolution = text(input.evolution) || `O engajamento da semana chegou a ${short(report.totalEngagement)}${report.growth ? `, com variação de ${report.growth} em relação à semana anterior` : ''}.`;
  // Do not infer editorial analysis. The user can supply the complete approved prose.
  report.panorama = text(input.panorama) || report.details.map((item) => `${item.title}: ${item.percent || 'percentual não informado'} do engajamento. ${item.description}`).join(' ');
  return report;
}

export function safeReportUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch { return ''; }
}
