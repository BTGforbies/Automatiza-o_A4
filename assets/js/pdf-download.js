import { safeReportUrl } from './report-model.js';

let exportTools;

function loadScript(file, ready) {
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(`../vendor/${file}`, import.meta.url).href;
    script.onload = () => ready() ? resolve() : reject(new Error('A ferramenta de PDF não foi carregada.'));
    script.onerror = () => {
      script.remove();
      reject(new Error('Não foi possível carregar a ferramenta de PDF. Tente novamente.'));
    };
    document.head.append(script);
  });
}

function loadExportTools() {
  exportTools ||= Promise.all([
    loadScript('html2canvas-1.4.1.min.js', () => typeof window.html2canvas === 'function'),
    loadScript('jspdf-4.2.1.umd.min.js', () => typeof window.jspdf?.jsPDF === 'function')
  ]).catch((error) => { exportTools = undefined; throw error; });
  return exportTools;
}

export function reportFilename(report = {}) {
  const week = String(report.week || 'relatorio').replace(/[^\p{L}\p{N}_-]/gu, '-');
  return `A4-nas-Redes-Semana-${week}${report.kind === 'thursday' ? '-Quinta' : ''}.pdf`;
}

/** Download the actual preview, one A4 page at a time, without the print dialog. */
export async function downloadReportPdf(container, { filename = 'A4-nas-Redes.pdf', onProgress = () => {} } = {}) {
  const pages = [...container.querySelectorAll('.report-page')];
  if (!pages.length || container.hidden) throw new Error('Atualize a prévia antes de baixar o PDF.');
  await loadExportTools();
  await document.fonts.ready;
  await Promise.all([...container.querySelectorAll('img')].map(image => image.decode()));

  const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: 'A4 nas Redes — Resumo executivo', creator: 'A4 nas Redes' });
  for (const [index, page] of pages.entries()) {
    onProgress(index + 1, pages.length);
    // Keep memory bounded for reports with many continuation pages.
    const canvas = await window.html2canvas(page, {
      scale: 2.5, backgroundColor: '#ffffff', logging: false, useCORS: true,
      windowWidth: Math.max(document.documentElement.clientWidth, 1100),
      onclone: (document) => {
        document.querySelectorAll('.report-page').forEach(node => { node.style.boxShadow = 'none'; });
        document.querySelectorAll('[contenteditable]').forEach(node => { node.removeAttribute('contenteditable'); });
        document.querySelectorAll('.export-stage').forEach(node => { node.style.left = '0'; });
      }
    });
    if (index) pdf.addPage('a4', 'portrait');
    pdf.addImage(canvas.toDataURL('image/jpeg', .98), 'JPEG', 0, 0, 210, 297);
    const bounds = page.getBoundingClientRect();
    for (const anchor of page.querySelectorAll('a[href]')) {
      const url = safeReportUrl(anchor.href);
      if (!url) continue;
      const rect = anchor.getBoundingClientRect();
      pdf.link((rect.left - bounds.left) / bounds.width * 210,
        (rect.top - bounds.top) / bounds.height * 297,
        rect.width / bounds.width * 210, rect.height / bounds.height * 297, { url });
    }
    canvas.width = 0; canvas.height = 0;
  }
  await pdf.save(filename, { returnPromise: true });
  return { pageCount: pages.length };
}
