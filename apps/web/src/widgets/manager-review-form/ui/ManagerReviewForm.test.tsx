import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ManagerReview, ReviewItem } from '@/entities/manager-review';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { ManagerReviewForm } from './ManagerReviewForm';

const ACTIONS = ['review.score', 'review.return', 'period.read'];

const item = (id: string, title: string, weight: number, managerScore: number | null): ReviewItem => ({
  id,
  criterionId: `c-${id}`,
  criterionTitle: title,
  kind: 'fixed',
  title,
  projectName: null,
  size: null,
  weight,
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
  scoringLocked: null,
  selfComment: 'Закрыл миграцию.',
  managerComment: '',
  returnComment: null,
  metrics: [{ id: 'm1', title: 'Качество работы', items: [item('a', 'Качество кода', 15, null), item('b', 'Надёжность', 20, null)] }],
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
  renderApp(<ManagerReviewForm reviewId="r1" />);

  fireEvent.change(await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' }), { target: { value: '80' } });
  fireEvent.change(scoreField('Надёжность'), { target: { value: '100' } });

  // (15·80 + 20·100) / 35 = 91,4
  expect(screen.getByTestId('bonus-percent')).toHaveTextContent('91,4%');
  expect(screen.getByText('предварительно')).toBeInTheDocument();
  expect(screen.getByText('Оценено 2 из 2')).toBeInTheDocument();
});

test('zero is a filled score: it counts and it is saved as 0, not skipped', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review() },
    'PATCH /reviews/r1/scores': { body: review({ version: 5 }) },
  });
  renderApp(<ManagerReviewForm reviewId="r1" />);

  fireEvent.change(await screen.findByRole('textbox', { name: 'Балл руководителя: Качество кода' }), { target: { value: '80' } });
  fireEvent.change(scoreField('Надёжность'), { target: { value: '0' } });

  // (15·80 + 20·0) / 35 = 34,3: the zero pulls the result down instead of being ignored.
  expect(screen.getByTestId('bonus-percent')).toHaveTextContent('34,3%');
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
  renderApp(<ManagerReviewForm reviewId="r1" />);

  const finish = await screen.findByRole('button', { name: 'Завершить оценку' });
  expect(finish).toBeDisabled();
  expect(screen.getByText(/осталось 2/)).toBeInTheDocument();

  fireEvent.change(scoreField('Качество кода'), { target: { value: '90' } });
  fireEvent.change(scoreField('Надёжность'), { target: { value: '90' } });
  expect(finish).toBeEnabled();
});

test('a score outside 0–100 is flagged and blocks saving', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ACTIONS } }, 'GET /reviews/r1': { body: review() } });
  renderApp(<ManagerReviewForm reviewId="r1" />);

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
      body: review({ metrics: [{ id: 'm1', title: 'Качество работы', items: [item('a', 'Качество кода', 15, 80), item('b', 'Надёжность', 20, 90)] }] }),
    },
  });
  renderApp(<ManagerReviewForm reviewId="r1" />);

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

test('a returned review shows the reason in the banner; while the employee has not resubmitted it says scoring waits', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ status: 'draft', returnComment: 'Добавьте вклад по мобильному приложению', scoringLocked: 'self_not_submitted' }) },
  });
  renderApp(<ManagerReviewForm reviewId="r1" />);

  expect(await screen.findByText('Возвращено на доработку')).toBeInTheDocument();
  expect(screen.getByText('Добавьте вклад по мобильному приложению')).toBeInTheDocument();
  expect(screen.getByText(/когда сотрудник снова отправит самооценку/)).toBeInTheDocument();
  // One banner, not a «waiting» one on top of it.
  expect(screen.queryByText('Сотрудник ещё не отправил самооценку')).toBeNull();
  expect(scoreField('Качество кода')).toBeDisabled();
});

test('the figure is marked preliminary until the review is finished, even when nothing is being typed', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': { body: review({ metrics: [{ id: 'm1', title: 'Качество работы', items: [item('a', 'Качество кода', 15, 80), item('b', 'Надёжность', 20, null)] }], percent: 80 }) },
  });
  renderApp(<ManagerReviewForm reviewId="r1" />);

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
        : review({ metrics: [{ id: 'm1', title: 'Качество работы', items: [item('a', 'Качество кода', 15, 80), item('b', 'Надёжность', 20, 100)] }], percent: 91.4 }),
    }),
    'POST /reviews/r1/return': { body: returned },
  });
  renderApp(<ManagerReviewForm reviewId="r1" />);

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
  renderApp(<ManagerReviewForm reviewId="r1" />);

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
  renderApp(<ManagerReviewForm reviewId="r1" />);

  await screen.findByRole('button', { name: 'Завершить оценку' });
  expect(screen.queryByRole('button', { name: 'Вернуть на доработку' })).toBeNull();
});

test('a version conflict shows an inline banner and keeps what was typed', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ACTIONS } },
    'GET /reviews/r1': () => ({ body: review({ version: calls.some((c) => c.method === 'PATCH') ? 5 : 4 }) }),
    'PATCH /reviews/r1/scores': { status: 409, body: { error: 'Conflict', code: 'review.version_conflict', message: 'x', meta: { currentVersion: 5 } } },
  });
  renderApp(<ManagerReviewForm reviewId="r1" />);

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
  renderApp(<ManagerReviewForm reviewId="r1" />);
  expect(await screen.findByText('Сотрудник не найден')).toBeInTheDocument();
});
