// Rule registry. A rule is a module with `meta` and `check(ctx)`; add a file here and
// list it below (see CONTRIBUTING.md). Rules only read the model and report findings.

import deprecatedEvent from './deprecated-event.js';
import duplicatePlanEvent from './duplicate-plan-event.js';
import dynamicEventName from './dynamic-event-name.js';
import eventNaming from './event-naming.js';
import eventTense from './event-tense.js';
import missingEvent from './missing-event.js';
import missingRequiredProperty from './missing-required-property.js';
import propertyNaming from './property-naming.js';
import propertyType from './property-type.js';
import renamedEvent from './renamed-event.js';
import undocumentedEvent from './undocumented-event.js';
import unplannedEvent from './unplanned-event.js';
import unplannedProperty from './unplanned-property.js';

/**
 * @typedef {'error'|'warning'|'off'} Severity
 * @typedef {{ id: string, name: string, severity: Severity, category: 'continuity'|'properties'|'naming'|'plan', description: string, docs: { rationale: string, fix: string } }} RuleMeta
 * @typedef {{ message: string, hint?: string, event: string, planEvent?: string, property?: string, file: string, line: number, col?: number, where: 'plan'|'code', sites?: import('../scan/scan.js').CallSite[], fix?: string }} FindingInput
 * @typedef {FindingInput & { ruleId: string, ruleName: string, severity: 'error'|'warning', category: RuleMeta['category'] }} Finding
 * @typedef {{ model: import('../model.js').Model, settings: import('../plan.js').PlanSettings, planFile: string, report: (f: FindingInput) => void }} RuleContext
 * @typedef {{ meta: RuleMeta, check: (ctx: RuleContext) => void }} Rule
 */

/** @type {Rule[]} */
export const RULES = [
  missingEvent, unplannedEvent, renamedEvent, eventNaming, eventTense, missingRequiredProperty,
  unplannedProperty, propertyType, propertyNaming, dynamicEventName, deprecatedEvent, duplicatePlanEvent, undocumentedEvent,
];

/**
 * Effective severity of each rule after overrides (by id or name).
 * @param {Rule[]} rules
 * @param {Record<string, string>} overrides
 * @returns {Map<string, Severity>}
 */
export function severities(rules, overrides) {
  const out = new Map();
  for (const r of rules) {
    const o = overrides[r.meta.id] ?? overrides[r.meta.name];
    let sev = r.meta.severity;
    if (o != null) {
      const v = String(o).toLowerCase();
      if (!['error', 'warning', 'warn', 'off', '0', '1', '2'].includes(v)) throw new Error(`Invalid severity "${o}" for ${r.meta.id} (use error, warning or off)`);
      sev = v === 'error' || v === '2' ? 'error' : v === 'off' || v === '0' ? 'off' : 'warning';
    }
    out.set(r.meta.id, sev);
  }
  return out;
}
