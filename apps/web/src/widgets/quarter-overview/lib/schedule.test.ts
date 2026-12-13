import { expect, test } from '@rstest/core';
import { daysLeft, formatDays, scheduleMonths } from './schedule';

const today = new Date(2026, 11, 7, 23, 30);

test('splits the quarter by month up to a deadline in the next quarter', () => {
  const months = scheduleMonths('2026-10-01', '2027-01-14', today);
  expect(months.map((m) => m.days)).toEqual([31, 30, 31, 14]);
  expect(months.map((m) => m.current)).toEqual([false, false, true, false]);
  expect(months.map((m) => m.elapsed)).toEqual([1, 1, 7 / 31, 0]);
});

test('before the start nothing has passed, after the deadline everything has', () => {
  expect(scheduleMonths('2027-01-01', '2027-03-31', today).every((m) => m.elapsed === 0 && !m.current)).toBe(true);
  expect(scheduleMonths('2026-07-01', '2026-09-20', today).every((m) => m.elapsed === 1 && !m.current)).toBe(true);
});

test('days to the deadline are calendar days', () => {
  expect(daysLeft('2026-12-08', today)).toBe(1);
  expect(daysLeft('2026-12-07', today)).toBe(0);
  expect(daysLeft('2026-12-01', today)).toBe(-6);
});

test('12 December is 19 days before the end of the quarter', () => {
  const december12 = new Date(2026, 11, 12);
  expect(daysLeft('2026-12-31', december12)).toBe(19);
  const months = scheduleMonths('2026-10-01', '2026-12-31', december12);
  expect(months.map((month) => month.days)).toEqual([31, 30, 31]);
  expect(months[2]?.elapsed).toBe(12 / 31);
});

test('the word agrees with the number', () => {
  const plain = (n: number, lng: string) => formatDays(n, lng).replace(/\s/g, ' ');
  expect([plain(1, 'ru'), plain(3, 'ru'), plain(38, 'ru')]).toEqual(['1 день', '3 дня', '38 дней']);
  expect([plain(1, 'en'), plain(38, 'en')]).toEqual(['1 day', '38 days']);
});
