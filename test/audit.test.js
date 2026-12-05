import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAudit } from '../src/index.js';
import { gradeOf, thresholdScore } from '../src/score.js';
import { auditFiles } from './helpers.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const ids = (/** @type {any} */ r) => r.findings.map((/** @type {any} */ f) => f.ruleId);

const PLAN = `convention: object_action
events:
  - name: signup_completed
    properties:
      method: { type: string, required: true, enum: [email, google] }
      seats: number
  - name: checkout_started
  - name: report_exported
  - name: flag_evaluated
    status: planned
  - name: page_view
    status: deprecated
`;

test('clean code against its plan scores A+ with no findings', () => {
  const r = auditFiles(PLAN.replace(/  - name: report_exported\n/, ''), { 'a.js': `analytics.track('signup_completed', { method: 'email', seats: 2 })\nanalytics.track('checkout_started')\n` });
  assert.deepEqual(r.findings, []);
  assert.equal(r.score.score, 100);
  assert.equal(r.score.grade, 'A+');
});

test('missing, unplanned, renamed, planned and deprecated events', () => {
  const r = auditFiles(PLAN, {
    'a.js': `analytics.track('signup_completed', { method: 'email' })\nanalytics.track('checkout_startd')\nanalytics.track('newsletter_joined')\nanalytics.track('page_view')\n`,
  });
  const by = (/** @type {string} */ id) => r.findings.filter((f) => f.ruleId === id).map((f) => f.event);
  assert.deepEqual(by('TA001'), ['report_exported']); // planned flag_evaluated is not reported
  assert.deepEqual(by('TA002'), ['newsletter_joined']);
  assert.deepEqual(by('TA003'), ['checkout_startd']);
  assert.deepEqual(by('TA011'), ['page_view']);
  assert.equal(r.summary.missing, 1);
  assert.equal(r.summary.renamed, 1);
  assert.equal(r.findings.find((f) => f.ruleId === 'TA003')?.fix, 'checkout_started');
});

test('a second spelling of an event that already fires is reported as a split', () => {
  const r = auditFiles(PLAN, { 'a.js': `analytics.track('signup_completed', { method: 'email' })\nanalytics.track('Signup Completed', { method: 'email' })\n` });
  const f = r.findings.find((x) => x.ruleId === 'TA003');
  assert.match(f?.message || '', /also fires next to planned signup_completed/);
});

test('property checks: required, unplanned, type and enum', () => {
  const r = auditFiles(PLAN, {
    'a.js': `analytics.track('signup_completed', { seats: '2', referrer: x })\nanalytics.track('signup_completed', { method: 'facebook' })\nanalytics.track('signup_completed', { ...base, seats: 1 })\n`,
  });
  assert.deepEqual(ids(r).filter((x) => /TA00[678]/.test(x)).sort(), ['TA006', 'TA007', 'TA008', 'TA008']);
  // An object with a spread may carry the required property: no TA006 for the third call.
  assert.equal(r.findings.filter((f) => f.ruleId === 'TA006').length, 1);
});

test('global properties count as present', () => {
  const plan = `global_properties: [app_version]\nevents:\n  - name: a_done\n    properties:\n      app_version: { type: string, required: true }\n`;
  const r = auditFiles(plan, { 'a.js': `analytics.track('a_done', {})` });
  assert.deepEqual(ids(r), []);
});

test('naming and tense rules follow the plan convention', () => {
  const r = auditFiles(`convention: object_action\nevents:\n  - name: viewPage\n  - name: report_export\n`, { 'a.js': `analytics.track('viewPage')\nanalytics.track('report_export')\nanalytics.track('Big Thing')\n` });
  assert.ok(ids(r).includes('TA004'));
  assert.ok(ids(r).includes('TA005'));
  const naming = r.findings.filter((f) => f.ruleId === 'TA004').map((f) => f.event);
  assert.deepEqual(naming.sort(), ['Big Thing', 'viewPage']);
});

test('dynamic names and duplicate plan events', () => {
  const r = auditFiles(`events:\n  - name: a_done\n  - name: A Done\n`, { 'a.js': 'analytics.track(`a_${x}`)\nanalytics.track("a_done")' });
  assert.ok(ids(r).includes('TA010'));
  assert.ok(ids(r).includes('TA012'));
});

test('rule overrides turn rules off and change severity', () => {
  const r = auditFiles(`rules: { TA002: warning, TA004: off }\nevents:\n  - name: a_done\n`, { 'a.js': `analytics.track('a_done')\nanalytics.track('OtherThing')` });
  const f = r.findings.find((x) => x.ruleId === 'TA002');
  assert.equal(f?.severity, 'warning');
  assert.ok(!ids(r).includes('TA004'));
  assert.equal(r.summary.errors, 0);
});

test('score arithmetic and grade bands', () => {
  assert.equal(gradeOf(100), 'A+');
  assert.equal(gradeOf(73), 'C');
  assert.equal(gradeOf(59), 'F');
  assert.equal(gradeOf(null), 'n/a');
  assert.equal(thresholdScore('B-'), 80);
  assert.equal(thresholdScore('75'), 75);
  assert.throws(() => thresholdScore('Z'), /grade/);
  const r = auditFiles(`events:\n  - name: a_done\n  - name: b_done\n`, { 'a.js': `analytics.track('a_done')` });
  // coverage 1/2 (w40), conformance 1/1 (w25), naming 2/2 (w15), no property checks.
  assert.equal(r.score.score, Math.round(((0.5 * 40 + 25 + 15) / 80) * 100));
});

test('the bundled example has the deliberate drift the README describes', () => {
  const r = runAudit({ plan: join(root, 'examples/acme-shop/tracking-plan.yaml'), src: [join(root, 'examples/acme-shop')], cwd: root });
  assert.equal(r.score.grade, 'C');
  assert.equal(r.summary.missing, 3);
  assert.equal(r.summary.unplanned, 2);
  assert.equal(r.summary.renamed, 2);
  assert.equal(r.summary.dynamic, 1);
  assert.deepEqual(r.scan.wrappers.map((w) => w.name).sort(), ['track', 'track_event']);
  const deterministic = runAudit({ plan: join(root, 'examples/acme-shop/tracking-plan.yaml'), src: [join(root, 'examples/acme-shop')], cwd: root });
  assert.deepEqual(deterministic.findings.map((f) => f.message), r.findings.map((f) => f.message));
});
