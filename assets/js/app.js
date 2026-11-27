import { readPdf, imageData } from './pdf-reader.js';
import { normalizeReport, safeReportUrl } from './report-model.js';
import { extractReport } from './report-parser.js';
import { renderReport } from './report-renderer.js?v=2';
import { downloadReportPdf, reportFilename } from './pdf-download.js';

const $ = (id) => document.getElementById(id);
let currentReport, previewReport, qrData = '', reportUrl = '', downloading = false;
const status = (message, type = '') => {
  $('status').textContent = message;
  $('status').className = 'status ' + type;
};

function field(container, label, key, value, multiline = false, numeric = false) {
  const wrapper = document.createElement('label');
  wrapper.className = multiline ? 'field full' : 'field';
  const caption = document.createElement('span'); caption.textContent = label;
  const input = document.createElement(multiline ? 'textarea' : 'input');
  if (!multiline) { input.type = numeric ? 'number' : 'text'; if (numeric) { input.min = '0'; input.step = 'any'; } }
  input.dataset.key = key; input.value = value ?? '';
  if (multiline) input.rows = key.endsWith('context') ? 5 : 3;
  wrapper.append(caption, input); container.append(wrapper);
}

function openEditor(input) {
  currentReport = normalizeReport(input);
  const editor = $('editor-fields'); editor.replaceChildren();
  for (const [label, key] of [['Semana', 'week'], ['Período', 'period'], ['Edição', 'edition'], ['Variação (%)', 'growth']]) field(editor, label, key, currentReport[key]);
  for (const [label, key] of [['Engajamento geral', 'totalEngagement'], ['Postagens', 'totalPosts'], ['Alcance estimado', 'totalReach']]) field(editor, label, key, currentReport[key], false, true);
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
  $('output').hidden = true;
  $('download-actions').hidden = true;
  $('download-pdf').disabled = true;
  $('print').disabled = true;
  $('editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function readEditor() {
  const result = structuredClone(currentReport);
  for (const input of $('editor-fields').querySelectorAll('[data-key]')) {
    const keys = input.dataset.key.split('.');
    let target = result;
    keys.slice(0, -1).forEach((key, index) => {
      if (target[key] === undefined) target[key] = /^\d+$/.test(keys[index + 1]) ? [] : {};
      target = target[key];
    });
    target[keys.at(-1)] = input.type === 'number' ? Number(input.value) : input.value;
  }
  result.details.forEach((item) => { item.arguments = item.arguments.filter((argument) => argument.label.trim()); });
  return result;
}

$('generator-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('generate'); button.disabled = true;
  try {
    const source = $('source').files[0], qr = $('qr').files[0];
    reportUrl = safeReportUrl($('url').value.trim());
    if (!source || !qr || !reportUrl) throw new Error('Informe o PDF, a imagem do QR code e um link http ou https.');
    if (!/\.pdf$/i.test(source.name) && source.type !== 'application/pdf') throw new Error('Selecione um PDF de origem.');
    if (!['image/png', 'image/jpeg'].includes(qr.type)) throw new Error('Selecione um QR code em PNG ou JPEG.');
    status('Preparando os dados para revisão…');
    const [pages, image] = await Promise.all([readPdf(source), imageData(qr)]);
    qrData = image;
    openEditor(extractReport(pages));
    status('Dados preparados. Revise os textos e visualize a saída.', 'ok');
  } catch (error) { status(error.message || 'Falha ao preparar os dados.', 'error'); }
  finally { button.disabled = false; }
});

$('load-example').addEventListener('click', async () => {
  try {
    const response = await fetch('assets/data/example-report.json');
    if (!response.ok) throw new Error('Não foi possível abrir os dados do modelo.');
    qrData = new URL('../data/example-qr.png?v=2', import.meta.url).href;
    reportUrl = 'https://cd.leg.br/CDRedes1_Semana47';
    openEditor(await response.json());
    status('Exemplo carregado com os textos do PDF de referência. Edite e visualize a saída.', 'ok');
  } catch (error) { status(error.message, 'error'); }
});

$('editor-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('render').disabled = true;
  $('print').disabled = true;
  $('download-pdf').disabled = true;
  $('download-actions').hidden = true;
  try {
    $('output').hidden = false;
    const { pageCount, report } = await renderReport($('output'), readEditor(), { qrData, url: reportUrl });
    previewReport = report;
    $('page-count').textContent = `${pageCount} páginas A4`;
    $('print').disabled = false;
    $('download-actions').hidden = false;
    $('download-pdf').disabled = false;
    $('download-status').textContent = 'Baixe o relatório A4 para o seu dispositivo.';
    $('output').scrollIntoView({ behavior: 'smooth', block: 'start' });
    status('Saída pronta. Ao final da prévia, use “Salvar PDF automaticamente” para baixar o arquivo.', 'ok');
  } catch (error) { $('output').hidden = true; status(error.message, 'error'); }
  finally { $('render').disabled = false; }
});

$('editor-fields').addEventListener('input', () => {
  $('print').disabled = true;
  $('download-pdf').disabled = true;
  $('download-status').textContent = 'Atualize a prévia para salvar as alterações.';
  $('page-count').textContent = 'Atualize a prévia após editar';
});
$('download-pdf').addEventListener('click', async () => {
  if (downloading || $('download-pdf').disabled) return;
  downloading = true;
  const controls = [...document.querySelectorAll('#editor-form input, #editor-form textarea, #editor-form button, #generator-form input, #generator-form button, #download-pdf')];
  const disabled = controls.map(control => control.disabled);
  controls.forEach(control => { control.disabled = true; });
  $('download-pdf').textContent = 'Preparando PDF…';
  try {
    await downloadReportPdf($('output'), {
      filename: reportFilename(previewReport),
      onProgress: (page, total) => { $('download-status').textContent = `Preparando página ${page} de ${total}…`; }
    });
    $('download-status').textContent = 'Download iniciado. Confira o arquivo na pasta de downloads.';
  } catch (error) { $('download-status').textContent = error.message || 'Não foi possível salvar o PDF. Tente novamente.'; }
  finally {
    controls.forEach((control, index) => { control.disabled = disabled[index]; });
    $('download-pdf').textContent = 'Salvar PDF automaticamente';
    downloading = false;
  }
});
$('print').addEventListener('click', () => window.print());
if (location.protocol === 'file:') status('Abra o projeto por um servidor local. Consulte as instruções do README.', 'error');
