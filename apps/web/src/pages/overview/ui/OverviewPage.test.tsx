import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian, type Stub } from '../../../../tests/harness';
import { OverviewPage } from './OverviewPage';

beforeEach(useRussian);

afterEach(() => {
  cleanup();
  resetApp();
});

const MANAGER = ['period.read', 'period.create', 'period.publish', 'review.score', 'results.read.department', 'results.export'];
const EMPLOYEE = ['period.read', 'review.self.write', 'results.read.own'];

const period = {
  id: 'p', departmentId: 'd', year: 2026, quarter: 4, title: 'Q4 2026', startsOn: '2026-10-01', endsOn: '2026-12-31',
  deadlineOn: '2027-01-14', status: 'active', publishedAt: null, version: 1,
};
const published = { ...period, status: 'published', publishedAt: '2027-01-10T09:00:00.000Z' };

const member = (employeeId: string, displayName: string, status: string, over: object = {}) => ({
  reviewId: `r-${employeeId}`, employeeId, displayName, jobTitle: { id: 'j', name: 'Разработчик' }, status, returned: false,
  scored: 0, total: 4, percent: null, version: 1, ...over,
});
const own = (status: string, selfScore: number | null, returnReason: string | null = null) => ({
  id: 'r', periodId: 'p', status, periodStatus: 'active', version: 1, returnReason, selfComment: '',
  metrics: [
    {
      id: 'm', title: 'Качество работы', description: '',
      criteria: [80, selfScore].map((score, i) => ({
        id: `c${i}`, title: 'Код', description: '', kind: 'fixed', weight: 10, projectName: null,
        item: { id: `i${i}`, title: null, projectId: null, size: null, selfScore: score },
      })),
    },
  ],
});

function open(actions: string[], current: object, stub: Stub = {}) {
  const calls = stubApi({ 'GET /access/me': { body: { actions } }, 'GET /periods/current': { body: current }, 'GET /periods/p': { body: current }, ...stub });
  renderApp(
    <MemoryRouter>
      <OverviewPage />
    </MemoryRouter>,
  );
  return calls;
}

const notReviewed = { body: { ready: false, reason: 'review_not_reviewed', action: 'review', employeeId: 'a', employeeName: 'Анна' } };

const rowsOf = () => within(screen.getByRole('list', { name: 'Сотрудники квартала' })).getAllByRole('listitem');

