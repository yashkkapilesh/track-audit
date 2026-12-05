import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scanFiles } from './helpers.js';

const events = (/** @type {any} */ r) => r.sites.map((/** @type {any} */ s) => s.event ?? `?${s.dynamic}`);

test('finds the common SDK call shapes in JS/TS', () => {
  const r = scanFiles({
    'a.ts': `analytics.track('A Done', { x: 1 });\nposthog.capture('b_done', { y: 'z' })\namplitude.getInstance().logEvent('c_done')\nmixpanel.track('d_done', {})\nwindow.analytics?.track('e_done')\ngtag('event', 'f_done', { v: true })\ntrack<Props>('g_done', {})\nheap.track('h_done')\n`,
  });
  assert.deepEqual(events(r), ['A Done', 'b_done', 'c_done', 'd_done', 'e_done', 'f_done', 'g_done', 'h_done']);
  assert.deepEqual(r.sites[0].props.entries.map((/** @type {any} */ p) => [p.key, p.type]), [['x', 'number']]);
  assert.equal(r.sites[1].sdk, 'posthog');
});

test('server-side object form and Python keyword form', () => {
  const r = scanFiles({
    'node.js': `analytics.track({ userId: u.id, event: 'Order Completed', properties: { revenue: 10 } })\nclient.capture({ distinctId: id, event: 'x_done' })\n`,
    'app.py': `analytics.track(user.id, 'Signup Completed', {'plan': 'pro', 'seats': 3})\nposthog.capture(distinct_id=u, event='y_done', properties={'ok': True})\nclient.track(BaseEvent(event_type='z_done', user_id='1', event_properties={'n': 1}))\n`,
  });
  assert.deepEqual(events(r).sort(), ['Order Completed', 'Signup Completed', 'x_done', 'y_done', 'z_done']);
  const py = r.sites.find((/** @type {any} */ s) => s.event === 'Signup Completed');
  assert.deepEqual(py.props.entries.map((/** @type {any} */ p) => [p.key, p.type]), [['plan', 'string'], ['seats', 'number']]);
  assert.equal(r.sites.find((/** @type {any} */ s) => s.event === 'y_done').props.entries[0].type, 'boolean');
});

test('resolves constants, enums and Python class constants across files', () => {
  const r = scanFiles({
    'events.ts': `export const EVENTS = { SIGNUP: 'signup_completed', NESTED: { DEEP: 'deep_done' } } as const;\nexport enum Ev { Paid = 'invoice_paid' }\nexport const SOLO = 'solo_done';`,
    'use.ts': `import * as ev from './events';\ntrack(EVENTS.SIGNUP)\ntrack(EVENTS.NESTED.DEEP)\nanalytics.track(Ev.Paid)\nanalytics.track(ev.SOLO)\n`,
    'e.py': `class Events:\n    RENEWED = "sub_renewed"\n\nanalytics.track(uid, Events.RENEWED)\n`,
  });
  assert.deepEqual(events(r).sort(), ['deep_done', 'invoice_paid', 'signup_completed', 'solo_done', 'sub_renewed']);
  assert.equal(r.sites.find((/** @type {any} */ s) => s.event === 'signup_completed').constant, 'EVENTS.SIGNUP');
});

test('learns tracking wrappers, including injected properties, in JS and Python', () => {
  const r = scanFiles({
    'lib.ts': `export function logEvent2(name: string, props = {}) {\n  window.analytics.track(name, { ...props, app_version: V });\n}\nexport const send = (evt, p) => mixpanel.track(evt, p);\n`,
    'page.tsx': `logEvent2('page_opened', { section: 'home' });\nsend('button_clicked', { id: 'buy' })\n`,
    'h.py': `def emit(user, name, props=None):\n    analytics.track(user.id, name, props or {})\n\nemit(u, 'job_finished', {'ms': 3})\n`,
  });
  assert.deepEqual(events(r).sort(), ['button_clicked', 'job_finished', 'page_opened']);
  const page = r.sites.find((/** @type {any} */ s) => s.event === 'page_opened');
  assert.equal(page.via, 'logEvent2');
  assert.deepEqual(page.injected, ['app_version']);
  assert.deepEqual(page.props.entries.map((/** @type {any} */ p) => p.key), ['section']);
  assert.deepEqual(r.wrappers.map((/** @type {any} */ w) => w.name).sort(), ['emit', 'logEvent2', 'send']);
});

test('reports runtime-built names from known SDKs, ignores unrelated .track() calls', () => {
  const r = scanFiles({
    'a.js': 'amplitude.track(`search_${mode}`)\nposthog.capture("a_" + b)\nanalytics.track(someVariable)\nstream.track(3)\nthis.audio.track(trackId)\nfunction track(x) { return x }\nclass T { track(name) { this.q.push(name) } }\n',
  });
  assert.deepEqual(events(r), ['?`search_${mode}`', '?"a_" + b', '?someVariable']);
});

test('skips comments, strings, tests and node_modules by default', () => {
  const r = scanFiles({
    'src/a.js': `// analytics.track('commented_out')\nconst s = "analytics.track('in_string')";\nanalytics.track('real_one')`,
    'src/a.test.js': `analytics.track('from_test')`,
    'node_modules/x/index.js': `analytics.track('from_dep')`,
  });
  assert.deepEqual(events(r), ['real_one']);
});

test('custom call patterns', () => {
  const r = scanFiles({ 'a.js': `tracker.send('custom_sent', { a: 1 })\nother.send('nope')\n` }, { calls: ['tracker.send'] });
  assert.deepEqual(events(r), ['custom_sent']);
});
