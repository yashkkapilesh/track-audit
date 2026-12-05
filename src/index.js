// Public API.

import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { audit } from './audit.js';
import { resolveConvention } from './naming.js';
import { loadPlan } from './plan.js';
import { scan } from './scan/scan.js';

export { audit, VERSION } from './audit.js';
export { loadPlan, parsePlan, normalizePlan } from './plan.js';
export { scan } from './scan/scan.js';
export { parseYaml } from './yaml.js';
export { RULES } from './rules/index.js';

export const PLAN_NAMES = ['tracking-plan.yaml', 'tracking-plan.yml', 'tracking-plan.json', 'tracking-plan.csv', 'tracking_plan.yaml', 'tracking_plan.yml', 'tracking_plan.json', '.tracking-plan.yaml', 'analytics/tracking-plan.yaml', 'docs/tracking-plan.yaml'];

/**
 * Look for a tracking plan in the given directories.
 * @param {string[]} dirs
 */
export function findPlan(dirs) {
  for (const d of dirs) for (const n of PLAN_NAMES) {
    const p = join(d, n);
    if (existsSync(p)) return p;
  }
  return null;
}

/**
 * Load a plan, scan sources and audit them in one call.
 * @param {{ plan: string, src?: string[], cwd?: string, root?: string, convention?: string, propertyConvention?: string, calls?: string[], ignore?: string[], includeTests?: boolean, rules?: Record<string, string>, extraRules?: import('./rules/index.js').Rule[] }} opts
 */
export function runAudit(opts) {
  const cwd = opts.cwd || process.cwd();
  const plan = loadPlan(resolve(cwd, opts.plan));
  if (opts.convention) {
    plan.settings.convention = /** @type {any} */ (resolveConvention(opts.convention));
    plan.settings.conventionSource = 'cli';
  }
  if (opts.propertyConvention) plan.settings.propertyConvention = /** @type {any} */ (resolveConvention(opts.propertyConvention));
  const src = opts.src && opts.src.length ? opts.src : ['.'];
  let root = cwd;
  if (opts.root) root = resolve(cwd, opts.root);
  else if (src.length === 1 && existsSync(resolve(cwd, src[0]))) root = statSync(resolve(cwd, src[0])).isDirectory() ? resolve(cwd, src[0]) : dirname(resolve(cwd, src[0]));
  const result = scan(src, { cwd, root, ignore: [...plan.settings.ignore, ...(opts.ignore || [])], includeTests: opts.includeTests, calls: [...plan.settings.calls, ...(opts.calls || [])] });
  return audit(plan, result, { rules: opts.rules, extraRules: opts.extraRules, cwd });
}
