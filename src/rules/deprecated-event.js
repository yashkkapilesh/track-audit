/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA011', name: 'deprecated-event', severity: 'warning', category: 'continuity',
    description: 'Code still fires an event the plan marks as deprecated.',
    docs: { rationale: 'Deprecated events keep costing volume and keep confusing people who find them in the analytics tool.', fix: 'Remove the call or move it to the replacement event.' },
  },
  check({ model, report }) {
    for (const name of model.exact) {
      const pe = model.planByName.get(name);
      if (!pe || pe.status !== 'deprecated') continue;
      const ce = model.codeEvents.get(name);
      const s = ce.sites[0];
      report({ message: `${name} is deprecated in the plan but still fires`, hint: 'Remove the call or switch to the replacement event.', event: name, file: s.file, line: s.line, col: s.col, where: 'code', sites: ce.sites });
    }
  },
};
