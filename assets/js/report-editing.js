import { growthInfo } from './report-growth.js';
import { fitCoverText } from './cover-text.js';

const fieldPattern = /^(?:week|period|edition|growth|annualMedian|totalEngagement|totalPosts|totalReach|evolution|panorama|overview|details\.\d+\.(?:title|description|context|related|analyzed|engagement|posts|authors|reach|percent|channel|mobilized|opinion|arguments\.\d+\.(?:label|percent)))$/;

export function setReportField(report, path, value) {
  if (!fieldPattern.test(path)) throw new Error('Campo de edição inválido.');
  const keys = path.split('.');
  let target = report;
  for (const [index, key] of keys.slice(0, -1).entries()) {
    if (target[key] === undefined) target[key] = /^\d+$/.test(keys[index + 1]) ? [] : {};
    target = target[key];
  }
  target[keys.at(-1)] = value;
}

export function parseEditedNumber(input) {
  let text = String(input).trim().replace(/\s/g, '').replace(/%$/, '').replace(/[−–]/g, '-');
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(text)) throw new Error('Informe um número válido para este campo.');
  return Number(text);
}

export function inlineValue(type, text) {
  if (type === 'number') {
    const value = parseEditedNumber(text);
    if (value < 0) throw new Error('As métricas precisam ser maiores ou iguais a zero.');
    return value;
  }
  if (type === 'argument-percent' || type === 'percentage') {
    const value = parseEditedNumber(text);
    if (value < 0 || value > 100) throw new Error('Informe um percentual entre 0 e 100.');
    return type === 'percentage' ? value.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%' : value;
  }
  if (type === 'growth') {
    const value = growthInfo(text);
    if (value.value === null) throw new Error('Informe uma variação válida, por exemplo -12,5%.');
    return value.percent;
  }
  return type === 'multiline' ? text.trim() : text.replace(/\s+/g, ' ').trim();
}

export function attachReportEditing(container, { onChange, onDirty, onError, onLeave, onLimit = () => {} }) {
  const commitField = (node) => {
    try {
      const path = node.dataset.field;
      const adjustment = fitCoverText(node, path, { editing: true });
      if (adjustment && node.ownerDocument.activeElement === node) {
        const range = node.ownerDocument.createRange();
        range.selectNodeContents(node); range.collapse(false);
        const selection = node.ownerDocument.defaultView.getSelection();
        selection.removeAllRanges(); selection.addRange(range);
      }
      const text = node.dataset.valueType === 'multiline'
        ? [...container.querySelectorAll('[data-field]')].filter(item => item.dataset.field === path).map(item => item.innerText.trim()).join('\n')
        : node.innerText;
      const value = inlineValue(node.dataset.valueType, text);
      node.removeAttribute('aria-invalid');
      node.removeAttribute('data-edit-error');
      onChange(path, value);
      onDirty();
      if (adjustment) onLimit(adjustment);
    } catch (error) {
      node.setAttribute('aria-invalid', 'true');
      node.dataset.editError = error.message;
      onError(error.message);
    }
  };
  container.addEventListener('focusin', (event) => {
    const node = event.target.closest('[contenteditable="plaintext-only"][data-field]');
    if (node && ['number', 'argument-percent'].includes(node.dataset.valueType) && node.dataset.rawValue !== undefined) {
      node.textContent = Number(node.dataset.rawValue).toLocaleString('pt-BR');
    }
  });
  container.addEventListener('input', (event) => {
    if (event.isComposing) return;
    const node = event.target.closest('[contenteditable="plaintext-only"][data-field]');
    if (node) commitField(node);
  });
  container.addEventListener('compositionend', (event) => {
    const node = event.target.closest('[contenteditable="plaintext-only"][data-field]');
    if (node) commitField(node);
  });
  container.addEventListener('focusout', (event) => {
    const node = event.target.closest('[data-field]');
    if (!node) return;
    if (['number', 'argument-percent'].includes(node.dataset.valueType)) commitField(node);
    if (!container.contains(event.relatedTarget) && event.relatedTarget?.tagName !== 'BUTTON') onLeave();
  });
  container.addEventListener('keydown', (event) => {
    const node = event.target.closest('[data-field]');
    if (node && event.key === 'Enter' && node.dataset.valueType !== 'multiline') { event.preventDefault(); node.blur(); }
  });
}
