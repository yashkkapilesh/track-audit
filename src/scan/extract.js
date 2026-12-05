// Token-level extraction: call arguments, object literal keys, string constants and
// the enclosing function of every token (used to detect tracking wrappers).

/**
 * @typedef {import('./tokenize.js').Token} Token
 * @typedef {{ key: string, type: string | null, value: string | number | boolean | null, line: number, col: number, arg: Arg }} ObjEntry
 * @typedef {{ kind: 'string', value: string, line: number, col: number }
 *   | { kind: 'dynamic', raw: string, line: number, col: number }
 *   | { kind: 'ref', path: string, line: number, col: number }
 *   | { kind: 'object', entries: ObjEntry[], open: boolean, spreads: string[], line: number, col: number }
 *   | { kind: 'kw', key: string, value: Arg, line: number, col: number }
 *   | { kind: 'call', name: string, args: Arg[], line: number, col: number }
 *   | { kind: 'expr', type: string | null, value: string | number | boolean | null, first: string, line: number, col: number }} Arg
 * @typedef {{ name: string, params: string[], method: boolean }} FnInfo
 * @typedef {{ name: string, receiver: string, args: Arg[], line: number, col: number, fn: FnInfo | null }} RawCall
 */

const OPEN = new Set(['(', '[', '{']);
const CLOSE = new Set([')', ']', '}']);
const NOT_METHODS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'with', 'return', 'typeof', 'await', 'new', 'super', 'import', 'yield']);

/**
 * Index of the bracket matching tokens[i] (an opener), or -1.
 * @param {Token[]} toks
 * @param {number} i
 */
export function matchClose(toks, i) {
  let d = 0;
  for (let k = i; k < toks.length; k++) {
    const t = toks[k];
    if (t.t !== 'p') continue;
    if (OPEN.has(t.v)) d++;
    else if (CLOSE.has(t.v)) {
      d--;
      if (d === 0) return k;
      if (d < 0) return -1;
    }
  }
  return -1;
}

/**
 * Split tokens [a, b) at top-level commas.
 * @param {Token[]} toks
 * @param {number} a
 * @param {number} b
 * @returns {Array<[number, number]>}
 */
function splitTop(toks, a, b) {
  /** @type {Array<[number, number]>} */
  const out = [];
  let d = 0;
  let start = a;
  for (let k = a; k < b; k++) {
    const t = toks[k];
    if (t.t !== 'p') continue;
    if (OPEN.has(t.v)) d++;
    else if (CLOSE.has(t.v)) d--;
    else if (t.v === ',' && d === 0) {
      out.push([start, k]);
      start = k + 1;
    }
  }
  if (start < b) out.push([start, b]);
  return out.filter(([x, y]) => y > x);
}

const LIT = /** @type {Record<string, [string, boolean | null]>} */ ({
  true: ['boolean', true], false: ['boolean', false], True: ['boolean', true], False: ['boolean', false],
  null: ['null', null], undefined: ['null', null], None: ['null', null],
});

/**
 * Literal type of an argument value, or null when it cannot be known statically.
 * @param {Arg} a
 */
export function literalType(a) {
  if (a.kind === 'string' || a.kind === 'dynamic') return 'string';
  if (a.kind === 'object') return 'object';
  if (a.kind === 'expr') return a.type;
  return null;
}

/**
 * Classify the tokens of one argument.
 * @param {Token[]} toks
 * @param {number} a
 * @param {number} b
 * @param {'js'|'py'} lang
 * @returns {Arg}
 */
