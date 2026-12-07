import { expect, test } from '@rstest/core';
import { daysUntil, formatDays, quarterElapsed } from './deadline';

const day = (iso: string) => new Date(`${iso}T12:00:00`);

test('counts the calendar days left, negative once the deadline has passed', () => {
  expect(daysUntil('2027-01-14', day('2026-12-21'))).toBe(24);
  expect(daysUntil('2027-01-14', day('2027-01-14'))).toBe(0);
  expect(daysUntil('2027-01-14', day('2027-01-17'))).toBe(-3);
});

test('the quarter is empty before it starts and full from the deadline on', () => {
  expect(quarterElapsed(2026, 4, '2027-01-14', day('2026-09-30'))).toBe(0);
  expect(quarterElapsed(2026, 4, '2027-01-14', day('2027-01-14'))).toBe(1);
  expect(quarterElapsed(2026, 4, '2027-01-14', day('2027-02-01'))).toBe(1);
});

test('the share grows with the days of the quarter that have passed', () => {
  // 1 Oct – 14 Jan is 106 days; on 1 Oct one day has passed, on 22 Nov 53.
  expect(quarterElapsed(2026, 4, '2027-01-14', day('2026-10-01'))).toBeCloseTo(1 / 106);
  expect(quarterElapsed(2026, 4, '2027-01-14', day('2026-11-22'))).toBeCloseTo(53 / 106);
});

test('a deadline before the start of the quarter reads as passed', () => {
  expect(quarterElapsed(2026, 4, '2026-09-01', day('2026-08-01'))).toBe(1);
});

test('days take their plural form from the language', () => {
  expect(formatDays(1, 'ru')).toBe('1 день');
  expect(formatDays(24, 'ru')).toBe('24 дня');
  expect(formatDays(24, 'en')).toBe('24 days');
});
