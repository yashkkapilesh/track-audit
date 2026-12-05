// Command-line interface. Exit codes: 0 pass, 1 gate failed, 2 usage or input error.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from './audit.js';
import { findPlan, runAudit } from './index.js';
import { starterPlan } from './init.js';
import { detectProvider, reviewerNotes } from './llm.js';
import { resolveConvention } from './naming.js';
import { badgeData, renderBadge, staticBadgeUrl } from './render/badge.js';
import { renderHtml } from './render/html.js';
import { renderGithub, renderJson } from './render/json.js';
import { renderMarkdown } from './render/markdown.js';
import { renderSarif } from './render/sarif.js';
import { renderSvg } from './render/svg.js';
import { renderTerminal } from './render/terminal.js';
import { RULES } from './rules/index.js';
import { scan } from './scan/scan.js';
import { thresholdScore } from './score.js';

export const DEMO_DIR = fileURLToPath(new URL('../examples/acme-shop/', import.meta.url));

export const HELP = `track-audit ${VERSION}: compare your tracking plan with the analytics calls in your code.

Usage
  track-audit [src...] [--plan tracking-plan.yaml] [options]
  track-audit init [src...] [--convention snake_case] > tracking-plan.yaml
  track-audit --demo

Scans JS/TS (and Python) for track(), capture(), analytics.track, posthog.capture,
amplitude.track, mixpanel.track, gtag('event') and your own wrappers, then reports
missing, unplanned and renamed events, property faults and naming problems, with a
tracking health grade. Deterministic: no network unless you pass --llm.

Input
  -p, --plan FILE            tracking plan (.yaml, .yml, .json or .csv). Default: a
                             tracking-plan.* found in the source directory or cwd
  --convention NAME          snake_case, object_action, "Object Action", camelCase,
                             PascalCase, kebab-case, colon, any (default: plan, else detected)
  --property-convention NAME default snake_case
  --calls NAMES              extra tracking functions, comma separated (trackEvent,tracker.send)
  --ignore GLOB              skip paths (repeatable)
  --include-tests            also scan test files (skipped by default)
  --rule ID=SEVERITY         override a rule: TA007=off, TA004=error (repeatable)

Output
  -f, --format FMT           text (default), json, md, html, svg, sarif, badge, github
  -o, --output FILE          write the --format output to a file instead of stdout
  --out-dir DIR              write report.html, card.svg, report.json, report.md,
                             report.sarif and badge.json into DIR
  --html FILE  --svg FILE  --json FILE  --md FILE  --sarif FILE  --badge FILE
  --no-color                 plain text (NO_COLOR is respected too)

Gate (exit 1 when any is exceeded)
  --max-errors N             default 0 (-1 = unlimited)
  --max-warnings N           default -1 (unlimited)
  --fail-under GRADE|SCORE   e.g. B- or 80

Other
  --demo                     audit the bundled example app (always exits 0)
  --llm                      add reviewer notes from ANTHROPIC_API_KEY, OPENAI_API_KEY or
                             OLLAMA_HOST. Sends only the grade and finding messages.
  --llm-provider NAME        anthropic, openai or ollama
  --list-rules               print the rules
  -h, --help  -v, --version
`;

/**
 * @typedef {{ src: string[], plan?: string, format: string, output?: string, outDir?: string, files: Record<string, string>, convention?: string, propertyConvention?: string,
 *   calls: string[], ignore: string[], includeTests: boolean, rules: Record<string, string>, maxErrors: number, maxWarnings: number, failUnder?: string, color: boolean,
 *   demo: boolean, llm: boolean, llmProvider?: string, listRules: boolean, help: boolean, version: boolean, init: boolean }} Options
 */

/**
 * @param {string[]} argv
 * @param {Record<string, string | undefined>} env
 * @returns {Options}
 */
