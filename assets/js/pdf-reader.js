export async function readPdf(file) {
  if (!window.pdfjsLib) throw new Error('Não foi possível carregar o leitor de PDF. Verifique sua conexão.');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const task = window.pdfjsLib.getDocument({data: new Uint8Array(await file.arrayBuffer())});
  const pdf = await task.promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    pages.push(content.items.map(item => item.str + (item.hasEOL ? '\n' : ' ')).join(''));
  }
  return pages;
}

export function imageData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Não foi possível ler o QR code.'));
    reader.readAsDataURL(file);
  });
}
