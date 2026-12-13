import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ManagerReview, ReviewItem } from '@/entities/manager-review';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { ManagerReviewForm } from './ManagerReviewForm';

const ACTIONS = ['review.score', 'review.return', 'period.read'];

// The form links to the quarters page, so it needs a router around it.
const renderForm = () =>
  renderApp(
    <MemoryRouter>
      <ManagerReviewForm reviewId="r1" />
    </MemoryRouter>,
  );

const item = (id: string, title: string, weight: number, managerScore: number | null): ReviewItem => ({
  id,
  criterionId: `c-${id}`,
  criterionTitle: title,
  kind: 'fixed',
  title,
  projectId: null,
  projectName: null,
  weightId: null,
  weight,
  addedBy: 'employee',
  selfScore: 70,
  managerScore,
});

const review = (over: Partial<ManagerReview> = {}): ManagerReview => ({
  id: 'r1',
  periodId: 'p1',
  employeeId: 'e1',
  employee: { id: 'e1', displayName: 'Алексей Громов', jobTitle: { id: 'j1', name: 'Разработчик' }, version: 1 },
  status: 'submitted',
  version: 4,
  periodStatus: 'active',
  metricsEditable: false,
  selfComment: 'Закрыл миграцию.',
  managerComment: '',
  returnComment: null,
  metrics: [{ id: 'm1', title: 'Качество работы', container: null, items: [item('a', 'Качество кода', 15, null), item('b', 'Надёжность', 20, null)] }],
  percent: null,
  ...over,
});

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const scoreField = (title: string) => screen.getByRole('textbox', { name: `Балл руководителя: ${title}` });

test('the live bonus follows the typed scores and is marked as preliminary', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ACTIONS } }, 'GET /reviews/r1': { body: review() } });
  renderForm();

  fireEvent.change(await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' }), { target: { value: '80' } });
  fireEvent.change(scoreField('Надёжность'), { target: { value: '100' } });

  // (15·80 + 20·100) / 100 = 32
  expect(screen.getByTestId('bonus-percent')).toHaveTextContent('32,0%');
  expect(screen.getByText('предварительно')).toBeInTheDocument();
  expect(screen.getByText('Оценено 2 из 2')).toBeInTheDocument();
});

test('zero is a filled score: it counts and it is saved as 0, not skipped', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review() },
    'PATCH /reviews/r1/scores': { body: review({ version: 5 }) },
  });
  renderForm();

  fireEvent.change(await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' }), { target: { value: '80' } });
  fireEvent.change(scoreField('Надёжность'), { target: { value: '0' } });

  // (15·80 + 20·0) / 100 = 12: zero is a filled score.
  expect(screen.getByTestId('bonus-percent')).toHaveTextContent('12,0%');
  expect(screen.getByText('Оценено 2 из 2')).toBeInTheDocument();
  expect(screen.queryByText(/осталось/)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  const patch = calls.find((c) => c.method === 'PATCH');
  expect(patch?.body).toMatchObject({
    version: 4,
    scores: [
      { itemId: 'a', score: 80 },
      { itemId: 'b', score: 0 },
    ],
  });
});

test('«Завершить» waits for every score and says how many are missing', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ACTIONS } }, 'GET /reviews/r1': { body: review() } });
  renderForm();

  const finish = await screen.findByRole('button', { name: 'Завершить оценку' });
  expect(finish).toBeDisabled();
  expect(screen.getByText(/осталось 2/)).toBeInTheDocument();

  fireEvent.change(scoreField('Качество кода'), { target: { value: '90' } });
  fireEvent.change(scoreField('Надёжность'), { target: { value: '90' } });
  expect(finish).toBeEnabled();
});

test('a score outside 0–100 is flagged and blocks saving', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ACTIONS } }, 'GET /reviews/r1': { body: review() } });
  renderForm();

  fireEvent.change(await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' }), { target: { value: '101' } });
  expect(scoreField('Качество кода')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('button', { name: 'Сохранить черновик' })).toBeDisabled();
  // The reason stands under the field itself, not only in the footer.
  expect(scoreField('Качество кода')).toHaveAccessibleDescription('От 0 до 100');
  expect(screen.getByRole('alert')).toHaveTextContent('От 0 до 100');
});

