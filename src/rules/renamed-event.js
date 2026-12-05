const WHY = { format: 'the same words in a different spelling style', reorder: 'the same words in a different order', typo: 'a likely typo' };

/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA003', name: 'renamed-event', severity: 'error', category: 'continuity',
    description: 'Code fires a near-miss of a planned name (typo, reordered words or a different case style).',
    docs: { rationale: 'A near-miss name splits one event into two in the analytics tool, so every chart on the planned name undercounts.', fix: 'Use the planned name exactly. If the new name is intended, rename it in the plan and migrate the history.' },
  },
  check({ model, report }) {
    for (const l of model.links) {
      const ce = /** @type {import('../model.js').CodeEvent} */ (model.codeEvents.get(l.code));
      const s = ce.sites[0];
      const msg = l.planMatched
        ? `${l.code} also fires next to planned ${l.plan} (${WHY[l.kind]}), splitting the data`
        : `${l.code} fires instead of planned ${l.plan} (${WHY[l.kind]})`;
      report({ message: msg, hint: `Rename the call to ${l.plan}.`, event: l.code, planEvent: l.plan, file: s.file, line: s.line, col: s.col, where: 'code', sites: ce.sites, fix: l.plan });
    }
  },
};
