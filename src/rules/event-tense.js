import { endsInPastTense, followsConvention, isObjectAction, words } from '../naming.js';

/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA005', name: 'event-tense', severity: 'warning', category: 'naming',
    description: 'Object-action event names should end in a past-tense verb ("order_completed", not "complete_order").',
    docs: { rationale: 'An event records something that already happened. Past tense keeps names predictable and sortable by object.', fix: 'Put the object first and the past-tense action last: `report_exported`, `Order Completed`.' },
  },
  check({ model, report, planFile, settings }) {
    if (!isObjectAction(settings.convention)) return;
    const seen = new Set();
    for (const e of model.plan.events) {
      seen.add(e.name);
      if (e.status === 'deprecated') continue;
      if (words(e.name).length && followsConvention(e.name, settings.convention) && !endsInPastTense(e.name)) report({ message: `${e.name} does not end in a past-tense action`, hint: 'Name it object first, then what happened, in the past tense.', event: e.name, file: planFile, line: e.line, where: 'plan' });
    }
    // Near-miss names are reported by renamed-event; only check names with no plan counterpart.
    for (const name of model.unplanned) {
      if (seen.has(name) || !followsConvention(name, settings.convention) || endsInPastTense(name)) continue;
      const s = model.codeEvents.get(name).sites[0];
      report({ message: `${name} does not end in a past-tense action`, hint: 'Name it object first, then what happened, in the past tense.', event: name, file: s.file, line: s.line, col: s.col, where: 'code' });
    }
  },
};
