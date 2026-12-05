import { enhanceHtml } from './presentation.js';
// Self-contained HTML report with a strict Content-Security-Policy (no scripts).
// A PCB-green band holds the grade, the finding, the key figures and the
// continuity board; below it, findings grouped by meaning, the event inventory,
// the grade arithmetic and what the scanner found.

import { boardSvg, buildNets, legendGlyph } from './board.js';
import { COLORS, MONO, SANS, esc, fontFaces, headline } from './design.js';
import { keyFigures } from './svg.js';
import { CONVENTIONS } from '../naming.js';
import { GRADE_BANDS } from '../score.js';
import { SDK_LABELS } from '../scan/sdks.js';
import { listJoin, plural } from '../words.js';

export const CATEGORY_TITLES = {
  continuity: 'Broken, stray and shorted traces',
  properties: 'Property faults',
  naming: 'Naming',
  plan: 'Plan problems',
};

/** Keep identifiers like file names from breaking at a hyphen. @param {string} s */
/** Allow line breaks after path separators. @param {string} p */
const path = (p) => esc(p).replace(/\//g, '/<wbr>');

const nb = (s) => esc(s).replace(/(\S*[-_.]\S*)/g, '<span class="nb">$1</span>');

/**
 * @param {import('./board.js').Net[]} nets
 * @param {number} w
 * @param {number} label
 * @param {boolean} subs
 * @param {string} cls
 */
function boardFigure(nets, w, label, subs, cls, side = 0.36) {
  const pitch = subs ? 38 : 30;
  const h = 40 + nets.length * pitch;
  const body = boardSvg(nets, { x: 0, y: 0, w, h, label, sub: 13, subs, headers: ['Tracking plan', 'Code'], side });
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="board-cap">${body}</svg>`;
}

/**
 * @param {import('../audit.js').AuditResult} r
 * @param {{ llm?: { provider: string, text: string } | null }} [opts]
 */
function raw_renderHtml(r, opts = {}) {
  const h = headline(r);
  const s = r.summary;
  const conv = CONVENTIONS[r.settings.convention].label;
  const srcLabel = r.scan.root.split('/').filter(Boolean).pop() || r.scan.root;

  // --- Band ------------------------------------------------------------------------
  const figures = keyFigures(r)
    .map((f) => `<div><dd>${esc(f.value)}</dd><dt>${esc(f.label)}</dt></div>`)
    .join('');
  const nets = buildNets(r, 15);
  const kinds = new Set(nets.map((n) => n.kind));
  const legend = /** @type {[string, string, boolean][]} */ ([
    ['ok', 'Continuous: planned and fires', kinds.has('ok') || kinds.has('bus')],
    ['faults', 'Property fault on a good trace', kinds.has('faults')],
    ['open', 'Open: planned, never fires', kinds.has('open')],
    ['stray', 'Stray: fires, not in the plan', kinds.has('stray')],
    ['short', 'Short: a near-miss name', kinds.has('short')],
    ['dynamic', 'Name built at runtime', kinds.has('dynamic')],
  ])
    .filter(([, , on]) => on)
    .map(([k, l]) => `<li>${legendGlyph(/** @type {any} */ (k))}<span>${esc(l)}</span></li>`)
    .join('');
  const meta = `Tracking audit of <code>${esc(r.planFile.split('/').pop() || r.planFile)}</code> against ${plural(s.files, 'source file')} in <code class="nb">${esc(srcLabel)}</code>`;

  // --- Findings ----------------------------------------------------------------------
  /** @type {Map<string, import('../audit.js').Finding[]>} */
  const groups = new Map();
  for (const f of r.findings) {
    const list = groups.get(f.category) || [];
    list.push(f);
    groups.set(f.category, list);
  }
  const findings = Object.entries(CATEGORY_TITLES)
    .filter(([k]) => groups.has(k))
    .map(([k, title]) => {
      const list = /** @type {import('../audit.js').Finding[]} */ (groups.get(k));
      const rows = list
        .map((f) => {
          const more = f.sites && f.sites.length > 1 ? `<span class="also">and ${esc(f.sites.slice(1, 4).map((x) => `${x.file}:${x.line}`).join(', '))}${f.sites.length > 4 ? ', …' : ''}</span>` : '';
          return `<tr><td class="where"><code>${path(f.file)}:${f.line}</code>${more}</td><td class="finding"><p><span class="sev ${f.severity === 'error' ? 'e' : 'w'}">${f.severity === 'error' ? 'Error' : 'Warning'}</span> ${esc(f.message)}</p>${f.hint ? `<p class="fix">${esc(f.hint)}</p>` : ''}</td><td class="rule"><code>${esc(f.ruleId)}</code><span>${esc(f.ruleName)}</span></td></tr>`;
        })
        .join('\n');
      return `<h3>${esc(title)} <span>${list.length}</span></h3>
<div class="table"><table class="findings"><thead><tr><th>Where</th><th>Finding and fix</th><th class="rule">Rule</th></tr></thead><tbody>
${rows}
</tbody></table></div>`;
    })
    .join('\n');

  // --- Inventory ---------------------------------------------------------------------
  /** @type {Map<string, string>} */
  const result = new Map();
  for (const n of buildNets(r)) {
    const label = { ok: 'Continuous', faults: 'Property faults', deprecated: 'Deprecated, still fires', short: 'Near-miss name', open: 'Never fires', stray: 'Not in plan', dynamic: 'Runtime name', idle: 'Planned, not built', bus: '' }[n.kind];
    if (n.left) result.set(`p:${n.left.name}`, label);
    if (n.right) result.set(`c:${n.right.name}`, label);
  }
  const invRows = [];
  for (const pe of r.plan.events) {
    const ce = r.model.codeEvents.get(pe.name);
    const link = r.model.links.find((l) => l.plan === pe.name && !l.planMatched);
    const via = link ? r.model.codeEvents.get(link.code) : undefined;
    const sites = ce ? ce.sites : via ? via.sites : [];
    const status = result.get(`p:${pe.name}`) || '';
    invRows.push(`<tr><td><code>${esc(pe.name)}</code>${link ? `<span class="also">fires as <code>${esc(link.code)}</code></span>` : ''}</td><td>${esc(pe.status === 'active' ? 'Active' : pe.status === 'planned' ? 'Planned' : 'Deprecated')}</td><td class="num">${sites.length}</td><td class="where">${sites.length ? `<code>${path(sites[0].file)}:${sites[0].line}</code>` : ''}</td><td>${esc(status)}</td></tr>`);
  }
  for (const name of [...r.model.unplanned, ...r.model.links.filter((l) => l.planMatched).map((l) => l.code)]) {
    const ce = r.model.codeEvents.get(name);
    if (!ce) continue;
    invRows.push(`<tr><td><code>${esc(name)}</code></td><td>Not in plan</td><td class="num">${ce.sites.length}</td><td class="where"><code>${path(ce.sites[0].file)}:${ce.sites[0].line}</code></td><td>${esc(result.get(`c:${name}`) || '')}</td></tr>`);
  }

  // --- Grade arithmetic --------------------------------------------------------------
  const compRows = r.score.components
    .map((c) => `<tr><td>${esc(c.label)}</td><td>${esc(c.detail)}</td><td class="num">${c.weight}%</td><td class="num">${c.value == null ? 'n/a' : `${Math.round(c.value * 100)}%`}</td></tr>`)
    .join('');
  const bands = GRADE_BANDS.map(([min, g]) => `${g} ${min}`).join(', ');

  // --- Scan --------------------------------------------------------------------------
  const sdkList = Object.entries(r.scan.sdks).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${SDK_LABELS[k] || k} ${n}`);
  const wrappers = r.scan.wrappers.map((w) => `<li><code>${esc(w.name)}()</code> in <code>${esc(w.file)}:${w.line}</code> forwards its argument ${w.eventIndex + 1} as the event name${w.injects.length ? ` and adds ${esc(listJoin(w.injects))}` : ''}.</li>`).join('');
  const skipped = r.scan.skipped.map((x) => `<li><code>${esc(x.file)}</code>: ${esc(x.reason)}</li>`).join('');

  const llm = opts.llm
    ? `<section class="block" id="notes"><h2>Reviewer notes</h2><p class="sub">Written by ${esc(opts.llm.provider)} from the finding messages above. Not part of the grade.</p>${opts.llm.text
        .split(/\n{2,}/)
        .map((p) => `<p class="prose">${esc(p.trim())}</p>`)
        .join('')}</section>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>track-audit: tracking health ${esc(r.score.grade)}. ${esc(h.title)}</title>
<style>
${fontFaces({ mono: true })}
${CSS}
</style>
</head>
<body>
<header class="band${h.clean ? ' clean' : ''}">
<div class="wrap grid">
<div class="lead">
<p class="meta">${meta}</p>
<div class="grade"><span class="g">${esc(r.score.grade)}</span><span class="gl"><b>Tracking health</b><span>${r.score.score == null ? 'nothing to score' : `${r.score.score} of 100`}</span></span></div>
<h1>${nb(h.title)}</h1>
<p class="lede">${esc(h.lede)}</p>
<dl class="figures">${figures}</dl>
</div>
<figure class="board">
${boardFigure(nets, 600, 14, true, 'wide')}
${boardFigure(nets, 372, 13, false, 'narrow', 0.4)}
<figcaption id="board-cap"><ul class="legend">${legend}</ul></figcaption>
</figure>
</div>
</header>
<main class="wrap">
<section class="block" id="findings">
<h2>${r.findings.length ? 'What to fix' : 'Nothing to fix'}</h2>
<p class="sub">${r.findings.length ? `${plural(s.errors, 'error')} and ${plural(s.warnings, 'warning')}. Errors fail the build by default.` : 'Every planned event fires under its planned name with its planned properties.'}</p>
${findings}
</section>
<section class="block" id="inventory">
<h2>Event inventory</h2>
<p class="sub">${plural(s.planEvents, 'planned event')}, ${plural(s.codeEvents, 'event name')} in code from ${plural(s.callSites, 'call site')}. Convention: ${esc(conv)} (${r.settings.conventionSource === 'detected' ? 'detected from the plan' : r.settings.conventionSource === 'cli' ? 'set on the command line' : 'set in the plan'}).</p>
<div class="table"><table class="inv"><thead><tr><th>Event</th><th>Plan</th><th class="num">Call sites</th><th>First call site</th><th>Result</th></tr></thead><tbody>
${invRows.join('\n')}
</tbody></table></div>
</section>
<section class="block" id="grade">
<h2>How the grade is computed</h2>
<p class="sub">A weighted average of four shares, rounded to a score out of 100. Same plan and code, same grade, every run.</p>
<div class="table"><table class="comp"><thead><tr><th>Component</th><th>Measured</th><th class="num">Weight</th><th class="num">Share</th></tr></thead><tbody>${compRows}</tbody></table></div>
<p class="small">Grade bands, minimum score: ${esc(bands)}.</p>
</section>
<section class="block" id="scan">
<h2>What the scanner saw</h2>
<p class="sub">${plural(s.files, 'file')} scanned, ${plural(s.filesWithCalls, 'file')} with tracking calls. ${sdkList.length ? `Call sites by SDK: ${esc(listJoin(sdkList))}.` : 'No tracking calls found.'}</p>
${wrappers ? `<ul class="plain">${wrappers}</ul>` : ''}
${skipped ? `<p class="small">Skipped:</p><ul class="plain small">${skipped}</ul>` : ''}
</section>
${llm}
</main>
<footer class="wrap">
<p class="lockup"><b>track-audit</b><span>Part of the PM tools family</span><a href="https://github.com/yashkkapilesh/track-audit">github.com/yashkkapilesh/track-audit</a></p>
<p class="small">Generated locally by track-audit ${esc(r.version)}. The scan, the matching and the grade are deterministic code run on this machine; ${opts.llm ? 'only the finding messages were sent to the model for the reviewer notes' : 'nothing was sent anywhere'}.</p>
</footer>
</body>
</html>
`;
}