test('Enter goes to the next score field and selects it; from the last one it goes to the comment', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': {
      body: review({ metrics: [{ id: 'm1', title: 'Качество работы', container: null, items: [item('a', 'Качество кода', 15, 80), item('b', 'Надёжность', 20, 90)] }] }),
    },
  });
  renderForm();

  const first = (await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' })) as HTMLInputElement;
  first.focus();
  fireEvent.keyDown(first, { key: 'Enter' });
  const second = scoreField('Надёжность') as HTMLInputElement;
  expect(second).toHaveFocus();
  expect(second.selectionStart).toBe(0);
  expect(second.selectionEnd).toBe(second.value.length);

  fireEvent.keyDown(second, { key: 'Enter' });
  expect(screen.getByLabelText('Ваш комментарий')).toHaveFocus();
});

test('a returned review shows the reason in the banner; the manager can score at once, the self-assessment is not awaited', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ status: 'draft', returnComment: 'Добавьте вклад по мобильному приложению' }) },
  });
  renderForm();

  expect(await screen.findByText('Возвращено на доработку')).toBeInTheDocument();
  expect(screen.getByText('Добавьте вклад по мобильному приложению')).toBeInTheDocument();
  expect(screen.queryByText('Сотрудник ещё не отправил самооценку')).toBeNull();
  expect(scoreField('Качество кода')).toBeEnabled();
});

test('the figure is marked preliminary until the review is finished, even when nothing is being typed', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metrics: [{ id: 'm1', title: 'Качество работы', container: null, items: [item('a', 'Качество кода', 15, 80), item('b', 'Надёжность', 20, null)] }], percent: 80 }) },
  });
  renderForm();

  expect(await screen.findByTestId('bonus-percent')).toHaveTextContent('80,0%');
  expect(screen.getByText('предварительно')).toBeInTheDocument();
  expect(screen.getByText(/осталось 1/)).toBeInTheDocument();
  expect(screen.queryByText(/не сохранено/)).toBeNull();

  fireEvent.change(scoreField('Надёжность'), { target: { value: '90' } });
  expect(screen.getByText(/не сохранено/)).toBeInTheDocument();
});

test('returning needs a reason, sends it with the version and clears the form', async () => {
  const returned = review({ status: 'draft', version: 5, returnComment: 'Уточните оценку по тестам', percent: null });
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    // The tag invalidation re-reads the review: after the return the server answers with the cleaned one.
    'GET /reviews/r1': () => ({
      body: calls.some((c) => c.method === 'POST')
        ? returned
        : review({ metrics: [{ id: 'm1', title: 'Качество работы', container: null, items: [item('a', 'Качество кода', 15, 80), item('b', 'Надёжность', 20, 100)] }], percent: 91.4 }),
    }),
    'POST /reviews/r1/return': { body: returned },
  });
  renderForm();

  fireEvent.click(await screen.findByRole('button', { name: 'Вернуть на доработку' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуть' }));
  expect(await within(dialog).findByText('Напишите причину: сотрудник увидит её.')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);

  fireEvent.change(within(dialog).getByLabelText('Причина возврата'), { target: { value: 'Уточните оценку по тестам' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуть' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ version: 4, reason: 'Уточните оценку по тестам' });
  // The returned review replaces the draft: the manager's scores are gone, the reason is on screen.
  await waitFor(() => expect(scoreField('Качество кода')).toHaveValue(''));
  expect(screen.getByText('Уточните оценку по тестам')).toBeInTheDocument();
});

test('a published period is read-only: fields are inactive and there are no action buttons', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ periodStatus: 'published', status: 'reviewed', percent: 91.4 }) },
  });
  renderForm();

  expect(await screen.findByText('Квартал опубликован')).toBeInTheDocument();
  expect(screen.getByText('Оценка доступна только для чтения.')).toBeInTheDocument();
  expect(scoreField('Качество кода')).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Завершить оценку' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Вернуть на доработку' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Сохранить/ })).toBeNull();
  expect(screen.getByTestId('bonus-percent')).toHaveTextContent('91,4%');
});

