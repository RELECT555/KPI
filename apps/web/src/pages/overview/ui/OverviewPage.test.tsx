import { afterEach, expect, test } from '@rstest/core';
import { cleanup, screen } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { OverviewPage } from './OverviewPage';

afterEach(() => {
  cleanup();
  resetApp();
});

const base = {
  id: 'u',
  email: 'a@kpi.local',
  displayName: 'Алексей Громов',
  role: 'employee',
  isAdmin: false,
  departmentId: 'd',
  department: null,
  jobTitle: null,
};

test('shows the current quarter, its status and deadline', async () => {
  await useRussian();
  stubApi({
    'GET /users/me': {
      body: {
        ...base,
        currentPeriod: { id: 'p', year: 2026, quarter: 4, title: 'Q4 2026', status: 'active', deadline: '2026-12-20' },
      },
    },
  });
  renderApp(<OverviewPage />);
  expect(await screen.findByRole('heading', { name: 'Q4 2026' })).toBeInTheDocument();
  expect(screen.getByText('Идёт оценка')).toBeInTheDocument();
  expect(screen.getByText('Срок: 20 декабря 2026')).toBeInTheDocument();
});

test('a published quarter says so, in words', async () => {
  await useRussian();
  stubApi({
    'GET /users/me': {
      body: {
        ...base,
        currentPeriod: { id: 'p', year: 2026, quarter: 3, title: 'Q3 2026', status: 'published', deadline: '2026-09-20' },
      },
    },
  });
  renderApp(<OverviewPage />);
  expect(await screen.findByText('Итоги опубликованы')).toBeInTheDocument();
});

test('no quarter yet: an empty state with the next step', async () => {
  await useRussian();
  stubApi({ 'GET /users/me': { body: { ...base, currentPeriod: null } } });
  renderApp(<OverviewPage />);
  expect(await screen.findByText('Кварталов пока нет')).toBeInTheDocument();
});

test('loading shows a skeleton, not a bare screen', async () => {
  await useRussian();
  stubApi({ 'GET /users/me': () => new Promise(() => {}) });
  renderApp(<OverviewPage />);
  expect(screen.getByRole('status', { name: 'Загрузка' })).toBeInTheDocument();
});

test('a failed load is an alert with a retry', async () => {
  await useRussian();
  stubApi({ 'GET /users/me': { status: 500, body: { error: 'InternalError', code: 'internal', message: 'x', meta: {} } } });
  renderApp(<OverviewPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить данные');
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
});
