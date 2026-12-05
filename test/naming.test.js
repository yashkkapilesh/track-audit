import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editDistance, endsInPastTense, followsConvention, nearMiss, resolveConvention, toConvention, words } from '../src/naming.js';

test('conventions', () => {
  assert.ok(followsConvention('order_completed', 'object_action'));
  assert.ok(!followsConvention('completed', 'object_action'));
  assert.ok(followsConvention('Order Completed', 'Object Action'));
  assert.ok(!followsConvention('Order completed', 'Object Action'));
  assert.ok(followsConvention('orderCompleted', 'camelCase'));
  assert.equal(resolveConvention('title case'), 'Object Action');
  assert.throws(() => resolveConvention('shouty'), /Unknown naming convention/);
});

test('words and conversion', () => {
  assert.deepEqual(words('ShareLinkCopied'), ['share', 'link', 'copied']);
  assert.deepEqual(words('Order Completed'), ['order', 'completed']);
  assert.equal(toConvention('ShareLinkCopied', 'snake_case'), 'share_link_copied');
  assert.equal(toConvention('order_completed', 'Object Action'), 'Order Completed');
});

test('past tense', () => {
  for (const n of ['order_completed', 'report_sent', 'user_signed_up', 'Payment Paid']) assert.ok(endsInPastTense(n), n);
  for (const n of ['complete_order', 'legacy_page_view', 'checkout_startd', 'news_feed']) assert.ok(!endsInPastTense(n), n);
});

test('edit distance and near misses', () => {
  assert.equal(editDistance('checkout_startd', 'checkout_started'), 1);
  assert.equal(editDistance('ab', 'ba'), 1);
  assert.deepEqual(nearMiss('Order Completed', 'order_completed'), { kind: 'format', distance: 0 });
  assert.equal(nearMiss('completed_order', 'order_completed')?.kind, 'reorder');
  assert.equal(nearMiss('checkout_startd', 'checkout_started')?.kind, 'typo');
  assert.equal(nearMiss('trial_expired', 'trial_ended'), null);
  assert.equal(nearMiss('a_viewed', 'b_viewed') , null);
});
