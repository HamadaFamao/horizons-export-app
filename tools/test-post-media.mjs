import test from 'node:test';
import assert from 'node:assert/strict';
import { nextViewCount } from '../src/lib/postMedia.js';

test('current cooldown RPC never turns a valid count into undefined', () => {
  assert.equal(nextViewCount(9, { success: true, incremented: true }), 10);
  assert.equal(nextViewCount(9, { success: true, incremented: false }), 9);
  assert.equal(nextViewCount(9, { success: true }), 9);
});
test('failed RPC leaves the displayed count unchanged', () => {
  assert.equal(nextViewCount(9, { success: false, error: 'not_authenticated' }), 9);
  assert.equal(nextViewCount(9, null), 9);
});
test('explicit totals take priority when supplied', () => {
  assert.equal(nextViewCount(9, { success: true, view_count: 0 }), 0);
  assert.equal(nextViewCount(9, { success: true, view_count: '12' }), 12);
  assert.equal(nextViewCount(9, { success: true, view_count: null }), 9);
});
