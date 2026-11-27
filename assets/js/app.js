import { readPdf, imageData } from './pdf-reader.js';
import { normalizeReport, safeReportUrl } from './report-model.js?v=4';
import { extractReport } from './report-parser.js?v=3';
import { renderReport } from './report-renderer.js?v=4';
import { downloadReportPdf, reportFilename } from './pdf-download.js?v=3';
import { generateNarratives } from './report-narratives.js?v=4';
import { attachReportEditing, setReportField } from './report-editing.js?v=4';
import { COVER_TEXT_LIMITS, limitCoverText } from './cover-text.js';

const $ = id => document.getElementById(id);
let currentReport, previewReport, qrData = '', reportUrl = '', busy = false, previewDirty = false;
let narrativeInputsDirty = false;
const manualNarratives = new Set();

function status(message, type = '') {
  $('status').textContent = message;
  $('status').className = 'status ' + type;
}

function updateControls() {
  document.querySelectorAll('#generator-form input, #generator-form button, #editor-form input, #editor-form textarea, #editor-form button, #preview-actions button, #download-actions button').forEach(node => { node.disabled = busy; });
  for (const id of ['render', 'save-no-preview', 'regenerate-texts']) $(id).disabled = busy || !currentReport;
  for (const id of ['print', 'download-pdf']) $(id).disabled = busy || !previewReport;
  $('apply-preview').disabled = busy || !previewReport || !previewDirty;
  $('output').setAttribute('aria-busy', String(busy));
  $('output').querySelectorAll('[data-field]').forEach(node => { node.contentEditable = busy ? 'false' : 'plaintext-only'; });
}

async function run(action) {
  if (busy) return;
  busy = true; updateControls();
  try { await action(); }
  catch (error) {
    const message = error.message || 'Não foi possível preparar o relatório.';
    status(message, 'error');
    $('download-status').textContent = message;
    $('preview-edit-status').textContent = message;
  } finally { busy = false; updateControls(); }
}

function field(container, label, key, value, multiline = false, numeric = false) {
  const wrapper = document.createElement('label');
  wrapper.className = multiline ? 'field full' : 'field';
  const caption = document.createElement('span'); caption.textContent = label;
  const input = document.createElement(multiline ? 'textarea' : 'input');
  if (!multiline) { input.type = numeric ? 'number' : 'text'; if (numeric) { input.min = '0'; input.step = 'any'; } }
  input.dataset.key = key; input.value = value ?? '';
  if (multiline) input.rows = key.endsWith('context') ? 5 : 3;
  wrapper.append(caption, input); container.append(wrapper);
  if (COVER_TEXT_LIMITS[key]) {
    input.maxLength = COVER_TEXT_LIMITS[key].maxChars;
    const counter = document.createElement('span');
    counter.className = 'hint'; counter.dataset.counterFor = key; counter.id = key + '-counter';
    input.setAttribute('aria-describedby', counter.id);
    wrapper.append(counter);
  }
}

function refreshCoverCounters() {
  const summaries = [];
  for (const [field, limit] of Object.entries(COVER_TEXT_LIMITS)) {
    const length = String(currentReport?.[field] || '').length;
    for (const counter of document.querySelectorAll('[data-counter-for]')) {
      if (counter.dataset.counterFor === field) counter.textContent = `${length}/${limit.maxChars} caracteres, incluindo espaços. O texto também deve caber na área da linha vertical.`;
    }
    summaries.push(`${limit.label}: ${length}/${limit.maxChars}`);
  }
  $('cover-limit-status').textContent = summaries.join(' • ') + ' caracteres';
}

function syncField(path, value) {
  if (COVER_TEXT_LIMITS[path] && String(value).length > COVER_TEXT_LIMITS[path].maxChars) value = limitCoverText(value, path);
  setReportField(currentReport, path, value);
  for (const input of $('editor-fields').querySelectorAll('[data-key]')) {
    if (input.dataset.key === path) input.value = value ?? '';
  }
  refreshCoverCounters();
  return value;
}

function changed(path, value) {
  syncField(path, value);
  for (const node of $('output').querySelectorAll('[data-field]')) {
    if (node.dataset.field === path) { node.removeAttribute('aria-invalid'); node.removeAttribute('data-edit-error'); }
  }
  if (['evolution', 'panorama'].includes(path)) manualNarratives.add(path);
  else if (/^(?:totalEngagement|growth|annualMedian|details\.)/.test(path)) narrativeInputsDirty = true;
  previewDirty = true;
  $('preview-edit-status').textContent = 'Correções pendentes. Aplique as correções ou salve para atualizar as páginas.';
  $('page-count').textContent = 'Há alterações para aplicar';
  if (COVER_TEXT_LIMITS[path] && String(value).length > COVER_TEXT_LIMITS[path].maxChars) $('preview-edit-status').textContent = `${COVER_TEXT_LIMITS[path].label} foi ajustado ao limite de caracteres.`;
  updateControls();
}

