/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA013', name: 'undocumented-event', severity: 'off', category: 'plan',
    description: 'A planned event has no description (off by default).',
    docs: { rationale: 'Without a definition, two people will read the same event differently.', fix: 'Add one sentence: when exactly the event fires.' },
  },
  check({ model, report, planFile }) {
    for (const e of model.plan.events) if (!e.description && e.status !== 'deprecated') report({ message: `${e.name} has no description`, hint: 'Say in one sentence when exactly it fires.', event: e.name, file: planFile, line: e.line, where: 'plan' });
  },
};
