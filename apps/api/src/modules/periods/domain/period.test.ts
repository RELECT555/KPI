import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planPeriod } from './period.js';

test('the server computes name, dates and deadline from year and quarter', () => {
  const q1 = planPeriod(2026, 1);
  assert.ok(q1.ok);
  assert.deepEqual(q1.value, {
    year: 2026,
    quarter: 1,
    title: 'Q1 2026',
    startsOn: '2026-01-01',
    endsOn: '2026-03-31',
    deadlineOn: '2026-04-14',
  });
  const q2 = planPeriod(2026, 2);
  assert.ok(q2.ok);
  assert.deepEqual([q2.value.startsOn, q2.value.endsOn, q2.value.deadlineOn], ['2026-04-01', '2026-06-30', '2026-07-14']);
  const q3 = planPeriod(2026, 3);
  assert.ok(q3.ok);
  assert.deepEqual([q3.value.startsOn, q3.value.endsOn], ['2026-07-01', '2026-09-30']);
});

test('the deadline of the fourth quarter rolls into the next year', () => {
  const q4 = planPeriod(2026, 4);
  assert.ok(q4.ok);
  assert.deepEqual([q4.value.endsOn, q4.value.deadlineOn], ['2026-12-31', '2027-01-14']);
});

test('a leap year changes nothing for the first quarter: 31 March, deadline 14 April', () => {
  const leap = planPeriod(2028, 1);
  assert.ok(leap.ok);
  assert.equal(leap.value.endsOn, '2028-03-31');
  assert.equal(leap.value.deadlineOn, '2028-04-14');
});

test('a year or a quarter out of range is period.invalid with the field named', () => {
  for (const [year, quarter, field] of [
    [1999, 1, 'year'],
    [2101, 1, 'year'],
    [2026.5, 1, 'year'],
    [2026, 0, 'quarter'],
    [2026, 5, 'quarter'],
    [2026, 1.5, 'quarter'],
  ] as const) {
    const res = planPeriod(year, quarter);
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'period.invalid');
    assert.deepEqual(res.error.context, { field });
  }
});
