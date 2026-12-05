import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { main, parseArgs } from '../src/cli.js';
import { parseYaml } from '../src/yaml.js';
import { fixture } from './helpers.js';

/** @param {string[]} argv @param {object} [io] */
async function run(argv, io = {}) {
  let stdout = '';
  let stderr = '';
  const code = await main(argv, { env: { NO_COLOR: '1' }, isTTY: false, stdout: (s) => (stdout += s), stderr: (s) => (stderr += s), ...io });
  return { code, stdout, stderr };
}

test('--demo runs keyless and exits 0', async () => {
  const r = await run(['--demo']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /Tracking health C {2}73\/100/);
  assert.match(r.stdout, /3 planned events never fire, 4 fire off the plan/);
  assert.match(r.stdout, /Badge: https:\/\/img\.shields\.io/);
});

test('errors fail the gate; --max-errors, --fail-under and --rule adjust it', async () => {
  const dir = fixture({ 'tracking-plan.yaml': 'events:\n  - name: a_done\n  - name: b_done\n', 'src/a.js': "analytics.track('a_done')" });
  assert.equal((await run(['src'], { cwd: dir })).code, 1);
  assert.equal((await run(['src', '--max-errors', '-1'], { cwd: dir })).code, 0);
  assert.equal((await run(['src', '--rule', 'TA001=warning', '--fail-under', 'B'], { cwd: dir })).code, 1);
  assert.equal((await run(['src', '--rule', 'TA001=warning', '--fail-under', '50'], { cwd: dir })).code, 0);
});

test('--out-dir writes every artifact', async () => {
  const dir = fixture({ 'tracking-plan.yaml': 'events:\n  - name: a_done\n', 'a.js': "analytics.track('a_done')" });
  const r = await run(['.', '--out-dir', 'out'], { cwd: dir });
  assert.equal(r.code, 0);
  for (const f of ['report.html', 'card.svg', 'report.json', 'report.md', 'report.sarif', 'badge.json']) assert.ok(existsSync(join(dir, 'out', f)), f);
  assert.equal(JSON.parse(readFileSync(join(dir, 'out', 'badge.json'), 'utf8')).message, 'A+ 100');
});

test('formats on stdout', async () => {
  const j = await run(['--demo', '--format', 'json']);
  assert.equal(JSON.parse(j.stdout).score.grade, 'C');
  assert.match((await run(['--demo', '--format', 'html'])).stdout, /^<!DOCTYPE html>/);
  assert.match((await run(['--demo', '--format', 'sarif'])).stdout, /"version": "2.1.0"/);
});

test('init writes a starter plan that parses and round-trips', async () => {
  const dir = fixture({ 'a.ts': "analytics.track('Order Completed', { revenue: 4, order_id: id })\nposthog.capture('signup_done')" });
  const r = await run(['init', '.'], { cwd: dir });
  assert.equal(r.code, 0);
  const plan = parseYaml(r.stdout);
  assert.deepEqual(plan.events.map((/** @type {any} */ e) => e.name), ['Order Completed', 'signup_done']);
  assert.deepEqual(plan.events[0].properties, { order_id: 'any', revenue: 'number' });
});

test('usage errors exit 2 with a plain message', async () => {
  assert.equal((await run(['--nope'])).code, 2);
  assert.equal((await run(['--format', 'pdf'])).code, 2);
  const dir = fixture({ 'a.js': '' });
  const r = await run(['.'], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /no tracking plan found/);
  assert.throws(() => parseArgs(['--convention', 'shouty']), /Unknown naming convention/);
  assert.throws(() => parseArgs(['--rule', 'TA001']), /ID=SEVERITY/);
});

test('--help and --list-rules', async () => {
  assert.match((await run(['--help'])).stdout, /Usage/);
  const rules = (await run(['--list-rules'])).stdout.trim().split('\n');
  assert.equal(rules.length, 13);
});
