// Tracking health: a weighted average of four shares, mapped to a letter grade.
// Pure arithmetic over the model; components with nothing to measure drop out and
// their weight is shared among the rest.

/**
 * @typedef {{ key: 'coverage'|'conformance'|'properties'|'naming', label: string, weight: number, num: number, den: number, value: number | null, detail: string }} Component
 * @typedef {{ score: number | null, grade: string, components: Component[] }} Score
 */

export const WEIGHTS = { coverage: 40, conformance: 25, properties: 20, naming: 15 };

export const GRADE_BANDS = /** @type {[number, string][]} */ ([
  [97, 'A+'], [93, 'A'], [90, 'A-'], [87, 'B+'], [83, 'B'], [80, 'B-'], [77, 'C+'], [73, 'C'], [70, 'C-'], [67, 'D+'], [63, 'D'], [60, 'D-'], [0, 'F'],
]);

/** @param {number | null} score */
export function gradeOf(score) {
  if (score == null) return 'n/a';
  for (const [min, g] of GRADE_BANDS) if (score >= min) return g;
  return 'F';
}

/** Letter grades and scores compared for --fail-under. @param {string} v */
export function thresholdScore(v) {
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const band = GRADE_BANDS.find(([, g]) => g.toLowerCase() === s.toLowerCase());
  if (!band) throw new Error(`--fail-under expects a score 0-100 or a grade like B-, got "${v}"`);
  return band[0];
}

/**
 * @param {import('./model.js').Model} model
 * @param {Map<string, string>} sev rule id -> severity
 * @param {import('./naming.js').Convention} convention
 * @param {(name: string) => boolean} follows
 * @returns {Score}
 */
export function computeScore(model, sev, convention, follows) {
  const active = model.plan.events.filter((e) => e.status === 'active');
  const implemented = active.filter((e) => model.exact.has(e.name)).length;
  const sites = model.scan.sites;
  const good = sites.filter((s) => s.event != null && model.exact.has(s.event) && model.planByName.get(s.event)?.status !== 'deprecated').length;
  const on = (/** @type {string} */ id) => sev.get(id) !== 'off';
  const kindRule = { 'required-ok': ['TA006'], 'missing-required': ['TA006'], ok: ['TA007', 'TA008'], unplanned: ['TA007'], type: ['TA008'], enum: ['TA008'] };
  const checks = model.checks.filter((c) => kindRule[c.kind].some(on));
  const passed = checks.filter((c) => c.ok).length;
  const names = new Set([...model.plan.events.map((e) => e.name), ...model.codeEvents.keys()]);
  const namingOn = on('TA004') && convention !== 'any';
  const conforming = [...names].filter(follows).length;
  /** @type {Component[]} */
  const components = [
    { key: 'coverage', label: 'Coverage', weight: WEIGHTS.coverage, num: implemented, den: active.length, value: null, detail: `${implemented} of ${active.length} planned events fire` },
    { key: 'conformance', label: 'Conformance', weight: WEIGHTS.conformance, num: good, den: sites.length, value: null, detail: `${good} of ${sites.length} call sites use a planned name` },
    { key: 'properties', label: 'Properties', weight: WEIGHTS.properties, num: passed, den: checks.length, value: null, detail: `${passed} of ${checks.length} property checks pass` },
    { key: 'naming', label: 'Naming', weight: WEIGHTS.naming, num: namingOn ? conforming : 0, den: namingOn ? names.size : 0, value: null, detail: `${conforming} of ${names.size} event names follow the convention` },
  ];
  let total = 0;
  let weight = 0;
  for (const c of components) {
    if (!c.den) continue;
    c.value = c.num / c.den;
    total += c.value * c.weight;
    weight += c.weight;
  }
  const score = weight ? Math.round((total / weight) * 100) : null;
  return { score, grade: gradeOf(score), components };
}