export function classify(toks, a, b, lang) {
  const t0 = toks[a];
  const at = { line: t0.line, col: t0.col };
  // Strip TypeScript "as const" / "as Foo" and non-null "!" suffixes.
  if (lang === 'js') {
    while (b - a > 2 && toks[b - 2].t === 'id' && toks[b - 2].v === 'as') b -= 2;
    while (b - a > 1 && toks[b - 1].t === 'p' && toks[b - 1].v === '!') b--;
  }
  const len = b - a;
  if (lang === 'py' && len >= 3 && t0.t === 'id' && toks[a + 1].t === 'p' && toks[a + 1].v === '=') {
    return { kind: 'kw', key: t0.v, value: classify(toks, a + 2, b, lang), ...at };
  }
  if (len === 1 && t0.t === 'str') return { kind: 'string', value: t0.v, ...at };
  if (len === 1 && t0.t === 'tpl') return { kind: 'dynamic', raw: t0.v, ...at };
  if (len === 1 && t0.t === 'num') return { kind: 'expr', type: 'number', value: Number(t0.v.replace(/_/g, '')), first: t0.v, ...at };
  if (len === 2 && t0.t === 'p' && t0.v === '-' && toks[a + 1].t === 'num') return { kind: 'expr', type: 'number', value: -Number(toks[a + 1].v), first: '-', ...at };
  if (len === 1 && t0.t === 'id' && LIT[t0.v]) return { kind: 'expr', type: LIT[t0.v][0], value: LIT[t0.v][1], first: t0.v, ...at };
  // Concatenated strings ("a" + b) are built at runtime.
  let hasStr = false;
  let hasPlus = false;
  for (let k = a; k < b; k++) {
    if (toks[k].t === 'str' || toks[k].t === 'tpl') hasStr = true;
    if (toks[k].t === 'p' && toks[k].v === '+') hasPlus = true;
  }
  if (hasStr && hasPlus) return { kind: 'dynamic', raw: toks.slice(a, b).map((t) => (t.t === 'str' ? JSON.stringify(t.v) : t.v)).join(' '), ...at };
  if (t0.t === 'p' && t0.v === '{' && matchClose(toks, a) === b - 1) return parseObject(toks, a, b - 1, lang);
  if (t0.t === 'p' && t0.v === '[' && matchClose(toks, a) === b - 1) return { kind: 'expr', type: 'array', value: null, first: '[', ...at };
  // Reference path: a.b.c or a["b"].
  if (t0.t === 'id') {
    const parts = [t0.v];
    let k = a + 1;
    while (k < b) {
      const t = toks[k];
      if (t.t === 'p' && (t.v === '.' || t.v === '?.') && toks[k + 1]?.t === 'id') {
        parts.push(toks[k + 1].v);
        k += 2;
      } else if (t.t === 'p' && t.v === '[' && toks[k + 1]?.t === 'str' && toks[k + 2]?.v === ']') {
        parts.push(toks[k + 1].v);
        k += 3;
      } else break;
    }
    if (k === b) return { kind: 'ref', path: parts.join('.'), ...at };
    if (toks[k].t === 'p' && toks[k].v === '(' && matchClose(toks, k) === b - 1) {
      const inner = splitTop(toks, k + 1, b - 1).map(([x, y]) => classify(toks, x, y, lang));
      return { kind: 'call', name: parts[parts.length - 1], args: inner, ...at };
    }
  }
  return { kind: 'expr', type: null, value: null, first: t0.v, ...at };
}

/**
 * Parse an object literal / dict between braces at a and z.
 * @param {Token[]} toks
 * @param {number} a
 * @param {number} z
 * @param {'js'|'py'} lang
 * @returns {Arg}
 */
function parseObject(toks, a, z, lang) {
  /** @type {ObjEntry[]} */
  const entries = [];
  let open = false;
  /** @type {string[]} */
  const spreads = [];
  for (const [x, y] of splitTop(toks, a + 1, z)) {
    const t = toks[x];
    if (t.t === 'p' && (t.v === '...' || t.v === '**')) {
      open = true;
      if (toks[x + 1]?.t === 'id') spreads.push(toks[x + 1].v);
      continue;
    }
    if (t.t === 'p' && t.v === '[') {
      open = true;
      continue;
    }
    if ((t.t === 'id' || t.t === 'str' || t.t === 'num') && toks[x + 1]?.t === 'p' && toks[x + 1].v === ':' && y > x + 2) {
      const arg = classify(toks, x + 2, y, lang);
      entries.push({ key: t.v, type: literalType(arg), value: arg.kind === 'string' ? arg.value : arg.kind === 'expr' ? arg.value : null, line: t.line, col: t.col, arg });
    } else if (lang === 'js' && t.t === 'id' && y === x + 1) {
      entries.push({ key: t.v, type: null, value: null, line: t.line, col: t.col, arg: { kind: 'ref', path: t.v, line: t.line, col: t.col } });
    } else if (t.t === 'tpl') open = true;
  }
  return { kind: 'object', entries, open, spreads, line: toks[a].line, col: toks[a].col };
}