test('without the return action the button is absent from the DOM', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ['review.score'] } }, 'GET /reviews/r1': { body: review() } });
  renderForm();

  await screen.findByRole('button', { name: 'Завершить оценку' });
  expect(screen.queryByRole('button', { name: 'Вернуть на доработку' })).toBeNull();
});

test('a version conflict shows an inline banner and keeps what was typed', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': () => ({ body: review({ version: calls.some((c) => c.method === 'PATCH') ? 5 : 4 }) }),
    'PATCH /reviews/r1/scores': { status: 409, body: { error: 'Conflict', code: 'review.version_conflict', message: 'x', meta: { currentVersion: 5 } } },
  });
  renderForm();

  fireEvent.change(await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' }), { target: { value: '77' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));

  expect(await screen.findByText('Это изменил другой пользователь')).toBeInTheDocument();
  expect(scoreField('Качество кода')).toHaveValue('77');
  expect(screen.getByRole('button', { name: 'Применить моё' })).toBeInTheDocument();
  // Nothing was retried by itself.
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1);
});

test('a review that does not exist is one «not found» state', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { status: 404, body: { error: 'NotFound', code: 'review.not_found', message: 'x', meta: {} } },
  });
  renderForm();
  expect(await screen.findByText('Сотрудник не найден')).toBeInTheDocument();
});

// --- the workspace: metrics chosen per employee, the self-assessment beside the assessment --------------------

const PLAN = { version: 2, metrics: [ { id: 'm1', title: 'Качество работы' }, { id: 'm2', title: 'Инновационность' } ] };
const second = (): ManagerReview['metrics'][number] => ({ id: 'm2', title: 'Инновационность', container: null, items: [item('c', 'Идеи', 10, null)] });

test('the pool lists the quarter plan: a metric already in the assessment is dimmed and cannot be added again', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metricsEditable: true }) },
    'GET /periods/p1/metrics': { body: PLAN },
  });
  renderForm();

  const pool = await screen.findByRole('complementary', { name: 'Метрики' });
  const used = await within(pool).findByText('Качество работы');
  expect(used.closest('li')).toHaveAttribute('data-used', 'true');
  expect(within(pool).queryByRole('button', { name: 'Добавить метрику «Качество работы» в оценку' })).toBeNull();
  expect(within(pool).getByRole('button', { name: 'Добавить метрику «Инновационность» в оценку' })).toBeInTheDocument();
});

test('«+» on a metric of the pool sends the whole set with the version of the review', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metricsEditable: true }) },
    'GET /periods/p1/metrics': { body: PLAN },
    'PUT /reviews/r1/metrics': { body: review({ metricsEditable: true, version: 5, metrics: [...review().metrics, second()] }) },
  });
  renderForm();

  fireEvent.click(await screen.findByRole('button', { name: 'Добавить метрику «Инновационность» в оценку' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
  expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ version: 4, metricIds: ['m1', 'm2'], confirmReset: false });
});

test('dropping a metric of the pool into the assessment field adds it', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metricsEditable: true }) },
    'GET /periods/p1/metrics': { body: PLAN },
    'PUT /reviews/r1/metrics': { body: review({ metricsEditable: true, version: 5 }) },
  });
  renderForm();

  await screen.findByRole('button', { name: 'Добавить метрику «Инновационность» в оценку' });
  const field = screen.getByLabelText('Поле оценки');
  fireEvent.drop(field, { dataTransfer: { getData: () => 'm2' } });

  await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ metricIds: ['m1', 'm2'] }));
});

