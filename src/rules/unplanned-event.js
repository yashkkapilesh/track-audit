import { plural } from '../words.js';

/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA002', name: 'unplanned-event', severity: 'error', category: 'continuity',
    description: 'Code fires an event that is not in the tracking plan.',
    docs: { rationale: 'Unplanned events have no owner or definition, pile up in the analytics tool and get misread.', fix: 'Add the event to the plan with a description and properties, or remove the call.' },
  },
  check({ model, report }) {
    for (const name of model.unplanned) {
      const ce = /** @type {import('../model.js').CodeEvent} */ (model.codeEvents.get(name));
      const s = ce.sites[0];
      report({ message: `${name} fires in ${plural(ce.sites.length, 'place')} but is not in the plan`, hint: 'Add it to the plan with a description and its properties, or remove the call.', event: name, file: s.file, line: s.line, col: s.col, where: 'code', sites: ce.sites });
    }
  },
};
