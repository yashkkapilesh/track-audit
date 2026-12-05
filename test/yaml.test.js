import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineOf, parseYaml } from '../src/yaml.js';

test('parses nested maps, sequences and scalars', () => {
  const v = parseYaml(`# plan\nversion: 2\nname: "Acme"\nflag: true\nnothing: ~\nevents:\n  - name: a_b\n    tags: [x, 'y z', 3]\n  - b_c\nmeta:\n  ratio: 0.5\n`);
  assert.deepEqual(v, { version: 2, name: 'Acme', flag: true, nothing: null, events: [{ name: 'a_b', tags: ['x', 'y z', 3] }, 'b_c'], meta: { ratio: 0.5 } });
});

test('flow maps, comments after values and quoted strings with #', () => {
  const v = parseYaml(`p: { type: string, required: true, enum: [a, b] }  # comment\nq: "has # hash"\nr: it's fine\n`);
  assert.deepEqual(v, { p: { type: 'string', required: true, enum: ['a', 'b'] }, q: 'has # hash', r: "it's fine" });
});

test('sequence under a key at the same indentation and block scalars', () => {
  const v = parseYaml(`events:\n- name: a\n  description: |\n    line one\n    line two\n- name: b\n  description: >-\n    folded\n    text\n`);
  assert.equal(v.events[0].description, 'line one\nline two\n');
  assert.equal(v.events[1].description, 'folded text');
});

test('records line numbers for keys and sequence items', () => {
  const v = parseYaml(`events:\n  - name: a\n  - name: b\n    properties:\n      x: string\n`);
  assert.equal(lineOf(v.events, 1), 3);
  assert.equal(lineOf(v.events[1].properties, 'x'), 5);
});

test('rejects anchors, aliases, tags, duplicate keys and prototype keys', () => {
  assert.throws(() => parseYaml('a: &x 1\nb: *x\n'), /anchors/);
  assert.throws(() => parseYaml('a: !!python/object foo\n'), /anchors, aliases and tags/);
  assert.throws(() => parseYaml('a: 1\na: 2\n'), /duplicate key/);
  assert.throws(() => parseYaml('__proto__: 1\n'), /not allowed/);
  assert.throws(() => parseYaml('a:\n\tb: 1\n'), /tabs/);
});

test('multi-line flow sequences', () => {
  assert.deepEqual(parseYaml('enum: [\n  a,\n  b\n]\n'), { enum: ['a', 'b'] });
});
