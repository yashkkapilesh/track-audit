// The signature picture: a circuit continuity test. Plan events are pads on the
// left, event names found in code are pads on the right, and each planned event
// that fires is a continuous gold trace between them. Faults are drawn the way a
// board tester shows them: an open trace (planned, never fires), a stray trace
// (fires, not planned), a short (a near-miss name wired to a planned pad), a
// property fault marker on an otherwise good trace, and a hollow pad for names
// built at runtime. Every net is real data from the audit.

import { COLORS, esc, truncate, truncateMono } from './design.js';
import { plural } from '../words.js';

/**
 * @typedef {'ok'|'faults'|'deprecated'|'short'|'open'|'stray'|'dynamic'|'idle'|'bus'} NetKind
 * @typedef {{ name: string, sub: string }} Pad
 * @typedef {{ kind: NetKind, left: Pad | null, right: Pad | null, leftRef: number, faults: number }} Net
 */

const SHORT_WHY = { typo: 'typo of', format: 'case style of', reorder: 'reordered' };

/**
 * Nets in plan order, then strays and runtime names. When there are more than
 * maxNets, healthy traces are folded into one bus so every fault stays visible.
 * @param {import('../audit.js').AuditResult} r
 * @param {number} [maxNets]
 * @returns {Net[]}
 */
export function buildNets(r, maxNets = Infinity) {
  const m = r.model;
  /** @type {Map<string, number>} */
  const faults = new Map();
  for (const f of r.findings) if (f.category === 'properties' && f.where === 'code') faults.set(f.event, (faults.get(f.event) || 0) + 1);
  const sitesLabel = (/** @type {string} */ name) => {
    const ce = m.codeEvents.get(name);
    return ce ? plural(ce.sites.length, 'call site') : '';
  };
  /** @type {Net[]} */
  const nets = [];
  for (const pe of r.plan.events) {
    const left = { name: pe.name, sub: '' };
    const link = m.links.find((l) => l.plan === pe.name && !l.planMatched);
    if (m.exact.has(pe.name)) {
      const n = faults.get(pe.name) || 0;
      const kind = pe.status === 'deprecated' ? 'deprecated' : n ? 'faults' : 'ok';
      if (kind === 'deprecated') left.sub = 'deprecated, still fires';
      nets.push({ kind, left, right: { name: pe.name, sub: n ? plural(n, 'property fault') : sitesLabel(pe.name) }, leftRef: -1, faults: n });
    } else if (link) {
      left.sub = 'fires under another name';
      const n = faults.get(pe.name) || 0;
      nets.push({ kind: 'short', left, right: { name: link.code, sub: link.kind === 'reorder' ? 'words reordered' : `${SHORT_WHY[link.kind]} ${pe.name}` }, leftRef: -1, faults: n });
    } else if (pe.status === 'planned') {
      left.sub = 'planned, not built yet';
      nets.push({ kind: 'idle', left, right: null, leftRef: -1, faults: 0 });
    } else if (pe.status === 'active') {
      left.sub = 'never fires';
      nets.push({ kind: 'open', left, right: null, leftRef: -1, faults: 0 });
    } else continue;
    const anchor = nets.length - 1;
    for (const v of m.links.filter((l) => l.plan === pe.name && l.planMatched)) {
      nets.push({ kind: 'short', left: null, right: { name: v.code, sub: v.kind === 'reorder' ? 'words reordered' : `${SHORT_WHY[v.kind]} ${pe.name}` }, leftRef: anchor, faults: 0 });
    }
  }
  for (const name of m.unplanned) nets.push({ kind: 'stray', left: null, right: { name, sub: 'not in the plan' }, leftRef: -1, faults: 0 });
  for (const s of m.dynamic) nets.push({ kind: 'dynamic', left: null, right: { name: s.dynamic || '?', sub: 'name built at runtime' }, leftRef: -1, faults: 0 });
  if (nets.length <= maxNets) return nets;
  // Fold healthy traces (never ones referenced by a short) into a bus.
  const referenced = new Set(nets.map((n) => n.leftRef).filter((i) => i >= 0));
  const okIdx = nets.map((n, i) => (n.kind === 'ok' && !referenced.has(i) ? i : -1)).filter((i) => i >= 0);
  const fold = new Set(okIdx.slice(0, nets.length - maxNets + 1));
  /** @type {Map<number, number>} */
  const remap = new Map();
  /** @type {Net[]} */
  const kept = [];
  nets.forEach((n, i) => {
    if (fold.has(i)) return;
    remap.set(i, kept.length);
    kept.push(n);
  });
  for (const n of kept) if (n.leftRef >= 0) n.leftRef = /** @type {number} */ (remap.get(n.leftRef));
  if (fold.size) {
    const label = `+${fold.size} more`;
    const at = 0;
    kept.splice(at, 0, { kind: 'bus', left: { name: label, sub: 'continuous' }, right: { name: label, sub: 'continuous' }, leftRef: -1, faults: 0 });
    for (const n of kept) if (n.leftRef >= at) n.leftRef++;
  }
  return kept.slice(0, maxNets);
}