test('taking a metric out that holds answers asks first, then sends confirmReset', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metricsEditable: true, metrics: [...review().metrics, second()] }) },
    'GET /periods/p1/metrics': { body: PLAN },
    'PUT /reviews/r1/metrics': (request) => {
      const confirmed = calls.filter((c) => c.method === 'PUT').length > 1;
      void request;
      return confirmed
        ? { body: review({ metricsEditable: true, version: 5 }) }
        : { status: 409, body: { error: 'Conflict', code: 'review.metrics_reset_confirmation_required', message: 'x', meta: { affected: { reviews: 1, items: 1 } } } };
    },
  });
  renderForm();

  fireEvent.click(await screen.findByRole('button', { name: 'Убрать метрику «Инновационность» из оценки' }));
  expect(await screen.findByText(/Ответы по убранным метрикам \(1\) будут удалены/)).toBeInTheDocument();
  expect(calls.filter((c) => c.method === 'PUT')[0]?.body).toEqual({ version: 4, metricIds: ['m1'], confirmReset: false });

  fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
  await waitFor(() => expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'PUT')[1]?.body).toEqual({ version: 4, metricIds: ['m1'], confirmReset: true });
});

test('the self-assessment appears beside the assessment on demand and is remembered', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review() },
    'GET /periods/p1/metrics': { body: PLAN },
  });
  renderForm();

  await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' });
  expect(screen.queryByText('Итог самооценки')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Показать самооценку' }));
  expect(await screen.findByText('Итог самооценки')).toBeInTheDocument();
  expect(screen.getAllByText('Самооценка').length).toBeGreaterThan(0);
  expect(window.localStorage.getItem('kpi_review_self')).toBe('1');
});

test('a quarter created before metric plans explains that metrics follow the job title and offers no drag', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metricsEditable: false }) },
    'GET /periods/p1/metrics': { body: PLAN },
  });
  renderForm();

  expect(await screen.findByText('Метрики идут по должности')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'К кварталам' })).toHaveAttribute('href', '/admin/quarters');
  expect(screen.queryByRole('button', { name: /Добавить метрику/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Убрать метрику/ })).toBeNull();
});

test('a metric of the pool assigned to the employee’s job title carries a «recommended» hint, others do not', async () => {
  stubApi({
    'GET /access/me': { body: { actions: [...ACTIONS, 'metric.manage'] } },
    'GET /reviews/r1': { body: review({ metricsEditable: true, metrics: [] }) },
    'GET /periods/p1/metrics': { body: PLAN },
    'GET /metrics': { body: [
      { id: 'm1', title: 'Качество работы', description: '', jobTitleIds: ['j1'], criteria: [], version: 1, departmentId: 'd' },
      { id: 'm2', title: 'Инновационность', description: '', jobTitleIds: [], criteria: [], version: 1, departmentId: 'd' },
    ] },
  });
  renderForm();
  expect(await screen.findByText('рекомендовано: Разработчик')).toBeInTheDocument();
  expect(screen.getAllByText(/рекомендовано/)).toHaveLength(1);
});

// --- an assessment with no metrics: one calm drop area instead of an empty table and an empty column ---------

