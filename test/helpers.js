import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { audit } from '../src/audit.js';
import { parsePlan } from '../src/plan.js';
import { scan } from '../src/scan/scan.js';

/**
 * Write files into a fresh temp directory.
 * @param {Record<string, string>} files
 */
export function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'track-audit-'));
  for (const [name, body] of Object.entries(files)) {
    const p = join(dir, name);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
  }
  return dir;
}

/** Scan a set of source files. @param {Record<string, string>} files @param {object} [opts] */
export function scanFiles(files, opts = {}) {
  const dir = fixture(files);
  return scan(['.'], { cwd: dir, root: dir, ...opts });
}

/**
 * Audit a YAML plan against source files.
 * @param {string} planYaml
 * @param {Record<string, string>} files
 */
export function auditFiles(planYaml, files) {
  return audit(parsePlan(planYaml, 'yaml', 'plan.yaml'), scanFiles(files), { cwd: process.cwd() });
}
