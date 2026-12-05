// SARIF 2.1.0 for GitHub code scanning: one result per call site, plan findings
// located in the plan file.

const DOCS = 'https://github.com/yashkkapilesh/track-audit/blob/main/docs/rules.md';

/** @param {string} name */
const pascal = (name) => name.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('');

/** @param {import('../audit.js').AuditResult} r */
export function renderSarif(r) {
  const rules = r.rules.map((rule) => ({
    id: rule.meta.id,
    name: pascal(rule.meta.name),
    shortDescription: { text: rule.meta.description },
    fullDescription: { text: rule.meta.docs.rationale },
    helpUri: `${DOCS}#${rule.meta.id.toLowerCase()}-${rule.meta.name}`,
    help: { text: `${rule.meta.docs.rationale}\n\nFix: ${rule.meta.docs.fix}`, markdown: `${rule.meta.docs.rationale}\n\n**Fix:** ${rule.meta.docs.fix}` },
    defaultConfiguration: { level: rule.meta.severity === 'error' ? 'error' : rule.meta.severity === 'off' ? 'none' : 'warning' },
    properties: { category: rule.meta.category, tags: ['analytics', 'tracking-plan', rule.meta.category] },
  }));
  const index = new Map(rules.map((x, i) => [x.id, i]));
  const results = [];
  for (const f of r.findings) {
    const locs = f.sites && f.sites.length ? f.sites.map((s) => ({ file: s.file, line: s.line, col: s.col })) : [{ file: f.file, line: f.line, col: f.col || 1 }];
    for (const l of locs) {
      /** @type {Record<string, any>} */
      const res = {
        ruleId: f.ruleId,
        level: f.severity === 'error' ? 'error' : 'warning',
        message: { text: f.hint ? `${f.message}. ${f.hint}` : f.message },
        locations: [{ physicalLocation: { artifactLocation: { uri: l.file, uriBaseId: f.where === 'plan' ? 'PLANROOT' : '%SRCROOT%' }, region: { startLine: l.line, startColumn: l.col } } }],
        partialFingerprints: { trackAudit: `${f.ruleId}:${l.file}:${f.event}:${f.property || ''}` },
      };
      if (index.has(f.ruleId)) res.ruleIndex = index.get(f.ruleId);
      results.push(res);
    }
  }
  const log = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'track-audit', semanticVersion: r.version, informationUri: 'https://github.com/yashkkapilesh/track-audit', rules } },
        originalUriBaseIds: { '%SRCROOT%': { description: { text: 'Scanned source root' } }, PLANROOT: { description: { text: 'Working directory of the tracking plan' } } },
        results,
        properties: { trackingHealth: { score: r.score.score, grade: r.score.grade } },
      },
    ],
  };
  return `${JSON.stringify(log, null, 2)}\n`;
}
