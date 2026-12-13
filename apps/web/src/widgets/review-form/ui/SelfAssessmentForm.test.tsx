import { afterEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { OwnReview } from '@/entities/review';
import { renderApp, resetApp, stubApi, useRussian, type Stub } from '../../../../tests/harness';
import { SelfAssessmentForm } from './SelfAssessmentForm';

afterEach(() => {
  cleanup();
  resetApp();
});

const PERIOD = 'p1';
const EDITOR = ['review.self.write', 'results.read.own', 'directory.read'];

/** A review with one fixed criterion (weight 20) and one free-text manual criterion, nothing answered. */
function review(patch: Partial<OwnReview> = {}): OwnReview {
  return {
    id: 'r1',
    periodId: PERIOD,
    status: 'draft',
    periodStatus: 'active',
    version: 4,
    returnReason: null,
    selfComment: '',
    metrics: [
      {
        id: 'm1',
        title: 'Качество работы',
        description: '',
        criteria: [
          {
            id: 'c1',
            kind: 'fixed',
            title: 'Соблюдение сроков',
            description: '',
            weight: 20,
            projectName: null,
            item: { id: 'i1', title: null, projectId: null, weightId: null, weight: null, addedBy: 'employee', selfScore: null },
          },
          {
            id: 'c2',
            kind: 'manual',
            title: 'Обучение и инициативы',
            description: '',
            source: 'free',
            items: [],
          },
        ],
      },
    ],
    ...patch,
  };
}

function base(actions: string[], current: OwnReview): Stub {
  return {
    'GET /access/me': { body: { actions } },
    'GET /projects': { body: [{ id: 'pr1', name: 'Альфа' }] },
    'GET /weights': { body: WEIGHTS },
    [`GET /periods/${PERIOD}/reviews/me`]: () => ({ body: current }),
  };
}

function renderForm() {
  return renderApp(
    <MemoryRouter>
      <SelfAssessmentForm periodId={PERIOD} />
    </MemoryRouter>,
  );
}

const WEIGHTS = [
  { id: 'w1', departmentId: 'd1', name: 'S', percent: 10, version: 1 },
  { id: 'w2', departmentId: 'd1', name: 'M', percent: 15, version: 1 },
  { id: 'w3', departmentId: 'd1', name: 'L', percent: 20, version: 1 },
];

const score = (name: RegExp) => screen.getByRole('spinbutton', { name });

test('adding a position, naming it and picking its weight is saved with the version and a zero stays a score', async () => {
  await useRussian();
  const calls = stubApi({
    ...base(EDITOR, review()),
    'PATCH /reviews/r1/self': { body: review({ version: 5 }) },
  });
  renderForm();

  fireEvent.click(await screen.findByRole('button', { name: 'Добавить позицию' }));
  fireEvent.change(await screen.findByLabelText('Название работы'), { target: { value: 'Курс по архитектуре' } });
  const weight = await screen.findByLabelText('Вес: Курс по архитектуре');
  await waitFor(() => expect(within(weight).getByRole('option', { name: 'M · 15%' })).toBeInTheDocument());
  fireEvent.change(weight, { target: { value: 'w2' } });
  fireEvent.change(score(/Курс по архитектуре/), { target: { value: '0' } });
  fireEvent.change(score(/Соблюдение сроков/), { target: { value: '80' } });

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));

  const patch = calls.find((c) => c.method === 'PATCH');
  expect(patch?.path).toBe('/reviews/r1/self');
  const body = patch?.body as { version: number; items: Array<{ criterionId: string; title: string | null; weightId: string | null; selfScore: number | null }> };
  expect(body.version).toBe(4);
  expect(body.items.find((i) => i.criterionId === 'c1')?.selfScore).toBe(80);
  const added = body.items.find((i) => i.criterionId === 'c2');
  expect(added).toMatchObject({ title: 'Курс по архитектуре', weightId: 'w2', selfScore: 0 });
});