/**
 * Parameter names between parentheses o and c.
 * @param {Token[]} toks
 * @param {number} o
 * @param {number} c
 */
function paramsOf(toks, o, c) {
  const out = [];
  let d = 0;
  for (let k = o + 1; k < c; k++) {
    const t = toks[k];
    if (t.t === 'p' && OPEN.has(t.v)) d++;
    else if (t.t === 'p' && CLOSE.has(t.v)) d--;
    if (d !== 0 || t.t !== 'id') continue;
    const prev = toks[k - 1];
    const next = toks[k + 1];
    if (prev.t === 'p' && ['(', ',', '...', '*', '**'].includes(prev.v) && next && next.t === 'p' && [',', ')', '=', ':', '?'].includes(next.v)) {
      if (!['self', 'cls', 'this'].includes(t.v)) out.push(t.v);
    }
  }
  return out;
}

/**
 * Enclosing function for every token index.
 * @param {Token[]} toks
 * @param {'js'|'py'} lang
 * @returns {(FnInfo | null)[]}
 */
export function functionScopes(toks, lang) {
  /** @type {(FnInfo | null)[]} */
  const at = new Array(toks.length).fill(null);
  if (lang === 'py') {
    /** @type {{ fn: FnInfo, ind: number }[]} */
    const stack = [];
    let prevLine = -1;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.line !== prevLine) {
        while (stack.length && stack[stack.length - 1].ind >= (t.ind ?? 0) && !(toks[i - 1]?.v === 'def')) {
          // Continuation lines inside brackets keep the def's indentation; only pop on real dedent.
          if (i > 0 && toks[i - 1].line === t.line) break;
          stack.pop();
        }
        prevLine = t.line;
      }
      if (t.t === 'id' && t.v === 'def' && toks[i + 1]?.t === 'id' && toks[i + 2]?.v === '(') {
        const c = matchClose(toks, i + 2);
        stack.push({ fn: { name: toks[i + 1].v, params: c > 0 ? paramsOf(toks, i + 2, c) : [], method: (t.ind ?? 0) > 0 }, ind: t.ind ?? 0 });
      }
      at[i] = stack.length ? stack[stack.length - 1].fn : null;
    }
    return at;
  }
  /** @type {(FnInfo | null)[]} */
  const stack = [];
  /** @type {Map<number, FnInfo>} */
  const startsAfter = new Map();
  /** @type {FnInfo | null} */
  let pending = null;
  /** @type {{ fn: FnInfo, end: number } | null} */
  let exprFn = null;
  /** @param {number} k index of "=" or ":" before a function value */
  const nameBefore = (k) => (toks[k] && toks[k].t === 'p' && (toks[k].v === '=' || toks[k].v === ':') && toks[k - 1]?.t === 'id' ? toks[k - 1].v : '');
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (startsAfter.has(i)) pending = /** @type {FnInfo} */ (startsAfter.get(i));
    if (t.t === 'id' && t.v === 'function') {
      let k = i + 1;
      if (toks[k]?.v === '*') k++;
      let name = '';
      if (toks[k]?.t === 'id') {
        name = toks[k].v;
        k++;
      } else name = nameBefore(toks[i - 1]?.v === 'async' ? i - 2 : i - 1);
      if (toks[k]?.v === '(') {
        const c = matchClose(toks, k);
        if (c > 0) startsAfter.set(c, { name, params: paramsOf(toks, k, c), method: false });
      }
    } else if (t.t === 'p' && t.v === '=>') {
      let params = /** @type {string[]} */ ([]);
      let before = i - 1;
      if (toks[i - 1]?.t === 'id') params = [toks[i - 1].v];
      else if (toks[i - 1]?.v === ')' || (toks[i - 1]?.t === 'id' && false)) {
        // Walk back to the matching "(" (skipping a TS return type is not needed: "): T =>" is rare in call args).
        let d = 0;
        let k = i - 1;
        for (; k >= 0; k--) {
          if (toks[k].v === ')') d++;
          else if (toks[k].v === '(') {
            d--;
            if (d === 0) break;
          }
        }
        if (k >= 0) {
          params = paramsOf(toks, k, i - 1);
          before = k - 1;
        }
      }
      if (toks[before]?.v === 'async') before--;
      const fn = { name: nameBefore(before), params, method: false };
      if (toks[i + 1]?.v === '{') pending = fn;
      else {
        let d = 0;
        let k = i + 1;
        for (; k < toks.length; k++) {
          const u = toks[k];
          if (u.t === 'p' && OPEN.has(u.v)) d++;
          else if (u.t === 'p' && CLOSE.has(u.v)) {
            d--;
            if (d < 0) break;
          } else if (d === 0 && u.t === 'p' && (u.v === ';' || u.v === ',')) break;
          else if (d === 0 && u.line !== toks[k - 1].line && u.t === 'id' && /^(const|let|var|export|function|return|if|import|class|for|while)$/.test(u.v)) break;
        }
        exprFn = { fn, end: k };
      }
    } else if (t.t === 'id' && !NOT_METHODS.has(t.v) && toks[i + 1]?.v === '(' && toks[i - 1]?.v !== '.' && toks[i - 1]?.v !== '?.') {
      const c = matchClose(toks, i + 1);
      if (c > 0) {
        let k = c + 1;
        if (toks[k]?.v === ':') while (k < toks.length && toks[k].v !== '{' && toks[k].v !== ';' && k < c + 20) k++;
        if (toks[k]?.v === '{' && toks[i - 1]?.v !== '=') startsAfter.set(c, { name: t.v, params: paramsOf(toks, i + 1, c), method: true });
      }
    }
    if (t.t === 'p' && t.v === '{') {
      stack.push(pending);
      pending = null;
    } else if (t.t === 'p' && t.v === '}') stack.pop();
    if (exprFn && i > exprFn.end) exprFn = null;
    let cur = exprFn && i <= exprFn.end ? exprFn.fn : null;
    if (!cur) for (let s = stack.length - 1; s >= 0; s--) if (stack[s]) {
      cur = stack[s];
      break;
    }
    at[i] = cur;
  }
  return at;
}

