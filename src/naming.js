// Naming conventions, past-tense check, name normalisation and edit distance.

/** @typedef {'snake_case'|'object_action'|'Object Action'|'camelCase'|'PascalCase'|'kebab-case'|'colon'|'any'} Convention */

/** @type {Record<Convention, { re: RegExp, label: string, example: string }>} */
export const CONVENTIONS = {
  snake_case: { re: /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/, label: 'snake_case', example: 'signup_completed' },
  object_action: { re: /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/, label: 'snake_case object_action', example: 'signup_completed' },
  'Object Action': { re: /^[A-Z][a-zA-Z0-9]*( [A-Z][a-zA-Z0-9]*)+$/, label: 'Object Action', example: 'Signup Completed' },
  camelCase: { re: /^[a-z][a-zA-Z0-9]*$/, label: 'camelCase', example: 'signupCompleted' },
  PascalCase: { re: /^[A-Z][a-zA-Z0-9]*$/, label: 'PascalCase', example: 'SignupCompleted' },
  'kebab-case': { re: /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, label: 'kebab-case', example: 'signup-completed' },
  colon: { re: /^[a-z][a-z0-9_]*(:[a-z0-9_]+)+$/, label: 'object:action', example: 'signup:completed' },
  any: { re: /^[\s\S]+$/, label: 'any', example: 'anything' },
};

const ALIASES = {
  snake: 'snake_case',
  snake_case: 'snake_case',
  object_action: 'object_action',
  'object-action': 'object_action',
  objectaction: 'object_action',
  'object action': 'Object Action',
  title: 'Object Action',
  'title case': 'Object Action',
  segment: 'Object Action',
  camel: 'camelCase',
  camelcase: 'camelCase',
  pascal: 'PascalCase',
  pascalcase: 'PascalCase',
  kebab: 'kebab-case',
  'kebab-case': 'kebab-case',
  colon: 'colon',
  'object:action': 'colon',
  any: 'any',
  none: 'any',
  off: 'any',
};

/**
 * Resolve a user-supplied convention name.
 * @param {unknown} name
 * @returns {Convention | null}
 */
export function resolveConvention(name) {
  if (name == null || name === '') return null;
  const raw = String(name).trim();
  if (raw in CONVENTIONS) return /** @type {Convention} */ (raw);
  const hit = /** @type {Record<string, string>} */ (ALIASES)[raw.toLowerCase()];
  if (!hit) throw new Error(`Unknown naming convention "${raw}". Use one of: ${Object.keys(CONVENTIONS).join(', ')}`);
  return /** @type {Convention} */ (hit);
}

/** @param {string} name @param {Convention} conv */
export function followsConvention(name, conv) {
  return CONVENTIONS[conv].re.test(name);
}

/** Conventions that ask for an object then a past-tense action. @param {Convention} conv */
export const isObjectAction = (conv) => conv === 'object_action' || conv === 'Object Action' || conv === 'colon';

/**
 * Pick the convention most plan names already follow (most specific wins ties).
 * @param {string[]} names
 * @returns {Convention}
 */
export function detectConvention(names) {
  if (!names.length) return 'snake_case';
  const order = /** @type {Convention[]} */ (['Object Action', 'object_action', 'colon', 'kebab-case', 'camelCase', 'PascalCase', 'snake_case']);
  let best = /** @type {Convention} */ ('snake_case');
  let bestN = -1;
  for (const c of order) {
    const n = names.filter((x) => followsConvention(x, c)).length;
    if (n > bestN) {
      best = c;
      bestN = n;
    }
  }
  // Prefer object_action over plain snake_case when most names have two or more words.
  if (best === 'snake_case' && names.filter((x) => followsConvention(x, 'object_action')).length >= names.length * 0.8) best = 'object_action';
  return best;
}

/**
 * Split a name into lowercase words: "SignupCompleted", "signup_completed",
 * "Signup Completed" and "signup:completed" all give ["signup", "completed"].
 * @param {string} name
 */
