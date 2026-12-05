// Load a tracking plan (YAML, JSON or CSV) into one normalised shape.
// Accepts: an "events" list or map, per-event property maps or lists, JSON-schema
// style properties (type/properties/required), Segment Protocols exports, and a
// spreadsheet-style CSV (one row per event or per event property).

import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { parseCsv } from './csv.js';
import { detectConvention, resolveConvention } from './naming.js';
import { lineOf, parseYaml } from './yaml.js';

export const MAX_PLAN_BYTES = 5 * 1024 * 1024;

/**
 * @typedef {'string'|'number'|'boolean'|'array'|'object'|'null'} PropType
 * @typedef {{ name: string, types: PropType[], required: boolean, enum: Array<string|number|boolean> | null, description: string, line: number }} PlanProperty
 * @typedef {{ name: string, description: string, status: 'active'|'planned'|'deprecated', owner: string, properties: PlanProperty[], line: number }} PlanEvent
 * @typedef {{ convention: import('./naming.js').Convention, conventionSource: 'plan'|'detected'|'cli', propertyConvention: import('./naming.js').Convention, globalProperties: string[], allowExtraProperties: boolean, calls: string[], ignore: string[], rules: Record<string, string> }} PlanSettings
 * @typedef {{ path: string, format: 'yaml'|'json'|'csv', events: PlanEvent[], settings: PlanSettings, problems: { message: string, line: number }[] }} Plan
 */

const TYPE_ALIASES = /** @type {Record<string, PropType>} */ ({
  string: 'string', str: 'string', text: 'string', date: 'string', datetime: 'string', 'date-time': 'string', email: 'string', url: 'string', uuid: 'string',
  number: 'number', float: 'number', double: 'number', decimal: 'number', int: 'number', integer: 'number', long: 'number', currency: 'number',
  boolean: 'boolean', bool: 'boolean',
  array: 'array', list: 'array',
  object: 'object', map: 'object', dict: 'object', hash: 'object',
  null: 'null',
});

/**
 * @param {unknown} t
 * @returns {PropType[]}
 */
