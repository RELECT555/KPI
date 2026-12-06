import { expect, test } from '@rstest/core';
import { formatDate } from './formatDate';

test('formats a calendar date in each interface language', () => {
  expect(formatDate('2026-12-20', 'ru')).toBe('20 декабря 2026');
  expect(formatDate('2026-12-20', 'en')).toBe('December 20, 2026');
});

test('does not shift the day with the time zone', () => {
  expect(formatDate('2026-01-01', 'ru')).toBe('1 января 2026');
});
