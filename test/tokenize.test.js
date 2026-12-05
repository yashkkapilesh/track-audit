import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tokenizeJs, tokenizePy } from '../src/scan/tokenize.js';

const vals = (/** @type {any[]} */ toks) => toks.map((t) => `${t.t}:${t.v}`);

test('JS: strings, comments and regexes do not leak tokens', () => {
  const t = tokenizeJs(`// track('a')\n/* track('b') */\nconst r = /track\\('c'\\)/g; track("d")`);
  assert.deepEqual(vals(t).filter((x) => x.startsWith('str')), ['str:d']);
  assert.ok(vals(t).includes('re:/track\\(\'c\'\\)/g'));
});

test('JS: template literals with and without substitutions', () => {
  const t = tokenizeJs('a(`plain`, `x_${y + `n${z}`}`)');
  assert.deepEqual(t.filter((x) => x.t === 'str' || x.t === 'tpl').map((x) => x.t), ['str', 'tpl']);
  assert.equal(t.filter((x) => x.t === 'p' && x.v === ')').length, 1);
});

test("JS: an apostrophe in JSX text cannot swallow the next line", () => {
  const t = tokenizeJs(`<p>Don't do it</p>\ntrack('kept')`);
  assert.ok(t.some((x) => x.t === 'str' && x.v === 'kept'));
  assert.equal(t.find((x) => x.v === 'kept')?.line, 2);
});

test('JS: division is not a regex, optional chaining is one token', () => {
  const t = tokenizeJs('x = a / b / c; w?.track(1)');
  assert.ok(!t.some((x) => x.t === 're'));
  assert.ok(t.some((x) => x.v === '?.'));
});

test('Python: prefixes, triple quotes, f-strings and comments', () => {
  const t = tokenizePy(`# track('no')\nx = """doc\ntrack('no')"""\ny = f"evt_{kind}"\nz = rb'raw'\nanalytics.track(uid, 'Yes')`);
  assert.deepEqual(t.filter((x) => x.t === 'str').map((x) => x.v), ['doc\ntrack(\'no\')', 'raw', 'Yes']);
  assert.equal(t.filter((x) => x.t === 'tpl').length, 1);
  assert.equal(t.find((x) => x.v === 'Yes')?.line, 6);
});
