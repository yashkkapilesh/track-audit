import { CONVENTIONS, followsConvention, toConvention } from '../naming.js';

/** @type {import('./index.js').Rule} */
export default {
  meta: {
    id: 'TA009', name: 'property-naming', severity: 'warning', category: 'naming',
    description: 'Property name does not follow the property naming convention (snake_case by default).',
    docs: { rationale: '`cartValue` and `cart_value` become two columns in the warehouse.', fix: 'Rename to the plan convention (`property_convention:` in the plan).' },
  },
  check({ model, report, planFile, settings }) {
    const conv = settings.propertyConvention;
    if (conv === 'any') return;
    const seen = new Set();
    for (const e of model.plan.events) for (const p of e.properties) {
      if (seen.has(p.name)) continue;
      seen.add(p.name);
      if (!followsConvention(p.name, conv)) report({ message: `Property ${p.name} does not follow ${CONVENTIONS[conv].label}`, hint: `Rename to ${toConvention(p.name, conv)}.`, event: e.name, property: p.name, file: planFile, line: p.line, where: 'plan' });
    }
    for (const s of model.scan.sites) for (const p of s.props.entries) {
      if (seen.has(p.key)) continue;
      seen.add(p.key);
      if (!followsConvention(p.key, conv)) report({ message: `Property ${p.key} does not follow ${CONVENTIONS[conv].label}`, hint: `Rename to ${toConvention(p.key, conv)}.`, event: s.event || '', property: p.key, file: s.file, line: p.line || s.line, col: p.col || s.col, where: 'code' });
    }
  },
};