function openEditor(input) {
  currentReport = normalizeReport(input);
  previewReport = undefined; previewDirty = false; narrativeInputsDirty = false; manualNarratives.clear();
  const editor = $('editor-fields'); editor.replaceChildren();
  for (const [label, key] of [['Semana', 'week'], ['Período', 'period'], ['Edição', 'edition'], ['Variação (%)', 'growth']]) field(editor, label, key, currentReport[key]);
  for (const [label, key] of [['Engajamento geral', 'totalEngagement'], ['Postagens', 'totalPosts'], ['Alcance estimado', 'totalReach'], ['Mediana anual do engajamento (opcional)', 'annualMedian']]) field(editor, label, key, currentReport[key], false, true);
  field(editor, 'Evolução', 'evolution', currentReport.evolution, true);
  field(editor, 'Panorama', 'panorama', currentReport.panorama, true);
  currentReport.details.forEach((item, index) => {
    const group = document.createElement('fieldset'); group.className = 'proposal-editor full';
    const legend = document.createElement('legend'); legend.textContent = `Proposta ${index + 1}`; group.append(legend);
    const prefix = `details.${index}.`;
    for (const [label, key] of [['Título', 'title'], ['Descrição', 'description'], ['Propostas relacionadas', 'related'], ['Participação no total (%)', 'percent'], ['Amostra analisada', 'analyzed']]) field(group, label, prefix + key, item[key]);
    for (const [label, key] of [['Engajamento', 'engagement'], ['Postagens', 'posts'], ['Autores', 'authors'], ['Alcance', 'reach']]) field(group, label, prefix + key, item[key], false, true);
    field(group, 'Contexto', prefix + 'context', item.context, true);
    for (let argument = 0; argument < 3; argument++) {
      field(group, `Argumento ${argument + 1}`, `${prefix}arguments.${argument}.label`, item.arguments[argument]?.label);
      field(group, `Percentual do argumento ${argument + 1}`, `${prefix}arguments.${argument}.percent`, item.arguments[argument]?.percent, false, true);
    }
    editor.append(group);
  });
  $('editor').hidden = false;
  $('output').replaceChildren();
  for (const id of ['output', 'preview-actions', 'download-actions']) $(id).hidden = true;
  $('narrative-status').textContent = currentReport.narrativeSource === 'ai' ? 'Textos de destaques gerados pelo serviço de IA.' : 'Textos de destaques gerados por síntese local a partir das propostas.';
  refreshCoverCounters();
  updateControls();
}

function readEditor() {
  const result = structuredClone(currentReport);
  for (const input of $('editor-fields').querySelectorAll('[data-key]')) {
    const value = input.type === 'number' ? input.value === '' && input.dataset.key === 'annualMedian' ? null : Number(input.value) : input.value;
    setReportField(result, input.dataset.key, value);
  }
  result.details.forEach(item => { item.arguments = item.arguments.filter(argument => argument.label.trim()); });
  return normalizeReport(result);
}

async function ensureNarratives(force = false) {
  let report = readEditor();
  if (force || narrativeInputsDirty) {
    status('Gerando os textos de Evolução e Panorama a partir das propostas…');
    const generated = await generateNarratives(report);
    for (const path of ['evolution', 'panorama']) {
      if (force || !manualNarratives.has(path)) syncField(path, generated[path]);
    }
    currentReport.narrativeSource = generated.narrativeSource;
    narrativeInputsDirty = false;
    if (force) manualNarratives.clear();
    report = readEditor();
  }
  return report;
}

function validateInlineEdits() {
  const invalid = $('output').querySelector('[aria-invalid="true"]');
  if (invalid) throw new Error(invalid.dataset.editError || 'Corrija o campo destacado antes de salvar.');
}

async function showPreview(scroll = true) {
  validateInlineEdits();
  const input = await ensureNarratives();
  $('output').hidden = false;
  const summarizeCover = input.narrativeSource === 'local' ? Object.keys(COVER_TEXT_LIMITS).filter(field => !manualNarratives.has(field)) : [];
  const { pageCount, report, coverAdjustments } = await renderReport($('output'), input, { qrData, url: reportUrl, editable: true, summarizeCover });
  currentReport = report; previewReport = report; previewDirty = false;
  for (const field of Object.keys(COVER_TEXT_LIMITS)) syncField(field, report[field]);
  $('page-count').textContent = `${pageCount} páginas A4`;
  for (const id of ['preview-actions', 'download-actions']) $(id).hidden = false;
  $('preview-edit-status').textContent = coverAdjustments.length
    ? `${coverAdjustments.map(item => item.label).join(' e ')} ajustado ao espaço da linha vertical. Revise os textos antes de salvar.`
    : 'Clique nos textos e números do A4 para corrigir. Evolução e Panorama têm limites fixos. O texto inicial e a metodologia são fixos.';
  $('download-status').textContent = 'As correções feitas no relatório serão incluídas no PDF.';
  if (scroll) $('preview-actions').scrollIntoView({ behavior: 'smooth', block: 'start' });
  status('Prévia pronta. Corrija diretamente no A4 e salve o relatório.', 'ok');
}

