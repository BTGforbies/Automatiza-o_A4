import { fmt } from './utils.js';
import { readPdf, imageData } from './pdf-reader.js';
import { extractReport } from './report-parser.js';
import { createDefinition } from './pdf-template.js';

const $ = (id) => document.getElementById(id);
const status = (message, type = '') => {
  $('status').textContent = message;
  $('status').className = 'status ' + type;
};

function showReview(report) {
  const grid = $('review-grid'); grid.replaceChildren();
  for (const item of report.details) {
    const card = document.createElement('div'); card.className = 'review-card';
    const title = document.createElement('strong'); title.textContent = item.title;
    const data = document.createElement('span'); data.textContent = `${fmt(item.engagement)} pontos · ${item.percent} · ${fmt(item.posts)} postagens`;
    card.append(title,data); grid.append(card);
  }
  $('review').classList.add('show');
}

$('generator-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('generate'); button.disabled = true; $('review').classList.remove('show');
  try {
    const source = $('source').files[0], qr = $('qr').files[0], url = new URL($('url').value.trim());
    if (!source || !qr || !/^https?:$/.test(url.protocol)) throw new Error('Preencha os três campos e informe um link http ou https.');
    if (!/\.pdf$/i.test(source.name) && source.type !== 'application/pdf') throw new Error('Selecione um PDF de origem.');
    if (!['image/png','image/jpeg'].includes(qr.type)) throw new Error('Selecione um QR code em PNG ou JPEG.');
    if (!window.pdfMake) throw new Error('Não foi possível carregar o gerador de PDF. Verifique sua conexão.');
    status('Lendo as páginas e identificando os dados…');
    const [pages,qrData] = await Promise.all([readPdf(source),imageData(qr)]);
    const report = extractReport(pages); showReview(report);
    status('Montando o resumo PDF…');
    const filename = `Camara-nas-Redes-Semana-${report.week}-Resumo.pdf`;
    window.pdfMake.createPdf(createDefinition(report,qrData,url.href)).download(filename);
    status('PDF gerado. Confira o download e os dados extraídos abaixo.','ok');
  } catch (error) { console.error(error); status(error.message || 'Falha ao gerar o PDF.','error'); }
  finally { button.disabled = false; }
});