/** @param {number} v */
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * Draw nets as SVG markup in absolute coordinates.
 * @param {Net[]} nets
 * @param {{ x: number, y: number, w: number, h: number, label?: number, sub?: number, headers?: [string, string], subs?: boolean, side?: number, maxPitch?: number }} o
 */
export function boardSvg(nets, o) {
  const c = COLORS;
  const label = o.label ?? 14;
  const subSize = o.sub ?? 13;
  const showSub = o.subs !== false;
  const headH = o.headers ? 40 : 0;
  const rowsH = o.h - headH;
  const pitch = Math.min(rowsH / Math.max(1, nets.length), o.maxPitch ?? Infinity);
  // A short board sits in the middle of its area, headers included.
  const y0 = o.y + (rowsH - pitch * nets.length) / 2;
  const top = y0 + headH;
  const leftW = Math.round(o.w * (o.side ?? 0.36));
  const rightW = Math.round(o.w * ((o.side ?? 0.36) + 0.01));
  const xL = o.x + leftW; // centre of left pads
  const xR = o.x + o.w - rightW; // centre of right pads
  const padW = 22;
  const padH = 12;
  // One row per net, shared by both columns: healthy traces run straight across,
  // and a gap in one column is itself the fault.
  /** @type {Map<number, number>} */
  const yL = new Map(nets.map((n, i) => [i, top + (i + 0.5) * pitch]));
  const yR = yL;
  const out = [];
  if (o.headers) {
    out.push(`<text x="${xL + padW / 2}" y="${y0 + 18}" text-anchor="end" font-size="15" font-weight="700" fill="${c.silk}">${esc(o.headers[0])}</text>`);
    out.push(`<text x="${xR - padW / 2}" y="${y0 + 18}" font-size="15" font-weight="700" fill="${c.silk}">${esc(o.headers[1])}</text>`);
    out.push(`<path d="M${o.x} ${Math.round(y0) + 30.5}H${o.x + o.w}" stroke="${c.silk}" stroke-opacity=".35" stroke-width="1"/>`);
  }
  const x1 = xL + padW / 2;
  const x2 = xR - padW / 2;
  const mid = (x1 + x2) / 2;
  const span = x2 - x1;
  /** Route with a 45-degree jog centred between the pads. @param {number} ya @param {number} yb */
  const route = (ya, yb) => {
    const dy = yb - ya;
    const run = Math.min(Math.abs(dy), span - 24);
    const a = mid - run / 2;
    const b = mid + run / 2;
    return { d: `M${r1(x1)} ${r1(ya)}H${r1(a)}L${r1(b)} ${r1(yb)}H${r1(x2)}`, a, b };
  };
  /** @param {number} x @param {number} y */
  const cross = (x, y) => `<path d="M${r1(x - 5)} ${r1(y - 5)}l10 10m0 -10l-10 10" stroke="${c.fault}" stroke-width="2.5" stroke-linecap="round"/>`;
  const traces = [];
  const marks = [];
  nets.forEach((n, i) => {
    const la = n.left ? yL.get(i) : n.leftRef >= 0 ? yL.get(n.leftRef) : undefined;
    const rb = n.right ? yR.get(i) : undefined;
    if (n.kind === 'ok' || n.kind === 'faults' || n.kind === 'deprecated' || n.kind === 'bus') {
      const p = route(/** @type {number} */ (la), /** @type {number} */ (rb));
      const dash = n.kind === 'deprecated' ? ' stroke-dasharray="7 5"' : '';
      const width = n.kind === 'bus' ? 7 : 3;
      traces.push(`<path class="tr" d="${p.d}" fill="none" stroke="${c.gold}" stroke-width="${width}" stroke-linejoin="round"${dash}/>`);
      if (n.kind === 'bus') traces.push(`<path d="${p.d}" fill="none" stroke="${c.field}" stroke-width="1.5" stroke-linejoin="round"/>`);
      if (n.kind === 'faults') marks.push(`<rect x="${r1(x2 - 34)}" y="${r1(/** @type {number} */ (rb) - 6)}" width="16" height="12" fill="${c.fault}" stroke="${c.field}" stroke-width="2"/>`);
    } else if (n.kind === 'short') {
      const p = route(/** @type {number} */ (la), /** @type {number} */ (rb));
      traces.push(`<path d="${p.d}" fill="none" stroke="${c.fault}" stroke-width="3" stroke-linejoin="round" stroke-dasharray="2 5" stroke-linecap="round"/>`);
      // Zigzag on the right-hand run: the short.
      const zx = Math.max(p.b + 8, x2 - 44);
      const y = /** @type {number} */ (rb);
      marks.push(`<path d="M${r1(zx - 4)} ${r1(y)}l5 -7l6 14l6 -14l6 14l5 -7" fill="none" stroke="${c.fault}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`);
    } else if (n.kind === 'open') {
      const y = /** @type {number} */ (la);
      const end = x1 + span * 0.42;
      traces.push(`<path d="M${r1(x1)} ${r1(y)}H${r1(end)}" stroke="${c.gold}" stroke-width="3"/>`);
      marks.push(cross(end + 14, y));
    } else if (n.kind === 'stray') {
      const y = /** @type {number} */ (rb);
      const start = x2 - span * 0.42;
      traces.push(`<path d="M${r1(start)} ${r1(y)}H${r1(x2)}" stroke="${c.gold}" stroke-width="3"/>`);
      marks.push(cross(start - 14, y));
    } else if (n.kind === 'dynamic') {
      const y = /** @type {number} */ (rb);
      traces.push(`<path d="M${r1(x2 - span * 0.3)} ${r1(y)}H${r1(x2)}" stroke="${c.silk2}" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>`);
    }
  });
  const pads = [];
  const texts = [];
  /** @param {number} cx @param {number} cy @param {boolean} hollow */
  const pad = (cx, cy, hollow) =>
    hollow
      ? `<rect x="${r1(cx - padW / 2 + 1)}" y="${r1(cy - padH / 2 + 1)}" width="${padW - 2}" height="${padH - 2}" rx="5" fill="none" stroke="${c.gold}" stroke-width="2"/>`
      : `<rect x="${r1(cx - padW / 2)}" y="${r1(cy - padH / 2)}" width="${padW}" height="${padH}" rx="6" fill="${c.gold}"/><circle cx="${r1(cx)}" cy="${r1(cy)}" r="2.6" fill="${c.field}"/>`;
  const labelMax = leftW - padW / 2 - 12;
  const rightMax = rightW - padW / 2 - 12;
  const lift = showSub ? subSize * 0.55 : 0;
  nets.forEach((n, i) => {
    if (n.left) {
      const y = /** @type {number} */ (yL.get(i));
      pads.push(pad(xL, y, n.kind === 'idle'));
      const name = n.kind === 'bus' ? truncate(n.left.name, labelMax, label, 600) : truncateMono(n.left.name, labelMax, label);
      const fam = n.kind === 'bus' ? 'font-weight="600"' : 'class="m"';
      const sub = showSub && n.left.sub;
      texts.push(`<text x="${xL - padW / 2 - 10}" y="${r1(y + label * 0.34 - (sub ? lift : 0))}" text-anchor="end" ${fam} font-size="${label}" fill="${c.silk}"${n.kind === 'deprecated' ? ' text-decoration="line-through"' : ''}>${esc(name)}</text>`);
      if (sub) texts.push(`<text x="${xL - padW / 2 - 10}" y="${r1(y + label * 0.34 + subSize * 0.75)}" text-anchor="end" font-size="${subSize}" fill="${c.silk2}">${esc(truncate(n.left.sub, labelMax, subSize))}</text>`);
    }
    if (n.right) {
      const y = /** @type {number} */ (yR.get(i));
      pads.push(pad(xR, y, n.kind === 'dynamic'));
      const name = n.kind === 'bus' ? truncate(n.right.name, rightMax, label, 600) : truncateMono(n.right.name, rightMax, label);
      const fam = n.kind === 'bus' ? 'font-weight="600"' : 'class="m"';
      const sub = showSub && n.right.sub;
      texts.push(`<text x="${xR + padW / 2 + 10}" y="${r1(y + label * 0.34 - (sub ? lift : 0))}" ${fam} font-size="${label}" fill="${c.silk}">${esc(name)}</text>`);
      if (sub) texts.push(`<text x="${xR + padW / 2 + 10}" y="${r1(y + label * 0.34 + subSize * 0.75)}" font-size="${subSize}" fill="${c.silk2}">${esc(truncate(n.right.sub, rightMax, subSize))}</text>`);
    }
  });
  return [...out, ...traces, ...marks, ...pads, ...texts].join('');
}

