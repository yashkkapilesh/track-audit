// Small tokenizers for JavaScript/TypeScript and Python. They do not build an AST;
// they only need to get strings, comments, template literals and brackets right so
// the call extractor never mistakes text inside a string or comment for code.

/**
 * @typedef {'id'|'str'|'tpl'|'num'|'p'|'re'} TokType
 * @typedef {{ t: TokType, v: string, line: number, col: number, ind?: number }} Token
 *   For 'tpl' tokens v is the raw source; for 'str' it is the cooked value.
 *   ind is the indentation of the token's line (Python only).
 */

const ID_START = /[A-Za-z_$\u0080-￿]/;
const ID_PART = /[\w$\u0080-￿]/;
const REGEX_AFTER_KW = new Set(['return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void', 'throw', 'else', 'do', 'yield', 'await', 'instanceof']);

/** @param {string} s */
function unescapeJs(s) {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r?\n|.)/g, (_, e) => {
    if (e[0] === 'u') return String.fromCodePoint(parseInt(e.replace(/[u{}]/g, ''), 16));
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e === '\n' || e === '\r\n') return '';
    return { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0' }[e] ?? e;
  });
}

/**
 * Tokenize JavaScript / TypeScript / JSX source.
 * @param {string} src
 * @returns {Token[]}
 */
export function tokenizeJs(src) {
  /** @type {Token[]} */
  const out = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  const n = src.length;
  if (src.startsWith('#!')) while (i < n && src[i] !== '\n') i++;
  /** @param {TokType} t @param {string} v @param {number} at @param {number} ln @param {number} ls */
  const push = (t, v, at, ln, ls) => out.push({ t, v, line: ln, col: at - ls + 1 });
  while (i < n) {
    const c = src[i];
    if (c === '\n') {
      line++;
      i++;
      lineStart = i;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v' || c === '﻿') {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      for (let k = i; k < stop; k++) if (src[k] === '\n') {
        line++;
        lineStart = k + 1;
      }
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      // Strings cannot span lines: an unterminated quote (e.g. an apostrophe in JSX
      // text) is skipped as punctuation so it cannot swallow the rest of the file.
      let k = i + 1;
      let ok = false;
      while (k < n) {
        const d = src[k];
        if (d === '\\') {
          k += src[k + 1] === '\r' && src[k + 2] === '\n' ? 3 : 2;
          continue;
        }
        if (d === '\n') break;
        if (d === c) {
          ok = true;
          break;
        }
        k++;
      }
      if (ok) {
        push('str', unescapeJs(src.slice(i + 1, k)), i, line, lineStart);
        i = k + 1;
      } else {
        push('p', c, i, line, lineStart);
        i++;
      }
      continue;
    }
    if (c === '`') {
      const startLine = line;
      const startLs = lineStart;
      const r = scanTemplate(src, i);
      for (let k = i; k < r.end; k++) if (src[k] === '\n') {
        line++;
        lineStart = k + 1;
      }
      if (r.dynamic) push('tpl', src.slice(i, r.end), i, startLine, startLs);
      else push('str', unescapeJs(src.slice(i + 1, r.end - 1)), i, startLine, startLs);
      i = r.end;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let k = i + 1;
      while (k < n && /[\w.]/.test(src[k])) k++;
      push('num', src.slice(i, k), i, line, lineStart);
      i = k;
      continue;
    }
    if (ID_START.test(c) || (c === '#' && ID_START.test(src[i + 1] || ''))) {
      let k = i + 1;
      while (k < n && ID_PART.test(src[k])) k++;
      push('id', src.slice(i, k), i, line, lineStart);
      i = k;
      continue;
    }
    if (c === '/') {
      const prev = out[out.length - 1];
      const divide = prev && ((prev.t === 'id' && !REGEX_AFTER_KW.has(prev.v)) || prev.t === 'num' || prev.t === 'str' || prev.t === 'tpl' || (prev.t === 'p' && (prev.v === ')' || prev.v === ']')));
      if (!divide) {
        let k = i + 1;
        let cls = false;
        let ok = false;
        while (k < n && src[k] !== '\n') {
          const d = src[k];
          if (d === '\\') k++;
          else if (d === '[') cls = true;
          else if (d === ']') cls = false;
          else if (d === '/' && !cls) {
            ok = true;
            break;
          }
          k++;
        }
        if (ok) {
          k++;
          while (k < n && /[a-z]/i.test(src[k])) k++;
          push('re', src.slice(i, k), i, line, lineStart);
          i = k;
          continue;
        }
      }
    }
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (three === '...') {
      push('p', three, i, line, lineStart);
      i += 3;
    } else if ((two === '?.' && !/[0-9]/.test(src[i + 2] || '')) || two === '=>') {
      push('p', two, i, line, lineStart);
      i += 2;
    } else {
      push('p', c, i, line, lineStart);
      i++;
    }
  }
  return out;
}

