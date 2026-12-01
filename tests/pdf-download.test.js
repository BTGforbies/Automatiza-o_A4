import test from 'node:test';
import assert from 'node:assert/strict';
import { reportFilename } from '../assets/js/pdf-download.js';

test('nomeia o download com a semana da prévia', () => {
  assert.equal(reportFilename({ week: '47' }), 'A4-nas-Redes-Semana-47.pdf');
  assert.equal(reportFilename({ week: '48', kind: 'thursday' }), 'A4-nas-Redes-Semana-48-Quinta.pdf');
});

test('remove separadores de caminho do nome do arquivo', () => {
  assert.equal(reportFilename({ week: '../../47' }), 'A4-nas-Redes-Semana-------47.pdf');
});
