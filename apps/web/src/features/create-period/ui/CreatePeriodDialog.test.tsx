import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { CreatePeriodDialog } from './CreatePeriodDialog';

const published = (year: number, quarter: number) => ({
  id: 'p',
  year,
  quarter,
  title: `Q${quarter} ${year}`,
  startsOn: '',
  endsOn: '',
  deadlineOn: '',
  status: 'published',
  publishedAt: null,
  version: 2,
});

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

test('suggests the quarter after the newest one and sends year and quarter', async () => {
  const calls = stubApi({
    'GET /periods': { body: { items: [published(2026, 4)], nextCursor: null } },
    'POST /periods': { status: 201, body: { ...published(2027, 1), status: 'active' } },
  });
  renderApp(<CreatePeriodDialog open onOpenChange={() => {}} />);

  await waitFor(() => expect(screen.getByLabelText('Год')).toHaveValue(2027));
  expect(screen.getByRole('button', { name: 'Q1' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(screen.getByRole('button', { name: 'Q3' }));
  fireEvent.click(screen.getByRole('button', { name: 'Создать квартал' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ year: 2027, quarter: 3 });
});

test('a server refusal is shown inside the dialog in words', async () => {
  stubApi({
    'GET /periods': { body: { items: [], nextCursor: null } },
    'POST /periods': { status: 409, body: { error: 'Conflict', code: 'period.active_exists', message: 'x', meta: {} } },
  });
  renderApp(<CreatePeriodDialog open onOpenChange={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Создать квартал' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Активный квартал уже есть');
});

test('a year out of range is flagged and nothing is sent', async () => {
  const calls = stubApi({ 'GET /periods': { body: { items: [], nextCursor: null } } });
  renderApp(<CreatePeriodDialog open onOpenChange={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Год'), { target: { value: '1850' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать квартал' }));
  await new Promise((r) => setTimeout(r, 300));
  expect(await screen.findByText('Укажите год от 2000 до 2100.')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});
