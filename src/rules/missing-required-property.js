/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA006', name: 'missing-required-property', severity: 'error', category: 'properties',
    description: 'A call site does not send a property the plan marks as required.',
    docs: { rationale: 'Breakdowns by a required property silently drop these events, so segments stop adding up.', fix: 'Pass the property at the call site, or make it optional in the plan.' },
  },
  check({ model, report }) {
    for (const c of model.checks) {
      if (c.kind !== 'missing-required') continue;
      report({ message: `${c.event} is missing required property ${c.property}`, hint: `Pass ${c.property} here, or mark it optional in the plan.`, event: c.event, property: c.property, file: c.site.file, line: c.line, col: c.col, where: 'code' });
    }
  },
};
