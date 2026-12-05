// Scan a source tree for analytics calls. Two phases: tokenize every file once and
// collect string constants, then extract calls repeatedly, learning tracking
// wrappers (functions that forward their own parameter as the event name) until
// no new wrapper appears.

import { readFileSync, statSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { constants, findCalls, functionScopes } from './extract.js';
import { expandPatterns } from './glob.js';
import { GENERIC_METHODS, SDKS, customPatterns, matchSdk } from './sdks.js';
import { tokenizeJs, tokenizePy } from './tokenize.js';

export const JS_EXT = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.vue', '.svelte'];
export const PY_EXT = ['.py'];
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_FILES = 20000;

export const DEFAULT_IGNORE = [
  '**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', '**/.next/**', '**/.nuxt/**', '**/out/**',
  '**/vendor/**', '**/__pycache__/**', '**/.venv/**', '**/venv/**', '**/site-packages/**', '**/*.min.js', '**/*.d.ts',
];
export const TEST_IGNORE = ['**/*.test.*', '**/*.spec.*', '**/__tests__/**', '**/__mocks__/**', '**/tests/**', '**/test/**', '**/cypress/**', '**/e2e/**'];

/**
 * @typedef {import('./extract.js').Arg} Arg
 * @typedef {{ key: string, type: string | null, value: string | number | boolean | null, line: number, col: number }} SiteProp
 * @typedef {{ event: string | null, dynamic: string | null, sdk: string, callee: string, file: string, line: number, col: number,
 *   props: { known: boolean, open: boolean, entries: SiteProp[] }, injected: string[], via: string | null, constant: string | null, lang: 'js'|'py' }} CallSite
 * @typedef {{ name: string, file: string, line: number, eventIndex: number, propsIndex: number, injects: string[], sdk: string }} Wrapper
 * @typedef {{ root: string, files: string[], sites: CallSite[], wrappers: Wrapper[], skipped: { file: string, reason: string }[], sdks: Record<string, number> }} ScanResult
 */

/** @param {string} p */
const toPosix = (p) => p.split(sep).join('/');

/**
 * Resolve a reference path against the constant table.
 * @param {string} path
 * @param {string} file
 * @param {Map<string, Map<string, string>>} table path -> file -> value
 */
export function resolveRef(path, file, table) {
  const tryPath = (/** @type {string} */ p) => {
    const hits = table.get(p);
    if (!hits) return null;
    if (hits.has(file)) return /** @type {string} */ (hits.get(file));
    const values = new Set(hits.values());
    return values.size === 1 ? [...values][0] : null;
  };
  const direct = tryPath(path);
  if (direct != null) return direct;
  // "ev.SIGNUP" when the module was imported under another name.
  const parts = path.split('.');
  if (parts.length > 1) return tryPath(parts.slice(1).join('.'));
  return null;
}

/**
 * @param {Arg | undefined} a
 * @param {string} file
 * @param {Map<string, Map<string, string>>} table
 * @returns {{ name?: string, constant?: string, dynamic?: string, ref?: string } | null}
 */
function nameFrom(a, file, table) {
  if (!a) return null;
  if (a.kind === 'string') return a.value.trim() ? { name: a.value } : null;
  if (a.kind === 'dynamic') return { dynamic: a.raw };
  if (a.kind === 'ref') {
    const v = resolveRef(a.path, file, table);
    return v != null ? { name: v, constant: a.path } : { ref: a.path };
  }
  return null;
}

/**
 * @param {Arg | undefined} a
 * @returns {CallSite['props']}
 */
function propsFrom(a) {
  if (!a) return { known: true, open: false, entries: [] };
  if (a.kind === 'object') return { known: true, open: a.open, entries: a.entries.map(({ key, type, value, line, col }) => ({ key, type, value, line, col })) };
  if (a.kind === 'call' && (a.name === 'dict') && a.args.every((x) => x.kind === 'kw')) {
    return { known: true, open: false, entries: a.args.map((x) => (x.kind === 'kw' ? { key: x.key, type: x.value.kind === 'string' ? 'string' : x.value.kind === 'expr' ? x.value.type : x.value.kind === 'object' ? 'object' : null, value: x.value.kind === 'string' ? x.value.value : null, line: x.line, col: x.col } : { key: '', type: null, value: null, line: 0, col: 0 })) };
  }
  return { known: false, open: true, entries: [] };
}

/** Is arg a bare reference to one of the enclosing function's parameters? @param {Arg | undefined} a @param {import('./extract.js').FnInfo | null} fn */
function paramIndex(a, fn) {
  if (!a || !fn) return -1;
  const name = a.kind === 'ref' ? a.path : a.kind === 'expr' ? a.first : '';
  if (!name || name.includes('.')) return -1;
  return fn.params.indexOf(name);
}

/**
 * Work out event name, properties or wrapper forwarding from one call.
 * @param {import('./extract.js').RawCall} call
 * @param {'standard'|'gtag'|'kwargs'|'wrapper'} form
 * @param {{ eventIndex: number, propsIndex: number } | null} wrapper
 * @param {string} file
 * @param {Map<string, Map<string, string>>} table
 * @returns {{ kind: 'event', name: string, constant: string | null, props: Arg | undefined } | { kind: 'dynamic', raw: string } | { kind: 'forward', eventIndex: number, propsIndex: number, injects: string[] } | { kind: 'unresolved', ref: string } | { kind: 'skip' }}
 */
export function interpret(call, form, wrapper, file, table) {
  const args = call.args;
  const kw = (/** @type {string[]} */ ...keys) => {
    for (const a of args) if (a.kind === 'kw' && keys.includes(a.key)) return a.value;
    return undefined;
  };
  const positional = args.filter((a) => a.kind !== 'kw');
  /** @param {Arg | undefined} nameArg @param {Arg | undefined} propsArg */
  const decide = (nameArg, propsArg) => {
    const n = nameFrom(nameArg, file, table);
    if (!n) return null;
    if (n.name != null) return /** @type {const} */ ({ kind: 'event', name: n.name, constant: n.constant ?? null, props: propsArg });
    if (n.dynamic != null) return /** @type {const} */ ({ kind: 'dynamic', raw: n.dynamic });
    return null;
  };
  /** @param {Arg | undefined} nameArg @param {Arg | undefined} propsArg */
  const forward = (nameArg, propsArg) => {
    const ei = paramIndex(nameArg, call.fn);
    if (ei < 0) return null;
    const pi = propsArg ? paramIndex(propsArg, call.fn) : -1;
    let injects = /** @type {string[]} */ ([]);
    let pIdx = pi;
    if (propsArg && propsArg.kind === 'object') {
      injects = propsArg.entries.map((e) => e.key);
      // { ...props, app_version } forwards the props parameter and injects the rest.
      pIdx = -1;
      for (const sp of propsArg.spreads) if (call.fn && call.fn.params.includes(sp)) pIdx = call.fn.params.indexOf(sp);
    }
    return /** @type {const} */ ({ kind: 'forward', eventIndex: ei, propsIndex: pIdx, injects });
  };
  if (form === 'wrapper' && wrapper) {
    const nameArg = positional[wrapper.eventIndex];
    const propsArg = wrapper.propsIndex >= 0 ? positional[wrapper.propsIndex] : undefined;
    const fwd = forward(nameArg, propsArg);
    if (fwd) return fwd;
    const d = decide(nameArg, propsArg);
    if (d) return d;
    return nameArg && nameArg.kind === 'ref' ? { kind: 'unresolved', ref: nameArg.path } : { kind: 'skip' };
  }
  if (form === 'gtag') {
    if (positional[0]?.kind !== 'string' || positional[0].value !== 'event') return { kind: 'skip' };
    return decide(positional[1], positional[2]) || forward(positional[1], positional[2]) || { kind: 'skip' };
  }
  if (form === 'kwargs') {
    return decide(kw('event_type', 'event', 'name'), kw('event_properties', 'properties')) || { kind: 'skip' };
  }
  // Keyword-argument style (Python server SDKs).
  const kwName = kw('event', 'event_name', 'event_type');
  if (kwName) {
    const props = kw('properties', 'props', 'event_properties', 'params');
    return decide(kwName, props) || forward(kwName, props) || (kwName.kind === 'ref' ? { kind: 'unresolved', ref: kwName.path } : { kind: 'skip' });
  }
  const [a0, a1, a2] = positional;
  // An inner BaseEvent(...) is reported on its own.
  if (a0 && a0.kind === 'call' && a0.name === 'BaseEvent') return { kind: 'skip' };
  const first = decide(a0, a1);
  if (first) return first;
  if (a0 && a0.kind === 'object') {
    const ev = a0.entries.find((e) => ['event', 'event_type', 'eventName', 'event_name'].includes(e.key));
    if (ev) {
      const props = a0.entries.find((e) => ['properties', 'event_properties', 'props', 'params'].includes(e.key));
      const d = decide(ev.arg, props?.arg);
      if (d) return d;
      const f = forward(ev.arg, props?.arg);
      if (f) return f;
      return ev.arg.kind === 'ref' ? { kind: 'unresolved', ref: ev.arg.path } : { kind: 'skip' };
    }
    return { kind: 'skip' };
  }
  // Server style: (userId, name, props) with a literal or constant name.
  const second = a1 ? decide(a1, a2) : null;
  if (second && second.kind === 'event') return second;
  const f0 = forward(a0, a1);
  if (f0) return f0;
  if (a1) {
    const f1 = forward(a1, a2);
    if (f1) return f1;
    if (second) return second;
  }
  if (a0 && a0.kind === 'ref') return { kind: 'unresolved', ref: a0.path };
  return { kind: 'skip' };
}

/**
 * Scan source paths for analytics calls.
 * @param {string[]} paths files, directories or globs
 * @param {{ cwd?: string, ignore?: string[], includeTests?: boolean, calls?: string[], root?: string }} [opts]
 * @returns {ScanResult}
 */
export function scan(paths, opts = {}) {
  const cwd = opts.cwd || process.cwd();
  const root = opts.root || cwd;
  const ignore = [...DEFAULT_IGNORE, ...(opts.includeTests ? [] : TEST_IGNORE), ...(opts.ignore || [])];
  const { files } = expandPatterns(paths.length ? paths : ['.'], { cwd, extensions: [...JS_EXT, ...PY_EXT], ignore, ignoreBase: root });
  /** @type {ScanResult['skipped']} */
  const skipped = [];
  /** @type {{ file: string, lang: 'js'|'py', toks: import('./tokenize.js').Token[], scopes: (import('./extract.js').FnInfo | null)[] }[]} */
  const parsed = [];
  /** @type {Map<string, Map<string, string>>} */
  const table = new Map();
  for (const abs of files.slice(0, MAX_FILES)) {
    const file = toPosix(relative(root, abs)) || abs;
    let size = 0;
    try {
      size = statSync(abs).size;
    } catch {
      continue;
    }
    if (size > MAX_FILE_BYTES) {
      skipped.push({ file, reason: `larger than ${MAX_FILE_BYTES / 1024 / 1024} MB` });
      continue;
    }
    const src = readFileSync(abs, 'utf8');
    if (src.includes('\u0000')) {
      skipped.push({ file, reason: 'binary' });
      continue;
    }
    const lang = abs.endsWith('.py') ? 'py' : 'js';
    const toks = lang === 'py' ? tokenizePy(src) : tokenizeJs(src);
    parsed.push({ file, lang, toks, scopes: functionScopes(toks, lang) });
    for (const [k, v] of constants(toks, lang)) {
      if (!table.has(k)) table.set(k, new Map());
      /** @type {Map<string, string>} */ (table.get(k)).set(file, v);
    }
  }
  if (files.length > MAX_FILES) skipped.push({ file: '(more files)', reason: `only the first ${MAX_FILES} files were scanned` });

  const custom = customPatterns(opts.calls || []);
  const patterns = [...custom, ...SDKS];
  /** @type {Map<string, Wrapper>} */
  const wrappers = new Map();
  /** @type {CallSite[]} */
  let sites = [];
  for (let round = 0; round < 5; round++) {
    const names = new Set([...patterns.flatMap((p) => p.methods), ...GENERIC_METHODS, ...wrappers.keys()]);
    sites = [];
    let learned = false;
    for (const f of parsed) {
      for (const call of findCalls(f.toks, f.lang, names, f.scopes)) {
        const sdk = matchSdk(patterns, call.name, call.receiver, f.lang);
        const wrapper = !sdk && wrappers.has(call.name) && !(call.fn && call.fn.name === call.name) ? /** @type {Wrapper} */ (wrappers.get(call.name)) : null;
        const generic = !sdk && !wrapper && GENERIC_METHODS.includes(call.name);
        if (!sdk && !wrapper && !generic) continue;
        const form = sdk ? sdk.form || 'standard' : wrapper ? 'wrapper' : 'standard';
        const r = interpret(call, form, wrapper, f.file, table);
        const callee = call.receiver ? `${call.receiver}.${call.name}` : call.name;
        const sdkId = sdk ? sdk.id : wrapper ? wrapper.sdk : 'generic';
        if (r.kind === 'forward') {
          if (call.fn && call.fn.name && !wrappers.has(call.fn.name) && !(sdk && sdk.methods.includes(call.fn.name) && !call.fn.method && false)) {
            wrappers.set(call.fn.name, { name: call.fn.name, file: f.file, line: call.line, eventIndex: r.eventIndex, propsIndex: r.propsIndex, injects: [...r.injects, ...(wrapper ? wrapper.injects : [])], sdk: sdkId });
            learned = true;
          }
          continue;
        }
        const base = { sdk: sdkId, callee, file: f.file, line: call.line, col: call.col, injected: wrapper ? wrapper.injects : [], via: wrapper ? wrapper.name : null, lang: f.lang };
        if (r.kind === 'event') {
          sites.push({ ...base, event: r.name, dynamic: null, constant: r.constant, props: propsFrom(r.props) });
        } else if (r.kind === 'dynamic') {
          sites.push({ ...base, event: null, dynamic: r.raw, constant: null, props: { known: false, open: true, entries: [] } });
        } else if (r.kind === 'unresolved' && (sdk || wrapper)) {
          sites.push({ ...base, event: null, dynamic: r.ref, constant: null, props: { known: false, open: true, entries: [] } });
        }
      }
    }
    if (!learned) break;
  }
  sites.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.col - b.col));
  /** @type {Record<string, number>} */
  const sdks = {};
  for (const s of sites) sdks[s.sdk] = (sdks[s.sdk] || 0) + 1;
  return { root: toPosix(root), files: parsed.map((p) => p.file), sites, wrappers: [...wrappers.values()], skipped, sdks };
}