export function parseArgs(argv, env = {}) {
  /** @type {Options} */
  const o = { src: [], format: 'text', files: {}, calls: [], ignore: [], includeTests: false, rules: {}, maxErrors: 0, maxWarnings: -1, color: !env.NO_COLOR, demo: false, llm: false, listRules: false, help: false, version: false, init: false };
  const args = [...argv];
  if (args[0] === 'init') {
    o.init = true;
    args.shift();
  }
  const value = (/** @type {string} */ flag) => {
    const v = args.shift();
    if (v == null || (v.startsWith('-') && v !== '-' && !/^-\d+$/.test(v))) throw new Error(`${flag} needs a value`);
    return v;
  };
  const int = (/** @type {string} */ flag) => {
    const v = value(flag);
    if (!/^-?\d+$/.test(v)) throw new Error(`${flag} expects a whole number, got "${v}"`);
    return Number(v);
  };
  while (args.length) {
    let a = /** @type {string} */ (args.shift());
    if (a.startsWith('--') && a.includes('=')) {
      const i = a.indexOf('=');
      args.unshift(a.slice(i + 1));
      a = a.slice(0, i);
    }
    switch (a) {
      case '-p': case '--plan': o.plan = value(a); break;
      case '-f': case '--format': o.format = value(a); break;
      case '-o': case '--output': o.output = value(a); break;
      case '--out-dir': o.outDir = value(a); break;
      case '--html': case '--svg': case '--json': case '--md': case '--sarif': case '--badge': o.files[a.slice(2)] = value(a); break;
      case '--convention': o.convention = value(a); break;
      case '--property-convention': o.propertyConvention = value(a); break;
      case '--calls': o.calls.push(...value(a).split(',').map((s) => s.trim()).filter(Boolean)); break;
      case '--ignore': o.ignore.push(value(a)); break;
      case '--include-tests': o.includeTests = true; break;
      case '--rule': {
        const v = value(a);
        const m = /^([\w-]+)=(\w+)$/.exec(v);
        if (!m) throw new Error(`--rule expects ID=SEVERITY, got "${v}"`);
        o.rules[m[1]] = m[2];
        break;
      }
      case '--max-errors': o.maxErrors = int(a); break;
      case '--max-warnings': o.maxWarnings = int(a); break;
      case '--fail-under': o.failUnder = value(a); thresholdScore(o.failUnder); break;
      case '--no-color': o.color = false; break;
      case '--color': o.color = true; break;
      case '--demo': o.demo = true; break;
      case '--llm': o.llm = true; break;
      case '--llm-provider': o.llmProvider = value(a); o.llm = true; break;
      case '--list-rules': o.listRules = true; break;
      case '-h': case '--help': o.help = true; break;
      case '-v': case '--version': o.version = true; break;
      case '--': o.src.push(...args.splice(0)); break;
      default:
        if (a.startsWith('-') && a !== '-') throw new Error(`Unknown option ${a}. Run track-audit --help.`);
        o.src.push(a);
    }
  }
  const formats = ['text', 'json', 'md', 'markdown', 'html', 'svg', 'sarif', 'badge', 'github'];
  if (!formats.includes(o.format)) throw new Error(`Unknown --format ${o.format}. Use one of: ${formats.join(', ')}`);
  if (o.convention) resolveConvention(o.convention);
  if (o.propertyConvention) resolveConvention(o.propertyConvention);
  return o;
}

/**
 * Run the CLI. Returns the exit code; output goes through the provided writers.
 * @param {string[]} argv
 * @param {{ cwd?: string, env?: Record<string, string | undefined>, stdout?: (s: string) => void, stderr?: (s: string) => void, isTTY?: boolean, fetchImpl?: typeof fetch }} [io]
 */
