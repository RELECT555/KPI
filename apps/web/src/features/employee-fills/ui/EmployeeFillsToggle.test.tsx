import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { MANAGER, criterion, envelope, metric } from '../../../../tests/metrics-fixtures';
import { EmployeeFillsToggle } from './EmployeeFillsToggle';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const manual = (over = {}) =>
  criterion({ id: 'c2', kind: 'manual', title: 'Проекты', weight: null, weights: { s: 10, m: 15, l: 20 }, source: 'free', version: 4, ...over });

const base = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
};

const box = () => screen.findByRole('checkbox', { name: /Сотрудник сам добавляет критерии/ });
const mount = () => renderApp(<EmployeeFillsToggle metricId="m1" />);

test('a metric with only the manager\'s criteria: the box is off and there is no projects option', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric() } });
  mount();

  expect(await box()).toHaveAttribute('aria-checked', 'false');
  expect(screen.queryByRole('checkbox', { name: 'Сотрудник выбирает проект из справочника' })).toBeNull();
});

test('ticking creates one manual criterion named like the metric', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [] }) },
    'POST /metrics/m1/criteria': { status: 201, body: manual() },
  });
  mount();

  fireEvent.click(await box());

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ kind: 'manual', title: 'Качество работы', description: '', source: 'free' });
});

test('a metric with a manual criterion shows the box on, and the projects option switches its source', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [manual()] }) },
    'PATCH /criteria/c2': { body: manual({ source: 'projects', version: 5 }) },
  });
  mount();

  expect(await box()).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Сотрудник выбирает проект из справочника' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
    kind: 'manual',
    title: 'Проекты',
    description: '',
    source: 'projects',
    version: 4,
  });
});

test('unticking deletes the manual criterion; if employees already answered, the reset is asked first and then repeated', async () => {
  let attempt = 0;
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [manual()] }) },
    'DELETE /criteria/c2': () => {
      attempt += 1;
      return attempt === 1
        ? { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 2, reviews: 2, items: 2 } }) }
        : { status: 204 };
    },
  });
  mount();

  fireEvent.click(await box());
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Сбросить и сохранить' }));

  await waitFor(() => expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'DELETE')[0]?.path).toBe('/criteria/c2?version=4');
  expect(calls.filter((c) => c.method === 'DELETE')[1]?.path).toBe('/criteria/c2?version=4&confirmReset=true');
});

test('without metric.manage the box is absent from the DOM', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['period.read'] } }, 'GET /metrics/m1': { body: metric() } });
  mount();

  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(screen.queryByRole('checkbox')).toBeNull();
});

test('a published quarter: the box is absent from the DOM', async () => {
  stubApi({ ...base, 'GET /periods/current': { body: { id: 'p1', status: 'published', title: 'Q4 2026' } }, 'GET /metrics/m1': { body: metric() } });
  mount();

  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(screen.queryByRole('checkbox')).toBeNull();
});
