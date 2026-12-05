// Terminal output: one bold line for the finding, aligned columns, the continuity
// board in text, findings per file. Fits 80 columns; colour only for the grade,
// errors and warnings; NO_COLOR is respected by the caller (opts.color).

import { buildNets } from './board.js';
import { headline } from './design.js';
import { CONVENTIONS } from '../naming.js';
import { plural } from '../words.js';

export const WIDTH = 80;

/** @param {boolean} on */
export function palette(on) {
  /** @param {string} a @param {string} b */
  const wrap = (a, b) => (/** @type {string} */ s) => (on && s ? `\u001b[${a}m${s}\u001b[${b}m` : s);
  return { red: wrap('31', '39'), yellow: wrap('33', '39'), green: wrap('32', '39'), dim: wrap('2', '22'), bold: wrap('1', '22') };
}

/** Word-wrap to width. @param {string} text @param {number} width */
export function wrapText(text, width) {
  const lines = [];
  let cur = '';
  for (let w of String(text).split(/\s+/).filter(Boolean)) {
    while (w.length > width) {
      if (cur) lines.push(cur);
      cur = '';
      lines.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += ` ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur || !lines.length) lines.push(cur);
  return lines;
}

/** @param {string} s @param {number} n */
const fit = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s.padEnd(n));

/** Short status words for the text board (undefined: property faults, if any). */
const SHORT_SUB = /** @type {Record<string, string | undefined>} */ ({ deprecated: 'deprecated', short: '', open: 'never fires', stray: 'not in plan', dynamic: 'runtime name', idle: 'planned', bus: 'continuous' });

const TRACE = { ok: '────────────', faults: '─────■──────', deprecated: '─ ─ ─ ─ ─ ─ ', bus: '════════════', short: '┄┄┄┄~~~~┄┄┄┄', open: '─────×      ', stray: '      ×─────', dynamic: '       ·····', idle: '            ' };

/**
 * @param {import('../audit.js').AuditResult} r
 * @param {{ color?: boolean, board?: boolean, llm?: { provider: string, text: string } | null }} [opts]
 */
export function renderTerminal(r, opts = {}) {
  const c = palette(!!opts.color);
  const h = headline(r);
  const s = r.summary;
  const out = [];
  const src = r.scan.root.split('/').filter(Boolean).pop() || '.';
  out.push(`${c.bold('track-audit')}  ${r.planFile} vs ${src} (${plural(s.files, 'file')}, ${plural(s.callSites, 'call site')})`);
  out.push('');
  out.push(`${c.bold('Tracking health')} ${c.bold(c.green(r.score.grade))}  ${r.score.score == null ? '' : `${r.score.score}/100`}`);
  for (const l of wrapText(h.title, WIDTH)) out.push(c.bold(l));
  for (const l of wrapText(h.lede, WIDTH)) out.push(l);
  out.push('');
  for (const comp of r.score.components) {
    const v = comp.value == null ? 'n/a' : `${Math.round(comp.value * 100)}%`;
    out.push(`  ${comp.label.padEnd(13)}${v.padStart(4)}   ${comp.den ? comp.detail : 'nothing to measure'}`);
  }
  if (opts.board !== false) {
    const nets = buildNets(r, 30);
    out.push('');
    out.push(c.bold('Continuity'));
    out.push(c.dim(`  ${'plan'.padStart(24)} ${''.padEnd(12)} code`));
    for (const n of nets) {
      const left = n.left ? n.left.name : '';
      const right = n.right ? n.right.name : '';
      const trace = TRACE[n.kind];
      const tr = n.kind === 'short' || n.kind === 'open' || n.kind === 'stray' ? c.red(trace) : n.kind === 'faults' ? trace.replace('■', c.yellow('■')) : n.kind === 'dynamic' ? c.dim(trace) : trace;
      const sub = SHORT_SUB[n.kind] === undefined ? (n.faults ? plural(n.faults, 'property fault') : '') : SHORT_SUB[n.kind] || (n.right?.sub.split(' ')[0] === 'typo' ? 'typo' : n.right?.sub.startsWith('case') ? 'case style' : 'reordered');
      const rightCol = right ? fit(right, 22) : ''.padEnd(22);
      const line = `  ${fit(left, 24).trimEnd().padStart(24)} ${tr} ${rightCol} ${c.dim(fit(sub, 16).trimEnd())}`;
      out.push(line.trimEnd());
    }
  }
  if (r.findings.length) {
    out.push('');
    out.push(c.bold('Findings'));
    /** @type {Map<string, import('../audit.js').Finding[]>} */
    const byFile = new Map();
    for (const f of r.findings) {
      const list = byFile.get(f.file) || [];
      list.push(f);
      byFile.set(f.file, list);
    }
    const files = [...byFile.keys()].sort((a, b) => (a === r.planFile ? -1 : b === r.planFile ? 1 : a.localeCompare(b)));
    for (const file of files) {
      out.push('');
      out.push(`  ${c.dim(file)}`);
      const list = /** @type {import('../audit.js').Finding[]} */ (byFile.get(file)).sort((a, b) => a.line - b.line || (a.col || 0) - (b.col || 0));
      for (const f of list) {
        const pos = `${f.line}:${f.col || 1}`.padEnd(7);
        const sev = f.severity === 'error' ? c.red('error  ') : c.yellow('warning');
        const msgW = WIDTH - 4 - 7 - 9 - 7;
        const lines = wrapText(f.message, msgW);
        lines.forEach((l, i) => {
          if (i === 0) out.push(`    ${pos}${sev}  ${l.padEnd(msgW)} ${c.dim(f.ruleId)}`.trimEnd());
          else out.push(`    ${''.padEnd(7)}${''.padEnd(9)}${l}`);
        });
      }
    }
  }
  out.push('');
  const conv = CONVENTIONS[r.settings.convention].label;
  out.push(`${plural(s.errors, 'error')}, ${plural(s.warnings, 'warning')}. Convention: ${conv}.`);
  if (opts.llm) {
    out.push('');
    out.push(c.bold(`Reviewer notes from ${opts.llm.provider} (not part of the grade)`));
    for (const p of opts.llm.text.split(/\n+/)) for (const l of wrapText(p, WIDTH)) out.push(l);
  }
  return `${out.join('\n')}\n`;
}
