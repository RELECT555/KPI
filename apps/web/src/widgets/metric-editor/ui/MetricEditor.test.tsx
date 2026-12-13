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

const container = (over = {}) =>
  criterion({ id: 'c3', kind: 'manual', title: 'Качество работы', position: 0, weight: null, source: 'free', version: 4, ...over });

const typed = metric({ criteria: [container()] });

const base = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /projects': { body: [] },
  'GET /metrics/summary': { body: summary({ fixedWeightTotal: 0, remaining: 100 }) },
  'GET /metrics/m1': { body: typed },
};

const editor = () => renderApp(<MetricEditor metricId="m1" onCreated={() => {}} onClose={() => {}} />);
const typeButton = (name: 'Текст' | 'Список') => screen.findByRole('button', { name });
const resetNeeded = { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 2, reviews: 2, items: 2 } }) };

test('a metric of type «Текст»: it is on, and the criteria are not written here — no add row, no weights', async () => {
  stubApi(base);
  editor();

  const criteria = await screen.findByRole('region', { name: 'Критерии' });
  expect(await within(criteria).findByRole('button', { name: 'Текст' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(criteria).getByRole('button', { name: 'Список' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByRole('button', { name: 'Добавить критерий' })).toBeNull();
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  expect(screen.queryByText('Заданные веса')).toBeNull();
});

test('switching to «Список» changes the source of the container criterion', async () => {
  const calls = stubApi({ ...base, 'PATCH /criteria/c3': { body: container({ source: 'projects', version: 5 }) } });
  editor();

  fireEvent.click(await typeButton('Список'));

  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.path).toBe('/criteria/c3');
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ kind: 'manual', title: 'Качество работы', description: '', source: 'projects', version: 4 });
});

test('changing the type of a metric that employees already answered asks first, then repeats with confirmReset', async () => {
  let attempt = 0;
  const calls = stubApi({
    ...base,
    'PATCH /criteria/c3': () => {
      attempt += 1;
      return attempt === 1 ? resetNeeded : { body: container({ source: 'projects', version: 5 }) };
    },
  });
  editor();

  fireEvent.click(await typeButton('Список'));
  fireEvent.click(await screen.findByRole('button', { name: 'Сбросить и сохранить' }));

  await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2));
  expect((calls.filter((c) => c.method === 'PATCH')[1]?.body as { confirmReset?: boolean }).confirmReset).toBe(true);
});

test('an older metric with only fixed criteria has no type: neither position is on, choosing one creates the container', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [criterion({ id: 'c1', title: 'Первый', weight: 30 })] }) },
    'POST /metrics/m1/criteria': { status: 201, body: container() },
  });
  editor();

  expect(await typeButton('Текст')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: 'Список' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByText(/Тип не выбран/)).toBeInTheDocument();
  fireEvent.click(await typeButton('Текст'));

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ kind: 'manual', title: 'Качество работы', description: '', source: 'free' });
});

test('earlier fixed criteria are listed read-only with their weight and can be deleted; nothing can be added or edited', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [criterion({ id: 'c1', title: 'Первый', weight: 30 }), container()] }) },
    'DELETE /criteria/c1': { status: 204 },
  });
  editor();

  const row = (await screen.findByText('Первый')).closest('li') as HTMLElement;
  expect(within(row).getByText(/^30\s*%$/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Изменить критерий/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Поднять критерий|Опустить критерий/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Добавить критерий' })).toBeNull();

  fireEvent.click(within(row).getByRole('button', { name: 'Удалить критерий «Первый»' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Удалить' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
});

test('a new metric shows the column form: a type to choose, no criteria section and no delete', async () => {
  stubApi(base);
  renderApp(<MetricEditor metricId="new" onCreated={() => {}} onClose={() => {}} />);

  expect(await screen.findByLabelText('Название')).toBeInTheDocument();
  expect(await typeButton('Текст')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Создать метрику' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Критерии' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Удалить метрику' })).toBeNull();
});

test('the panel cannot be closed while a new metric is being saved; it closes itself when done', async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  stubApi({
    ...base,
    'POST /metrics': async () => {
      await gate;
      return { status: 201, body: metric({ id: 'm9', criteria: [] }) };
    },
    'POST /metrics/m9/criteria': { status: 201, body: container({ id: 'c9', metricId: 'm9' }) },
  });
  let closed = 0;
  renderApp(<MetricEditor metricId="new" onCreated={() => {}} onClose={() => (closed += 1)} />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Метрика' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Создать метрику' }));

  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(closed).toBe(0);

  release();
  await waitFor(() => expect(closed).toBe(1));
});

test('a published quarter: no type switch, no delete controls anywhere in the panel', async () => {
  stubApi({ ...base, 'GET /periods/current': { body: { id: 'p1', status: 'published' } } });
  editor();

  await screen.findByLabelText('Название');
  await waitFor(() => expect(screen.getAllByText('Квартал опубликован').length).toBeGreaterThan(0));
  expect(screen.queryByRole('group', { name: 'Тип критериев' })).toBeNull();
  for (const name of [/Удалить критерий/, /Удалить метрику/, 'Сохранить']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
});

test('the Save button lives in the panel footer: absent until something changes, then it sends the change', async () => {
  const calls = stubApi({ ...base, 'PATCH /metrics/m1': { body: metric({ title: 'Иначе', version: 4 }) } });
  editor();

  const title = await screen.findByLabelText('Название');
  expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull();
  fireEvent.change(title, { target: { value: 'Иначе' } });

  const save = await screen.findByRole('button', { name: 'Сохранить' });
  expect(save.closest('footer')).not.toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('Основное не сохранено');
  fireEvent.click(save);

  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ title: 'Иначе', version: 3 });
});