export function words(name) {
  return String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** @param {string} name */
export const normalize = (name) => words(name).join('_');

/** Convert a name to a convention (used for fix suggestions). @param {string} name @param {Convention} conv */
export function toConvention(name, conv) {
  const w = words(name);
  if (!w.length) return name;
  const cap = (/** @type {string} */ s) => s[0].toUpperCase() + s.slice(1);
  switch (conv) {
    case 'Object Action':
      return w.map(cap).join(' ');
    case 'camelCase':
      return w[0] + w.slice(1).map(cap).join('');
    case 'PascalCase':
      return w.map(cap).join('');
    case 'kebab-case':
      return w.join('-');
    case 'colon':
      return w.length > 1 ? `${w.slice(0, -1).join('_')}:${w[w.length - 1]}` : w[0];
    default:
      return w.join('_');
  }
}

const IRREGULAR = new Set(
  'sent seen shown done made paid won lost begun began built bought sold read left met set given taken written chosen drawn driven forgotten frozen hidden known run spent split put cut hit became bound brought caught dealt fed felt found got gotten held kept laid led lent lit meant quit rode rung said sought shot shut slid sped spun stood struck swept swung taught thought threw thrown told understood withdrawn woken wound wrote broken spoken stolen torn worn sworn upheld overridden undone redone reset rebuilt resent'.split(' '),
);
const NOT_PAST = new Set('need feed speed seed embed bed red shed breed weed deed greed reed bleed proceed exceed succeed'.split(' '));
const PARTICLES = new Set(['in', 'out', 'up', 'off', 'on', 'over', 'back', 'down', 'through', 'away']);

/**
 * Does the event name end in a past-tense action ("order_completed", "user_signed_up")?
 * @param {string} name
 */
export function endsInPastTense(name) {
  const w = words(name);
  while (w.length > 1 && PARTICLES.has(w[w.length - 1])) w.pop();
  const last = w[w.length - 1] || '';
  if (IRREGULAR.has(last)) return true;
  return last.length > 3 && last.endsWith('ed') && !NOT_PAST.has(last);
}

/**
 * Optimal string alignment (Damerau-Levenshtein) distance.
 * @param {string} a
 * @param {string} b
 */
export function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  /** @type {number[][]} */
  const d = Array.from({ length: m + 1 }, (_, i) => {
    const row = new Array(n + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

/**
 * How a code name relates to a plan name, or null when they are unrelated.
 * "format": same words, different spelling style. "reorder": same words, different order.
 * "typo": a small edit distance.
 * @param {string} code
 * @param {string} plan
 * @returns {{ kind: 'format'|'reorder'|'typo', distance: number } | null}
 */
export function nearMiss(code, plan) {
  if (code === plan) return null;
  const a = normalize(code);
  const b = normalize(plan);
  if (!a || !b) return null;
  if (a === b) return { kind: 'format', distance: 0 };
  const wa = a.split('_').sort().join('_');
  const wb = b.split('_').sort().join('_');
  if (wa === wb) return { kind: 'reorder', distance: 0 };
  const dist = editDistance(a, b);
  const len = Math.max(a.length, b.length);
  const limit = len <= 6 ? 1 : len <= 14 ? 2 : 3;
  if (dist > limit || dist / len > 0.25) return null;
  // Same number of words: every differing word must itself be a near spelling
  // ("startd" / "started"), not a different word ("trial" / "order", "a" / "b").
  const xa = a.split('_');
  const xb = b.split('_');
  if (xa.length === xb.length) {
    for (let i = 0; i < xa.length; i++) {
      if (xa[i] === xb[i]) continue;
      const wl = Math.max(xa[i].length, xb[i].length);
      if (wl < 4 || editDistance(xa[i], xb[i]) / wl > 0.34) return null;
    }
  }
  return { kind: 'typo', distance: dist };
}
