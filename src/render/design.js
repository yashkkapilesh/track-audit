// Shared visual language for the HTML report and the SVG card: colour tokens,
// embedded fonts, text measuring and fitting, escaping and the headline finding.

import { readFileSync } from 'node:fs';
import { listJoin, plural } from '../words.js';

export const COLORS = {
  paper: '#FFFFFF',
  ink: '#111111',
  ink2: '#555555',
  rule: '#E4E4E4',
  field: '#0B6E4F', // PCB green
  fieldDark: '#08573F',
  gold: '#D4A017', // copper traces, gold plated
  silk: '#FFFFFF', // silkscreen
  silk2: '#D4EAE0',
  fault: '#FF9B8A', // a fault on the board (open, short, stray)
  error: '#D7261E',
  warning: '#B26B00',
};

export const SANS = '"Schibsted Grotesk", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Escape text for HTML / SVG / XML. @param {unknown} s */
export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** @type {Map<string, string>} */
const fontCache = new Map();

/** @param {'schibsted-grotesk' | 'jetbrains-mono'} name */
export function fontData(name) {
  if (!fontCache.has(name)) {
    let data = '';
    try {
      data = readFileSync(new URL(`../assets/fonts/${name}.woff2`, import.meta.url)).toString('base64');
    } catch {
      data = '';
    }
    fontCache.set(name, data);
  }
  return /** @type {string} */ (fontCache.get(name));
}

/** @font-face rules with data URIs. @param {{ mono?: boolean }} [opts] */
export function fontFaces(opts = {}) {
  const out = [];
  const sans = fontData('schibsted-grotesk');
  if (sans) out.push(`@font-face{font-family:"Schibsted Grotesk";src:url(data:font/woff2;base64,${sans}) format("woff2");font-weight:400 900;font-style:normal}`);
  const mono = opts.mono ? fontData('jetbrains-mono') : '';
  if (mono) out.push(`@font-face{font-family:"JetBrains Mono";src:url(data:font/woff2;base64,${mono}) format("woff2");font-weight:400 700;font-style:normal}`);
  return out.join('\n');
}

/** Width of mono text (JetBrains Mono advances are 0.6em). @param {string} text @param {number} size */
export const monoWidth = (text, size) => [...String(text)].length * 0.6 * size;