async function saveReport(withoutPreview = false) {
  validateInlineEdits();
  let target = $('output'), report;
  try {
    if (withoutPreview) {
      report = await ensureNarratives();
      for (const id of ['output', 'preview-actions', 'download-actions']) $(id).hidden = true;
      previewReport = undefined;
      target = $('export-stage');
      const summarizeCover = report.narrativeSource === 'local' ? Object.keys(COVER_TEXT_LIMITS).filter(field => !manualNarratives.has(field)) : [];
      const rendered = await renderReport(target, report, { qrData, url: reportUrl, summarizeCover });
      report = rendered.report;
      for (const field of Object.keys(COVER_TEXT_LIMITS)) syncField(field, report[field]);
    } else {
      if (previewDirty) await showPreview(false);
      report = previewReport;
    }
    await downloadReportPdf(target, {
      filename: reportFilename(report),
      onProgress: (page, total) => {
        const message = `Preparando página ${page} de ${total}…`;
        status(message); $('download-status').textContent = message;
      }
    });
    const message = 'Download iniciado. Confira o arquivo na pasta de downloads.';
    status(message, 'ok'); $('download-status').textContent = message;
  } finally { $('export-stage').replaceChildren(); }
}

$('generator-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const withoutPreview = event.submitter?.dataset.mode === 'direct';
  run(async () => {
    const source = $('source').files[0], qr = $('qr').files[0];
    reportUrl = safeReportUrl($('url').value.trim());
    if (!source || !qr || !reportUrl) throw new Error('Informe o PDF, a imagem do QR code e um link http ou https.');
    if (!/\.pdf$/i.test(source.name) && source.type !== 'application/pdf') throw new Error('Selecione um PDF de origem.');
    if (!['image/png', 'image/jpeg'].includes(qr.type)) throw new Error('Selecione um QR code em PNG ou JPEG.');
    status('Lendo os dados das propostas…');
    const [pages, image] = await Promise.all([readPdf(source), imageData(qr)]);
    qrData = image;
    const report = normalizeReport(extractReport(pages));
    const generated = await generateNarratives(report);
    openEditor({ ...report, ...generated });
    if (withoutPreview) await saveReport(true); else await showPreview();
  });
});

$('load-example').addEventListener('click', () => run(async () => {
  const response = await fetch('assets/data/example-report.json');
  if (!response.ok) throw new Error('Não foi possível abrir os dados do modelo.');
  qrData = new URL('../data/example-qr.png?v=2', import.meta.url).href;
  reportUrl = 'https://cd.leg.br/CDRedes1_Semana47';
  const report = normalizeReport(await response.json());
  const generated = await generateNarratives(report);
  openEditor({ ...report, ...generated });
  $('editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  status('Dados do modelo carregados com novos textos de destaques. Escolha visualizar ou salvar diretamente.', 'ok');
}));

$('editor-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(() => event.submitter?.dataset.mode === 'direct' ? saveReport(true) : showPreview());
});

$('editor-fields').addEventListener('input', (event) => {
  const input = event.target.closest('[data-key]');
  if (!input) return;
  changed(input.dataset.key, input.type === 'number' ? input.value === '' && input.dataset.key === 'annualMedian' ? null : Number(input.value) : input.value);
});

attachReportEditing($('output'), {
  onChange: changed,
  onDirty: () => { previewDirty = true; updateControls(); },
  onError: message => { previewDirty = true; $('preview-edit-status').textContent = message; updateControls(); },
  onLimit: adjustment => { $('preview-edit-status').textContent = `${adjustment.label} foi ajustado para terminar dentro da linha vertical.`; },
  onLeave: () => { if (!busy && previewDirty && !$('output').querySelector('[aria-invalid="true"]')) run(() => showPreview(false)); }
});
$('apply-preview').addEventListener('click', () => run(() => showPreview(false)));
$('download-pdf').addEventListener('click', () => run(() => saveReport()));
$('print').addEventListener('click', () => run(async () => {
  validateInlineEdits();
  if (previewDirty) await showPreview(false);
  window.print();
}));
$('regenerate-texts').addEventListener('click', () => run(async () => {
  await ensureNarratives(true);
  previewDirty = true;
  if (previewReport) await showPreview(false);
  status('Evolução e Panorama gerados novamente a partir dos dados e argumentos das propostas.', 'ok');
}));
if (location.protocol === 'file:') status('Abra o projeto por um servidor local. Consulte as instruções do README.', 'error');
updateControls();
