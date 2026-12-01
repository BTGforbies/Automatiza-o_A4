import { fmt, short } from './utils.js';
import { INTRODUCTION, METHODOLOGY } from './report-content.js';
import { normalizeReport, safeReportUrl } from './report-model.js?v=5';
import { growthInfo } from './report-growth.js';
import { COVER_TEXT_LIMITS, fitCoverText, coverTextFits } from './cover-text.js';
import { composeLocalNarratives } from './report-narratives.js?v=5';

const headerAsset = new URL('../templates/header-print.png?v=2', import.meta.url).href;
const footerAsset = new URL('../templates/footer.svg', import.meta.url).href;
const shortDetail = (value) => {
  const divisor = value >= 1000000 ? 1000000 : value >= 1000 ? 1000 : 1;
  const number = Math.trunc(value / divisor * 10) / 10;
  return number.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + (divisor === 1000000 ? ' mi' : divisor === 1000 ? ' mil' : '');
};
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function bindField(node, path, type = 'text', raw) {
  node.dataset.field = path;
  node.dataset.valueType = type;
  if (raw !== undefined) node.dataset.rawValue = String(raw);
  return node;
}

function section(title, text, className = '', field) {
  const node = el('section', `report-section ${className}`);
  const copy = el('div', 'report-section-copy', text);
  if (field) bindField(copy, field, 'multiline');
  node.append(el('h2', 'report-section-title', title), copy);
  return node;
}

function metric(label, value, note = '', dark = false, featured = false, field) {
  const node = el('div', `report-stat${dark ? ' dark' : ''}${featured ? ' featured' : ''}`);
  const amount = el('span', 'report-stat-value', value);
  if (field) bindField(amount, field.path, 'number', field.value);
  node.append(el('span', 'report-stat-label', label), amount);
  if (note) node.append(el('span', 'report-stat-note', note));
  return node;
}

function overviewCards(report) {
  const cards = el('section', 'report-overview-cards');
  for (const [index, item] of report.details.entries()) {
    const card = el('article', 'report-overview-card');
    const heading = el('div', 'report-card-heading');
    const title = /^(?:PLP?|PEC)\s+\d/.test(item.title) ? item.title.replace(/^(\S+)\s+/, '$1\n') : item.title;
    const prefix = `details.${index}.`;
    heading.append(el('span', 'report-card-rank', index + 1), bindField(el('strong', 'report-card-title', title), prefix + 'title'));
    const metrics = el('div', 'report-card-metrics');
    metrics.append(el('span', 'report-card-metric-label', 'Engajamento'), bindField(el('span', 'report-card-metric-value', fmt(item.engagement)), prefix + 'engagement', 'number', item.engagement), el('span', 'report-card-metric-label', '(%) do total'), bindField(el('span', 'report-card-metric-value', item.percent || '—'), prefix + 'percent', 'percentage'));
    card.append(heading, bindField(el('p', 'report-card-description', item.description), prefix + 'description'), metrics);
    cards.append(card);
  }
  return cards;
}

function proposalHeading(item, continued = false, index = 0) {
  const group = el('div', 'report-proposal-heading');
  const title = el('h2', 'report-section-title report-proposal-title');
  title.append(bindField(el('strong', '', item.title), `details.${index}.title`));
  const description = el('span', 'report-title-description', continued ? 'Continuação' : item.description);
  if (!continued) bindField(description, `details.${index}.description`);
  title.append(description);
  group.append(title);
  if (item.related && !continued) {
    const related = el('div', 'report-related', 'Propostas Relacionadas: ');
    related.append(bindField(el('strong', '', item.related), `details.${index}.related`));
    group.append(related);
  }
  return group;
}

