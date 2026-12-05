/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA001', name: 'missing-event', severity: 'error', category: 'continuity',
    description: 'A planned event never fires in code.',
    docs: { rationale: 'Dashboards and funnels built on this event will stay empty, and nobody notices until a launch review.', fix: 'Instrument the event where the action completes, or mark it `status: planned` until it is built.' },
  },
  check({ model, report, planFile }) {
    for (const e of model.missing) {
      if (e.status === 'planned') continue;
      report({ message: `${e.name} is in the plan but never fires`, hint: 'Instrument it where the action completes, or mark it status: planned until it ships.', event: e.name, file: planFile, line: e.line, where: 'plan' });
    }
  },
};
