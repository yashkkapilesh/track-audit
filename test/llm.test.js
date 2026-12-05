import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_ANTHROPIC_MODEL, buildPrompt, detectProvider, reviewerNotes } from '../src/llm.js';
import { main } from '../src/cli.js';
import { auditFiles } from './helpers.js';

const r = auditFiles('events:\n  - name: a_done\n  - name: b_done\n', { 'secret/path.js': "const k = 'sk-123'; analytics.track('a_done')" });

test('the prompt holds findings only: no code, no paths', () => {
  const p = buildPrompt(r);
  assert.match(p, /b_done is in the plan but never fires/);
  assert.ok(!p.includes('secret/path.js'));
  assert.ok(!p.includes('sk-123'));
});

test('provider detection from env, HTTPS enforced', () => {
  assert.equal(detectProvider({ ANTHROPIC_API_KEY: 'x' }).model, DEFAULT_ANTHROPIC_MODEL);
  assert.throws(() => detectProvider({ OPENAI_API_KEY: 'x', OPENAI_BASE_URL: 'http://evil.example', OPENAI_MODEL: 'm' }), /https/);
  assert.equal(detectProvider({ OLLAMA_HOST: 'localhost:11434', OLLAMA_MODEL: 'm' }).url, 'http://localhost:11434/api/chat');
  assert.throws(() => detectProvider({}), /No LLM provider/);
});

test('reviewer notes with a recorded response (no network)', async () => {
  /** @type {any[]} */
  const calls = [];
  const fetchImpl = /** @type {any} */ (async (/** @type {string} */ url, /** @type {any} */ init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'Fix the open trace first.' }] }) };
  });
  const notes = await reviewerNotes(r, { provider: detectProvider({ ANTHROPIC_API_KEY: 'test-key' }), fetchImpl });
  assert.equal(notes.text, 'Fix the open trace first.');
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(calls[0].headers['x-api-key'], 'test-key');
});

test('CLI --llm failure does not change the grade or exit code', async () => {
  let out = '';
  let errText = '';
  const fetchImpl = /** @type {any} */ (async () => ({ ok: false, status: 500, json: async () => ({}) }));
  const code = await main(['--demo', '--llm'], { env: { ANTHROPIC_API_KEY: 'k', NO_COLOR: '1' }, isTTY: false, stdout: (s) => (out += s), stderr: (s) => (errText += s), fetchImpl });
  assert.equal(code, 0);
  assert.match(errText, /reviewer notes skipped: anthropic returned HTTP 500/);
  assert.match(out, /Tracking health C/);
});