test('the manager sees the next review, and the team sorted by whose turn it is', async () => {
  const calls = open(MANAGER, period, {
    'GET /periods/p/readiness': notReviewed,
    'GET /periods/p/reviews': {
      body: [
        member('c', 'Вера Лис', 'reviewed', { scored: 4, percent: 91.4 }),
        member('a', 'Анна Белова', 'draft', { returned: true }),
        member('b', 'Борис Ким', 'submitted', { scored: 2, percent: 55 }),
      ],
    },
  });
  expect(await screen.findByText('Ждут вашей проверки: 1')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Оценить' })).toHaveAttribute('href', '/team/b');

  const [first, second, third] = rowsOf() as [HTMLElement, HTMLElement, HTMLElement];
  // The manager's turn first; a percent computed from the scores so far says it is preliminary.
  expect(first).toHaveTextContent('Борис Ким');
  expect(first).toHaveTextContent('На проверке');
  expect(first).toHaveTextContent('2 из 4');
  expect(first).toHaveTextContent('55,0%');
  expect(first).toHaveTextContent('предв.');
  expect(second).toHaveTextContent('Анна Белова');
  expect(second).toHaveTextContent('На доработке');
  expect(second).toHaveTextContent('—');
  expect(third).toHaveTextContent('Вера Лис');
  expect(third).toHaveTextContent('Проверено');
  expect(third).toHaveTextContent('91,4%');
  expect(third.textContent).not.toContain('предв.');
  // The viewer has no review of their own: nothing asks for it.
  expect(calls.some((c) => c.path.endsWith('/reviews/me'))).toBe(false);
});

test('a stage filter narrows the table and carries the stage to the full list', async () => {
  const draft = Array.from({ length: 9 }, (_, i) => member(`d${i}`, `Сотрудник ${i}`, 'draft'));
  open(MANAGER, period, {
    'GET /periods/p/readiness': notReviewed,
    'GET /periods/p/reviews': { body: [...draft, member('b', 'Борис Ким', 'submitted')] },
  });
  await screen.findByText('Борис Ким');
  // Eight rows of ten, the rest behind a link.
  expect(rowsOf()).toHaveLength(8);
  expect(screen.getByRole('link', { name: 'Показать всех: 10' })).toHaveAttribute('href', '/team');

  fireEvent.click(screen.getByRole('button', { name: /^Ждём самооценку/ }));
  expect(rowsOf()).toHaveLength(8);
  expect(screen.getByRole('link', { name: 'Показать всех: 9' })).toHaveAttribute('href', '/team?status=draft');

  fireEvent.click(screen.getByRole('button', { name: /^Проверено/ }));
  expect(screen.getByText('Завершённых оценок пока нет.')).toBeInTheDocument();
});

test('everything reviewed: the next step is publication', async () => {
  await open(MANAGER, period, {
    'GET /periods/p/readiness': { body: { ready: true } },
    'GET /periods/p/reviews': { body: [member('c', 'Вера Лис', 'reviewed', { scored: 4, percent: 91.4 })] },
  });
  expect(await screen.findByText('Всё готово к публикации')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeInTheDocument();
});

test('a published quarter lists the team by percent; zero is a result', async () => {
  const row = (id: string, displayName: string, percent: number | null) => ({
    reviewId: id, employeeId: id, displayName, jobTitle: { id: 'j', name: 'Аналитик' }, status: 'reviewed', percent,
  });
  await open(MANAGER, published, {
    'GET /periods/p/results': {
      body: { periodId: 'p', status: 'published', formulaVersion: 'v', publishedAt: published.publishedAt, members: [row('a', 'Анна', null), row('b', 'Борис', 0), row('c', 'Вера', 91.4)] },
    },
  });
  const list = within(await screen.findByRole('region', { name: 'Премии команды' }));
  expect(list.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['ВераАналитик91,4%', 'БорисАналитик0,0%', 'АннаАналитик—']);
  expect(screen.getByRole('link', { name: 'Создать квартал' })).toHaveAttribute('href', '/team?create=period');
});

test('the employee continues a draft; a team is never requested', async () => {
  const calls = await open(EMPLOYEE, period, { 'GET /periods/p/reviews/me': { body: own('draft', null) } });
  expect(await screen.findByRole('link', { name: 'Продолжить самооценку' })).toHaveAttribute('href', '/self-assessment');
  expect(screen.getByText('Заполнено 1 из 2')).toBeInTheDocument();
  expect(calls.some((c) => /\/p\/(reviews|results|readiness)$/.test(c.path))).toBe(false);
});

test('a returned self-assessment shows the reason', async () => {
  await open(EMPLOYEE, period, { 'GET /periods/p/reviews/me': { body: own('draft', 90, 'Добавьте проекты') } });
  expect(await screen.findByText('Добавьте проекты')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Доработать самооценку' })).toBeInTheDocument();
});

test('a submitted self-assessment leaves nothing to do', async () => {
  await open(EMPLOYEE, period, { 'GET /periods/p/reviews/me': { body: own('submitted', 0) } });
  expect(await screen.findByText(/От вас ничего не нужно/)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Продолжить самооценку' })).toBeNull();
});

test('the employee sees the published percent', async () => {
  await open(EMPLOYEE, published, {
    'GET /periods/p/results/me': {
      body: {
        published: true, periodId: 'p', total: 87.5, formulaVersion: 'v', items: [], selfComment: '', managerComment: '', publishedAt: published.publishedAt,
        perMetric: [{ metricId: 'm', title: 'Качество работы', score: 87.5, weightPercent: 100, contribution: 87.5 }],
      },
    },
  });
  expect(await screen.findByText('87,5%')).toBeInTheDocument();
  expect(screen.getByText('Итоги опубликованы')).toBeInTheDocument();
});

test('no quarter yet: only those who can create one are offered it', async () => {
  const none = { status: 404, body: { error: 'NotFound', code: 'period.not_found', message: 'x', meta: {} } };
  await open(EMPLOYEE, {}, { 'GET /periods/current': none });
  expect(await screen.findByText('Кварталов пока нет')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Создать квартал' })).toBeNull();
  cleanup();
  resetApp();
  await open(MANAGER, {}, { 'GET /periods/current': none });
  expect(await screen.findByRole('link', { name: 'Создать квартал' })).toBeInTheDocument();
});

test('loading shows a skeleton, not a bare screen', async () => {
  await open(MANAGER, period, { 'GET /periods/current': () => new Promise(() => {}) });
  expect(screen.getByRole('status', { name: 'Загрузка' })).toBeInTheDocument();
});

test('a failed load is an alert with a retry', async () => {
  await open(MANAGER, period, { 'GET /periods/current': { status: 500, body: { error: 'InternalError', code: 'internal', message: 'x', meta: {} } } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить данные');
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
});

test('a failure of both main requests shows the service screen and retry restores the overview', async () => {
  let unavailable = true;
  const failure = { status: 503, body: { code: 'unavailable', message: 'x' } };
  await open(MANAGER, period, {
    'GET /access/me': () => unavailable ? failure : { body: { actions: MANAGER } },
    'GET /periods/current': () => unavailable ? failure : { body: period },
  });
  expect(await screen.findByRole('heading', { name: 'Сервис временно недоступен' })).toBeInTheDocument();
  unavailable = false;
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('heading', { name: 'Обзор квартала' })).toBeInTheDocument();
});
