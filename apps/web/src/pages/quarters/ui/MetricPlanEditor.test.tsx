import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { envelope, metric } from '../../../../tests/metrics-fixtures';
import type { Period } from '@/entities/period';
import { MetricPlanEditor } from './MetricPlanEditor';

const period: Period = {
  id: 'p1', departmentId: 'd1', title: 'Q1 2026', year: 2026, quarter: 1,
  startsOn: '2026-01-01', endsOn: '2026-03-31', deadlineOn: '2026-04-14', status: 'active', publishedAt: null, version: 1,
};

beforeEach(async () => { await useRussian(); });
afterEach(() => { cleanup(); resetApp(); });

test('buttons allow adding and removing metrics and a destructive save requires confirmation', async () => {
  let version = 1;
  let selected: string[] = [];
  const calls = stubApi({
    'GET /metrics': { body: [metric({ id: 'm1', title: 'Качество' }), metric({ id: 'm2', title: 'Скорость' })] },
    'GET /periods/p1/metrics': () => ({ body: { version, metrics: selected.map((id) => ({ id, title: id === 'm1' ? 'Качество' : 'Скорость' })) } }),
    'PUT /periods/p1/metrics': async (request) => {
      const body = await request.json() as { confirmReset: boolean; metricIds: string[] };
      if (!body.confirmReset) return { status: 409, body: envelope('period.plan_reset_confirmation_required') };
      selected = body.metricIds;
      version += 1;
      return { body: { version } };
    },
  });
  renderApp(<MetricPlanEditor period={period} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить метрику Качество в план' }));
  fireEvent.click(screen.getByRole('button', { name: 'Добавить метрику Скорость в план' }));
  fireEvent.click(screen.getByRole('button', { name: 'Убрать метрику Скорость из плана' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить план' }));
  expect(await screen.findByText('Изменить план и сбросить оценки?')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить и сохранить' }));
  await waitFor(() => expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
    { version: 1, metricIds: ['m1'], confirmReset: false },
    { version: 1, metricIds: ['m1'], confirmReset: true },
  ]));
});

test('published plan displays the snapshot and has no edit controls', async () => {
  stubApi({ 'GET /periods/p1/metrics': { body: { version: 2, metrics: [{ id: 'm1', title: 'Снимок' }] } } });
  renderApp(<MetricPlanEditor period={{ ...period, status: 'published' }} />);
  expect(await screen.findByText('Снимок')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сохранить план' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Убрать/ })).toBeNull();
});

test('the catalog is available alongside the plan', async () => {
  stubApi({ 'GET /metrics': { body: [metric()] }, 'GET /periods/p1/metrics': { body: { version: 1, metrics: [] } } });
  renderApp(<MetricPlanEditor period={period} />);
  expect(await screen.findByRole('textbox', { name: 'Поиск метрики' })).toBeInTheDocument();
  expect(screen.getByTestId('plan-canvas')).toBeInTheDocument();
});

test('dragging a metric between the catalog and the plan adds and removes it', async () => {
  stubApi({
    'GET /metrics': { body: [metric({ id: 'm1', title: 'Качество' })] },
    'GET /periods/p1/metrics': { body: { version: 1, metrics: [] } },
  });
  renderApp(<MetricPlanEditor period={period} />);
  const add = await screen.findByRole('button', { name: 'Добавить метрику Качество в план' });
  const card = add.closest('li');
  const target = screen.getByTestId('plan-canvas');
  expect(card).not.toBeNull();
  expect(target).not.toBeNull();
  let dragged = '';
  const dataTransfer = { setData: (_type: string, value: string) => { dragged = value; }, getData: () => dragged };
  fireEvent.dragStart(card as HTMLElement, { dataTransfer });
  fireEvent.drop(target as HTMLElement, { dataTransfer });
  const remove = screen.getByRole('button', { name: 'Убрать метрику Качество из плана' });
  const source = remove.closest('li');
  const catalogTarget = screen.getByText('Каталог метрик').closest('aside');
  fireEvent.dragStart(source as HTMLElement, { dataTransfer });
  fireEvent.drop(catalogTarget as HTMLElement, { dataTransfer });
  expect(screen.getByRole('button', { name: 'Добавить метрику Качество в план' })).toBeInTheDocument();
});
