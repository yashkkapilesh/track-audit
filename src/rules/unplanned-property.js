/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA007', name: 'unplanned-property', severity: 'warning', category: 'properties',
    description: 'A call site sends a property the plan does not define for this event.',
    docs: { rationale: 'Undefined properties have no type or meaning; they drift between call sites and leak data you did not mean to collect.', fix: 'Add the property to the plan, or stop sending it. Set `allow_extra_properties: true` to turn this off.' },
  },
  check({ model, report, settings }) {
    if (settings.allowExtraProperties) return;
    for (const c of model.checks) {
      if (c.kind !== 'unplanned') continue;
      report({ message: `${c.event} sends ${c.property}, which the plan does not define`, hint: `Add ${c.property} to the plan for ${c.event}, or stop sending it.`, event: c.event, property: c.property, file: c.site.file, line: c.line, col: c.col, where: 'code' });
    }
  },
};