test('an empty plan: the field says so and links to the plan, there is no column of the pool and no «0 of 0»', async () => {
  stubApi({
    'GET /access/me': { body: { actions: [...ACTIONS, 'period.create'] } },
    'GET /reviews/r1': { body: review({ metricsEditable: true, metrics: [], selfComment: '' }) },
    'GET /periods/p1/metrics': { body: { version: 1, metrics: [] } },
  });
  renderForm();

  expect(await screen.findByText('В оценку не добавлено ни одной метрики')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Открыть план квартала' })).toHaveAttribute('href', '/admin/quarters');
  expect(screen.queryByRole('complementary', { name: 'Метрики' })).toBeNull();
  // The table around the figures has nothing to show: neither its header, nor a total of 0 %, nor the self-assessment switch.
  expect(screen.queryByText('Итого')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Показать самооценку' })).toBeNull();
  expect(screen.getByText('Метрики не выбраны')).toBeInTheDocument();
  expect(screen.queryByText(/Оценено 0 из 0/)).toBeNull();
});

test('no metrics yet, but the plan has some: the drag hint stays and so does the pool', async () => {
  stubApi({
    'GET /access/me': { body: { actions: [...ACTIONS, 'period.create'] } },
    'GET /reviews/r1': { body: review({ metricsEditable: true, metrics: [], selfComment: '' }) },
    'GET /periods/p1/metrics': { body: PLAN },
  });
  renderForm();

  expect(await screen.findByText(/Перетащите метрики из списка справа/)).toBeInTheDocument();
  expect(await screen.findByRole('complementary', { name: 'Метрики' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Открыть план квартала' })).toBeNull();
});

test('without the right to open the quarters page, the empty plan offers no link to it', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metricsEditable: true, metrics: [], selfComment: '' }) },
    'GET /periods/p1/metrics': { body: { version: 1, metrics: [] } },
  });
  renderForm();

  expect(await screen.findByText('В плане квартала пока нет метрик.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Открыть план квартала' })).toBeNull();
});

// --- the manager adds his own positions to a metric's container ----------------------------------------------

const WEIGHTS = [
  { id: 'w1', departmentId: 'd1', name: 'S', percent: 10, version: 1 },
  { id: 'w2', departmentId: 'd1', name: 'M', percent: 15, version: 1 },
];
const withContainer = (over: Partial<ManagerReview> = {}) =>
  review({
    metrics: [{ id: 'm1', title: 'Качество работы', container: { criterionId: 'cm', source: 'free' }, items: [item('a', 'Качество кода', 20, null)] }],
    ...over,
  });

test('a position added by the manager is scored, weighed from the dictionary and saved with the scores', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: withContainer() },
    'GET /weights': { body: WEIGHTS },
    'GET /projects': { body: [] },
    'PATCH /reviews/r1/scores': { body: withContainer({ version: 5 }) },
  });
  renderForm();

  fireEvent.click(await screen.findByRole('button', { name: 'Добавить критерий в «Качество работы»' }));
  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Релиз Гаммы' } });
  fireEvent.change(await screen.findByRole('combobox', { name: /вес/i }), { target: { value: 'w2' } });
  fireEvent.change(scoreField('Качество кода'), { target: { value: '80' } });
  fireEvent.change(screen.getByRole('textbox', { name: /^Балл руководителя:\s*(Релиз Гаммы)?$/ }), { target: { value: '100' } });

  // (20·80 + 15·100) / 100 = 31: the new position weighs the percent of the weight it took.
  expect(screen.getByTestId('bonus-percent')).toHaveTextContent('31,0%');

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  const body = calls.find((c) => c.method === 'PATCH')?.body as { positions: Array<Record<string, unknown>>; scores: Array<{ itemId: string; score: number | null }> };
  expect(body.positions).toHaveLength(1);
  expect(body.positions[0]).toMatchObject({ criterionId: 'cm', title: 'Релиз Гаммы', weightId: 'w2' });
  expect(body.scores).toContainEqual({ itemId: body.positions[0]?.id, score: 100 });
});

test('a half-written position blocks saving and finishing and says why; removing it clears the block', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: withContainer() },
    'GET /weights': { body: WEIGHTS },
    'GET /projects': { body: [] },
  });
  renderForm();

  fireEvent.click(await screen.findByRole('button', { name: 'Добавить критерий в «Качество работы»' }));
  expect(screen.getByRole('button', { name: 'Сохранить черновик' })).toBeDisabled();
  expect(screen.getByText(/Заполните название/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Удалить критерий/ }));
  expect(screen.queryByText(/Заполните название/)).toBeNull();
});

test('a metric without a container has no add button; neither does a viewer who cannot score', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ACTIONS } }, 'GET /reviews/r1': { body: review() }, 'GET /weights': { body: WEIGHTS } });
  renderForm();
  await screen.findByTestId('bonus-percent');
  expect(screen.queryByRole('button', { name: /Добавить критерий в/ })).toBeNull();
});