/**
 * Find the end of a template literal starting at i (a backtick), skipping nested
 * ${ ... } expressions with their own strings and templates.
 * @param {string} src
 * @param {number} i
 * @returns {{ end: number, dynamic: boolean }}
 */
function scanTemplate(src, i) {
  let k = i + 1;
  let dynamic = false;
  while (k < src.length) {
    const c = src[k];
    if (c === '\\') {
      k += 2;
      continue;
    }
    if (c === '`') return { end: k + 1, dynamic };
    if (c === '$' && src[k + 1] === '{') {
      dynamic = true;
      k += 2;
      let depth = 1;
      while (k < src.length && depth > 0) {
        const d = src[k];
        if (d === '{') depth++;
        else if (d === '}') depth--;
        else if (d === '`') {
          k = scanTemplate(src, k).end;
          continue;
        } else if (d === '"' || d === "'") {
          k++;
          while (k < src.length && src[k] !== d && src[k] !== '\n') k += src[k] === '\\' ? 2 : 1;
        }
        k++;
      }
      continue;
    }
    k++;
  }
  return { end: src.length, dynamic };
}

/**
 * Tokenize Python source. Each token carries the indentation of its physical line.
 * @param {string} src
 * @returns {Token[]}
 */
export function tokenizePy(src) {
  /** @type {Token[]} */
  const out = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  let ind = 0;
  let depth = 0;
  const n = src.length;
  const measure = () => {
    let k = lineStart;
    while (k < n && (src[k] === ' ' || src[k] === '\t')) k++;
    ind = depth > 0 ? ind : k - lineStart;
  };
  measure();
  /** @param {TokType} t @param {string} v @param {number} at @param {number} ln @param {number} ls */
  const push = (t, v, at, ln, ls) => out.push({ t, v, line: ln, col: at - ls + 1, ind });
  while (i < n) {
    const c = src[i];
    if (c === '\n') {
      line++;
      i++;
      lineStart = i;
      measure();
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\\' || c === '\f') {
      i++;
      continue;
    }
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    const pre = /^([rRbBuUfF]{0,2})(['"])/.exec(src.slice(i, i + 3));
    if (pre && (pre[1] === '' || !ID_PART.test(src[i - 1] || ''))) {
      const prefix = pre[1].toLowerCase();
      const q = pre[2];
      const startLine = line;
      const startLs = lineStart;
      let k = i + pre[1].length;
      const triple = src.slice(k, k + 3) === q.repeat(3);
      const open = triple ? 3 : 1;
      k += open;
      const bodyStart = k;
      let ok = false;
      while (k < n) {
        if (src[k] === '\\' && !prefix.includes('r')) {
          k += 2;
          continue;
        }
        if (src[k] === '\\') {
          k += 2;
          continue;
        }
        if (!triple && src[k] === '\n') break;
        if (src.slice(k, k + open) === q.repeat(open)) {
          ok = true;
          break;
        }
        if (src[k] === '\n') {
          line++;
          lineStart = k + 1;
        }
        k++;
      }
      if (!ok) {
        push('p', c, i, startLine, startLs);
        i++;
        continue;
      }
      const body = src.slice(bodyStart, k);
      const isF = prefix.includes('f');
      if (isF && /\{(?!\{)/.test(body.replace(/\{\{/g, ''))) push('tpl', src.slice(i, k + open), i, startLine, startLs);
      else push('str', prefix.includes('r') ? body : unescapeJs(isF ? body.replace(/\{\{/g, '{').replace(/\}\}/g, '}') : body), i, startLine, startLs);
      i = k + open;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let k = i + 1;
      while (k < n && /[\w.]/.test(src[k])) k++;
      push('num', src.slice(i, k), i, line, lineStart);
      i = k;
      continue;
    }
    if (/[A-Za-z_\u0080-￿]/.test(c)) {
      let k = i + 1;
      while (k < n && /[\w\u0080-￿]/.test(src[k])) k++;
      push('id', src.slice(i, k), i, line, lineStart);
      i = k;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '**' || two === '->' || two === ':=' || two === '==') {
      push('p', two, i, line, lineStart);
      i += 2;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if ((c === ')' || c === ']' || c === '}') && depth > 0) depth--;
    push('p', c, i, line, lineStart);
    i++;
  }
  return out;
}