/** Cut mono text to a width with an ellipsis. @param {string} text @param {number} maxWidth @param {number} size */
export function truncateMono(text, maxWidth, size) {
  const chars = [...String(text)];
  const max = Math.floor(maxWidth / (0.6 * size));
  return chars.length <= max ? chars.join('') : `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

// Text fitting (no font metrics at runtime: a conservative per-character estimate)

// Advance widths (1/1000 em) of ASCII 32..126 in Schibsted Grotesk at four weights,
// read from the bundled font so text can be fitted without a browser.
/** @type {Record<number, number[]>} */
const ADVANCE = {
  400: [254,240,353,654,564,850,686,199,309,309,443,635,265,488,280,444,611,343,572,576,584,580,595,531,579,594,280,268,635,635,635,529,885,700,645,703,697,585,561,718,720,354,536,660,545,868,729,770,615,770,633,613,644,673,678,935,652,623,595,310,444,310,635,500,500,551,589,551,589,573,341,555,567,242,272,552,262,873,581,597,590,590,401,513,340,581,554,812,559,548,504,327,239,327,635],
  600: [227,265,382,694,586,888,691,213,333,333,420,635,282,473,295,466,624,381,587,592,611,602,607,554,600,608,295,285,635,635,635,551,907,724,666,712,721,598,575,726,740,398,568,701,566,910,752,769,650,769,667,635,671,700,700,980,704,645,619,342,466,342,635,500,500,579,613,571,613,587,358,569,589,268,291,586,284,897,603,605,614,613,436,532,365,603,585,854,588,585,528,347,260,347,635],
  800: [192,297,418,746,614,936,699,230,364,364,392,635,304,454,314,494,640,429,606,614,645,631,624,583,626,626,314,307,635,635,635,578,937,754,693,723,752,614,594,735,767,456,610,753,593,962,783,767,695,767,712,663,707,736,729,1038,769,673,650,383,494,383,635,500,500,614,644,595,643,606,381,588,618,301,315,630,312,929,632,617,644,644,481,557,396,632,625,908,626,634,558,373,287,373,635],
  900: [176,312,437,771,628,959,702,238,379,379,377,635,314,444,323,507,648,452,616,624,662,645,632,597,639,635,323,318,635,635,635,591,951,769,707,728,768,622,603,740,779,483,630,778,605,988,798,767,717,767,733,676,725,753,742,1066,801,687,665,403,507,402,635,500,500,631,658,607,658,615,393,597,632,317,327,651,326,945,646,622,659,658,502,569,412,646,644,934,644,657,573,385,300,385,635],
};

/**
 * Rendered width of a string in Schibsted Grotesk (non-ASCII counts as 0.6em).
 * @param {string} text
 * @param {number} size font size in px
 * @param {number} [weight] 400, 600, 800 or 900 (others snap to the nearest)
 */
export function textWidth(text, size, weight = 400) {
  const key = [400, 600, 800, 900].reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
  const table = ADVANCE[key];
  let units = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0) ?? 0;
    units += code >= 32 && code <= 126 ? table[code - 32] : 600;
  }
  return (units / 1000) * size;
}

/**
 * Cut a string so it fits maxWidth, ending in an ellipsis when shortened.
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} size
 * @param {number} [weight]
 */
export function truncate(text, maxWidth, size, weight = 400) {
  if (textWidth(text, size, weight) <= maxWidth) return text;
  const chars = [...text];
  while (chars.length && textWidth(`${chars.join('').trimEnd()}…`, size, weight) > maxWidth) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/**
 * Greedy word wrap into at most maxLines, shrinking the font from size to minSize
 * before truncating the last line with an ellipsis.
 * @param {string} text
 * Multi-line results are balanced (no one-word orphan on the last line).
 * @param {{ maxWidth: number, size: number, minSize?: number, maxLines?: number, weight?: number, balance?: boolean }} o
 * @returns {{ lines: string[], size: number }}
 */
export function fitText(text, o) {
  const maxLines = o.maxLines ?? 2;
  const weight = o.weight ?? 400;
  const minSize = o.minSize ?? o.size;
  const words = String(text).split(/\s+/).filter(Boolean);
  for (let size = o.size; size >= minSize; size -= 2) {
    const lines = wrap(words, o.maxWidth, size, weight);
    if (lines.length <= maxLines && lines.every((l) => textWidth(l, size, weight) <= o.maxWidth)) {
      return { lines: o.balance === false ? lines : balance(words, lines.length, o.maxWidth, size, weight), size };
    }
  }
  const lines = wrap(words, o.maxWidth, minSize, weight);
  const kept = lines.slice(0, maxLines);
  const rest = lines.slice(maxLines - 1).join(' ');
  kept[kept.length - 1] = truncate(lines.length > maxLines ? `${rest}…` : rest, o.maxWidth, minSize, weight);
  return { lines: kept.map((l) => l.replace(/……$/, '…')), size: minSize };
}

/**
 * Narrow the measure as far as possible without adding a line, so lines come out even.
 * @param {string[]} words
 * @param {number} count
 * @param {number} maxWidth
 * @param {number} size
 * @param {number} weight
 */
function balance(words, count, maxWidth, size, weight) {
  let best = wrap(words, maxWidth, size, weight);
  if (count < 2) return best;
  for (let w = maxWidth - 8; w > maxWidth / count - 8; w -= 8) {
    const lines = wrap(words, w, size, weight);
    if (lines.length > count || lines.some((l) => textWidth(l, size, weight) > w && l.includes(' '))) break;
    best = lines;
  }
  return best;
}

/**
 * @param {string[]} words
 * @param {number} maxWidth
 * @param {number} size
 * @param {number} weight
 */
function wrap(words, maxWidth, size, weight) {
  /** @type {string[]} */
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && textWidth(next, size, weight) > maxWidth) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// The finding

/**
 * The headline used as the title of the report and the card.
 * @param {import('../audit.js').AuditResult} r
 * @returns {{ clean: boolean, title: string, lede: string }}
 */
export function headline(r) {
  const s = r.summary;
  const broken = s.missing;
  const off = s.unplanned + s.renamed;
  if (!s.errors && !s.warnings) {
    return { clean: true, title: 'Every trace is continuous', lede: `All ${plural(s.implemented, 'planned event')} fire under their planned names, from ${plural(s.callSites, 'call site')}, with the planned properties.` };
  }
  const parts = [];
  if (broken) parts.push(`${broken} planned ${broken === 1 ? 'event never fires' : 'events never fire'}`);
  if (off) parts.push(`${off} ${off === 1 ? 'fires' : 'fire'} off the plan`);
  if (!parts.length && s.propertyFaults) parts.push(`${plural(s.propertyFaults, 'property fault')} in ${plural(s.callSites, 'call site')}`);
  if (!parts.length) parts.push(`${plural(s.errors + s.warnings, 'naming problem')}`);
  const title = parts.length === 2 ? `${parts[0]}, ${parts[1]}` : parts[0];
  const cov = r.score.components[0];
  const bits = [];
  if (cov.den) bits.push(`${cov.num} of ${cov.den} planned events fire`);
  if (s.renamed) bits.push(`${plural(s.renamed, 'call', 'calls')} use a near-miss name`);
  if (s.propertyFaults) bits.push(`${plural(s.propertyFaults, 'property fault')} at call sites`);
  if (s.dynamic) bits.push(`${plural(s.dynamic, 'name')} built at runtime`);
  const lede = `${listJoin(bits)}.`;
  return { clean: false, title: title[0].toUpperCase() + title.slice(1), lede: lede[0].toUpperCase() + lede.slice(1) };
}
