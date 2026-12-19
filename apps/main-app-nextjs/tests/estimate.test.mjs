import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRICING } from '@/lib/directory/pricing';
import { costRange, monthlySaving, systemSizeFromBill } from '@/lib/tools/estimate';

test('the calculator quotes the price table', () => {
  for (const row of PRICING) {
    assert.deepEqual(costRange(row.kw), row.grossRange);
    const printed = Object.values(row.grossRange).map((n) => `₹${n.toLocaleString('en-IN')}`);
    assert.equal(row.gross, printed.join(' – '));
  }
});

test('sizes between and beyond the table', () => {
  assert.deepEqual(costRange(4), { low: 230_000, high: 285_000 });
  assert.deepEqual(costRange(20), { low: 1_100_000, high: 1_400_000 });
});

test('a bigger system never costs less', () => {
  for (let kw = 1; kw < 30; kw += 0.1) {
    assert.ok(costRange(kw + 0.1).low >= costRange(kw).low);
    assert.ok(costRange(kw + 0.1).high >= costRange(kw).high);
  }
});

test('monthly saving is never more than the bill', () => {
  assert.equal(monthlySaving(3, 10_000, 7), 2875);
  assert.equal(monthlySaving(3, 1500, 7), 1500);
});

test('system size from the bill, never below 1 kW', () => {
  assert.equal(systemSizeFromBill(2000, 8), 1.9);
  assert.equal(systemSizeFromBill(500, 8), 1);
});