/**
 * Tiny legend glyphs (24x14) for the report.
 * @param {'ok'|'faults'|'open'|'short'|'stray'|'dynamic'} kind
 */
export function legendGlyph(kind) {
  const c = COLORS;
  const body = {
    ok: `<path d="M2 7H30" stroke="${c.gold}" stroke-width="3"/>`,
    faults: `<path d="M2 7H30" stroke="${c.gold}" stroke-width="3"/><rect x="11" y="1" width="12" height="12" fill="${c.fault}" stroke="${c.field}" stroke-width="2"/>`,
    open: `<path d="M2 7H16" stroke="${c.gold}" stroke-width="3"/><path d="M21 2l9 10m0 -10l-9 10" stroke="${c.fault}" stroke-width="2.5" stroke-linecap="round"/>`,
    short: `<path d="M2 7l4 -5l5 10l5 -10l5 10l5 -10l4 5" fill="none" stroke="${c.fault}" stroke-width="2.5" stroke-linejoin="round"/>`,
    stray: `<path d="M2 2l9 10m0 -10l-9 10" stroke="${c.fault}" stroke-width="2.5" stroke-linecap="round"/><path d="M16 7H30" stroke="${c.gold}" stroke-width="3"/>`,
    dynamic: `<path d="M2 7H18" stroke="${c.silk2}" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/><rect x="20" y="2" width="10" height="10" rx="4" fill="none" stroke="${c.gold}" stroke-width="2"/>`,
  }[kind];
  return `<svg width="32" height="14" viewBox="0 0 32 14" aria-hidden="true">${body}</svg>`;
}