test('"Discard changes" puts the saved values back and takes the buttons away', async () => {
  stubApi(base);
  editor();

  const title = await screen.findByLabelText('Название');
  fireEvent.change(title, { target: { value: 'Иначе' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Отменить изменения' }));

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull());
  expect(screen.getByLabelText('Название')).toHaveValue('Качество работы');
});

test('closing over unsaved changes asks first: keep editing leaves the panel open, closing anyway closes it', async () => {
  stubApi(base);
  let closed = 0;
  renderApp(<MetricEditor metricId="m1" onCreated={() => {}} onClose={() => (closed += 1)} />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Иначе' } });
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  const asking = () => screen.findByRole('dialog', { name: 'Закрыть без сохранения?' });
  fireEvent.click(within(await asking()).getByRole('button', { name: 'Продолжить редактирование' }));

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Закрыть без сохранения?' })).toBeNull());
  expect(closed).toBe(0);
  expect(screen.getByLabelText('Название')).toHaveValue('Иначе');

  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  fireEvent.click(within(await asking()).getByRole('button', { name: 'Закрыть без сохранения' }));
  await waitFor(() => expect(closed).toBe(1));
});

test('an existing metric has two named sections: its own fields, and its criteria type', async () => {
  stubApi(base);
  editor();

  const general = await screen.findByRole('region', { name: 'Основное' });
  expect(within(general).getByLabelText('Название')).toHaveValue('Качество работы');
  expect(await within(general).findByRole('button', { name: 'Вся команда' })).toBeInTheDocument();
  const criteria = screen.getByRole('region', { name: 'Критерии' });
  expect(await within(criteria).findByRole('button', { name: 'Текст' })).toBeInTheDocument();
  expect(within(general).queryByRole('button', { name: 'Текст' })).toBeNull();
});

test('closing with nothing changed does not ask', async () => {
  stubApi(base);
  let closed = 0;
  renderApp(<MetricEditor metricId="m1" onCreated={() => {}} onClose={() => (closed += 1)} />);

  await screen.findByLabelText('Название');
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));

  expect(closed).toBe(1);
  expect(screen.queryByRole('dialog', { name: 'Закрыть без сохранения?' })).toBeNull();
});

test('a new metric: Cancel over typed text asks first, and the Create button is in the footer', async () => {
  stubApi(base);
  let closed = 0;
  renderApp(<MetricEditor metricId="new" onCreated={() => {}} onClose={() => (closed += 1)} />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Черновик' } });
  expect(screen.getByRole('button', { name: 'Создать метрику' }).closest('footer')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));

  expect(await screen.findByRole('dialog', { name: 'Закрыть без сохранения?' })).toBeInTheDocument();
  expect(closed).toBe(0);
});

test('a metric that is gone says so instead of an empty form', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { status: 404, body: envelope('metric.not_found') } });
  editor();

  expect(await screen.findByText('Метрика не найдена')).toBeInTheDocument();
});

test('a viewer without metric.manage sees the section but no type switch', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['period.read'] } } });
  editor();

  await screen.findByRole('region', { name: 'Критерии' });
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(screen.queryByRole('group', { name: 'Тип критериев' })).toBeNull();
});
