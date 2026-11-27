import test from 'node:test';
import assert from 'node:assert/strict';
import { extractReport } from '../assets/js/report-parser.js';

const cover = '12ª Semana\n1 de janeiro de 2026\n7 de janeiro de 2026';
const analysis = 'Engajamento Geral 100.000\nPostagens 1.000\nAlcance 200.000';
const proposal = (number) => `PL ${number}/2026\nEngajamento 10.000\nPostagens 100\nAutores 20\nAlcance 50.000`;

test('extrai cinco propostas e as métricas principais', () => {
  const pages = [cover, analysis, ...[1, 2, 3, 4, 5].map(proposal)];
  const report = extractReport(pages);

  assert.equal(report.week, '12');
  assert.equal(report.totalEngagement, 100000);
  assert.equal(report.totalPosts, 1000);
  assert.equal(report.details.length, 5);
  assert.equal(report.details[0].title, 'PL 1/2026');
  assert.equal(report.details[0].percent, '10%');
});

test('avisa quando faltam páginas de propostas', () => {
  const pages = [cover, analysis, ...[1, 2, 3, 4].map(proposal)];
  assert.throws(() => extractReport(pages), /cinco propostas/);
});

test('preserva o sinal negativo na variação extraída do PDF', () => {
  const pages = [cover + '\n-15,2%\nO engajamento diminuiu em relação à semana anterior.', analysis, ...[1, 2, 3, 4, 5].map(proposal)];
  assert.equal(extractReport(pages).growth, '-15,2%');
});
