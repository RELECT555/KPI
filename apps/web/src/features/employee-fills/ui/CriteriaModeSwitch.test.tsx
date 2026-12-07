import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { MANAGER, criterion, envelope, metric } from '../../../../tests/metrics-fixtures';
import { CriteriaModeSwitch } from './CriteriaModeSwitch';
import { EmployeeSourceOption } from './EmployeeSourceOption';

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

const mode = (name: 'Задаю сам' | 'Добавляет сотрудник') => screen.findByRole('button', { name });
const sourceGroup = () => screen.queryByRole('group', { name: 'Откуда сотрудник берёт критерии' });
const source = (name: 'Свободный ввод' | 'Справочник «Проекты»') => screen.findByRole('button', { name });
const mount = () =>
  renderApp(
    <>
      <CriteriaModeSwitch metricId="m1" />
      <EmployeeSourceOption metricId="m1" />
    </>,
  );
const resetNeeded = { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 2, reviews: 2, items: 2 } }) };

test('a metric with only the manager\'s criteria: "I set them" is on and there is no source switch', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric() } });
  mount();

  expect(await mode('Задаю сам')).toHaveAttribute('aria-pressed', 'true');
  expect(await mode('Добавляет сотрудник')).toHaveAttribute('aria-pressed', 'false');
  expect(sourceGroup()).toBeNull();
});

test('switching to the employee creates one manual criterion named like the metric', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [] }) },
    'POST /metrics/m1/criteria': { status: 201, body: manual() },
  });
  mount();

  fireEvent.click(await mode('Добавляет сотрудник'));

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ kind: 'manual', title: 'Качество работы', description: '', source: 'free' });
});

test('a metric with a manual criterion: free text is on, and the directory position switches the source', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [manual()] }) },
    'PATCH /criteria/c2': { body: manual({ source: 'projects', version: 5 }) },
  });
  mount();

  expect(await mode('Добавляет сотрудник')).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByText(/выбирает для каждого S, M или L/)).toBeInTheDocument();
  expect(await source('Свободный ввод')).toHaveAttribute('aria-pressed', 'true');
  expect(await source('Справочник «Проекты»')).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(await source('Справочник «Проекты»'));

  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
    kind: 'manual',
    title: 'Проекты',
    description: '',
    source: 'projects',
    version: 4,
  });
});

test('a metric on the directory: that position is on with its own hint, clicking it again sends nothing, free text switches back', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [manual({ source: 'projects' })] }) },
    'PATCH /criteria/c2': { body: manual({ version: 5 }) },
  });
  mount();

  expect(await source('Справочник «Проекты»')).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByText(/выбирает проекты из справочника/)).toBeInTheDocument();
  fireEvent.click(await source('Справочник «Проекты»'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(calls.some((c) => c.method === 'PATCH')).toBe(false);

  fireEvent.click(await source('Свободный ввод'));
  await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ kind: 'manual', source: 'free', version: 4 });
});

test('switching back deletes the manual criterion; if employees already answered, the reset is asked first and then repeated', async () => {
  let attempt = 0;
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [manual()] }) },
    'DELETE /criteria/c2': () => {
      attempt += 1;
      return attempt === 1 ? resetNeeded : { status: 204 };
    },
  });
  mount();

  fireEvent.click(await mode('Задаю сам'));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Сбросить и сохранить' }));

  await waitFor(() => expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'DELETE')[0]?.path).toBe('/criteria/c2?version=4');
  expect(calls.filter((c) => c.method === 'DELETE')[1]?.path).toBe('/criteria/c2?version=4&confirmReset=true');
});

test('declining the reset leaves the mode as it was', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [manual()] }) },
    'DELETE /criteria/c2': resetNeeded,
  });
  mount();

  fireEvent.click(await mode('Задаю сам'));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Не менять' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  expect(await mode('Добавляет сотрудник')).toHaveAttribute('aria-pressed', 'true');
});

test('clicking the mode that is already on sends nothing', async () => {
  const calls = stubApi({ ...base, 'GET /metrics/m1': { body: metric() } });
  mount();

  fireEvent.click(await mode('Задаю сам'));

  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(calls.some((c) => c.method === 'POST' || c.method === 'DELETE')).toBe(false);
  expect(await mode('Задаю сам')).toHaveAttribute('aria-pressed', 'true');
});

test('without metric.manage the switch is absent from the DOM', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['period.read'] } }, 'GET /metrics/m1': { body: metric({ criteria: [manual()] }) } });
  mount();

  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(screen.queryByRole('group', { name: 'Кто задаёт критерии' })).toBeNull();
  expect(sourceGroup()).toBeNull();
});

test('a published quarter: the switch is absent from the DOM', async () => {
  stubApi({
    ...base,
    'GET /periods/current': { body: { id: 'p1', status: 'published', title: 'Q4 2026' } },
    'GET /metrics/m1': { body: metric({ criteria: [manual()] }) },
  });
  mount();

  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(screen.queryByRole('group', { name: 'Кто задаёт критерии' })).toBeNull();
  expect(sourceGroup()).toBeNull();
});

test('two quick clicks on the same mode send one request, not two manual criteria', async () => {
  let release = () => {};
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [] }) },
    'POST /metrics/m1/criteria': () => new Promise((resolve) => (release = () => resolve({ status: 201, body: manual() }))),
  });
  mount();

  const employee = await mode('Добавляет сотрудник');
  fireEvent.click(employee);
  fireEvent.click(employee);
  await new Promise((resolve) => setTimeout(resolve, 80));
  release();

  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
});

test('while the mode is changing the source cannot be changed: both calls would use the same version', async () => {
  let release = () => {};
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [manual()] }) },
    'DELETE /criteria/c2': () => new Promise((resolve) => (release = () => resolve({ status: 204 }))),
    'PATCH /criteria/c2': { body: manual({ source: 'projects', version: 5 }) },
  });
  mount();

  fireEvent.click(await mode('Задаю сам'));
  fireEvent.click(await source('Справочник «Проекты»'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  release();

  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
});
