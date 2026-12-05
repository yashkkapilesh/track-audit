// Small wording helpers shared by rules and renderers.

/** @param {number} n @param {string} one @param {string} [many] */
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "a, b and c" @param {string[]} items */
export function listJoin(items) {
  const xs = items.filter(Boolean);
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

/** @param {number} x share 0..1 */
export const pct = (x) => `${Math.round(x * 100)}%`;
