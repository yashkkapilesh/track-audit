import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeTypes, parsePlan } from '../src/plan.js';

test('YAML list plan with property maps, required and enums', () => {
  const p = parsePlan(`convention: object_action\nevents:\n  - name: order_completed\n    properties:\n      revenue: { type: number, required: true }\n      currency: { type: string, enum: [USD, EUR] }\n      coupon: string\n`, 'yaml');
  assert.equal(p.settings.convention, 'object_action');
  const e = p.events[0];
  assert.equal(e.line, 3);
  assert.deepEqual(e.properties.map((x) => [x.name, x.types[0], x.required]), [['revenue', 'number', true], ['currency', 'string', false], ['coupon', 'string', false]]);
  assert.deepEqual(e.properties[1].enum, ['USD', 'EUR']);
});

test('map-of-events plan, statuses and event-level required list', () => {
  const p = parsePlan(`events:\n  a_viewed:\n    status: planned\n  b_viewed:\n    deprecated: true\n  c_viewed:\n    required: [x]\n    properties: [x, y]\n`, 'yaml');
  assert.deepEqual(p.events.map((e) => e.status), ['planned', 'deprecated', 'active']);
  assert.deepEqual(p.events[2].properties.map((x) => x.required), [true, false]);
});

test('JSON schema style properties and Segment Protocols export', () => {
  const p = parsePlan(JSON.stringify({ rules: { events: [{ name: 'Order Completed', rules: { properties: { properties: { type: 'object', properties: { revenue: { type: ['number', 'null'] } }, required: ['revenue'] } } } }] } }), 'json');
  assert.equal(p.events[0].name, 'Order Completed');
  assert.deepEqual(p.events[0].properties[0].types, ['number', 'null']);
  assert.equal(p.events[0].properties[0].required, true);
  assert.equal(p.events[0].line, 1);
});

test('CSV plan, one row per property', () => {
  const p = parsePlan('event,property,type,required,enum,description\nsignup_completed,method,string,yes,email|google,How they signed up\nsignup_completed,plan,string,,,\nreport_exported,,,,,Export clicked\n', 'csv');
  assert.equal(p.events.length, 2);
  assert.deepEqual(p.events[0].properties[0].enum, ['email', 'google']);
  assert.equal(p.events[0].properties[0].required, true);
  assert.equal(p.events[1].description, 'Export clicked');
  assert.equal(p.events[1].line, 4);
});

test('detects the convention when the plan does not set one', () => {
  assert.equal(parsePlan('events:\n  - name: Order Completed\n  - name: Signup Started\n', 'yaml').settings.convention, 'Object Action');
  assert.equal(parsePlan('events: [a_viewed, b_clicked]\n', 'yaml').settings.convention, 'object_action');
});

test('type aliases', () => {
  assert.deepEqual(normalizeTypes('int'), ['number']);
  assert.deepEqual(normalizeTypes('bool|null'), ['boolean', 'null']);
  assert.deepEqual(normalizeTypes('any'), []);
});

test('a plan without events reports a problem', () => {
  assert.equal(parsePlan('version: 1\n', 'yaml').problems.length, 1);
});
