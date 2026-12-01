import { growthInfo } from './report-growth.js';
import { NARRATIVE_PROMPTS, GENERATION_CONFIG } from './narrative-prompts.js?v=4';
import { COVER_TEXT_LIMITS, limitCoverText } from './cover-text.js';

const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const count = value => Math.max(0, Number(value) || 0);
const quantity = value => {
  const total = count(value);
  if (total >= 1e6) return (total / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + (total === 1e6 ? ' milhão' : ' milhões');
  if (total >= 1e3) return (total / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
  return total.toLocaleString('pt-BR');
};

/** Explicit allowlist: the uploaded PDF's overview prose never reaches generation. */
export function narrativeData(report) {
  return {
    totalEngagement: count(report.totalEngagement), growth: growthInfo(report.growth).percent,
    annualMedian: report.annualMedian !== '' && report.annualMedian != null && Number.isFinite(Number(report.annualMedian)) ? count(report.annualMedian) : null,
    proposals: (report.details || []).map(item => ({
      title: clean(item.title), description: clean(item.description), context: clean(item.context),
      engagement: count(item.engagement), percent: clean(item.percent),
      arguments: (item.arguments || []).filter(argument => clean(argument.label) && argument.percent != null)
        .map(argument => ({ label: clean(argument.label), percent: count(argument.percent) }))
    })).sort((a, b) => b.engagement - a.engagement)
  };
}

const article = title => /^(PEC\b|Proposta\b|Medida\b|Emenda\b)/i.test(title) ? 'a' : 'o';

function proceduralFact(context) {
  if (/autores[\s\S]{0,100}(?:requerimentos? de retirada|solicitaram[\s\S]{0,30}retirada)/i.test(context)) return 'Os autores solicitaram a retirada das proposições.';
  if (/aprovad[ao][\s\S]{0,35}Senado/i.test(context) && /(?:seguiu|enviad[ao])[\s\S]{0,25}Câmara/i.test(context)) return 'A tramitação incluiu aprovação no Senado e envio à Câmara.';
  if (/dividiu opini|apoiadores[\s\S]{0,80}críticos/i.test(context)) return 'As manifestações apresentaram posições divergentes sobre a medida.';
  return '';
}

/** Deterministic synthesis for the static site, explicitly identified as local. */
export function composeLocalNarratives(report, { evolutionMaxChars = COVER_TEXT_LIMITS.evolution.maxChars, panoramaMaxChars = COVER_TEXT_LIMITS.panorama.maxChars } = {}) {
  evolutionMaxChars = Math.min(COVER_TEXT_LIMITS.evolution.maxChars, evolutionMaxChars);
  panoramaMaxChars = Math.min(COVER_TEXT_LIMITS.panorama.maxChars, panoramaMaxChars);
  const data = narrativeData(report), change = growthInfo(data.growth), first = data.proposals[0];
  let evolution = `O engajamento da semana chegou a ${quantity(data.totalEngagement)}`;
  if (change.direction === 'positive') evolution += ` — alta de ${change.magnitude} em relação à semana anterior`;
  if (change.direction === 'negative') evolution += ` — queda de ${change.magnitude} em relação à semana anterior`;
  if (change.direction === 'neutral') evolution += ', mantendo-se estável em relação à semana anterior';
  if (data.annualMedian != null) {
    const relation = data.totalEngagement > data.annualMedian ? 'acima da' : data.totalEngagement < data.annualMedian ? 'abaixo da' : 'igual à';
    evolution += ` e resultado ${relation} mediana anual informada`;
  }
  evolution += '.';
  if (first?.title && first.engagement > 0) {
    const leader = data.proposals[1]?.engagement === first.engagement ? 'esteve entre os destaques' : 'concentrou a maior participação';
    const detail = ` ${article(first.title).toUpperCase()} ${first.title} ${leader}${first.percent ? `, com ${first.percent} do total` : ''}.`;
    if (evolution.length + detail.length <= evolutionMaxChars) evolution += detail;
  }

  const parts = data.proposals.map((item, index) => {
    const share = item.percent ? `${item.percent} do engajamento` : 'participação no debate';
    let opening;
    if (!index) opening = `${article(item.title).toUpperCase()} ${item.title} ${data.proposals[1]?.engagement === item.engagement ? 'esteve entre os destaques' : 'liderou a participação'}, com ${share}.`;
    else if (index === 1) opening = `Em seguida, ${article(item.title)} ${item.title} reuniu ${share}.`;
    else opening = `${index === data.proposals.length - 1 ? 'Entre os demais destaques, ' : 'Já '}${article(item.title)} ${item.title} registrou ${share}.`;
    const fact = proceduralFact(item.context);
    const argumentsList = [...item.arguments].sort((a, b) => b.percent - a.percent).slice(0, 2).map(argument => `“${argument.label}”`);
    const transitions = ['O debate destacou', 'Entre os argumentos recorrentes, apareceram', 'As manifestações abordaram', 'A discussão reuniu argumentos sobre', 'Também ganharam destaque'];
    const focus = argumentsList.length ? `${transitions[index % transitions.length]} ${argumentsList.join(' e ')}.` : item.description ? `O tema em discussão: ${item.description}` : '';
    return { opening, fact, focus };
  });
  const join = items => items.map(item => [item.opening, item.fact, item.focus].filter(Boolean).join(' ')).join(' ');
  let panorama = join(parts);
  if (panorama.length > panoramaMaxChars) {
    // Keep the five proposals before spending the available space on supporting facts.
    const compact = parts.map(part => ({ opening: part.opening, fact: '', focus: '' }));
    for (const field of ['fact', 'focus']) {
      for (let index = 0; index < parts.length; index++) {
        compact[index][field] = parts[index][field];
        if (join(compact).length > panoramaMaxChars) compact[index][field] = '';
      }
    }
    panorama = join(compact);
  }
  return { evolution: limitCoverText(evolution, 'evolution', evolutionMaxChars), panorama: limitCoverText(panorama || 'Não há propostas informadas para compor o panorama.', 'panorama', panoramaMaxChars), narrativeSource: 'local' };
}

export async function generateNarratives(report, { endpoint = GENERATION_CONFIG.endpoint, fetchImpl = globalThis.fetch } = {}) {
  if (!endpoint) return composeLocalNarratives(report);
  const target = new URL(endpoint, globalThis.location?.href);
  if (target.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(target.hostname)) throw new Error('Configure um serviço de geração com HTTPS.');
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetchImpl(target.href, {
      method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompts: NARRATIVE_PROMPTS, data: narrativeData(report) }), signal: controller.signal
    });
    if (!response.ok) throw new Error('O serviço de geração não respondeu. Revise a configuração e tente novamente.');
    const result = await response.json();
    if (![result.evolution, result.panorama].every(value => typeof value === 'string' && value.trim() && value.length <= 12000)) throw new Error('O serviço de geração retornou textos inválidos.');
    return { evolution: limitCoverText(result.evolution, 'evolution'), panorama: limitCoverText(result.panorama, 'panorama'), narrativeSource: 'ai' };
  } finally { clearTimeout(timeout); }
}
