// The audit pipeline: plan + scan -> model -> rule findings -> score and summary.

import { relative, sep } from 'node:path';
import { buildModel } from './model.js';
import { followsConvention } from './naming.js';
import { RULES, severities } from './rules/index.js';
import { computeScore } from './score.js';

export const VERSION = '0.1.0';

/**
 * @typedef {import('./rules/index.js').Finding} Finding
 * @typedef {{ errors: number, warnings: number, planEvents: number, activeEvents: number, implemented: number, missing: number, unplanned: number, renamed: number,
 *   propertyFaults: number, dynamic: number, callSites: number, codeEvents: number, files: number, filesWithCalls: number }} Summary
 * @typedef {{ version: string, plan: import('./plan.js').Plan, planFile: string, scan: import('./scan/scan.js').ScanResult, model: import('./model.js').Model,
 *   findings: Finding[], score: import('./score.js').Score, summary: Summary, settings: import('./plan.js').PlanSettings, severities: Map<string, string>, rules: import('./rules/index.js').Rule[] }} AuditResult
 */

/**
 * Run every rule over a plan and a scan.
 * @param {import('./plan.js').Plan} plan
 * @param {import('./scan/scan.js').ScanResult} scan
 * @param {{ rules?: Record<string, string>, extraRules?: import('./rules/index.js').Rule[], cwd?: string }} [opts]
 * @returns {AuditResult}
 */
export function audit(plan, scan, opts = {}) {
  const settings = plan.settings;
  const rules = [...RULES, ...(opts.extraRules || [])];
  const sev = severities(rules, { ...settings.rules, ...(opts.rules || {}) });
  const model = buildModel(plan, scan);
  const cwd = opts.cwd || process.cwd();
  const planFile = plan.path ? (relative(cwd, plan.path) || plan.path).split(sep).join('/') : 'tracking-plan';
  /** @type {Finding[]} */
  const findings = [];
  for (const rule of rules) {
    const s = sev.get(rule.meta.id);
    if (s === 'off') continue;
    rule.check({
      model,
      settings,
      planFile,
      report: (f) => findings.push({ ...f, col: f.col || 1, line: f.line || 1, ruleId: rule.meta.id, ruleName: rule.meta.name, severity: /** @type {'error'|'warning'} */ (s), category: rule.meta.category }),
    });
  }
  for (const p of plan.problems) findings.push({ ruleId: 'TA000', ruleName: 'plan-format', severity: 'error', category: 'plan', message: p.message, event: '', file: planFile, line: p.line || 1, col: 1, where: 'plan' });
  findings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1) || a.ruleId.localeCompare(b.ruleId) || a.file.localeCompare(b.file) || a.line - b.line);
  const score = computeScore(model, sev, settings.convention, (n) => followsConvention(n, settings.convention));
  const active = plan.events.filter((e) => e.status === 'active');
  /** @type {Summary} */
  const summary = {
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    planEvents: plan.events.length,
    activeEvents: active.length,
    implemented: active.filter((e) => model.exact.has(e.name)).length,
    missing: model.missing.filter((e) => e.status === 'active').length,
    unplanned: model.unplanned.length,
    renamed: model.links.length,
    propertyFaults: findings.filter((f) => f.category === 'properties').length,
    dynamic: model.dynamic.length,
    callSites: scan.sites.length,
    codeEvents: model.codeEvents.size,
    files: scan.files.length,
    filesWithCalls: new Set(scan.sites.map((s) => s.file)).size,
  };
  return { version: VERSION, plan, planFile, scan, model, findings, score, summary, settings, severities: sev, rules };
}
