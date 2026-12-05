import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildNets } from '../src/render/board.js';
import { badgeData, staticBadgeUrl } from '../src/render/badge.js';
import { fitText, headline, textWidth, truncate, truncateMono } from '../src/render/design.js';
import { renderHtml } from '../src/render/html.js';
import { renderGithub, toJson } from '../src/render/json.js';
import { escMd, renderMarkdown } from '../src/render/markdown.js';
import { renderSarif } from '../src/render/sarif.js';
import { renderSvg } from '../src/render/svg.js';
import { renderTerminal } from '../src/render/terminal.js';
import { auditFiles } from './helpers.js';

const EVIL = '<img src=x onerror=alert(1)>';
const PLAN = `events:\n  - name: signup_completed\n  - name: report_exported\n  - name: "${EVIL}"\n`;
const r = auditFiles(PLAN, { 'a.js': `analytics.track('signup_completed')\nanalytics.track('</text><script>x</script>')\nanalytics.track('signup_complted')\n` });

test('HTML escapes every user-derived string and carries a strict CSP', () => {
  const html = renderHtml(r);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes(EVIL));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.match(html, /default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:/);
  assert.ok(!/<script/i.test(html));
  assert.match(html, /Part of the PM tools family/);
  assert.match(html, /prefers-color-scheme:dark/);
});

test('SVG card is 1200x630, escaped and self-contained', () => {
  const svg = renderSvg(r);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1200" height="630" viewBox="0 0 1200 630"/);
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes(EVIL));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(svg.replace('github.com/yashkkapilesh/track-audit', '')));
  assert.match(svg, /@font-face/);
});

test('text fitting shrinks, wraps and truncates within the width', () => {
  const long = 'Twelve planned events never fire and thirty seven fire off the plan in this repository today';
  const t = fitText(long, { maxWidth: 452, size: 50, minSize: 36, maxLines: 3, weight: 800 });
  assert.ok(t.lines.length <= 3);
  for (const l of t.lines) assert.ok(textWidth(l, t.size, 800) <= 452 + 0.5, l);
  assert.ok(truncate('a'.repeat(200), 100, 16).endsWith('…'));
  assert.equal(truncateMono('onboarding_step_viewed', 100, 14).length, Math.floor(100 / 8.4));
});

test('headline states the finding, clean state says so', () => {
  assert.match(headline(r).title, /^2 planned events never fire, 2 fire off the plan$/);
  const clean = auditFiles(`events:\n  - name: a_done\n`, { 'a.js': "analytics.track('a_done')" });
  assert.equal(headline(clean).title, 'Every trace is continuous');
  assert.match(renderSvg(clean), /A\+/);
});

test('board nets cover every fault and fold healthy traces into a bus', () => {
  const nets = buildNets(r);
  assert.deepEqual(nets.map((n) => n.kind).sort(), ['ok', 'open', 'open', 'short', 'stray'].sort());
  const many = auditFiles(`events:\n${Array.from({ length: 20 }, (_, i) => `  - name: e${i}_done\n`).join('')}  - name: zz_missing\n`, {
    'a.js': Array.from({ length: 20 }, (_, i) => `analytics.track('e${i}_done')`).join('\n'),
  });
  const folded = buildNets(many, 6);
  assert.equal(folded.length, 6);
  assert.equal(folded[0].kind, 'bus');
  assert.ok(folded.some((n) => n.kind === 'open'));
});

test('terminal output fits 80 columns and respects colour off', () => {
  const text = renderTerminal(r, { color: false });
  assert.ok(!text.includes('\u001b['));
  for (const line of text.split('\n')) assert.ok([...line].length <= 80, line);
  assert.match(renderTerminal(r, { color: true }), /\u001b\[1m/);
});

test('markdown escapes table cells', () => {
  assert.equal(escMd('a|b<c>'), 'a\\|b&lt;c&gt;');
  const md = renderMarkdown(r);
  assert.match(md, /^## Tracking health /);
  assert.ok(!md.includes('<script>'));
});

test('SARIF has rules and one result per location', () => {
  const log = JSON.parse(renderSarif(r));
  assert.equal(log.version, '2.1.0');
  assert.equal(log.runs[0].tool.driver.rules.length, 13);
  const res = log.runs[0].results;
  assert.equal(res.length, r.findings.length);
  assert.ok(res.every((/** @type {any} */ x) => x.locations[0].physicalLocation.region.startLine >= 1));
});

test('badge and annotations', () => {
  const b = badgeData(r);
  assert.equal(b.label, 'tracking health');
  assert.match(staticBadgeUrl(b), /^https:\/\/img\.shields\.io\/badge\/tracking%20health-/);
  const gh = renderGithub(r);
  assert.match(gh, /^::error file=a\.js,line=\d+,col=\d+,title=TA/m);
  assert.ok(!gh.includes('</text>\n'));
  const j = toJson(r);
  assert.equal(j.tool, 'track-audit');
  assert.equal(j.events.missing.length, 2);
});
