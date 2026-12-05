/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA008', name: 'property-type', severity: 'error', category: 'properties',
    description: 'A literal property value has the wrong type or is not one of the allowed values.',
    docs: { rationale: 'A revenue sent as "49.00" cannot be summed; an enum value outside the list becomes its own segment.', fix: 'Send the planned type and one of the allowed values, or update the plan.' },
  },
  check({ model, report }) {
    for (const c of model.checks) {
      if (c.kind === 'type') report({ message: `${c.event}.${c.property} is ${c.actual}, the plan expects ${c.expected}`, hint: `Send ${c.property} as ${c.expected}.`, event: c.event, property: c.property, file: c.site.file, line: c.line, col: c.col, where: 'code' });
      else if (c.kind === 'enum') report({ message: `${c.event}.${c.property} is ${c.actual}, not one of ${c.expected}`, hint: `Use one of ${c.expected}, or add ${c.actual} to the plan.`, event: c.event, property: c.property, file: c.site.file, line: c.line, col: c.col, where: 'code' });
    }
  },
};
