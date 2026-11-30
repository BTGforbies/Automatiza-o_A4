import { qrcodegen } from '../vendor/qrcodegen-1.8.0.js';

export function qrMatrix(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Informe um link válido para gerar o QR code.'); }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.href.length > 2048) throw new Error('O link não pode ser usado no QR code.');
  const qr = qrcodegen.QrCode.encodeText(url.href, qrcodegen.QrCode.Ecc.MEDIUM);
  return Array.from({ length: qr.size }, (_, y) => Array.from({ length: qr.size }, (_, x) => qr.getModule(x, y)));
}

export function generateQrCode(value, { document = globalThis.document } = {}) {
  const matrix = qrMatrix(value), border = 4, scale = 12;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (matrix.length + border * 2) * scale;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível gerar o QR code neste navegador.');
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000000';
  matrix.forEach((row, y) => row.forEach((dark, x) => { if (dark) context.fillRect((x + border) * scale, (y + border) * scale, scale, scale); }));
  return canvas.toDataURL('image/png');
}