/**
 * String constants defined in a file: "NAME" and "Obj.KEY" paths.
 * @param {Token[]} toks
 * @param {'js'|'py'} lang
 * @returns {Map<string, string>}
 */
export function constants(toks, lang) {
  /** @type {Map<string, string>} */
  const out = new Map();
  /** @param {number} o index of "{" @param {string} prefix */
  const walkObj = (o, prefix) => {
    const z = matchClose(toks, o);
    if (z < 0) return;
    for (const [x, y] of splitTop(toks, o + 1, z)) {
      const k = toks[x];
      const sep = lang === 'js' && toks[x + 1]?.v === '=' ? '=' : ':';
      if ((k.t === 'id' || k.t === 'str') && toks[x + 1]?.v === sep) {
        const v = toks[x + 2];
        if (v?.t === 'str' && (y === x + 3 || (toks[x + 3]?.v === 'as'))) out.set(`${prefix}.${k.v}`, v.v);
        else if (v?.t === 'p' && v.v === '{') walkObj(x + 2, `${prefix}.${k.v}`);
      }
    }
  };
  if (lang === 'js') {
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.t === 'id' && (t.v === 'const' || t.v === 'let' || t.v === 'var') && toks[i + 1]?.t === 'id') {
        const name = toks[i + 1].v;
        let k = i + 2;
        if (toks[k]?.v === ':') while (k < toks.length && toks[k].v !== '=' && toks[k].v !== ';' && k < i + 30) k++;
        if (toks[k]?.v !== '=') continue;
        k++;
        if (toks[k]?.t === 'id' && toks[k].v === 'Object' && toks[k + 2]?.v === 'freeze' && toks[k + 3]?.v === '(') k += 4;
        if (toks[k]?.t === 'str' && !(toks[k + 1]?.v === '+')) out.set(name, toks[k].v);
        else if (toks[k]?.v === '{') walkObj(k, name);
      } else if (t.t === 'id' && t.v === 'enum' && toks[i + 1]?.t === 'id' && toks[i + 2]?.v === '{') {
        walkObj(i + 2, toks[i + 1].v);
      }
    }
    return out;
  }
  /** @type {{ name: string, ind: number }[]} */
  const classes = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const first = i === 0 || toks[i - 1].line !== t.line;
    if (!first) continue;
    while (classes.length && classes[classes.length - 1].ind >= (t.ind ?? 0)) classes.pop();
    if (t.t === 'id' && t.v === 'class' && toks[i + 1]?.t === 'id') {
      classes.push({ name: toks[i + 1].v, ind: t.ind ?? 0 });
      continue;
    }
    if (t.t === 'id' && toks[i + 1]?.v === '=' ) {
      const prefix = classes.length ? `${classes.map((c) => c.name).join('.')}.` : '';
      if ((t.ind ?? 0) > 0 && !classes.length) continue;
      const v = toks[i + 2];
      if (v?.t === 'str' && toks[i + 3]?.line !== v.line) out.set(prefix + t.v, v.v);
      else if (v?.t === 'str' && !toks[i + 3]) out.set(prefix + t.v, v.v);
      else if (v?.t === 'p' && v.v === '{') walkObj(i + 2, prefix + t.v);
    }
  }
  return out;
}

