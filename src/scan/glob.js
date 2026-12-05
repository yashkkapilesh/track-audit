// Minimal, dependency-free glob support: *, **, ?, {a,b}, [abc].

import { lstatSync, readdirSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

const DEFAULT_SKIP_DIRS = new Set(['node_modules', '.git', '.hg', '.svn']);

/** @param {string} p */
const toPosix = (p) => p.split(sep).join('/');

/** @param {string} s */
export function hasGlob(s) {
  return /[*?[{]/.test(s);
}

/**
 * Convert a glob to an anchored RegExp matched against posix relative paths.
 * @param {string} glob
 */
export function globToRegExp(glob) {
  let re = '';
  let i = 0;
  let braces = 0;
  const g = toPosix(glob).replace(/^\.\//, '');
  while (i < g.length) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        const slashAfter = g[i + 2] === '/';
        re += slashAfter ? '(?:.*/)?' : '.*';
        i += slashAfter ? 3 : 2;
        continue;
      }
      re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      braces++;
      re += '(?:';
    } else if (c === '}' && braces > 0) {
      braces--;
      re += ')';
    } else if (c === ',' && braces > 0) re += '|';
    else if (c === '[') {
      const end = g.indexOf(']', i + 1);
      if (end === -1) re += '\\[';
      else {
        re += `[${g.slice(i + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`;
        i = end;
      }
    } else re += c.replace(/[.+^$()|\\]/g, '\\$&');
    i++;
  }
  return new RegExp(`^${re}$`);
}

/**
 * Recursively list files under a directory (does not follow symlinked directories).
 * @param {string} dir
 * @param {(file: string) => boolean} accept
 * @param {string[]} out
 */
function walk(dir, accept, out) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (!DEFAULT_SKIP_DIRS.has(e.name)) walk(full, accept, out);
    } else if (e.isFile() && accept(full)) {
      out.push(full);
    }
  }
}

/**
 * Expand CLI patterns (files, directories, globs) into absolute file paths.
 * @param {string[]} patterns
 * @param {{ cwd: string, extensions: string[], ignore?: string[], ignoreBase?: string }} opts
 * @returns {{ files: string[], unmatched: string[] }}
 */
export function expandPatterns(patterns, opts) {
  const { cwd, extensions } = opts;
  const ignoreBase = opts.ignoreBase || cwd;
  const ignores = (opts.ignore || []).map(globToRegExp);
  /** @param {string} abs */
  const ignored = (abs) => {
    const rel = toPosix(relative(ignoreBase, abs));
    return ignores.some((re) => re.test(rel) || re.test(`${rel}/`));
  };
  /** @param {string} f */
  const supported = (f) => extensions.some((ext) => f.toLowerCase().endsWith(ext));
  const files = new Set();
  /** @type {string[]} */
  const unmatched = [];
  for (const pattern of patterns) {
    const before = files.size;
    if (!hasGlob(pattern)) {
      const abs = resolve(cwd, pattern);
      let st;
      try {
        st = statSync(abs);
      } catch {
        unmatched.push(pattern);
        continue;
      }
      if (st.isDirectory()) {
        /** @type {string[]} */
        const found = [];
        walk(abs, supported, found);
        for (const f of found) if (!ignored(f)) files.add(f);
      } else if (!ignored(abs)) files.add(abs);
    } else {
      const posix = toPosix(pattern);
      const parts = posix.split('/');
      const staticParts = [];
      for (const p of parts) {
        if (hasGlob(p)) break;
        staticParts.push(p);
      }
      const baseRel = staticParts.join('/') || '.';
      const base = isAbsolute(pattern) ? baseRel || '/' : resolve(cwd, baseRel);
      const re = globToRegExp(isAbsolute(pattern) ? posix : posix.replace(/^\.\//, ''));
      try {
        if (!lstatSync(base).isDirectory()) throw new Error('not a dir');
      } catch {
        unmatched.push(pattern);
        continue;
      }
      /** @type {string[]} */
      const found = [];
      walk(base, (f) => re.test(isAbsolute(pattern) ? toPosix(f) : toPosix(relative(cwd, f))), found);
      for (const f of found) if (!ignored(f)) files.add(f);
    }
    if (files.size === before && !unmatched.includes(pattern)) unmatched.push(pattern);
  }
  return { files: [...files].sort(), unmatched };
}
