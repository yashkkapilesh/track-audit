/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA010', name: 'dynamic-event-name', severity: 'warning', category: 'continuity',
    description: 'The event name is built at runtime, so it cannot be checked against the plan.',
    docs: { rationale: 'Template-literal names (`search_${mode}`) create an open-ended set of events no plan can describe.', fix: 'Use one fixed name and move the variable part into a property, or a constant the scanner can resolve.' },
  },
  check({ model, report }) {
    for (const s of model.dynamic) {
      report({ message: `Event name ${s.dynamic} is built at runtime and cannot be traced`, hint: 'Use a fixed name and move the variable part into a property.', event: s.dynamic || '', file: s.file, line: s.line, col: s.col, where: 'code' });
    }
  },
};
