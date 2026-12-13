import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

test('lists metrics with their criteria and no distribution bar', async () => {
  const calls = stubApi({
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
  // One assignment list per card: a role chip for the first metric, the whole-team chip for the second.
  const [byRole, wholeTeam] = screen.getAllByRole('list', { name: 'Назначена' }) as [HTMLElement, HTMLElement];
  expect(within(byRole).getByText('Разработчик')).toBeInTheDocument();
  expect(within(wholeTeam).getByText('Вся команда')).toBeInTheDocument();
  expect(screen.getByText('Нет дефектов')).toBeInTheDocument();
  expect(screen.getByText('S 10 · M 15 · L 20')).toBeInTheDocument();
  // The weights are normalised, so there is no "100%" to fill and no bar that nags about it.
  expect(screen.queryByRole('meter')).toBeNull();
  expect(screen.queryByText(/100%/)).toBeNull();
  expect(calls.some((c) => c.path === '/metrics/summary')).toBe(false);
});

test('create flow: the button opens the panel via ?metric=new, one button creates the metric with its criteria and closes the panel', async () => {
  const created = metric({ id: 'm9', title: 'Командная работа', criteria: [] });
  const calls = stubApi({
    ...base,
    'GET /metrics': { body: [] },
    'POST /metrics': { status: 201, body: created },
    'POST /metrics/m9/criteria': { status: 201, body: criterion({ id: 'c9', metricId: 'm9', weight: 30 }) },
    'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 1 } },
  });
  page();

  fireEvent.click((await screen.findAllByRole('button', { name: 'Новая метрика' }))[0] as HTMLElement);
  expect(screen.getByTestId('search')).toHaveTextContent('metric=new');

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Командная работа' } });
  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Помощь коллегам' } });
  fireEvent.click((await screen.findAllByRole('button', { name: (accessibleName) => accessibleName.startsWith('M ') }))[0] as HTMLElement);
  fireEvent.click(await screen.findByRole('button', { name: 'Создать метрику' }));

  await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent(/^$/));
  expect(calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual(['/metrics', '/metrics/m9/criteria']);
});

test('create flow: a criterion that did not save leaves the metric open in its editor', async () => {
  const created = metric({ id: 'm9', title: 'Командная работа', criteria: [] });
  stubApi({
    ...base,
    'GET /metrics': { body: [] },
    'POST /metrics': { status: 201, body: created },
    'POST /metrics/m9/criteria': { status: 500, body: envelope('internal') },
    'GET /metrics/m9': { body: created },
    'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 1 } },
  });
  page('/metrics?metric=new');

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Командная работа' } });
  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Помощь коллегам' } });
  fireEvent.click((await screen.findAllByRole('button', { name: (accessibleName) => accessibleName.startsWith('M ') }))[0] as HTMLElement);
  fireEvent.click(await screen.findByRole('button', { name: 'Создать метрику' }));

  await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('metric=m9'));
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
