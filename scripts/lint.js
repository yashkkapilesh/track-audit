#!/usr/bin/env node
// Zero-dependency lint: syntax-checks every JS file, bans dangerous APIs in the
// shipped code, and checks that the rule docs list every rule.

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES } from '../src/rules/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', '.git', 'output', 'acme-shop', 'clean', 'fixtures']);
/** @type {string[]} */
const files = [];
/** @param {string} dir */
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(c|m)?js$/.test(name)) files.push(p);
  }
}
walk(root);

const banned = [/\beval\s*\(/, /\bnew\s+Function\s*\(/, /child_process/, /\bexecSync\b/, /innerHTML/];
let failed = 0;
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(`Syntax error in ${relative(root, f)}:\n${/** @type {any} */ (err).stderr}`);
  }
  const rel = relative(root, f);
  if (rel.startsWith('scripts') || rel.startsWith('test')) continue;
  const src = readFileSync(f, 'utf8');
  for (const re of banned) if (re.test(src)) {
    failed++;
    console.error(`Banned API ${re} in ${rel}`);
  }
  if (/\t/.test(src)) {
    failed++;
    console.error(`Tab indentation in ${rel}`);
  }
}
const docs = readFileSync(join(root, 'docs', 'rules.md'), 'utf8');
for (const r of RULES) if (!docs.includes(`${r.meta.id} ${r.meta.name}`)) {
  failed++;
  console.error(`docs/rules.md does not document ${r.meta.id} ${r.meta.name}`);
}
if (failed) {
  console.error(`lint: ${failed} problem(s)`);
  process.exit(1);
}
console.log(`lint: ${files.length} files OK, ${RULES.length} rules documented`);
