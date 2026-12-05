#!/usr/bin/env node
// Write docs/rules.md from rule metadata (run after changing a rule).

import { writeFileSync } from 'node:fs';
import { RULES } from '../src/rules/index.js';

let s = '# Rules\n\nEvery rule is deterministic. Override a severity in the plan (`rules: { TA007: off }`) or on the command line (`--rule TA007=off`).\n\n| Rule | Default | Category | What it checks |\n|---|---|---|---|\n';
for (const r of RULES) s += `| [${r.meta.id} ${r.meta.name}](#${r.meta.id.toLowerCase()}-${r.meta.name}) | ${r.meta.severity} | ${r.meta.category} | ${r.meta.description} |\n`;
for (const r of RULES) s += `\n## ${r.meta.id} ${r.meta.name}\n\n${r.meta.description}\n\n**Why it matters.** ${r.meta.docs.rationale}\n\n**Fix.** ${r.meta.docs.fix}\n\nDefault severity: ${r.meta.severity}.\n`;
writeFileSync(new URL('../docs/rules.md', import.meta.url), s);
console.log(`docs/rules.md: ${RULES.length} rules`);
