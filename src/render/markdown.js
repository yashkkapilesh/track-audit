// Markdown report for pull request comments and GitHub job summaries.

import { buildNets } from './board.js';
import { headline } from './design.js';
import { plural } from '../words.js';

/** Escape text for a Markdown table cell. @param {unknown} s */
export function escMd(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/`/g, "'").replace(/\r?\n/g, ' ');
}

const KIND = { ok: 'continuous', faults: 'property faults', deprecated: 'deprecated, still fires', short: 'near-miss name', open: 'never fires', stray: 'not in plan', dynamic: 'runtime name', idle: 'planned, not built', bus: '' };

/**
 * @param {import('../audit.js').AuditResult} r
 * @param {{ llm?: { provider: string, text: string } | null }} [opts]
 */
export function renderMarkdown(r, opts = {}) {
  const h = headline(r);
  const s = r.summary;
  const out = [];
  out.push(`## Tracking health ${r.score.grade}${r.score.score == null ? '' : ` (${r.score.score}/100)`}: ${escMd(h.title)}`);
  out.push('');
  out.push(escMd(h.lede));
  out.push('');
  out.push('| Component | Share | Measured |');
  out.push('|---|--:|---|');
  for (const c of r.score.components) out.push(`| ${c.label} | ${c.value == null ? 'n/a' : `${Math.round(c.value * 100)}%`} | ${escMd(c.detail)} |`);
  const nets = buildNets(r).filter((n) => n.kind !== 'ok');
  if (nets.length) {
    out.push('');
    out.push('### Broken traces');
    out.push('');
    out.push('| Plan | Code | Result |');
    out.push('|---|---|---|');
    for (const n of nets) out.push(`| ${n.left ? `\`${escMd(n.left.name)}\`` : ''} | ${n.right ? `\`${escMd(n.right.name)}\`` : ''} | ${escMd(n.kind === 'short' ? n.right?.sub : KIND[n.kind])} |`);
  }
  if (r.findings.length) {
    out.push('');
    out.push(`### Findings (${plural(s.errors, 'error')}, ${plural(s.warnings, 'warning')})`);
    out.push('');
    out.push('| | Where | Finding | Fix | Rule |');
    out.push('|---|---|---|---|---|');
    for (const f of r.findings) out.push(`| ${f.severity === 'error' ? 'Error' : 'Warning'} | \`${escMd(f.file)}:${f.line}\` | ${escMd(f.message)} | ${escMd(f.hint || '')} | ${f.ruleId} |`);
  }
  if (opts.llm) {
    out.push('');
    out.push(`### Reviewer notes (${escMd(opts.llm.provider)}, not part of the grade)`);
    out.push('');
    out.push(opts.llm.text.replace(/</g, '&lt;'));
  }
  out.push('');
  out.push(`<sub>track-audit ${r.version}: deterministic scan of ${plural(s.files, 'file')} against \`${escMd(r.planFile)}\`. Generated locally.</sub>`);
  return `${out.join('\n')}\n`;
}
