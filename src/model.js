// Compare a tracking plan with the call sites found in code: exact matches,
// near-miss links (renames, typos, format drift) and per-site property checks.

import { nearMiss } from './naming.js';

/**
 * @typedef {import('./plan.js').Plan} Plan
 * @typedef {import('./plan.js').PlanEvent} PlanEvent
 * @typedef {import('./scan/scan.js').CallSite} CallSite
 * @typedef {import('./scan/scan.js').ScanResult} ScanResult
 * @typedef {{ name: string, sites: CallSite[], files: string[], sdks: string[] }} CodeEvent
 * @typedef {{ plan: string, code: string, kind: 'format'|'reorder'|'typo', distance: number, planMatched: boolean }} Link
 * @typedef {'required-ok'|'missing-required'|'ok'|'unplanned'|'type'|'enum'} CheckKind
 * @typedef {{ site: CallSite, event: string, property: string, kind: CheckKind, ok: boolean, expected: string, actual: string, line: number, col: number }} PropertyCheck
 * @typedef {{ plan: Plan, scan: ScanResult, planByName: Map<string, PlanEvent>, codeEvents: Map<string, CodeEvent>, exact: Set<string>,
 *   links: Link[], linkByCode: Map<string, Link>, unplanned: string[], missing: PlanEvent[], dynamic: CallSite[], checks: PropertyCheck[] }} Model
 */

/** @param {unknown} v */
const show = (v) => (typeof v === 'string' ? JSON.stringify(v) : String(v));

/**
 * Property checks for one call site against its plan event.
 * @param {CallSite} site
 * @param {PlanEvent} pe
 * @param {import('./plan.js').PlanSettings} settings
 * @returns {PropertyCheck[]}
 */
export function checkProperties(site, pe, settings) {
  if (!site.props.known) return [];
  /** @type {PropertyCheck[]} */
  const out = [];
  const byName = new Map(pe.properties.map((p) => [p.name, p]));
  const implicit = new Set([...site.injected, ...settings.globalProperties]);
  const present = new Set([...site.props.entries.map((e) => e.key), ...implicit]);
  const at = { line: site.line, col: site.col };
  if (!site.props.open) {
    for (const p of pe.properties) {
      if (!p.required) continue;
      const ok = present.has(p.name);
      out.push({ site, event: pe.name, property: p.name, kind: ok ? 'required-ok' : 'missing-required', ok, expected: 'present', actual: ok ? 'present' : 'missing', ...at });
    }
  }
  for (const e of site.props.entries) {
    if (implicit.has(e.key)) continue;
    const loc = { line: e.line || site.line, col: e.col || site.col };
    const p = byName.get(e.key);
    if (!p) {
      out.push({ site, event: pe.name, property: e.key, kind: 'unplanned', ok: false, expected: 'in plan', actual: 'not in plan', ...loc });
      continue;
    }
    if (p.types.length && e.type && !p.types.includes(/** @type {any} */ (e.type))) {
      out.push({ site, event: pe.name, property: e.key, kind: 'type', ok: false, expected: p.types.join(' | '), actual: e.value != null ? `${e.type} ${show(e.value)}` : e.type, ...loc });
      continue;
    }
    if (p.enum && p.enum.length && e.value != null && !p.enum.map(String).includes(String(e.value))) {
      out.push({ site, event: pe.name, property: e.key, kind: 'enum', ok: false, expected: p.enum.map(show).join(', '), actual: show(e.value), ...loc });
      continue;
    }
    out.push({ site, event: pe.name, property: e.key, kind: 'ok', ok: true, expected: p.types.join(' | ') || 'any', actual: e.type || 'unknown', ...loc });
  }
  return out;
}

/**
 * @param {Plan} plan
 * @param {ScanResult} scan
 * @returns {Model}
 */
export function buildModel(plan, scan) {
  /** @type {Map<string, PlanEvent>} */
  const planByName = new Map();
  for (const e of plan.events) if (!planByName.has(e.name)) planByName.set(e.name, e);
  /** @type {Map<string, CodeEvent>} */
  const codeEvents = new Map();
  const dynamic = [];
  for (const s of scan.sites) {
    if (s.event == null) {
      dynamic.push(s);
      continue;
    }
    let ce = codeEvents.get(s.event);
    if (!ce) {
      ce = { name: s.event, sites: [], files: [], sdks: [] };
      codeEvents.set(s.event, ce);
    }
    ce.sites.push(s);
    if (!ce.files.includes(s.file)) ce.files.push(s.file);
    if (!ce.sdks.includes(s.sdk)) ce.sdks.push(s.sdk);
  }
  const exact = new Set([...codeEvents.keys()].filter((n) => planByName.has(n)));
  const unplannedAll = [...codeEvents.keys()].filter((n) => !planByName.has(n));
  const missingAll = plan.events.filter((e) => !exact.has(e.name) && e.status !== 'deprecated');

  // Pair unplanned code names with missing plan names first (one to one), best match first.
  const rank = { format: 0, reorder: 1, typo: 2 };
  /** @type {Link[]} */
  const candidates = [];
  for (const code of unplannedAll) {
    for (const pe of missingAll) {
      const nm = nearMiss(code, pe.name);
      if (nm) candidates.push({ plan: pe.name, code, kind: nm.kind, distance: nm.distance, planMatched: false });
    }
  }
  candidates.sort((a, b) => rank[a.kind] - rank[b.kind] || a.distance - b.distance || a.code.localeCompare(b.code));
  /** @type {Link[]} */
  const links = [];
  const usedPlan = new Set();
  const usedCode = new Set();
  for (const c of candidates) {
    if (usedPlan.has(c.plan) || usedCode.has(c.code)) continue;
    links.push(c);
    usedPlan.add(c.plan);
    usedCode.add(c.code);
  }
  // Then variants of events that already fire correctly ("Signup Completed" next to "signup_completed").
  for (const code of unplannedAll) {
    if (usedCode.has(code)) continue;
    let best = /** @type {Link | null} */ (null);
    for (const name of exact) {
      const nm = nearMiss(code, name);
      if (nm && (!best || rank[nm.kind] < rank[best.kind] || (rank[nm.kind] === rank[best.kind] && nm.distance < best.distance))) best = { plan: name, code, kind: nm.kind, distance: nm.distance, planMatched: true };
    }
    if (best) {
      links.push(best);
      usedCode.add(code);
    }
  }
  const linkByCode = new Map(links.map((l) => [l.code, l]));
  const unplanned = unplannedAll.filter((n) => !linkByCode.has(n));
  const missing = missingAll.filter((e) => !usedPlan.has(e.name));

  /** @type {PropertyCheck[]} */
  const checks = [];
  for (const [name, ce] of codeEvents) {
    const pe = planByName.get(name) || (linkByCode.has(name) ? planByName.get(/** @type {Link} */ (linkByCode.get(name)).plan) : undefined);
    if (!pe) continue;
    for (const s of ce.sites) checks.push(...checkProperties(s, pe, plan.settings));
  }
  return { plan, scan, planByName, codeEvents, exact, links, linkByCode, unplanned, missing, dynamic, checks };
}
