import { afterEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { PublishedResult } from '@/entities/result';
import { renderApp, resetApp, stubApi, useRussian, type Stub } from '../../../../tests/harness';
import { MyResultPage } from './MyResultPage';

afterEach(() => {
  cleanup();
  resetApp();
});

const period = (id: string, title: string, status: 'active' | 'published') => ({
  id,
  year: 2026,
  quarter: id === 'p4' ? 4 : 3,
  title,
  startsOn: id === 'p4' ? '2026-10-01' : '2026-07-01',
  endsOn: id === 'p4' ? '2026-12-31' : '2026-09-30',
  deadlineOn: '2026-12-20',
  status,
  publishedAt: status === 'published' ? '2026-10-02T09:30:00.000Z' : null,
  version: 1,
});

const published: PublishedResult = {
  published: true,
  periodId: 'p3',
  total: 91.4,
  formulaVersion: 'weighted-v1',
  perMetric: [{ metricId: 'm1', title: 'Качество работы', score: 91.4, weightPercent: 100, contribution: 91.4 }],
  items: [
    { criterionId: 'c1', metricId: 'm1', criterionTitle: 'Сроки', title: null, projectName: null, size: null, weight: 15, selfScore: 70, managerScore: 80 },
    { criterionId: 'c2', metricId: 'm1', criterionTitle: 'Релизы', title: 'Релиз Альфы', projectName: null, size: 'L', weight: 20, selfScore: null, managerScore: 100 },
  ],
  selfComment: 'Мой комментарий',
  managerComment: 'Комментарий руководителя',
  publishedAt: '2026-10-02T09:30:00.000Z',
};

const stub = (extra: Stub): Stub => ({
  'GET /periods/current': { body: period('p4', 'Q4 2026', 'active') },
  'GET /periods': { body: { items: [period('p4', 'Q4 2026', 'active'), period('p3', 'Q3 2026', 'published')], nextCursor: null } },
  'GET /periods/p3': { body: period('p3', 'Q3 2026', 'published') },
  ...extra,
});

function renderAt(url: string) {
  return renderApp(
    <MemoryRouter initialEntries={[url]}>
      <MyResultPage />
    </MemoryRouter>,
  );
}

test('before publication the page says "after publication": a lock, no number, no percentage', async () => {
  await useRussian();
  stubApi(stub({ 'GET /periods/p4/results/me': { body: { published: false, reviewStatus: 'submitted' } } }));
  renderAt('/result');
  expect(await screen.findByText('Итог появится после публикации')).toBeInTheDocument();
  expect(screen.getByText('На проверке')).toBeInTheDocument();
  expect(screen.queryByText(/%/)).toBeNull();
  expect(screen.queryByText('Процент премии')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
});

test('a published result shows the percentage, the manager scores per item and both comments', async () => {
  await useRussian();
  stubApi(stub({ 'GET /periods/p3/results/me': { body: published } }));
  renderAt('/result?period=p3');

  expect(await screen.findByText('91,4%', { selector: 'span' })).toBeInTheDocument();
  expect(screen.getByText('Процент премии')).toBeInTheDocument();
  const items = screen.getByRole('table', { name: /Позиции метрики «Качество работы»/ });
  expect(within(items).getByText('Релиз Альфы')).toBeInTheDocument();
  expect(within(items).getByText('Размер L')).toBeInTheDocument();
  expect(within(items).getByText('100')).toBeInTheDocument();
  // Self-assessment that was left empty is a dash, not a zero.
  expect(within(items).getAllByText('—')).toHaveLength(1);
  expect(screen.getByText('Комментарий руководителя', { selector: 'p' })).toBeInTheDocument();
  expect(screen.getByText('Мой комментарий')).toBeInTheDocument();
  // A past quarter is announced as read-only history.
  expect(screen.getByText('Прошлый квартал')).toBeInTheDocument();
});

test('a manager score of zero is drawn as 0, not as an empty cell', async () => {
  await useRussian();
  const zero: PublishedResult = { ...published, items: [{ ...published.items[0]!, managerScore: 0 }] };
  stubApi(stub({ 'GET /periods/p3/results/me': { body: zero } }));
  renderAt('/result?period=p3');
  const items = await screen.findByRole('table', { name: /Позиции метрики/ });
  expect(within(items).getByText('0')).toBeInTheDocument();
});

test('the quarter picker switches to a past quarter through ?period=', async () => {
  await useRussian();
  stubApi(
    stub({
      'GET /periods/p4/results/me': { body: { published: false, reviewStatus: 'draft' } },
      'GET /periods/p3/results/me': { body: published },
    }),
  );
  renderAt('/result');
  const picker = await screen.findByLabelText('Квартал');
  await screen.findByText('Итог появится после публикации');
  fireEvent.change(picker, { target: { value: 'p3' } });
  expect(await screen.findByText('91,4%', { selector: 'span' })).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('Итог появится после публикации')).toBeNull());
});

test('no quarters, not a participant and a failing server are three different states', async () => {
  await useRussian();
  stubApi({ 'GET /periods/current': { status: 404, body: { error: 'NotFound', code: 'period.not_found', message: 'x', meta: {} } }, 'GET /periods': { body: { items: [], nextCursor: null } } });
  renderAt('/result');
  expect(await screen.findByText('Кварталов пока нет')).toBeInTheDocument();
  cleanup();
  resetApp();

  stubApi(stub({ 'GET /periods/p4/results/me': { status: 404, body: { error: 'NotFound', code: 'results.not_found', message: 'x', meta: {} } } }));
  renderAt('/result');
  expect(await screen.findByText('Вас нет в этом квартале')).toBeInTheDocument();
  cleanup();
  resetApp();

  stubApi(stub({ 'GET /periods/p4/results/me': { status: 500, body: { error: 'InternalError', code: 'internal', message: 'x', meta: {} } } }));
  renderAt('/result');
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить результат');
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
});
