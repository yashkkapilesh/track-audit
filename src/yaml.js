// A small, safe YAML subset parser for tracking plans. Supports block maps and
// sequences, flow collections ([a, b], {k: v}), plain / single / double quoted
// scalars, block scalars (| and >) and comments. Anchors, aliases, tags and
// complex keys are rejected: a tracking plan never needs them, and refusing them
// keeps the parser small and predictable. Line numbers are recorded for every key.

const MAX_DEPTH = 64;

/** Line numbers per parsed object: { '': lineOfObject, key: lineOfKey } or per index for arrays. */
const LINES = new WeakMap();

/**
 * Line number (1-based) of a key in a parsed map, of an index in a parsed sequence,
 * or of the collection itself when key is omitted. 0 when unknown.
 * @param {object} obj
 * @param {string | number} [key]
 */
export function lineOf(obj, key) {
  const rec = obj && typeof obj === 'object' ? LINES.get(obj) : undefined;
  if (!rec) return 0;
  return rec[key === undefined ? '' : String(key)] || 0;
}

export class YamlError extends Error {
  /** @param {string} message @param {number} line */
  constructor(message, line) {
    super(`YAML line ${line}: ${message}`);
    this.line = line;
  }
}

/**
 * @typedef {{ indent: number, text: string, line: number }} Line
 */

/**
 * Strip a trailing comment that is outside quotes.
 * @param {string} s
 */
function stripComment(s) {
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\' && q === '"') i++;
      else if (c === q) q = '';
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s[{,:-]/.test(s[i - 1])) q = c;
    } else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
  }
  return s.trimEnd();
}

/**
 * Parse YAML text into plain JS values.
 * @param {string} text
 * @returns {any}
 */
export function parseYaml(text) {
  const raw = String(text).replace(/^﻿/, '').split(/\r?\n/);
  /** @type {Line[]} */
  const lines = [];
  raw.forEach((src, i) => {
    if (/^\t/.test(src) && src.trim()) throw new YamlError('tabs are not allowed for indentation', i + 1);
    const t = stripComment(src);
    if (!t.trim() || /^(---|\.\.\.)\s*$/.test(t)) return;
    const indent = t.length - t.trimStart().length;
    lines.push({ indent, text: t.trim(), line: i + 1 });
  });
  const state = { i: 0, lines, raw };
  if (!lines.length) return null;
  const value = parseBlock(state, lines[0].indent, 0);
  if (state.i < lines.length) throw new YamlError('unexpected indentation', lines[state.i].line);
  return value;
}

/**
 * @param {{ i: number, lines: Line[], raw: string[] }} st
 * @param {number} indent
 * @param {number} depth
 */
function parseBlock(st, indent, depth) {
  if (depth > MAX_DEPTH) throw new YamlError('nesting too deep', st.lines[st.i].line);
  const first = st.lines[st.i];
  if (first.text === '-' || first.text.startsWith('- ')) return parseSeq(st, indent, depth);
  if (findColon(first.text) >= 0) return parseMap(st, indent, depth);
  // A lone scalar (possibly a multi-line flow collection).
  st.i++;
  return parseInline(joinFlow(st, first), first.line);
}

/**
 * Index of the key/value colon in a line, or -1.
 * @param {string} s
 */
function findColon(s) {
  let q = '';
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\' && q === '"') i++;
      else if (c === q) q = '';
      continue;
    }
    if ((c === '"' || c === "'") && (i === 0 || depth > 0 || /\s/.test(s[i - 1]))) q = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ':' && depth === 0 && (i === s.length - 1 || s[i + 1] === ' ')) return i;
  }
  return -1;
}

/**
 * Join continuation lines of a flow collection that spans several lines.
 * @param {{ i: number, lines: Line[] }} st
 * @param {Line} line
 * @param {string} [start]
 */