function argumentChart(item, domain, index, editable) {
  const node = el('section', 'report-arguments');
  const heading = el('h3', 'report-arguments-heading', 'Principais Argumentos');
  if (item.analyzed) heading.append(bindField(el('span', 'report-analyzed', item.analyzed), `details.${index}.analyzed`));
  const chart = el('div', 'report-chart');
  chart.setAttribute('role', editable ? 'group' : 'img');
  chart.setAttribute('aria-label', item.arguments.filter(argument => argument.label && argument.percent != null).map((argument) => `${argument.label}: ${argument.percent}%`).join('; ') || 'Argumentos não informados');
  // Shared scale across all proposals, with room for percentages after the bars.
  for (const [argumentIndex, argument] of item.arguments.entries()) {
    const row = el('div', 'report-chart-row');
    if (!argument.label || argument.percent == null) {
      row.classList.add('report-chart-missing');
      if (editable) {
        const button = el('button', 'report-chart-fill', `+ Preencher argumento ${argumentIndex + 1}`);
        button.type = 'button'; button.dataset.fillArgument = `${index}.${argumentIndex}`;
        row.append(button);
      } else row.append(el('span', 'report-empty', `Argumento ${argumentIndex + 1} não informado`));
      chart.append(row);
      continue;
    }
    const track = el('div', 'report-chart-track');
    const bar = el('span', 'report-chart-bar');
    bar.style.width = `${argument.percent / domain * 78}%`;
    track.append(bar, bindField(el('span', 'report-chart-percent', argument.percent.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'), `details.${index}.arguments.${argumentIndex}.percent`, 'argument-percent', argument.percent));
    row.append(bindField(el('span', 'report-chart-label', argument.label), `details.${index}.arguments.${argumentIndex}.label`), track);
    chart.append(row);
  }
  node.append(heading, chart);
  return node;
}

function detail(item, domain, index, editable) {
  const node = el('article', `report-detail${item.related ? ' has-related' : ''}`);
  node.dataset.proposalIndex = String(index);
  const stats = el('div', 'report-stats report-detail-stats');
  const prefix = `details.${index}.`;
  stats.append(metric('Engajamento', shortDetail(item.engagement), item.percent ? `${item.percent} do total da semana` : '', true, false, { path: prefix + 'engagement', value: item.engagement }), metric('Postagens', fmt(item.posts), '', false, false, { path: prefix + 'posts', value: item.posts }), metric('Autores das postagens', fmt(item.authors), '', false, false, { path: prefix + 'authors', value: item.authors }), metric('Alcance estimado', fmt(item.reach), '', false, false, { path: prefix + 'reach', value: item.reach }));
  node.append(proposalHeading(item, false, index), stats, section('Contexto', item.context || 'Contexto não informado.', 'report-context', prefix + 'context'), argumentChart(item, domain, index, editable));
  return node;
}

function methodology() {
  const node = el('section', 'report-section report-methodology');
  const copy = el('div', 'report-methodology-copy');
  for (const paragraph of METHODOLOGY) copy.append(el('p', '', paragraph));
  node.append(el('h2', 'report-section-title', 'Metodologia'), copy);
  return node;
}

function createPage(container, report, qrData, url) {
  const page = el('article', 'report-page');
  const header = el(url ? 'a' : 'header', 'report-header');
  if (url) {
    header.href = url;
    header.target = '_blank';
    header.rel = 'noopener noreferrer';
    header.setAttribute('aria-label', 'Abrir o relatório completo na web');
    // Keep the editable week, period and edition usable inside the linked header.
    header.addEventListener('click', event => {
      if (event.target.closest('[contenteditable="plaintext-only"]')) event.preventDefault();
    });
  }
  const art = el('img', 'report-header-art');
  art.src = headerAsset; art.alt = 'Câmara nas Redes';
  const period = el('div', 'report-period');
  period.append(bindField(el('span', '', report.week), 'week'), document.createTextNode('ª Semana | '), bindField(el('span', '', report.period), 'period'));
  header.append(art, period, bindField(el('div', 'report-edition', report.edition), 'edition'));
  if (qrData) {
    const qr = el('div', 'report-qr');
    const image = el('img'); image.src = qrData; image.alt = 'QR code do relatório completo';
    qr.append(image); header.append(qr);
  }
  const body = el('div', 'report-body');
  const footer = el('footer', 'report-footer');
  const footerArt = el('img', 'report-footer-art'); footerArt.src = footerAsset;
  footerArt.alt = 'Coordenação de Relacionamento, Inteligência e Participação; Diretoria Executiva de Comunicação e Mídias Digitais; Câmara dos Deputados';
  footer.append(footerArt);
  page.append(header, body, el('div', 'report-page-number'), footer);
  container.append(page);
  return body;
}

const fits = (body) => !body.lastElementChild || body.lastElementChild.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + .5;

/** Keep the overview on its own page and each pair of proposals on one page. */
export async function renderReport(container, input, { qrData = '', url = '', editable = false, summarizeCover = [] } = {}) {
  const report = normalizeReport(input);
  url = safeReportUrl(url);
  container.replaceChildren();
  container.classList.add('report-preview');
  for (const [field, limit] of Object.entries(COVER_TEXT_LIMITS)) container.style.setProperty(`--cover-${field}-height`, `${limit.heightPt}pt`);
  await document.fonts.load('300 12pt Inter');
  await document.fonts.load('600 12pt Inter');
  let body;
  const nextPage = () => (body = createPage(container, report, qrData, url));
  nextPage();

  function append(node, continuation) {
    const continuePage = () => {
      nextPage();
      if (continuation) body.append(continuation());
    };
    body.append(node);
    if (fits(body)) return;
    node.remove();
    if (body.childElementCount) continuePage();
    body.append(node);
    if (fits(body)) return;
    // Very long editorial text is split across pages by measured word boundaries.
    const copy = node.querySelector('.report-section-copy');
    if (copy && !node.classList.contains('report-detail')) {
      const words = copy.textContent.split(/\s+/);
      node.remove();
      while (words.length) {
        const fragment = node.cloneNode(true);
        const target = fragment.querySelector('.report-section-copy');
        body.append(fragment);
        let low = 1, high = words.length, best = 0;
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          target.textContent = words.slice(0, mid).join(' ');
          if (fits(body)) { best = mid; low = mid + 1; } else high = mid - 1;
        }
        if (!best) throw new Error('O conteúdo não cabe na área da página. Revise os dados informados.');
        target.textContent = words.splice(0, best).join(' ');
        if (words.length) continuePage();
      }
      return;
    }
    throw new Error('Este bloco excede uma página. Revise os títulos ou a quantidade de dados.');
  }

  const stats = el('div', 'report-stats');
  const engagement = metric('Engajamento', short(report.totalEngagement), '', true, true, { path: 'totalEngagement', value: report.totalEngagement });
  const change = growthInfo(report.growth);
  if (change.direction) {
    const note = el('span', 'report-stat-note');
    const arrow = change.direction === 'negative' ? '↓' : change.direction === 'positive' ? '↑' : '→';
    const caption = change.direction === 'negative' ? ' inferior à semana anterior' : change.direction === 'positive' ? ' superior à semana anterior' : ' sem variação na semana';
    note.append(el('span', `report-growth-symbol ${change.direction}`, arrow), bindField(el('strong', '', change.percent), 'growth', 'growth'), document.createTextNode(caption));
    engagement.append(note);
  }
  stats.append(engagement, metric('Postagens', fmt(report.totalPosts), '', true, false, { path: 'totalPosts', value: report.totalPosts }), metric('Alcance estimado', fmt(report.totalReach), '', true, false, { path: 'totalReach', value: report.totalReach }));
  // Only the engagement label is larger in the overview.
  stats.children[1].classList.add('report-overview-secondary'); stats.children[2].classList.add('report-overview-secondary');
  // These five blocks belong to one overview page. Never send Panorama to page 2.
  body.append(el('div', 'report-intro', INTRODUCTION), stats,
    section('Evolução', report.evolution, 'report-evolution', 'evolution'), overviewCards(report),
    section('Panorama', report.panorama, 'report-panorama', 'panorama'));
  const coverAdjustments = [];
  for (const field of Object.keys(COVER_TEXT_LIMITS)) {
    const node = body.querySelector(`[data-field="${field}"]`);
    const original = node.textContent;
    // Re-summarize generated copy with complete sentences before falling back to a cut.
    // Manual corrections are never replaced with a newly generated paragraph.
    if (summarizeCover.includes(field)) {
      for (let budget = Math.min(original.length, COVER_TEXT_LIMITS[field].maxChars); budget >= 100; budget -= 40) {
        if (node.textContent.length <= COVER_TEXT_LIMITS[field].maxChars && coverTextFits(node)) break;
        node.textContent = composeLocalNarratives(report, { [`${field}MaxChars`]: budget })[field];
      }
    }
    fitCoverText(node, field);
    if (original !== node.textContent) coverAdjustments.push({ field, label: COVER_TEXT_LIMITS[field].label, before: original.length, after: node.textContent.length });
    report[field] = node.textContent;
  }
  if (!fits(body)) throw new Error('Os títulos ou descrições dos cartões excedem o espaço da página de destaques. Reduza esses textos antes de salvar.');

  const chartDomain = Math.max(60, ...report.details.flatMap(item => item.arguments.map(argument => argument.percent ?? 0)));
  for (let index = 0; index < report.details.length; index += 2) {
    nextPage();
    body.classList.add('report-proposals');
    body.append(...report.details.slice(index, index + 2).map((item, offset) => detail(item, chartDomain, index + offset, editable)));
    if (!fits(body)) body.classList.add('compact');
    if (!fits(body)) body.classList.add('very-compact');
    if (!fits(body)) {
      const numbers = report.details.slice(index, index + 2).map((_, offset) => index + offset + 1).join(' e ');
      throw new Error(`Os textos dos projetos ${numbers} excedem o espaço da página A4. Reduza o contexto, os títulos ou os argumentos para manter os dois projetos juntos.`);
    }
  }
  append(methodology());
  const pages = [...container.querySelectorAll('.report-page')];
  pages.forEach((page, index) => { page.querySelector('.report-page-number').textContent = `${index + 1} de ${pages.length}`; });
  if (editable) {
    const labels = { evolution: 'Evolução', panorama: 'Panorama', context: 'Contexto', title: 'Título', description: 'Descrição', period: 'Período', week: 'Semana', edition: 'Edição', growth: 'Variação do engajamento', engagement: 'Engajamento', totalEngagement: 'Engajamento geral', totalPosts: 'Postagens', totalReach: 'Alcance', posts: 'Postagens', reach: 'Alcance', authors: 'Autores', percent: 'Percentual', label: 'Argumento', related: 'Propostas relacionadas', analyzed: 'Amostra analisada' };
    for (const node of container.querySelectorAll('[data-field]')) {
      node.contentEditable = 'plaintext-only';
      node.setAttribute('role', 'textbox');
      node.setAttribute('aria-label', `Editar ${labels[node.dataset.field.split('.').at(-1)] || 'texto'}`);
      node.setAttribute('aria-multiline', String(node.dataset.valueType === 'multiline'));
      node.spellcheck = ['text', 'multiline'].includes(node.dataset.valueType);
    }
  }
  await Promise.all([...container.querySelectorAll('img')].map((image) => image.decode()));
  return { report, pageCount: pages.length, coverAdjustments };
}
