// Machine-readable output and GitHub workflow annotations.

import { headline } from './design.js';

/** @param {import('../audit.js').AuditResult} r @param {{ llm?: { provider: string, text: string } | null }} [opts] */
export function toJson(r, opts = {}) {
  const m = r.model;
  return {
    tool: 'track-audit',
    version: r.version,
    plan: { file: r.planFile, format: r.plan.format, convention: r.settings.convention, propertyConvention: r.settings.propertyConvention, events: r.plan.events.length },
    score: r.score,
    headline: headline(r),
    summary: r.summary,
    events: {
      implemented: [...m.exact].sort(),
      missing: m.missing.map((e) => ({ name: e.name, status: e.status, line: e.line })),
      unplanned: m.unplanned,
      renamed: m.links,
      dynamic: m.dynamic.map((s) => ({ name: s.dynamic, file: s.file, line: s.line })),
    },
    callSites: r.scan.sites.map((s) => ({ event: s.event, dynamic: s.dynamic, sdk: s.sdk, callee: s.callee, file: s.file, line: s.line, col: s.col, constant: s.constant, via: s.via, properties: s.props.entries.map((p) => ({ key: p.key, type: p.type })), openProperties: s.props.open })),
    wrappers: r.scan.wrappers,
    findings: r.findings.map(({ sites, ...f }) => ({ ...f, sites: sites ? sites.map((s) => ({ file: s.file, line: s.line, col: s.col })) : undefined })),
    notes: opts.llm || null,
  };
}

/** @param {import('../audit.js').AuditResult} r @param {{ llm?: { provider: string, text: string } | null }} [opts] */
export const renderJson = (r, opts) => `${JSON.stringify(toJson(r, opts), null, 2)}\n`;

/** Escape workflow-command data. @param {string} s */
const escData = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
/** @param {string} s */
const escProp = (s) => escData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

/** @param {import('../audit.js').AuditResult} r @param {string} [planPrefix] path of the plan relative to the repository */
export function renderGithub(r) {
  const out = [];
  for (const f of r.findings) {
    const locs = f.sites && f.sites.length ? f.sites : [{ file: f.file, line: f.line, col: f.col || 1 }];
    for (const l of locs) out.push(`::${f.severity === 'error' ? 'error' : 'warning'} file=${escProp(l.file)},line=${l.line},col=${l.col},title=${escProp(`${f.ruleId} ${f.ruleName}`)}::${escData(f.hint ? `${f.message}. ${f.hint}` : f.message)}`);
  }
  out.push(`Tracking health ${r.score.grade}${r.score.score == null ? '' : ` (${r.score.score}/100)`}: ${r.summary.errors} errors, ${r.summary.warnings} warnings`);
  return `${out.join('\n')}\n`;
}