export function normalizeTypes(t) {
  const list = Array.isArray(t) ? t : t == null ? [] : String(t).split(/[|,]/);
  /** @type {PropType[]} */
  const out = [];
  for (const raw of list) {
    const k = String(raw).trim().toLowerCase();
    if (!k || ['any', 'mixed', 'unknown', '*'].includes(k)) return [];
    const hit = TYPE_ALIASES[k];
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

/** @param {unknown} v */
const str = (v) => (v == null ? '' : String(v));

/** @param {unknown} v */
const truthy = (v) => v === true || /^(true|yes|y|1|required|x)$/i.test(str(v).trim());

/**
 * @param {unknown} v
 * @returns {Array<string|number|boolean> | null}
 */
function enumOf(v) {
  if (v == null || v === '') return null;
  if (Array.isArray(v)) return v.filter((x) => x != null && typeof x !== 'object');
  return String(v)
    .split(/[|,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Unwrap JSON-schema style property containers.
 * @param {any} props
 * @returns {{ map: any, required: string[] }}
 */
function unwrapSchema(props) {
  let required = /** @type {string[]} */ ([]);
  let cur = props;
  for (let guard = 0; guard < 4 && cur && typeof cur === 'object' && !Array.isArray(cur); guard++) {
    if (cur.properties && typeof cur.properties === 'object' && (cur.type === 'object' || Array.isArray(cur.required) || cur.properties.properties || cur.properties.type === 'object')) {
      if (Array.isArray(cur.required)) required = required.concat(cur.required.map(String));
      cur = cur.properties;
    } else break;
  }
  return { map: cur, required };
}

/**
 * @param {any} raw
 * @param {string[]} extraRequired
 * @param {number} fallbackLine
 * @returns {PlanProperty[]}
 */
function normalizeProperties(raw, extraRequired, fallbackLine) {
  if (raw == null) return [];
  const { map, required } = unwrapSchema(raw);
  const req = new Set([...required, ...extraRequired]);
  /** @type {PlanProperty[]} */
  const out = [];
  /** @param {string} name @param {any} spec @param {number} line */
  const add = (name, spec, line) => {
    if (!name) return;
    const s = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : { type: spec };
    out.push({
      name,
      types: normalizeTypes(s.type ?? s.types),
      required: req.has(name) || truthy(s.required) || (s.optional != null && !truthy(s.optional)),
      enum: enumOf(s.enum ?? s.values ?? s.allowed ?? s.allowed_values),
      description: str(s.description),
      line: line || fallbackLine,
    });
  };
  if (Array.isArray(map)) {
    map.forEach((item, i) => {
      if (typeof item === 'string') add(item, null, lineOf(map, i));
      else if (item && typeof item === 'object') add(str(item.name ?? item.key ?? item.property), item, lineOf(map, i));
    });
  } else if (map && typeof map === 'object') {
    for (const [name, spec] of Object.entries(map)) add(name, spec, lineOf(map, name));
  }
  return out;
}

/**
 * @param {any} ev
 * @param {string} nameHint
 * @param {number} line
 * @returns {PlanEvent | null}
 */
function normalizeEvent(ev, nameHint, line) {
  const e = ev && typeof ev === 'object' && !Array.isArray(ev) ? ev : {};
  const name = str(e.name ?? e.event ?? e.key ?? nameHint).trim();
  if (!name) return null;
  let status = /** @type {PlanEvent['status']} */ ('active');
  const st = str(e.status).toLowerCase();
  if (e.deprecated === true || /deprecat|removed|retired/.test(st)) status = 'deprecated';
  else if (/plan|draft|proposed|todo|backlog/.test(st) || e.implemented === false) status = 'planned';
  // Segment Protocols nests the property schema under rules.properties.properties.
  let props = e.properties ?? e.props ?? e.params;
  if (props == null && e.rules && typeof e.rules === 'object') props = e.rules.properties?.properties ?? e.rules.properties;
  const extraReq = Array.isArray(e.required) ? e.required.map(String) : [];
  return {
    name,
    description: str(e.description).trim(),
    status,
    owner: str(e.owner ?? e.team),
    properties: normalizeProperties(props, extraReq, line),
    line,
  };
}

/**
 * Normalise an already-parsed plan document.
 * @param {any} doc
 * @param {{ path?: string, format?: Plan['format'], text?: string }} [meta]
 * @returns {Plan}
 */
export function normalizePlan(doc, meta = {}) {
  /** @type {Plan['problems']} */
  const problems = [];
  let root = doc && typeof doc === 'object' ? doc : {};
  if (root.tracking_plan && typeof root.tracking_plan === 'object') root = root.tracking_plan;
  const settingsSrc = root.settings && typeof root.settings === 'object' ? { ...root, ...root.settings } : root;
  let list = root.events ?? root.rules?.events ?? (Array.isArray(root) ? root : null);
  /** @type {PlanEvent[]} */
  const events = [];
  if (Array.isArray(list)) {
    list.forEach((ev, i) => {
      const line = lineOf(list, i) || findLine(meta.text, typeof ev === 'string' ? ev : ev?.name);
      const n = typeof ev === 'string' ? normalizeEvent({}, ev, line) : normalizeEvent(ev, '', line);
      if (n) events.push(n);
      else problems.push({ message: `event #${i + 1} has no name`, line });
    });
  } else if (list && typeof list === 'object') {
    for (const [name, ev] of Object.entries(list)) {
      const line = lineOf(list, name) || findLine(meta.text, name);
      const n = normalizeEvent(ev, name, line);
      if (n) events.push(n);
    }
  } else {
    problems.push({ message: 'no "events" found in the tracking plan', line: 1 });
  }
  if (meta.format === 'json' && meta.text) {
    for (const ev of events) for (const p of ev.properties) if (!p.line || p.line === ev.line) p.line = findLine(meta.text, p.name, ev.line) || ev.line;
  }
  const conv = resolveConvention(settingsSrc.convention ?? settingsSrc.naming ?? settingsSrc.event_convention);
  const propConv = resolveConvention(settingsSrc.property_convention ?? settingsSrc.propertyConvention);
  /** @param {any} v */
  const strList = (v) => (Array.isArray(v) ? v.map(String) : v ? String(v).split(/[\s,]+/).filter(Boolean) : []);
  const rules = /** @type {Record<string, string>} */ ({});
  if (settingsSrc.rules && typeof settingsSrc.rules === 'object') for (const [k, v] of Object.entries(settingsSrc.rules)) rules[k] = String(v);
  const extraAllowed = settingsSrc.allow_extra_properties ?? settingsSrc.additional_properties;
  return {
    path: meta.path || '',
    format: meta.format || 'yaml',
    events,
    problems,
    settings: {
      convention: conv || detectConvention(events.map((e) => e.name)),
      conventionSource: conv ? 'plan' : 'detected',
      propertyConvention: propConv || (conv === 'camelCase' || conv === 'PascalCase' ? 'camelCase' : 'snake_case'),
      globalProperties: strList(settingsSrc.global_properties ?? settingsSrc.super_properties),
      allowExtraProperties: extraAllowed === true,
      calls: strList(settingsSrc.calls ?? settingsSrc.functions),
      ignore: strList(settingsSrc.ignore),
      rules,
    },
  };
}

/**
 * First line containing a JSON string token (used for JSON plans).
 * @param {string | undefined} text
 * @param {unknown} needle
 * @param {number} [after]
 */
function findLine(text, needle, after = 0) {
  if (!text || needle == null) return 0;
  const lines = text.split('\n');
  const q = JSON.stringify(String(needle));
  for (let i = after; i < lines.length; i++) if (lines[i].includes(q)) return i + 1;
  return 0;
}

/**
 * CSV plan: columns event, property, type, required, enum, description, status, owner.
 * @param {string} text
 */
function csvToDoc(text) {
  const rows = parseCsv(text);
  if (!rows.length) return { events: [] };
  const head = rows[0].cells.map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  /** @param {string[]} names */
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const c = {
    event: col('event', 'event_name', 'name', 'event_key'),
    prop: col('property', 'property_name', 'prop', 'attribute'),
    type: col('type', 'property_type', 'data_type'),
    req: col('required', 'is_required', 'mandatory'),
    en: col('enum', 'allowed_values', 'values'),
    desc: col('description', 'event_description', 'definition'),
    pdesc: col('property_description'),
    status: col('status'),
    owner: col('owner', 'team'),
  };
  if (c.event < 0) throw new Error('CSV tracking plan needs an "event" column');
  /** @type {Map<string, any>} */
  const byName = new Map();
  for (const r of rows.slice(1)) {
    const get = (/** @type {number} */ i) => (i >= 0 ? (r.cells[i] || '').trim() : '');
    const name = get(c.event);
    if (!name) continue;
    let ev = byName.get(name);
    if (!ev) {
      ev = { name, description: c.pdesc >= 0 || c.prop < 0 ? get(c.desc) : '', status: get(c.status), owner: get(c.owner), properties: [], __line: r.line };
      byName.set(name, ev);
    }
    if (!ev.description && !get(c.prop)) ev.description = get(c.desc);
    const prop = get(c.prop);
    if (prop) ev.properties.push({ name: prop, type: get(c.type), required: get(c.req), enum: get(c.en) || null, description: c.pdesc >= 0 ? get(c.pdesc) : get(c.desc), __line: r.line });
  }
  return { events: [...byName.values()] };
}

/**
 * Parse plan text by format.
 * @param {string} text
 * @param {Plan['format']} format
 * @param {string} [path]
 * @returns {Plan}
 */
export function parsePlan(text, format, path = '') {
  if (format === 'json') return normalizePlan(JSON.parse(text), { path, format, text });
  if (format === 'csv') {
    const doc = csvToDoc(text);
    const plan = normalizePlan(doc, { path, format });
    plan.events.forEach((e, i) => {
      e.line = doc.events[i].__line;
      e.properties.forEach((p, j) => (p.line = doc.events[i].properties[j].__line));
    });
    return plan;
  }
  return normalizePlan(parseYaml(text), { path, format: 'yaml' });
}

/** @param {string} path @returns {Plan['format']} */
export function formatOf(path) {
  const ext = extname(path).toLowerCase();
  return ext === '.json' ? 'json' : ext === '.csv' ? 'csv' : 'yaml';
}

/**
 * Read and parse a plan file (size-capped).
 * @param {string} path
 * @returns {Plan}
 */
export function loadPlan(path) {
  const size = statSync(path).size;
  if (size > MAX_PLAN_BYTES) throw new Error(`Tracking plan ${path} is larger than ${MAX_PLAN_BYTES / 1024 / 1024} MB`);
  return parsePlan(readFileSync(path, 'utf8'), formatOf(path), path);
}
