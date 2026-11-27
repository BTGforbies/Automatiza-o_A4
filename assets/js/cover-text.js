// The overview keeps its original type size and vertical rules. Spaces count.
export const COVER_TEXT_LIMITS = Object.freeze({
  evolution: Object.freeze({ label: 'Evolução', maxChars: 300, heightPt: 76 }),
  panorama: Object.freeze({ label: 'Panorama', maxChars: 900, heightPt: 149 })
});

export function limitCoverText(input, field, budget = COVER_TEXT_LIMITS[field]?.maxChars) {
  const text = String(input ?? '').replace(/\s+/g, ' ').trim();
  if (!budget || text.length <= budget) return text;
  const prefix = text.slice(0, Math.max(0, budget - 1));
  const boundary = prefix.lastIndexOf(' ');
  const words = (boundary > 0 ? prefix.slice(0, boundary) : prefix).replace(/[\s,;:—–-]+$/, '');
  return words + '…';
}

export function coverTextFits(node) {
  const style = getComputedStyle(node), bounds = node.getBoundingClientRect();
  if (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1) return false;
  if (!node.textContent) return true;
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect().bottom <= bounds.bottom - parseFloat(style.paddingBottom) + .75;
}

/** Character limits are the first gate; actual font metrics are the final gate. */
export function fitCoverText(node, field, { editing = false } = {}) {
  const limit = COVER_TEXT_LIMITS[field];
  if (!limit) return undefined;
  const original = editing ? node.innerText : node.textContent;
  // During typing, keep trailing spaces and the caret unless a limit is exceeded.
  if (editing && original.length <= limit.maxChars && coverTextFits(node)) return undefined;
  const text = limitCoverText(original, field);
  node.textContent = text;
  node.scrollTop = 0;
  if (!coverTextFits(node)) {
    let low = 1, high = text.length, best = '';
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const candidate = limitCoverText(text, field, mid);
      node.textContent = candidate;
      node.scrollTop = 0;
      if (coverTextFits(node)) { best = candidate; low = mid + 1; } else high = mid - 1;
    }
    node.textContent = best;
  }
  node.scrollTop = 0;
  if (node.textContent === original) return undefined;
  return { field, label: limit.label, before: original.length, after: node.textContent.length };
}