export async function main(argv, io = {}) {
  const cwd = io.cwd || process.cwd();
  const env = io.env || process.env;
  const out = io.stdout || ((s) => process.stdout.write(s));
  const err = io.stderr || ((s) => process.stderr.write(s));
  /** @type {Options} */
  let o;
  try {
    o = parseArgs(argv, env);
  } catch (e) {
    err(`track-audit: ${/** @type {Error} */ (e).message}\n`);
    return 2;
  }
  if (o.help) {
    out(HELP);
    return 0;
  }
  if (o.version) {
    out(`${VERSION}\n`);
    return 0;
  }
  if (o.listRules) {
    for (const r of RULES) out(`${r.meta.id}  ${r.meta.name.padEnd(27)} ${r.meta.severity.padEnd(8)} ${r.meta.description}\n`);
    return 0;
  }
  const color = o.color && (io.isTTY ?? !!process.stdout.isTTY) && !o.output;
  try {
    if (o.init) {
      const result = scan(o.src.length ? o.src : ['.'], { cwd, root: resolve(cwd, o.src.length === 1 ? o.src[0] : '.'), includeTests: o.includeTests, calls: o.calls, ignore: o.ignore });
      const text = starterPlan(result, { convention: o.convention ? /** @type {any} */ (resolveConvention(o.convention)) : undefined });
      if (o.output) writeFileSync(resolve(cwd, o.output), text);
      else out(text);
      err(`track-audit: found ${result.sites.filter((s) => s.event).length} call sites in ${result.files.length} files\n`);
      return 0;
    }
    let src = o.src;
    let plan = o.plan;
    if (o.demo) {
      src = [DEMO_DIR];
      plan = plan || join(DEMO_DIR, 'tracking-plan.yaml');
    }
    if (!plan) {
      const dirs = [...src.map((s) => resolve(cwd, s)), cwd];
      plan = findPlan(dirs) || undefined;
      if (!plan) {
        err('track-audit: no tracking plan found. Pass --plan FILE, or run "track-audit init > tracking-plan.yaml" to start one.\n');
        return 2;
      }
    }
    const r = runAudit({ plan, src, cwd: o.demo ? DEMO_DIR : cwd, convention: o.convention, propertyConvention: o.propertyConvention, calls: o.calls, ignore: o.ignore, includeTests: o.includeTests, rules: o.rules });
    /** @type {{ provider: string, text: string } | null} */
    let llm = null;
    if (o.llm) {
      try {
        const provider = detectProvider(env, o.llmProvider);
        err(`track-audit: sending the grade and ${r.findings.length} finding messages (no code, no file paths) to ${provider.host}\n`);
        llm = await reviewerNotes(r, { provider, fetchImpl: io.fetchImpl });
      } catch (e) {
        err(`track-audit: reviewer notes skipped: ${/** @type {Error} */ (e).message}\n`);
      }
    }
    /** @type {Record<string, () => string>} */
    const renderers = {
      text: () => renderTerminal(r, { color, llm }),
      json: () => renderJson(r, { llm }),
      md: () => renderMarkdown(r, { llm }),
      markdown: () => renderMarkdown(r, { llm }),
      html: () => renderHtml(r, { llm }),
      svg: () => renderSvg(r),
      sarif: () => renderSarif(r),
      badge: () => renderBadge(r),
      github: () => renderGithub(r),
    };
    const write = (/** @type {string} */ file, /** @type {string} */ text) => {
      const p = resolve(cwd, file);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, text);
    };
    const main = renderers[o.format]();
    if (o.output) write(o.output, main);
    else out(main);
    const files = { ...o.files };
    if (o.outDir) {
      const d = o.outDir;
      Object.assign(files, { html: join(d, 'report.html'), svg: join(d, 'card.svg'), json: join(d, 'report.json'), md: join(d, 'report.md'), sarif: join(d, 'report.sarif'), badge: join(d, 'badge.json'), ...o.files });
    }
    for (const [k, f] of Object.entries(files)) write(f, renderers[k]());
    if (Object.keys(files).length) err(`track-audit: wrote ${Object.values(files).join(', ')}\n`);
    if (o.format === 'text' && !o.output) out(`Badge: ${staticBadgeUrl(badgeData(r))}\n`);
    if (o.demo && !o.failUnder && o.maxWarnings < 0) return 0;
    const s = r.summary;
    const fails = [];
    if (o.maxErrors >= 0 && s.errors > o.maxErrors) fails.push(`${s.errors} errors (max ${o.maxErrors})`);
    if (o.maxWarnings >= 0 && s.warnings > o.maxWarnings) fails.push(`${s.warnings} warnings (max ${o.maxWarnings})`);
    if (o.failUnder && (r.score.score ?? 100) < thresholdScore(o.failUnder)) fails.push(`score ${r.score.score} is under ${o.failUnder}`);
    if (fails.length) {
      err(`track-audit: failed: ${fails.join(', ')}\n`);
      return 1;
    }
    return 0;
  } catch (e) {
    err(`track-audit: ${/** @type {Error} */ (e).message}\n`);
    return 2;
  }
}