test('a project cannot be picked twice among the positions of a criterion', async () => {
  await useRussian();
  const withProjects = review();
  const manual = withProjects.metrics[0]?.criteria[1];
  if (manual?.kind === 'manual') {
    manual.source = 'projects';
    manual.items = [{ id: 'x1', title: null, projectId: 'pr1', weightId: 'w1', weight: 10, addedBy: 'employee', selfScore: 50 }];
  }
  stubApi(base(EDITOR, withProjects));
  renderForm();

  fireEvent.click(await screen.findByRole('button', { name: 'Добавить позицию' }));
  const selects = await screen.findAllByLabelText('Проект');
  const second = selects[1] as HTMLSelectElement;
  const taken = within(second).getByRole('option', { name: 'Альфа' }) as HTMLOptionElement;
  expect(taken.disabled).toBe(true);
});

test('submit asks for confirmation, saves unsaved input first, then submits with the fresh version', async () => {
  await useRussian();
  const done = review();
  const manual = done.metrics[0]?.criteria[1];
  if (manual?.kind === 'manual') manual.items = [{ id: 'x1', title: 'Курс', projectId: null, weightId: 'w2', weight: 15, addedBy: 'employee', selfScore: 100 }];
  const fixed = done.metrics[0]?.criteria[0];
  if (fixed?.kind === 'fixed') fixed.item.selfScore = 70;

  const calls = stubApi({
    ...base(EDITOR, done),
    'PATCH /reviews/r1/self': { body: review({ version: 5 }) },
    'POST /reviews/r1/self/submit': { body: review({ version: 6, status: 'submitted' }) },
  });
  renderForm();

  const submit = await screen.findByRole('button', { name: 'Отправить' });
  expect(submit).toBeEnabled();
  fireEvent.change(score(/Соблюдение сроков/), { target: { value: '75' } }); // unsaved edit
  fireEvent.click(submit);

  const dialog = await screen.findByRole('dialog');
  expect(calls.some((c) => c.method === 'POST')).toBe(false); // nothing sent before the confirmation
  fireEvent.click(within(dialog).getByRole('button', { name: 'Отправить' }));

  await waitFor(() => expect(calls.some((c) => c.path.endsWith('/self/submit'))).toBe(true));
  const requests = calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`);
  expect(requests).toEqual(['PATCH /reviews/r1/self', 'POST /reviews/r1/self/submit']);
  expect(calls.find((c) => c.path.endsWith('/self/submit'))?.body).toEqual({ version: 5 });
});

test('submit is unavailable while something is unfilled, and the reason is next to it', async () => {
  await useRussian();
  stubApi(base(EDITOR, review()));
  renderForm();
  const submit = await screen.findByRole('button', { name: 'Отправить' });
  expect(submit).toBeDisabled();
  expect(screen.getByText(/осталось пунктов — 1/)).toBeInTheDocument();
});

test('before publication the manager scores are a lock, never a number, and no bonus percentage is drawn', async () => {
  await useRussian();
  stubApi(base(EDITOR, review({ status: 'submitted' })));
  renderForm();
  await screen.findByText('Качество работы');
  expect(screen.getByText('Оценка руководителя — после публикации')).toBeInTheDocument();
  expect(screen.getByText(/появятся после публикации итогов/)).toBeInTheDocument();
  expect(screen.queryByText(/Процент премии:/)).toBeNull();
  expect(screen.queryByText(/Балл руководителя/i)).toBeNull();
  // The only percentage on screen is the preview of the employee's OWN self-assessment, marked as such.
  expect(screen.getByText(/Итог по вашей самооценке/)).toBeInTheDocument();
  expect(screen.getByText(/предварительно/)).toBeInTheDocument();
});

test('a submitted self-assessment is read-only: no save or submit buttons in the DOM', async () => {
  await useRussian();
  stubApi(base(EDITOR, review({ status: 'submitted' })));
  renderForm();
  expect(await screen.findByText('Самооценка отправлена', { selector: 'p' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отправить' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Сохранить черновик' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Добавить позицию' })).toBeNull();
  expect(screen.queryByRole('spinbutton')).toBeNull();
});

test('a published quarter is read-only and points to the result page', async () => {
  await useRussian();
  stubApi(base(EDITOR, review({ status: 'reviewed', periodStatus: 'published' })));
  renderForm();
  expect(await screen.findByText('Квартал опубликован')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Открыть результат' })).toHaveAttribute('href', `/result?period=${PERIOD}`);
  expect(screen.queryByRole('button', { name: 'Отправить' })).toBeNull();
  expect(screen.queryByText('Оценка руководителя — после публикации')).toBeNull();
});

test('without the action the buttons are absent, not disabled', async () => {
  await useRussian();
  stubApi(base(['results.read.own'], review()));
  renderForm();
  // No `review.self.write`: the whole screen is the "no access" state.
  expect(await screen.findByText('Раздел недоступен')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отправить' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Сохранить черновик' })).toBeNull();
});

test('a returned review shows the manager reason in a banner and is editable again', async () => {
  await useRussian();
  stubApi(base(EDITOR, review({ returnReason: 'Уточните сроки' })));
  renderForm();
  expect(await screen.findByText('Руководитель вернул самооценку на доработку')).toBeInTheDocument();
  expect(screen.getByText('Причина: Уточните сроки')).toBeInTheDocument();
  expect(screen.getByText('На доработке')).toBeInTheDocument();
  expect(score(/Соблюдение сроков/)).toBeEnabled();
});

test('a version conflict is an embedded banner, keeps the typed score and does not retry by itself', async () => {
  await useRussian();
  let current = review();
  const calls = stubApi({
    ...base(EDITOR, current),
    [`GET /periods/${PERIOD}/reviews/me`]: () => ({ body: current }),
    'PATCH /reviews/r1/self': () => ({
      status: 409,
      body: { error: 'Conflict', code: 'review.version_conflict', message: 'x', meta: { currentVersion: 5 } },
    }),
  });
  renderForm();

  fireEvent.change(await screen.findByRole('spinbutton', { name: /Соблюдение сроков/ }), { target: { value: '65' } });
  current = review({ version: 5, selfComment: 'Чужой комментарий' });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));

  expect(await screen.findByText('Это изменил другой пользователь')).toBeInTheDocument();
  await waitFor(() => expect(calls.filter((c) => c.method === 'GET' && c.path.includes('/reviews/me')).length).toBeGreaterThan(1));
  expect(score(/Соблюдение сроков/)).toHaveValue(65);
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Принять чужое' }));
  await waitFor(() => expect(screen.queryByText('Это изменил другой пользователь')).toBeNull());
  expect(score(/Соблюдение сроков/)).toHaveValue(null);
});

test('a missing review is the "not open yet" state, a failing server offers a retry', async () => {
  await useRussian();
  stubApi({
    'GET /access/me': { body: { actions: EDITOR } },
    [`GET /periods/${PERIOD}/reviews/me`]: { status: 404, body: { error: 'NotFound', code: 'review.not_found', message: 'x', meta: {} } },
  });
  renderForm();
  expect(await screen.findByText('Самооценка ещё не открыта')).toBeInTheDocument();
  cleanup();
  resetApp();

  stubApi({
    'GET /access/me': { body: { actions: EDITOR } },
    [`GET /periods/${PERIOD}/reviews/me`]: { status: 500, body: { error: 'InternalError', code: 'internal', message: 'x', meta: {} } },
  });
  renderForm();
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить самооценку');
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
});

test('a metric-less review is an empty state, not an empty form', async () => {
  await useRussian();
  stubApi(base(EDITOR, review({ metrics: [] })));
  renderForm();
  expect(await screen.findByText('Вам не назначено метрик')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отправить' })).toBeNull();
});
