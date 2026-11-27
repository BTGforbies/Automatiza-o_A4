import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReport, safeReportUrl } from '../assets/js/report-model.js';
import { INTRODUCTION, METHODOLOGY } from '../assets/js/report-content.js';

test('preserva os textos completos sem truncar os contextos', () => {
  const context = 'Contexto completo para a saída. '.repeat(200);
  const input = { details: [{ title: 'PL 1/2026', context, arguments: [{ label: 'Teste', percent: 120 }] }] };
  const report = normalizeReport(input);
  assert.equal(report.details[0].context, context.trim());
  assert.equal(report.details[0].arguments[0].percent, 100);
  assert.equal(input.details[0].arguments[0].percent, 120);
});

test('texto inicial e metodologia são constantes independentes dos dados', () => {
  const report = normalizeReport({ introduction: 'Outra introdução', methodology: 'Outra metodologia' });
  assert.equal(report.introduction, undefined);
  assert.equal(report.methodology, undefined);
  assert.match(INTRODUCTION, /^O Câmara nas Redes analisa/);
  assert.equal(METHODOLOGY.length, 5);
});

test('link do QR code aceita somente páginas http ou https', () => {
  assert.equal(safeReportUrl('javascript:alert(1)'), '');
  assert.equal(safeReportUrl('https://exemplo.com/relatorio'), 'https://exemplo.com/relatorio');
});
