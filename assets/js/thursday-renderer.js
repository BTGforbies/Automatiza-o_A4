import { normalizeThursdayReport, missingThursdayFields } from './thursday-model.js?v=2';
import { safeReportUrl } from './report-model.js?v=5';

const footerAsset = new URL('../templates/footer-thursday.svg', import.meta.url).href;
const fmt = value => Number(value).toLocaleString('pt-BR');
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
function bind(node, path, type = 'text', raw) {
  node.dataset.field = path; node.dataset.valueType = type;
  if (raw !== undefined) node.dataset.rawValue = String(raw);
  return node;
}
function createPage(container, report, url) {
  const page = el('article', 'report-page thursday-page');
  const header = el(url ? 'a' : 'header', 'thursday-header');
  if (url) { header.href = url; header.target = '_blank'; header.rel = 'noopener noreferrer'; header.setAttribute('aria-label', 'Abrir o relatório completo na web'); }
  const brand = el('div', 'thursday-brand');
  brand.append(el('strong', '', 'CÂMARA NAS REDES'), document.createTextNode(' - 2ª edição'));
  const period = el('div', 'thursday-period');
  period.append(bind(el('strong', '', report.week), 'week'), document.createTextNode('ª Semana | '), bind(el('span', '', report.period), 'period'));
  header.append(brand, period);
  header.addEventListener('click', event => { if (event.target.closest('[contenteditable="plaintext-only"]')) event.preventDefault(); });
  const body = el('div', 'thursday-body');
  const footer = el('footer', 'report-footer thursday-footer');
  const image = el('img', 'report-footer-art'); image.src = footerAsset; image.alt = 'Coordenação de Relacionamento, Inteligência e Participação; Diretoria Executiva de Comunicação e Mídias Digitais; Câmara dos Deputados';
  footer.append(image); page.append(header, body, footer); container.append(page);
  return { page, body };
}
function paragraph(icon, label, value, path) {
  const node = el('p', 'thursday-paragraph');
  node.append(el('span', 'thursday-icon', icon), el('strong', '', label + ': '), bind(el('span', '', value), path, 'multiline'));
  return node;
}
function proposal(item, index) {
  const card = el('section', 'thursday-proposal');
  card.dataset.proposalIndex = String(index);
  const heading = el('div', 'thursday-proposal-heading');
  const prefix = `details.${index}.`;
  const posts = el('span', 'thursday-metric');
  posts.append(document.createTextNode('Postagens: '), bind(el('span', '', fmt(item.posts)), prefix + 'posts', 'number', item.posts));
  const engagement = el('span', 'thursday-metric');
  engagement.append(document.createTextNode('Engajamento: '), bind(el('span', '', fmt(item.engagement)), prefix + 'engagement', 'number', item.engagement),
    document.createTextNode(' pts. ('), bind(el('span', '', item.percent), prefix + 'percent', 'percentage'), document.createTextNode(')'));
  heading.append(el('span', 'thursday-rank', String(index + 1)), bind(el('strong', 'thursday-title', item.title), prefix + 'title'),
    el('span', 'thursday-separator', '|'), posts, engagement);
  card.append(heading, bind(el('p', 'thursday-description', item.description), prefix + 'description', 'multiline'));
  if (item.related) {
    const related = el('p', 'thursday-related');
    related.append(el('strong', '', 'Propostas relacionadas: '), bind(el('span', '', item.related), prefix + 'related'));
    card.append(related);
  }
  card.append(paragraph('📊', 'Canal de Destaque', item.channel, prefix + 'channel'),
    paragraph('🎯', 'O que mobilizou', item.mobilized, prefix + 'mobilized'),
    paragraph('📢', 'O que dizem', item.opinion, prefix + 'opinion'));
  return card;
}
const fits = body => !body.lastElementChild || body.lastElementChild.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + .5;

export async function renderThursdayReport(container, input, { url = '', editable = false } = {}) {
  const report = normalizeThursdayReport(input);
  const missing = missingThursdayFields(report);
  if (missing.length) throw new Error(`Complete os dados da edição de quinta: ${missing.join(', ')}.`);
  container.replaceChildren(); container.classList.add('report-preview');
  await document.fonts.load('400 10pt Inter');
  let { body } = createPage(container, report, safeReportUrl(url));
  const overview = el('section', 'thursday-overview');
  overview.append(el('h2', '', 'PARCIAL DA SEMANA'), bind(el('p', '', report.overview), 'overview', 'multiline'));
  const participation = el('h2', 'thursday-participation', '5+ PARTICIPAÇÃO');
  body.append(overview, participation);
  for (const [index, item] of report.details.entries()) {
    // Match the reference: one proposal after the overview, then two per A4 page.
    if (index === 1 || index === 3) ({ body } = createPage(container, report, safeReportUrl(url)));
    const card = proposal(item, index);
    body.append(card);
    if (!fits(body)) body.classList.add('compact');
    if (!fits(body)) {
      card.remove();
      ({ body } = createPage(container, report, safeReportUrl(url)));
      body.append(card);
      if (!fits(body)) body.classList.add('compact');
      if (!fits(body)) throw new Error(`O texto da proposta ${index + 1} excede uma página A4. Reduza o texto antes de salvar.`);
    }
  }
  if (editable) {
    for (const node of container.querySelectorAll('[data-field]')) {
      node.contentEditable = 'plaintext-only'; node.setAttribute('role', 'textbox');
      node.setAttribute('aria-label', `Editar ${node.dataset.field.split('.').at(-1)}`);
      node.setAttribute('aria-multiline', String(node.dataset.valueType === 'multiline'));
    }
  }
  await Promise.all([...container.querySelectorAll('img')].map(image => image.decode()));
  return { report, pageCount: container.querySelectorAll('.report-page').length, coverAdjustments: [] };
}
