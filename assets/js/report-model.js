import { growthInfo } from './report-growth.js';
import { composeLocalNarratives } from './report-narratives.js?v=5';

const text = (value) => String(value ?? '').trim();
const numeric = (value) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const argumentPercent = value => value === '' || value == null || !Number.isFinite(Number(value)) ? null : Math.min(100, numeric(value));

export function missingArguments(report) {
  return (report.details || []).flatMap((item, proposalIndex) =>
    Array.from({ length: 3 }, (_, argumentIndex) => ({ proposalIndex, argumentIndex,
      argument: item.arguments?.[argumentIndex] })).filter(({ argument }) =>
      !String(argument?.label ?? '').trim() || argument?.percent == null));
}

export function normalizeReport(input = {}) {
  const report = {
    week: text(input.week), edition: text(input.edition) || '1ª Edição',
    period: text(input.period), growth: growthInfo(input.growth).percent,
    annualMedian: input.annualMedian !== '' && input.annualMedian != null && Number.isFinite(Number(input.annualMedian)) && Number(input.annualMedian) >= 0 ? Number(input.annualMedian) : null,
    narrativeSource: text(input.narrativeSource),
    totalEngagement: numeric(input.totalEngagement), totalPosts: numeric(input.totalPosts),
    totalReach: numeric(input.totalReach), details: (input.details || []).map((item) => ({
      title: text(item.title), description: text(item.description), context: text(item.context),
      related: text(item.related), analyzed: text(item.analyzed),
      engagement: numeric(item.engagement), posts: numeric(item.posts),
      authors: numeric(item.authors), reach: numeric(item.reach), percent: text(item.percent),
      arguments: Array.from({ length: 3 }, (_, index) => ({
        label: text(item.arguments?.[index]?.label), percent: argumentPercent(item.arguments?.[index]?.percent)
      }))
    }))
  };
  for (const item of report.details) {
    if (!item.percent && report.totalEngagement) {
      item.percent = (item.engagement / report.totalEngagement * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
    }
  }
  const generated = composeLocalNarratives(report);
  report.evolution = text(input.evolution) || generated.evolution;
  report.panorama = text(input.panorama) || generated.panorama;
  return report;
}

export function safeReportUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch { return ''; }
}