function joinFlow(st, line, start) {
  let s = start ?? line.text;
  if (!/^[[{]/.test(s)) return s;
  const balance = (/** @type {string} */ x) => {
    let d = 0;
    let q = '';
    for (const c of x) {
      if (q) {
        if (c === q) q = '';
      } else if (c === '"' || c === "'") q = c;
      else if (c === '[' || c === '{') d++;
      else if (c === ']' || c === '}') d--;
    }
    return d;
  };
  while (balance(s) > 0 && st.i < st.lines.length) {
    s += ` ${st.lines[st.i].text}`;
    st.i++;
  }
  return s;
}

/**
 * @param {{ i: number, lines: Line[], raw: string[] }} st
 * @param {number} indent
 * @param {number} depth
 */
function parseMap(st, indent, depth) {
  /** @type {Record<string, any>} */
  const obj = {};
  /** @type {Record<string, number>} */
  const rec = { '': st.lines[st.i].line };
  LINES.set(obj, rec);
  while (st.i < st.lines.length) {
    const ln = st.lines[st.i];
    if (ln.indent < indent) break;
    if (ln.indent > indent) throw new YamlError('unexpected indentation', ln.line);
    if (ln.text.startsWith('- ') || ln.text === '-') break;
    if (ln.text.startsWith('? ')) throw new YamlError('complex keys are not supported', ln.line);
    const c = findColon(ln.text);
    if (c < 0) throw new YamlError(`expected "key: value", got "${ln.text.slice(0, 40)}"`, ln.line);
    const key = String(parseScalar(ln.text.slice(0, c).trim(), ln.line));
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new YamlError(`key "${key}" is not allowed`, ln.line);
    if (Object.prototype.hasOwnProperty.call(obj, key)) throw new YamlError(`duplicate key "${key}"`, ln.line);
    const rest = ln.text.slice(c + 1).trim();
    rec[key] = ln.line;
    st.i++;
    obj[key] = valueAfterKey(st, ln, rest, indent, depth);
  }
  return obj;
}

/**
 * Value of "key: rest" (or "- rest"): inline, block scalar, or nested block.
 * @param {{ i: number, lines: Line[], raw: string[] }} st
 * @param {Line} ln
 * @param {string} rest
 * @param {number} indent
 * @param {number} depth
 */
function valueAfterKey(st, ln, rest, indent, depth) {
  if (/^[|>][+-]?$/.test(rest)) return blockScalar(st, ln, rest, indent);
  if (rest) return parseInline(joinFlow(st, ln, rest), ln.line);
  const next = st.lines[st.i];
  if (!next) return null;
  if (next.indent > indent) return parseBlock(st, next.indent, depth + 1);
  // "key:" followed by a sequence at the same indentation.
  if (next.indent === indent && (next.text.startsWith('- ') || next.text === '-')) return parseSeq(st, indent, depth + 1);
  return null;
}

/**
 * @param {{ i: number, lines: Line[], raw: string[] }} st
 * @param {Line} ln
 * @param {string} style
 * @param {number} indent
 */
function blockScalar(st, ln, style, indent) {
  // Read raw source lines (blank lines and "#" are content here).
  const out = [];
  let r = ln.line; // index of next raw line (0-based == line number)
  let blockIndent = -1;
  while (r < st.raw.length) {
    const src = st.raw[r];
    if (!src.trim()) {
      out.push('');
      r++;
      continue;
    }
    const ind = src.length - src.trimStart().length;
    if (ind <= indent) break;
    if (blockIndent < 0) blockIndent = ind;
    if (ind < blockIndent) break;
    out.push(src.slice(blockIndent));
    r++;
  }
  while (st.i < st.lines.length && st.lines[st.i].line <= r) st.i++;
  while (out.length && out[out.length - 1] === '') out.pop();
  const text = style[0] === '|' ? out.join('\n') : out.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ');
  return style.endsWith('-') ? text : `${text}\n`;
}

/**
 * @param {{ i: number, lines: Line[], raw: string[] }} st
 * @param {number} indent
 * @param {number} depth
 */
function parseSeq(st, indent, depth) {
  /** @type {any[]} */
  const arr = [];
  /** @type {Record<string, number>} */
  const rec = { '': st.lines[st.i].line };
  LINES.set(arr, rec);
  while (st.i < st.lines.length) {
    const ln = st.lines[st.i];
    if (ln.indent !== indent || !(ln.text.startsWith('- ') || ln.text === '-')) {
      if (ln.indent > indent) throw new YamlError('unexpected indentation', ln.line);
      break;
    }
    const rest = ln.text === '-' ? '' : ln.text.slice(2).trim();
    rec[arr.length] = ln.line;
    if (!rest) {
      st.i++;
      const next = st.lines[st.i];
      arr.push(next && next.indent > indent ? parseBlock(st, next.indent, depth + 1) : null);
    } else if ((rest.startsWith('- ') || findColon(rest) >= 0) && !/^[[{"']/.test(rest)) {
      // "- key: value" starts a map (or nested sequence) whose indentation is the item content.
      const itemIndent = indent + (ln.text.length - rest.length);
      st.lines[st.i] = { indent: itemIndent, text: rest, line: ln.line };
      arr.push(parseBlock(st, itemIndent, depth + 1));
    } else {
      st.i++;
      arr.push(parseInline(joinFlow(st, ln, rest), ln.line));
    }
  }
  return arr;
}

/**
 * Parse an inline value: flow collection or scalar.
 * @param {string} s
 * @param {number} line
 */
function parseInline(s, line) {
  if (/^[&*!]/.test(s)) throw new YamlError('anchors, aliases and tags are not supported', line);
  if (s.startsWith('[') || s.startsWith('{')) {
    const p = { s, i: 0, line };
    const v = parseFlow(p, 0);
    skipWs(p);
    if (p.i < s.length) throw new YamlError(`unexpected "${s.slice(p.i, p.i + 10)}" after flow collection`, line);
    return v;
  }
  return parseScalar(s, line);
}

/** @param {{ s: string, i: number }} p */
function skipWs(p) {
  while (p.i < p.s.length && /\s/.test(p.s[p.i])) p.i++;
}

/**
 * @param {{ s: string, i: number, line: number }} p
 * @param {number} depth
 * @returns {any}
 */
function parseFlow(p, depth) {
  if (depth > MAX_DEPTH) throw new YamlError('nesting too deep', p.line);
  skipWs(p);
  const c = p.s[p.i];
  if (c === '[') {
    p.i++;
    const arr = [];
    LINES.set(arr, { '': p.line });
    skipWs(p);
    if (p.s[p.i] === ']') {
      p.i++;
      return arr;
    }
    for (;;) {
      arr.push(parseFlow(p, depth + 1));
      skipWs(p);
      if (p.s[p.i] === ',') {
        p.i++;
        skipWs(p);
        if (p.s[p.i] === ']') {
          p.i++;
          return arr;
        }
        continue;
      }
      if (p.s[p.i] === ']') {
        p.i++;
        return arr;
      }
      throw new YamlError('expected "," or "]" in flow sequence', p.line);
    }
  }
  if (c === '{') {
    p.i++;
    /** @type {Record<string, any>} */
    const obj = {};
    /** @type {Record<string, number>} */
    const rec = { '': p.line };
    LINES.set(obj, rec);
    skipWs(p);
    if (p.s[p.i] === '}') {
      p.i++;
      return obj;
    }
    for (;;) {
      skipWs(p);
      const key = String(flowScalar(p, true));
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new YamlError(`key "${key}" is not allowed`, p.line);
      skipWs(p);
      let val = null;
      if (p.s[p.i] === ':') {
        p.i++;
        skipWs(p);
        val = p.s[p.i] === ',' || p.s[p.i] === '}' ? null : parseFlow(p, depth + 1);
      }
      obj[key] = val;
      rec[key] = p.line;
      skipWs(p);
      if (p.s[p.i] === ',') {
        p.i++;
        skipWs(p);
        if (p.s[p.i] === '}') {
          p.i++;
          return obj;
        }
        continue;
      }
      if (p.s[p.i] === '}') {
        p.i++;
        return obj;
      }
      throw new YamlError('expected "," or "}" in flow mapping', p.line);
    }
  }
  return flowScalar(p, false);
}

/**
 * @param {{ s: string, i: number, line: number }} p
 * @param {boolean} isKey
 */
function flowScalar(p, isKey) {
  const c = p.s[p.i];
  if (c === '"' || c === "'") {
    const start = p.i;
    p.i++;
    while (p.i < p.s.length) {
      if (c === '"' && p.s[p.i] === '\\') p.i += 2;
      else if (p.s[p.i] === c) {
        if (c === "'" && p.s[p.i + 1] === "'") p.i += 2;
        else break;
      } else p.i++;
    }
    p.i++;
    return parseScalar(p.s.slice(start, p.i), p.line);
  }
  const start = p.i;
  while (p.i < p.s.length && !/[,\]}]/.test(p.s[p.i]) && !(isKey && p.s[p.i] === ':' && /[\s,}]|$/.test(p.s[p.i + 1] || ''))) {
    if (p.s[p.i] === ':' && /\s/.test(p.s[p.i + 1] || '')) break;
    p.i++;
  }
  return parseScalar(p.s.slice(start, p.i).trim(), p.line);
}

/**
 * Plain or quoted scalar. YAML 1.2 core schema: true/false, null/~, ints and floats.
 * @param {string} s
 * @param {number} line
 */
export function parseScalar(s, line = 0) {
  if (s.startsWith('"')) {
    if (!s.endsWith('"') || s.length < 2) throw new YamlError('unterminated double-quoted string', line);
    return s.slice(1, -1).replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, e) => {
      if (e[0] === 'u') return String.fromCharCode(parseInt(e.slice(1), 16));
      return { n: '\n', t: '\t', r: '\r', '0': '\0', '"': '"', '\\': '\\', '/': '/' }[e] ?? e;
    });
  }
  if (s.startsWith("'")) {
    if (!s.endsWith("'") || s.length < 2) throw new YamlError('unterminated single-quoted string', line);
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (/^[&*!]/.test(s)) throw new YamlError('anchors, aliases and tags are not supported', line);
  if (s === '' || s === '~' || /^null$/i.test(s)) return null;
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  if (/^[-+]?\d+$/.test(s)) return Number(s);
  if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  return s;
}
