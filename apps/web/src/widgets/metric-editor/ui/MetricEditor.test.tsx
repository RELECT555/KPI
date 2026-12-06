import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, criterion, envelope, metric, summary } from '../../../../tests/metrics-fixtures';
import { MetricEditor } from './MetricEditor';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const two = metric({
  criteria: [
    criterion({ id: 'c1', title: 'Первый', position: 0, weight: 30 }),
    criterion({ id: 'c2', title: 'Второй', position: 1, weight: 20 }),
  ],
});

const base = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /projects': { body: [] },
  'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 1 } },
  'GET /metrics/summary': { body: summary({ fixedTotal: 50, remaining: 50 }) },
  'GET /metrics/m1': { body: two },
};

const editor = () => renderApp(<MetricEditor metricId="m1" onCreated={() => {}} onClose={() => {}} />);

test('moves a criterion down: sends the whole new order with the metric version', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria/reorder': { status: 204 } });
  editor();

  fireEvent.click(await screen.findByRole('button', { name: 'Опустить критерий «Первый» ниже' }));

  await waitFor(() => expect(calls.some((c) => c.path.endsWith('/reorder'))).toBe(true));
  expect(calls.find((c) => c.path.endsWith('/reorder'))?.body).toEqual({ ids: ['c2', 'c1'], version: 3 });
});

test('the first criterion cannot move up and the last cannot move down', async () => {
  stubApi(base);
  editor();

  expect(await screen.findByRole('button', { name: 'Поднять критерий «Первый» выше' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Опустить критерий «Второй» ниже' })).toBeDisabled();
});

test('deleting a criterion confirms, then asks about the reset, then repeats with the flag', async () => {
  let attempt = 0;
  const calls = stubApi({
    ...base,
    'DELETE /criteria/c2': () => {
      attempt += 1;
      return attempt === 1
        ? { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 2, reviews: 2, items: 2 } }) }
        : { status: 204 };
    },
  });
  editor();

  fireEvent.click(await screen.findByRole('button', { name: 'Удалить критерий «Второй»' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Удалить' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Сбросить и сохранить' }));

  await waitFor(() => expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'DELETE')[1]?.path).toBe('/criteria/c2?version=1&confirmReset=true');
});

test('adds a criterion in place; the add form closes on cancel', async () => {
  stubApi(base);
  editor();

  fireEvent.click(await screen.findByRole('button', { name: 'Добавить критерий' }));
  expect(await screen.findByLabelText('Название критерия')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  await waitFor(() => expect(screen.queryByLabelText('Название критерия')).toBeNull());
});

test('a new metric explains that criteria come after it is created', async () => {
  stubApi(base);
  renderApp(<MetricEditor metricId="new" onCreated={() => {}} onClose={() => {}} />);

  expect(await screen.findByText('Критерии можно добавить после создания метрики.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Добавить критерий' })).toBeNull();
});

test('a published quarter: no add, edit, move or delete controls anywhere in the panel', async () => {
  stubApi({ ...base, 'GET /periods/current': { body: { id: 'p1', status: 'published' } } });
  editor();

  await screen.findByText('Первый');
  await waitFor(() => expect(screen.getAllByText('Квартал опубликован').length).toBeGreaterThan(0));
  for (const name of [/Добавить критерий/, /Изменить критерий/, /Удалить критерий/, /Опустить критерий/, /Удалить метрику/, 'Сохранить']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
});

test('a metric that is gone says so instead of an empty form', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { status: 404, body: envelope('metric.not_found') } });
  editor();

  expect(await screen.findByText('Метрика не найдена')).toBeInTheDocument();
});
