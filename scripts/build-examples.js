#!/usr/bin/env node
// Regenerate every committed example output from the bundled examples.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = 'examples/output';
/** @param {string[]} args @param {string} [file] */
async function run(args, file) {
  let text = '';
  const code = await main(args, { cwd: root, env: { NO_COLOR: '1' }, isTTY: false, stdout: (s) => (text += s), stderr: () => {} });
  if (file) writeFileSync(`${root}/${file}`, text);
  return code;
}

await run(['--demo', '--out-dir', out]);
await run(['--demo', '--no-color'], `${out}/terminal.txt`);
await run(['--demo', '--format', 'github'], `${out}/annotations.txt`);
await run(['init', 'examples/acme-shop'], `${out}/starter-plan.yaml`);
await run(['examples/clean', '--html', `${out}/clean-report.html`, '--svg', `${out}/clean-card.svg`, '--badge', `${out}/clean-badge.json`, '--format', 'text', '--no-color'], `${out}/clean-terminal.txt`);
console.log(`examples written to ${out}/`);
