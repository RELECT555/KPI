import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { ReadinessPanel } from './ReadinessPanel';

const PERIOD = {
  id: 'p1',
  year: 2026,
  quarter: 4,
  title: 'Q4 2026',
  startsOn: '2026-10-01',
  endsOn: '2026-12-31',
  deadlineOn: '2026-12-20',
  status: 'active',
  publishedAt: null,
  version: 3,
};

const member = (employeeId: string, status: 'draft' | 'submitted' | 'reviewed') => ({
  reviewId: `r-${employeeId}`,
  employeeId,
  displayName: employeeId,
  jobTitle: { id: 'dev', name: 'Разработчик' },
  status,
  returned: false,
  scored: 0,
  total: 4,
  percent: null,
});

const mount = () =>
  renderApp(
    <MemoryRouter>
      <ReadinessPanel periodId="p1" />
    </MemoryRouter>,
  );

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

test('not ready: the first reason, how far the review has got, a link to fix it and a disabled «Опубликовать»', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ['period.publish'] } },
    'GET /periods/p1': { body: PERIOD },
    'GET /periods/p1/reviews': { body: [member('e1', 'reviewed'), member('e2', 'submitted'), member('e3', 'draft'), member('e4', 'draft')] },
    'GET /periods/p1/readiness': {
      body: { ready: false, reason: 'review_not_reviewed', action: 'review', employeeId: 'e2', employeeName: 'Мария Ковалёва' },
    },
  });
  mount();

  expect(await screen.findByText('Завершите оценку сотрудника Мария Ковалёва.')).toBeInTheDocument();
  // One of four reviewed: the number and the bar say the same thing.
  expect(await screen.findByText('Проверено 1 из 4')).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'Доля проверенных оценок' })).toHaveAttribute('aria-valuenow', '25');
  expect(screen.getByRole('link', { name: 'Открыть оценку' })).toHaveAttribute('href', '/team/e2');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeDisabled());
  expect(screen.getByRole('button', { name: 'Опубликовать' })).toHaveAttribute('aria-describedby', 'publish-reason');
});

test('ready: the button asks for confirmation, then publishes with the period version', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ['period.publish'] } },
    'GET /periods/p1': { body: PERIOD },
    'GET /periods/p1/readiness': { body: { ready: true } },
    'POST /periods/p1/publish': { body: { ...PERIOD, status: 'published', version: 4 } },
  });
  mount();

  const publish = await screen.findByRole('button', { name: 'Опубликовать' });
  await waitFor(() => expect(publish).toBeEnabled());
  fireEvent.click(publish);

  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText(/Отменить публикацию нельзя/)).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);

  fireEvent.click(within(dialog).getByRole('button', { name: 'Опубликовать итоги' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  const post = calls.find((c) => c.method === 'POST');
  expect(post?.body).toEqual({ version: 3 });
});

test('without period.publish the panel is absent from the DOM', async () => {
  const calls = stubApi({ 'GET /access/me': { body: { actions: ['period.read'] } } });
  const { container } = mount();
  await waitFor(() => expect(calls.some((c) => c.path === '/access/me')).toBe(true));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(container.querySelector('section')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Опубликовать' })).toBeNull();
  expect(calls.some((c) => c.path.includes('readiness'))).toBe(false);
});