const CSS = `
:root{--paper:${COLORS.paper};--ink:${COLORS.ink};--ink2:${COLORS.ink2};--rule:${COLORS.rule};--field:${COLORS.field};--err:${COLORS.error};--warn:${COLORS.warning};--code:#F4F6F5;color-scheme:light}
:root[data-theme="dark"]{--paper:#121212;--ink:#F2F2F2;--ink2:#ABABAB;--rule:#2C2C2C;--field:#0A5E44;--err:#FF6B61;--warn:#F5A524;--code:#1C1C1C;color-scheme:dark}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--paper:#121212;--ink:#F2F2F2;--ink2:#ABABAB;--rule:#2C2C2C;--field:#0A5E44;--err:#FF6B61;--warn:#F5A524;--code:#1C1C1C;color-scheme:dark}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:400 16px/1.55 ${SANS}}
code,.m{font-family:${MONO};font-size:13px}
.num,.figures dd,.g{font-variant-numeric:tabular-nums}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
a:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.wrap{max-width:calc(1120px + 2 * max(5vw,16px));margin:0 auto;padding:0 max(5vw,16px)}
.small{font-size:13px;color:var(--ink2);margin:8px 0 0}
.nb{display:inline-block;max-width:100%;overflow-wrap:anywhere}
.band{background:var(--field);color:#fff;padding:40px 0 48px}
.band code{color:#fff;font-size:14px}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,600px);gap:56px;align-items:start}
.lead,.board{min-width:0}
.meta{margin:0 0 20px;font-size:13px;color:#D4EAE0}
.grade{display:flex;align-items:center;gap:20px}
.g{font-size:120px;font-weight:900;line-height:.86;letter-spacing:-.04em}
.gl{display:flex;flex-direction:column;font-size:20px;line-height:1.3}
.gl b{font-weight:700}.gl span{color:#D4EAE0}
h1{font-size:clamp(34px,4.6vw,48px);font-weight:800;line-height:1.05;letter-spacing:-.02em;margin:28px 0 0;max-width:16ch}
.lede{margin:16px 0 0;max-width:46ch;color:#fff}
.figures{display:flex;flex-wrap:wrap;margin:28px 0 0;padding:0}
.figures div{display:flex;flex-direction:column;padding:0 24px 0 0;margin:0 24px 12px 0;border-right:1px solid rgba(255,255,255,.35);min-width:0}
.figures div:last-child{border-right:0;margin-right:0;padding-right:0}
.figures dd{margin:0;font-size:40px;font-weight:800;line-height:1;letter-spacing:-.02em}
.figures dt{font-size:13px;margin-top:8px;color:#D4EAE0}
.board{margin:0}
.board>svg{display:block;width:100%;height:auto}
.board text{font-family:${SANS}}.board .m{font-family:${MONO}}
.board .narrow{display:none}
.legend{list-style:none;margin:16px 0 0;padding:16px 0 0;border-top:1px solid rgba(255,255,255,.35);display:flex;flex-wrap:wrap;gap:8px 24px;font-size:13px;color:#D4EAE0}
.legend li{display:flex;align-items:center;gap:8px}
.legend svg{flex:none}
h2{font-size:24px;font-weight:700;line-height:1.2;margin:0 0 8px;letter-spacing:-.01em}
.block{padding:48px 0 8px}
.block+.block{border-top:1px solid var(--rule);margin-top:40px}
.sub{margin:0;color:var(--ink2);max-width:70ch}
.prose{max-width:70ch}
h3{font-size:16px;font-weight:700;margin:32px 0 8px}
h3 span{font-weight:400;color:var(--ink2);margin-left:6px}
.table{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:16px}
th{font-size:13px;font-weight:600;color:var(--ink2);text-align:left;padding:8px 16px 8px 0;border-bottom:1px solid var(--ink)}
td{padding:12px 16px 12px 0;border-bottom:1px solid var(--rule);vertical-align:top}
th:last-child,td:last-child{padding-right:0}
td code{overflow-wrap:break-word}
.where{width:280px}
.where code{display:block;color:var(--ink2);padding-top:3px}
.also{display:block;font-size:13px;color:var(--ink2);overflow-wrap:anywhere}
.finding p{margin:0;max-width:70ch}
.sev{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;margin-right:4px}
.sev:before{content:"";width:10px;height:10px;display:inline-block}
.sev.e:before{background:var(--err)}.sev.w:before{background:var(--warn);border-radius:50%}
.fix{color:var(--ink2);margin-top:4px!important}
td.rule{width:200px}
td.rule span{display:block;font-size:13px;color:var(--ink2)}
.num{text-align:right;white-space:nowrap}
.inv td,.comp td{padding:10px 16px 10px 0}
.plain{margin:16px 0 0;padding-left:20px;max-width:80ch}
.plain li{margin:4px 0}
footer{margin-top:56px;padding-top:24px;padding-bottom:48px;border-top:1px solid var(--rule)}
.lockup{display:flex;flex-wrap:wrap;gap:4px 16px;margin:0;font-size:13px}
.lockup b{font-weight:700}
@media (max-width:1000px){.grid{grid-template-columns:minmax(0,1fr);gap:40px}.board{max-width:640px}}
@media (max-width:560px){.band{padding:32px 0 40px}.g{font-size:96px}.figures{display:grid;grid-template-columns:1fr 1fr;gap:16px 24px}.figures div{padding:0;margin:0;border:0}.figures dd{font-size:32px}
.board .wide{display:none}.board .narrow{display:block}
table.findings,table.findings thead,table.findings tbody,table.findings tr,table.findings td{display:block}table.findings thead{display:none}
table.findings tr{border-bottom:1px solid var(--rule);padding:12px 0}table.findings td{border:0;padding:0;width:auto}
table.findings td.rule{display:flex;gap:8px;align-items:baseline;margin-top:6px}table.findings td.rule span{display:inline}
.inv th:nth-child(4),.inv td:nth-child(4),.inv th:nth-child(2),.inv td:nth-child(2){display:none}}
`;

export function renderHtml(...args) { return enhanceHtml(raw_renderHtml(...args)); }