/**
 * Receiver chain before the callee at index i: "window.analytics", "amplitude.getInstance()".
 * @param {Token[]} toks
 * @param {number} i
 */
function receiverOf(toks, i) {
  const parts = [];
  let k = i - 1;
  while (k > 0 && toks[k].t === 'p' && (toks[k].v === '.' || toks[k].v === '?.')) {
    let j = k - 1;
    let suffix = '';
    if (toks[j]?.v === ')') {
      let d = 0;
      for (; j >= 0; j--) {
        if (toks[j].v === ')') d++;
        else if (toks[j].v === '(') {
          d--;
          if (d === 0) break;
        }
      }
      j--;
      suffix = '()';
    }
    if (toks[j]?.t !== 'id') break;
    parts.unshift(toks[j].v + suffix);
    k = j - 1;
  }
  return parts.join('.');
}

/**
 * Calls to any of the given function / method names.
 * @param {Token[]} toks
 * @param {'js'|'py'} lang
 * @param {Set<string>} names
 * @param {(FnInfo | null)[]} scopes
 * @returns {RawCall[]}
 */
export function findCalls(toks, lang, names, scopes) {
  /** @type {RawCall[]} */
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t !== 'id' || !names.has(t.v)) continue;
    const prev = toks[i - 1];
    if (prev && prev.t === 'id' && ['function', 'def', 'class', 'new', 'async', 'get', 'set', 'static'].includes(prev.v)) continue;
    let k = i + 1;
    if (toks[k]?.v === '?.') k++;
    if (lang === 'js' && toks[k]?.v === '<') {
      let d = 0;
      let j = k;
      for (; j < toks.length && j < k + 40; j++) {
        if (toks[j].v === '<') d++;
        else if (toks[j].v === '>') {
          d--;
          if (d === 0) break;
        }
      }
      if (toks[j + 1]?.v === '(') k = j + 1;
    }
    if (toks[k]?.v !== '(') continue;
    const c = matchClose(toks, k);
    if (c < 0) continue;
    if (lang === 'js') {
      const after = toks[c + 1];
      if (after && after.t === 'p' && (after.v === '{' || (after.v === ':' && prev?.v !== '?'))) continue; // a definition
    }
    const args = splitTop(toks, k + 1, c).map(([x, y]) => classify(toks, x, y, lang));
    if (!args.length) continue;
    out.push({ name: t.v, receiver: receiverOf(toks, i), args, line: t.line, col: t.col, fn: scopes[i] });
  }
  return out;
}
