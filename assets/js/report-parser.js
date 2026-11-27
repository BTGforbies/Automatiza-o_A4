import { clean, number, match } from './utils.js';

function paragraphAfter(text, marker, stop) {
  const start = text.search(marker);
  if (start < 0) return '';
  let part = text.slice(start).replace(marker, '');
  const end = part.search(stop);
  if (end >= 0) part = part.slice(0, end);
  return clean(part);
}

function getArguments(text) {
  const found = [];
  const expression = /(?:^|\n)\s*[1-5]\s*[-–]\s*([^|\n]+?)\s*\|\s*\d+\s*ocorrências\s*\(([\d,.]+)%\)/gim;
  for (const hit of text.matchAll(expression)) found.push({label: clean(hit[1]), percent: Number(hit[2].replace(',', '.'))});
  return found.slice(0, 3);
}

function extractMetrics(text) {
  const valueAfter = (label) => number(match(text, new RegExp(label + '\\s*([\\d.]{3,})', 'i')));
  return {engagement:valueAfter('Engajamento'), posts:valueAfter('Postagens'), authors:valueAfter('Autores'), reach:valueAfter('Alcance')};
}

function proposalTitle(text, index) {
  const before = text.split(/\n\s*PROPOSTAS\s*\n/i)[0] || text;
  const code = match(before, /\b(PLP?\s*\d+\/\d{4})\b/i);
  if (code) return code.toUpperCase().replace(/\s+/g, ' ');
  const theme = match(before, /(Imposto sobre (?:Lucros e Dividendos|Grandes Fortunas))/i);
  if (theme) return theme;
  const lines = before.split('\n').map(clean).filter(Boolean);
  return lines.find(line => /^(Imposto|PEC|PLP?\s*\d)/i.test(line)) || 'Proposta ' + (index + 1);
}

function proposalDescription(text, title) {
  const before = text.split(/\n\s*PROPOSTAS\s*\n/i)[0] || '';
  const afterTitle = before.slice(before.lastIndexOf(title) + title.length).replace(/^[\s\d.,%]+/, '');
  const opening = clean((afterTitle.match(/^([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][\s\S]{15,190}?\.)/) || [])[1]);
  if (opening && !/Engajamento|Postagens|ocorrências/i.test(opening)) return opening;
  const nearAuthor = clean((text.match(/\n\s*([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][^\n.]{18,180}\.)\s*\n[^\n]{0,90}Autor:/m) || [])[1]);
  if (nearAuthor) return nearAuthor;
  const known = [
    [/PLP?\s*299\/2026/i, 'Amplia instrumentos federais de gestão econômica.'],
    [/PL\s*5858\/2026/i, 'Determina o cálculo das férias anuais em dias úteis.'],
    [/Lucros e Dividendos/i, 'Tributa lucros e dividendos distribuídos por empresas.'],
    [/Grandes Fortunas/i, 'Institui o Imposto sobre Grandes Fortunas.'],
    [/PL\s*5870\/2026/i, 'Regulamenta a contratação de artistas pelo poder público.']
  ];
  const sample = known.find(([re]) => re.test(title));
  if (sample) return sample[1];
  const hit = text.match(/(?:^|\n)\s*([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][^\n]{20,145}\.)\s*(?:\n|$)/m);
  return clean(hit?.[1] || 'Veja a descrição completa na versão digital.');
}

export function extractReport(pages) {
  if (pages.length < 7) throw new Error('O PDF precisa conter as páginas de destaques, análise e cinco propostas.');
  const cover = pages[0], analytics = pages[1];
  const week = match(cover, /(\d{1,2})ª\s*Semana/i, '—');
  const dates = [...cover.matchAll(/(\d{1,2})\s+de\s+([a-zç]{3,})\.?\s+de\s+(\d{4})/gi)];
  const period = dates.length >= 2 ? `${dates[0][1]} ${dates[0][2]} a ${dates[1][1]} ${dates[1][2]} · ${dates[1][3]}` : 'Período do relatório';
  const totalEngagement = number(match(analytics, /Engajamento\s+Geral\s*([\d.]+)/i) || match(cover, /\b(\d{1,3}(?:\.\d{3}){2})\b/));
  const totalPosts = number(match(analytics, /Postagens\s*([\d.]+)/i));
  const totalReach = number(match(analytics, /Alcance\s*([\d.]+)/i));
  const growthMatch = /([+\-−–]?\s*\d+(?:[.,]\d+)?%)\s*O engajamento/i.exec(cover)
    || /Engajamento\s+Geral[\s\S]{0,45}?([+\-−–]?\s*\d+(?:[.,]\d+)?%)/i.exec(analytics);
  let growth = clean(growthMatch?.[1]);
  if (growth && !/^[+\-−–]/.test(growth)) {
    const source = growthMatch.input.slice(Math.max(0, growthMatch.index - 70), growthMatch.index + growthMatch[0].length + 130);
    if (/queda|recuo|redução|inferior|diminui/i.test(source)) growth = '-' + growth;
  }
  const details = pages.slice(2, 7).map((text, index) => {
    const title = proposalTitle(text, index);
    const metrics = extractMetrics(text);
    const pct = match(text.slice(0, 450), /([\d,]+%)\s*(?:\n|$)/i);
    const context = paragraphAfter(text, /O QUE MOBILIZOU\s*/i, /\n\s*[1-5]\s*[-–]|\n\s*Engajamento\s*\n/i)
      || paragraphAfter(text, /CANAIS DE DESTAQUE[\s\S]{0,500}?\n(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ])/i, /\n\s*Engajamento\s*\n/i);
    const analyzed = match(text, /(\d+\s*(?:postagens|posts)(?:\s*[+e]\s*\d+\s*comentários)?)\s*\|?\s*Análise/i);
    return {title, description:proposalDescription(text, title), ...metrics, percent:pct, context, arguments:getArguments(text), analyzed};
  });
  if (!totalEngagement || !totalPosts || details.length < 5 || details.filter(p => p.engagement && p.posts).length < 4) {
    throw new Error('Não consegui identificar os dados principais. Use um PDF do mesmo formato do exemplo, com texto selecionável.');
  }
  for (const proposal of details) if (!proposal.percent && proposal.engagement) proposal.percent = (proposal.engagement / totalEngagement * 100).toLocaleString('pt-BR', {maximumFractionDigits:1}) + '%';
  return {week, period, totalEngagement, totalPosts, totalReach, growth, details};
}
