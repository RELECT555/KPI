import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, criterion, envelope, metric, summary } from '../../../../tests/metrics-fixtures';
import { MetricsPage } from './MetricsPage';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

function Search() {
  const [params] = useSearchParams();
  return <output data-testid="search">{params.toString()}</output>;
}

const page = (entry = '/metrics') =>
  renderApp(
    <MemoryRouter initialEntries={[entry]}>
      <MetricsPage />
      <Search />
    </MemoryRouter>,
  );

const base = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /projects': { body: [] },
  'GET /metrics/summary': { body: summary() },
};

test('lists metrics with their criteria and the distribution of fixed weights', async () => {
  stubApi({
    ...base,
    'GET /metrics': {
      body: [
        metric({ jobTitleIds: ['j1'], criteria: [criterion({ title: 'Нет дефектов', weight: 40 })] }),
        metric({
          id: 'm2',
          title: 'Результативность',
          criteria: [criterion({ id: 'c2', metricId: 'm2', kind: 'manual', title: 'Проекты', weight: null, weights: { s: 10, m: 15, l: 20 }, source: 'projects' })],
        }),
      ],
    },
  });
  page();

  expect(await screen.findByRole('button', { name: 'Качество работы' })).toBeInTheDocument();
  expect(screen.getByText('Назначена: Разработчик')).toBeInTheDocument();
  expect(screen.getByText('Нет дефектов')).toBeInTheDocument();
  expect(screen.getByText('S 10 · M 15 · L 20')).toBeInTheDocument();
  expect(await screen.findByText('Осталось распределить 60%. Публикация потребует ровно 100%.')).toBeInTheDocument();
  expect(screen.getByRole('meter', { name: 'Распределение весов' })).toHaveAttribute('aria-valuenow', '40');
});

test('create flow: the button opens the panel via ?metric=new, saving moves it to the new id', async () => {
  const created = metric({ id: 'm9', title: 'Командная работа', criteria: [] });
  const calls = stubApi({
    ...base,
    'GET /metrics': { body: [] },
    'POST /metrics': { status: 201, body: created },
    'GET /metrics/m9': { body: created },
  });
  page();

  fireEvent.click((await screen.findAllByRole('button', { name: 'Новая метрика' }))[0] as HTMLElement);
  expect(screen.getByTestId('search')).toHaveTextContent('metric=new');

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Командная работа' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Создать метрику' }));

  await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('metric=m9'));
  expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ title: 'Командная работа' });
  // Criteria can be added now.
  expect(await screen.findByRole('button', { name: 'Добавить критерий' })).toBeInTheDocument();
});

test('?metric=<id> opens that metric directly; closing drops the param', async () => {
  stubApi({ ...base, 'GET /metrics': { body: [metric()] }, 'GET /metrics/m1': { body: metric() } });
  page('/metrics?metric=m1');

  expect(await screen.findByLabelText('Название')).toHaveValue('Качество работы');
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent(/^$/));
});

test('empty: says so and offers to create', async () => {
  stubApi({ ...base, 'GET /metrics': { body: [] } });
  page();

  expect(await screen.findByText('Метрик пока нет')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /Новая метрика|Создать/ }).length).toBeGreaterThan(0);
});

test('error: an alert with a retry', async () => {
  let attempts = 0;
  stubApi({
    ...base,
    'GET /metrics': () => {
      attempts += 1;
      return attempts === 1 ? { status: 500, body: envelope('internal') } : { body: [metric()] };
    },
  });
  page();

  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить метрики');
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('button', { name: 'Качество работы' })).toBeInTheDocument();
});

test('no access and not found are the same screen', async () => {
  stubApi({
    ...base,
    'GET /access/me': { body: { actions: ['period.read'] } },
    'GET /metrics': { status: 403, body: envelope('access.forbidden') },
  });
  page();

  expect(await screen.findByText('Раздел недоступен')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Новая метрика' })).toBeNull();
});

test('published quarter: banner, and no way to create or open the editor', async () => {
  stubApi({
    ...base,
    'GET /metrics': { body: [metric()] },
    'GET /periods/current': { body: { id: 'p1', status: 'published', title: 'Q4 2026' } },
  });
  page();

  expect(await screen.findByText('Квартал опубликован')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Новая метрика' })).toBeNull();
});

test('an employee without metric.manage cannot open or create', async () => {
  stubApi({
    ...base,
    'GET /access/me': { body: { actions: ['period.read'] } },
    'GET /metrics': { body: [metric()] },
  });
  page();

  expect(await screen.findByText('Качество работы')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Качество работы' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Новая метрика' })).toBeNull();
});
