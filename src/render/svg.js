// Self-contained 1200x630 SVG share card: the grade and the finding on PCB green,
// next to the continuity board drawn from the audit.

import { boardSvg, buildNets, legendGlyph } from './board.js';
import { COLORS, MONO, SANS, esc, fitText, fontFaces, headline, textWidth, truncate } from './design.js';

const W = 1200;
const H = 630;
const M = 64;
const LEFT_W = 452;
const BOARD = { x: 572, y: M, w: W - M - 572, h: 446 };

/**
 * @param {string} s @param {number} x @param {number} y @param {number} size @param {number} weight @param {string} fill @param {string} [extra]
 */
function text(s, x, y, size, weight, fill, extra = '') {
  return `<text x="${x}" y="${Math.round(y * 10) / 10}" font-size="${size}" font-weight="${weight}" fill="${fill}"${extra}>${esc(s)}</text>`;
}

/**
 * Key figures for the card (and the report band).
 * @param {import('../audit.js').AuditResult} r
 * @returns {{ value: string, label: string }[]}
 */
export function keyFigures(r) {
  const s = r.summary;
  const cov = r.score.components[0];
  const figs = [{ value: cov.den ? `${Math.round((cov.num / cov.den) * 100)}%` : 'n/a', label: 'coverage' }];
  if (s.errors || s.warnings) {
    figs.push({ value: String(s.missing), label: s.missing === 1 ? 'never fires' : 'never fire' });
    figs.push({ value: String(s.unplanned + s.renamed), label: 'off the plan' });
    figs.push({ value: String(s.propertyFaults), label: s.propertyFaults === 1 ? 'property fault' : 'property faults' });
  } else {
    figs.push({ value: String(s.implemented), label: s.implemented === 1 ? 'event traced' : 'events traced' });
    figs.push({ value: String(s.callSites), label: s.callSites === 1 ? 'call site' : 'call sites' });
  }
  return figs;
}

/**
 * @param {import('../audit.js').AuditResult} r
 */
export function renderSvg(r) {
  const h = headline(r);
  const c = COLORS;
  const parts = [];
  const grade = r.score.grade;
  // Grade as the hero.
  const gSize = 168;
  const gBase = M + 122;
  parts.push(text(grade, M - 6, gBase, gSize, 900, c.silk, ' letter-spacing="-6" class="n"'));
  const gx = M + Math.ceil(textWidth(grade, gSize, 900) - 6 * grade.length) + 28;
  parts.push(text('Tracking health', gx, gBase - 52, 26, 700, c.silk));
  parts.push(text(r.score.score == null ? 'nothing to score' : `${r.score.score} of 100`, gx, gBase - 16, 26, 400, c.silk2, ' class="n"'));
  // The finding.
  const t = fitText(h.title, { maxWidth: LEFT_W, size: 50, minSize: 36, maxLines: 3, weight: 800 });
  let y = gBase + 30 + t.size * 0.95;
  t.lines.forEach((line, i) => parts.push(text(line, M, y + i * t.size * 1.06, t.size, 800, c.silk, ' letter-spacing="-1"')));
  // Figures along the bottom of the left column.
  const figs = keyFigures(r).slice(0, 4);
  const fy = BOARD.y + BOARD.h + 34 - 28;
  let fx = M;
  const gap = 22;
  figs.forEach((f, i) => {
    const w = Math.max(textWidth(f.value, 40, 800), textWidth(f.label, 17));
    if (fx + w > M + LEFT_W + 8) return;
    parts.push(text(f.value, fx, fy, 40, 800, c.silk, ' class="n"'));
    parts.push(text(f.label, fx, fy + 28, 17, 400, c.silk2));
    if (i < figs.length - 1) parts.push(`<path d="M${Math.round(fx + w + gap / 2) + 0.5} ${fy - 34}V${fy + 32}" stroke="${c.silk}" stroke-opacity=".35"/>`);
    fx += w + gap;
  });
  // The board.
  const nets = buildNets(r, 14);
  parts.push(boardSvg(nets, { ...BOARD, label: 15, subs: false, maxPitch: 48, headers: ['Tracking plan', 'Code'] }));
  // Legend under the board, only for the marks that appear.
  const kinds = new Set(nets.map((n) => n.kind));
  /** @type {[string, string][]} */
  const keys = [];
  if (kinds.has('ok') || kinds.has('bus')) keys.push(['ok', 'continuous']);
  if (kinds.has('faults')) keys.push(['faults', 'property fault']);
  if (kinds.has('open') || kinds.has('stray')) keys.push(['open', 'open']);
  if (kinds.has('short')) keys.push(['short', 'near-miss name']);
  if (kinds.has('dynamic')) keys.push(['dynamic', 'runtime name']);
  let lx = BOARD.x;
  const ly = BOARD.y + BOARD.h + 34;
  for (const [k, l] of keys) {
    if (lx + 40 + textWidth(l, 16) > W - M) break;
    parts.push(`<g transform="translate(${lx} ${ly - 11})">${legendGlyph(/** @type {any} */ (k)).replace(/<\/?svg[^>]*>/g, '')}</g>`);
    parts.push(text(l, lx + 40, ly, 16, 400, c.silk2));
    lx += 40 + Math.ceil(textWidth(l, 16)) + 18;
  }
  // Footer lockup.
  const fyl = H - M + 30;
  const name = 'track-audit';
  const nx = M + Math.ceil(textWidth(name, 20, 700)) + 16;
  const fam = 'Part of the PM tools family';
  parts.push(text(name, M, fyl, 20, 700, c.silk));
  parts.push(text(fam, nx, fyl, 20, 400, c.silk));
  parts.push(text('github.com/yashkkapilesh/track-audit', nx + Math.ceil(textWidth(fam, 20)) + 16, fyl, 20, 400, c.silk));
  const label = `track-audit: tracking health ${grade}. ${h.title}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(truncate(label, 4000, 10))}">
<title>${esc(label)}</title>
<style>${fontFaces({ mono: true })}
text{font-family:${SANS}}.m{font-family:${MONO}}.n{font-variant-numeric:tabular-nums}</style>
<rect width="${W}" height="${H}" fill="${c.field}"/>
${parts.join('\n')}
</svg>
`;
}
