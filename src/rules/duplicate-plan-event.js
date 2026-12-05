import { normalize } from '../naming.js';

/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA012', name: 'duplicate-plan-event', severity: 'error', category: 'plan',
    description: 'The plan defines the same event twice, or two names that differ only in spelling style.',
    docs: { rationale: 'Two definitions of one event drift apart and nobody knows which one is right.', fix: 'Keep one definition and delete the other.' },
  },
  check({ model, report, planFile }) {
    /** @type {Map<string, import('../plan.js').PlanEvent>} */
    const seen = new Map();
    for (const e of model.plan.events) {
      const key = normalize(e.name);
      const first = seen.get(key);
      if (first) report({ message: first.name === e.name ? `${e.name} is defined twice in the plan` : `${e.name} duplicates ${first.name} in the plan`, hint: `Keep one definition (first at line ${first.line}).`, event: e.name, file: planFile, line: e.line, where: 'plan' });
      else seen.set(key, e);
    }
  },
};
