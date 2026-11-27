import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { composeLocalNarratives, generateNarratives, narrativeData } from '../assets/js/report-narratives.js';
import { growthInfo } from '../assets/js/report-growth.js';
import { inlineValue, parseEditedNumber, setReportField } from '../assets/js/report-editing.js';
import { COVER_TEXT_LIMITS, limitCoverText } from '../assets/js/cover-text.js';

const example = () => JSON.parse(readFileSync(new URL('../assets/data/example-report.json', import.meta.url)));

test('gera textos novos e ignora Evolução e Panorama do PDF de entrada', () => {
  const input = example();
  const generated = composeLocalNarratives(input);
  assert.notEqual(generated.evolution, input.evolution);
  assert.notEqual(generated.panorama, input.panorama);
  assert.match(generated.evolution, /4,9 milhões — alta de 73,3%/);
  assert.match(generated.panorama, /PLP 299\/2026.*46,2%/);
  assert.doesNotMatch(generated.evolution, /mediana|maiores do ano/);
  assert.equal(narrativeData(input).evolution, undefined);
  assert.equal(narrativeData(input).panorama, undefined);
});

test('usa os dados e argumentos atuais e ordena o panorama pelo engajamento', () => {
  const input = example();
  input.details[1].engagement = 3000000;
  input.details[1].arguments = [{ label: 'Argumento novo', percent: 50 }];
  const generated = composeLocalNarratives(input);
  assert.match(generated.panorama, /^O PL 5858\/2026/);
  assert.match(generated.panorama, /Argumento novo/);
});

test('só compara a mediana anual quando o valor é fornecido', () => {
  const input = example();
  input.annualMedian = 2000000;
  assert.match(composeLocalNarratives(input).evolution, /acima da mediana anual/);
  input.annualMedian = 6000000;
  assert.match(composeLocalNarratives(input).evolution, /abaixo da mediana anual/);
});

test('distingue alta, queda com menos Unicode e estabilidade', () => {
  const input = example();
  input.growth = '−15,2%';
  assert.equal(growthInfo(input.growth).direction, 'negative');
  assert.match(composeLocalNarratives(input).evolution, /queda de 15,2%/);
  input.growth = '0%';
  assert.equal(growthInfo(input.growth).direction, 'neutral');
  assert.match(composeLocalNarratives(input).evolution, /estável/);
});

test('a síntese local funciona sem enviar dados para um serviço externo', async () => {
  const result = await generateNarratives(example(), { endpoint: '', fetchImpl: () => { throw new Error('Não deve chamar a rede'); } });
  assert.equal(result.narrativeSource, 'local');
});

test('integração opcional envia os prompts e só os dados necessários', async () => {
  let body;
  const result = await generateNarratives(example(), { endpoint: 'https://example.com/generate', fetchImpl: async (url, options) => {
    body = JSON.parse(options.body);
    assert.equal(options.credentials, 'omit');
    return { ok: true, json: async () => ({ evolution: 'Evolução nova.', panorama: 'Panorama novo.' }) };
  } });
  assert.equal(result.narrativeSource, 'ai');
  assert.match(body.prompts.system, /textos novos/);
  assert.equal(body.data.evolution, undefined);
  assert.equal(body.data.panorama, undefined);
  assert.equal(body.data.proposals.length, 5);
});

test('a falha do serviço configurado é informada sem trocar silenciosamente a geração', async () => {
  await assert.rejects(() => generateNarratives(example(), { endpoint: 'https://example.com/generate', fetchImpl: async () => ({ ok: false }) }), /serviço de geração/);
});

test('aplica os limites de caracteres à geração local, mesmo com argumentos extensos', () => {
  const input = example();
  input.details.forEach(item => item.arguments.forEach(argument => { argument.label = argument.label.toUpperCase().repeat(30); }));
  const result = composeLocalNarratives(input);
  assert.ok(result.evolution.length <= COVER_TEXT_LIMITS.evolution.maxChars);
  assert.ok(result.panorama.length <= COVER_TEXT_LIMITS.panorama.maxChars);
  input.details.forEach(item => assert.ok(result.panorama.includes(item.title)));
});

test('limita também textos longos retornados pelo serviço de IA', async () => {
  const result = await generateNarratives(example(), { endpoint: 'https://example.com/generate', fetchImpl: async () => ({ ok: true, json: async () => ({ evolution: 'Uma evolução muito longa. '.repeat(60), panorama: 'Um panorama muito longo. '.repeat(180) }) }) });
  assert.ok(result.evolution.length <= 300);
  assert.ok(result.panorama.length <= 900);
});

test('a redução respeita palavras e indica o resumo do texto', () => {
  const original = 'Palavras completas com espaços. '.repeat(100);
  const limited = limitCoverText(original, 'evolution');
  assert.ok(limited.length <= 300);
  assert.ok(limited.endsWith('…'));
  assert.ok(original.startsWith(limited.slice(0, -1)));
  assert.equal(original[limited.length - 1], ' ');
});

test('lê métricas e percentuais corrigidos na folha A4', () => {
  assert.equal(parseEditedNumber('1.234.567'), 1234567);
  assert.equal(inlineValue('argument-percent', '46,3%'), 46.3);
  assert.equal(inlineValue('growth', '−8,5%'), '-8,5%');
  assert.throws(() => inlineValue('argument-percent', '120%'), /0 e 100/);
  assert.throws(() => inlineValue('number', '-2'), /zero/);
  const input = example();
  setReportField(input, 'details.0.context', 'Contexto corrigido.');
  assert.equal(input.details[0].context, 'Contexto corrigido.');
  assert.throws(() => setReportField(input, '__proto__.polluted', true), /inválido/);
});
