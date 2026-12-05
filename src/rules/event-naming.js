import { CONVENTIONS, followsConvention, toConvention } from '../naming.js';

/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA004', name: 'event-naming', severity: 'warning', category: 'naming',
    description: 'Event name does not follow the naming convention of the plan.',
    docs: { rationale: 'Mixed conventions ("Signup Completed", "signup_completed", "signupCompleted") make events hard to find and easy to duplicate.', fix: 'Rename to the plan convention (set `convention:` in the plan; the default is detected from the plan).' },
  },
  check({ model, report, planFile, settings }) {
    const conv = settings.convention;
    if (conv === 'any') return;
    const label = CONVENTIONS[conv].label;
    for (const e of model.plan.events) {
      if (e.status !== 'deprecated' && !followsConvention(e.name, conv)) report({ message: `${e.name} does not follow ${label}`, hint: `Rename to ${toConvention(e.name, conv)}.`, event: e.name, file: planFile, line: e.line, where: 'plan' });
    }
    for (const name of [...model.unplanned, ...model.links.map((l) => l.code)]) {
      if (followsConvention(name, conv)) continue;
      const s = model.codeEvents.get(name).sites[0];
      report({ message: `${name} does not follow ${label}`, hint: `Rename to ${toConvention(name, conv)}.`, event: name, file: s.file, line: s.line, col: s.col, where: 'code' });
    }
  },
};
