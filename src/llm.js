// Optional, opt-in reviewer notes (bring your own key). Never used unless --llm is passed.
// Only the grade, the counts and the finding messages (event and property names) are
// sent. No source code, no file contents, no file paths. The notes never change the grade.

/**
 * @typedef {{ name: 'anthropic'|'openai'|'ollama', model: string, url: string, headers: Record<string, string>, host: string }} Provider
 */

export const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-5-5';

export const SYSTEM_PROMPT =
  'You are a senior analytics engineer reviewing a tracking-plan audit. Using only the findings given, write three short ' +
  'plain-English paragraphs: what the drift means for the dashboards people rely on, the order to fix things in, and one ' +
  'process change that would stop it recurring. Do not invent events, properties or numbers. No headings, no lists, no emoji.';

/**
 * Exactly what is sent. Exported so the README and tests can show it.
 * @param {import('./audit.js').AuditResult} r
 */
export function buildPrompt(r) {
  const s = r.summary;
  const lines = r.findings.slice(0, 60).map((f) => `- [${f.severity}] ${f.ruleId} ${f.message}`);
  return [
    `Tracking health ${r.score.grade} (${r.score.score ?? 'n/a'}/100).`,
    `${s.planEvents} planned events, ${s.implemented} of ${s.activeEvents} active events fire, ${s.unplanned} unplanned, ${s.renamed} near-miss names, ${s.propertyFaults} property faults, ${s.dynamic} runtime names.`,
    'Findings:',
    ...lines,
  ].join('\n');
}

/** @param {string} host */
function isLocal(host) {
  return /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i.test(host);
}

/**
 * Pick a provider from explicit choice or environment variables.
 * @param {Record<string, string | undefined>} env
 * @param {string} [explicit]
 * @returns {Provider}
 */
export function detectProvider(env, explicit) {
  const choice = explicit || (env.ANTHROPIC_API_KEY ? 'anthropic' : env.OPENAI_API_KEY ? 'openai' : env.OLLAMA_HOST ? 'ollama' : '');
  const override = env.TRACK_AUDIT_LLM_MODEL;
  if (choice === 'anthropic') {
    if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    return {
      name: 'anthropic',
      model: override || env.ANTHROPIC_MODEL || DEFAULT_ANTHROPIC_MODEL,
      url: 'https://api.anthropic.com/v1/messages',
      host: 'api.anthropic.com',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    };
  }
  if (choice === 'openai') {
    if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set');
    const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const u = new URL(base);
    if (u.protocol !== 'https:' && !isLocal(u.hostname)) throw new Error('OPENAI_BASE_URL must use https:// (plain http is only allowed for localhost)');
    const model = override || env.OPENAI_MODEL;
    if (!model) throw new Error('Set OPENAI_MODEL (or TRACK_AUDIT_LLM_MODEL) to the model name your OpenAI-compatible endpoint serves');
    return {
      name: 'openai',
      model,
      url: `${base}/chat/completions`,
      host: u.host,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.OPENAI_API_KEY}` },
    };
  }
  if (choice === 'ollama') {
    const raw = env.OLLAMA_HOST || 'http://localhost:11434';
    const u = new URL(/^https?:\/\//.test(raw) ? raw : `http://${raw}`);
    if (u.protocol !== 'https:' && !isLocal(u.hostname)) throw new Error('OLLAMA_HOST must be localhost or use https://');
    const model = override || env.OLLAMA_MODEL;
    if (!model) throw new Error('Set OLLAMA_MODEL (or TRACK_AUDIT_LLM_MODEL) to a model you have pulled');
    return { name: 'ollama', model, url: `${u.origin}/api/chat`, host: u.host, headers: { 'content-type': 'application/json' } };
  }
  throw new Error('No LLM provider configured. Set ANTHROPIC_API_KEY, OPENAI_API_KEY (+ OPENAI_MODEL) or OLLAMA_HOST (+ OLLAMA_MODEL).');
}

/**
 * @param {Provider} p
 * @param {string} prompt
 */
function requestBody(p, prompt) {
  if (p.name === 'anthropic') return { model: p.model, max_tokens: 700, system: SYSTEM_PROMPT, messages: [{ role: 'user', content: prompt }] };
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: prompt },
  ];
  if (p.name === 'openai') return { model: p.model, messages, max_tokens: 700, temperature: 0 };
  return { model: p.model, messages, stream: false, options: { temperature: 0 } };
}

/**
 * @param {Provider} p
 * @param {any} data
 */
function extractText(p, data) {
  if (p.name === 'anthropic') return (data?.content || []).filter((/** @type {any} */ c) => c.type === 'text').map((/** @type {any} */ c) => c.text).join('').trim();
  if (p.name === 'openai') return String(data?.choices?.[0]?.message?.content || '').trim();
  return String(data?.message?.content || '').trim();
}

/**
 * Ask the provider for reviewer notes.
 * @param {import('./audit.js').AuditResult} r
 * @param {{ provider: Provider, fetchImpl?: typeof fetch, timeoutMs?: number }} opts
 * @returns {Promise<{ provider: string, text: string }>}
 */
export async function reviewerNotes(r, opts) {
  const f = opts.fetchImpl || fetch;
  const res = await f(opts.provider.url, {
    method: 'POST',
    headers: opts.provider.headers,
    body: JSON.stringify(requestBody(opts.provider, buildPrompt(r))),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 30000),
  });
  if (!res.ok) throw new Error(`${opts.provider.name} returned HTTP ${res.status}`);
  const text = extractText(opts.provider, await res.json());
  if (!text) throw new Error(`${opts.provider.name} returned an empty response`);
  return { provider: `${opts.provider.name} (${opts.provider.model})`, text: text.slice(0, 4000) };
}
