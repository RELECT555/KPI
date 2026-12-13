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
  'GET /metrics/summary': { body: summary({ fixedWeightTotal: 50, remaining: 50 }) },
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

const addRow = () => screen.findByRole('textbox', { name: 'Новый критерий' });
const openAdd = async () => { fireEvent.click(await screen.findByRole('button', { name: 'Добавить критерий' })); return addRow(); };
const sizeOf = (name: 'S' | 'M' | 'L') => screen.findByRole('button', { name: (accessibleName) => accessibleName.startsWith(`${name} `) });

test('cancelling a new criterion closes and clears the form', async () => {
  stubApi(base);
  editor();
  fireEvent.change(await openAdd(), { target: { value: 'Черновик' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  expect(await openAdd()).toHaveValue('');
});

test('adding a criterion closes the form and allows adding another', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': { status: 201, body: criterion({ id: 'c3', title: 'Третий', weight: 10 }) } });
  editor();

  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  await openAdd();
  fireEvent.change(await addRow(), { target: { value: 'Третий' } });
  fireEvent.click(await sizeOf('S'));
  fireEvent.submit((await addRow()).closest('form') as HTMLFormElement);

  await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull());
  expect(await openAdd()).toHaveValue('');

  fireEvent.change(await addRow(), { target: { value: 'Четвёртый' } });
  fireEvent.click(await sizeOf('M'));
  fireEvent.submit((await addRow()).closest('form') as HTMLFormElement);

  await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'POST')[1]?.body).toMatchObject({ kind: 'fixed', title: 'Четвёртый', weight: 15 });
  expect(screen.queryByRole('button', { name: 'Готово' })).toBeNull();
});

test('an empty metric shows the add row and a zero total, no empty-state message', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric({ criteria: [] }) } });
  editor();

  expect(await screen.findByRole('button', { name: 'Добавить критерий' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  expect(screen.getByText('Заданные веса').nextElementSibling).toHaveTextContent('0%');
  expect(screen.queryByText('Критериев пока нет')).toBeNull();
});

test('a new metric shows the column form: criteria are rows, there is no criteria section and no delete', async () => {
  stubApi(base);
  renderApp(<MetricEditor metricId="new" onCreated={() => {}} onClose={() => {}} />);

  expect(await screen.findByLabelText('Название')).toBeInTheDocument();
  expect(await screen.findByLabelText('Название критерия')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Создать метрику' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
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
    'POST /metrics/m9/criteria': { status: 201, body: criterion({ id: 'c9', metricId: 'm9' }) },
  });
  let closed = 0;
  renderApp(<MetricEditor metricId="new" onCreated={() => {}} onClose={() => (closed += 1)} />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Метрика' } });
  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Срок' } });
  fireEvent.click((await screen.findAllByRole('button', { name: (accessibleName) => accessibleName.startsWith('M ') }))[0] as HTMLElement);
  fireEvent.click(await screen.findByRole('button', { name: 'Создать метрику' }));

  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(closed).toBe(0);

  release();
  await waitFor(() => expect(closed).toBe(1));
});

test('a published quarter: no add, edit, move or delete controls anywhere in the panel', async () => {
  stubApi({ ...base, 'GET /periods/current': { body: { id: 'p1', status: 'published' } } });
  editor();

  await screen.findByText('Первый');
  await waitFor(() => expect(screen.getAllByText('Квартал опубликован').length).toBeGreaterThan(0));
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  expect(screen.queryByRole('group', { name: 'Кто задаёт критерии' })).toBeNull();
  for (const name of [/Добавить критерий/, /Изменить критерий/, /Удалить критерий/, /Опустить критерий/, /Удалить метрику/, 'Сохранить']) {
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

test('an existing metric has two named sections: its own fields, and its criteria', async () => {
  stubApi(base);
  editor();

  const general = await screen.findByRole('region', { name: 'Основное' });
  expect(within(general).getByLabelText('Название')).toHaveValue('Качество работы');
  expect(await within(general).findByRole('button', { name: 'Вся команда' })).toBeInTheDocument();
  const criteria = screen.getByRole('region', { name: 'Критерии' });
  expect(await within(criteria).findByRole('button', { name: 'Добавить критерий' })).toBeInTheDocument();
  // The fields are not repeated among the criteria, nor the criteria among the fields.
  expect(within(general).queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
});

test('the add row keeps the optional description behind "More" until it is asked for', async () => {
  stubApi(base);
  editor();

  const form = (await openAdd()).closest('form') as HTMLElement;
  expect(within(form).queryByLabelText('Описание')).toBeNull();

  fireEvent.click(within(form).getByRole('button', { name: 'Описание и проект' }));
  expect(await within(form).findByLabelText('Описание')).toBeInTheDocument();
  expect(within(form).queryByRole('button', { name: 'Описание и проект' })).toBeNull();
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

test('a criterion with a size on the scale shows it next to the weight; the total follows the rows', async () => {
  stubApi({
    ...base,
    'GET /metrics/m1': {
      body: metric({
        criteria: [
          criterion({ id: 'c1', title: 'Первый', position: 0, weight: 20 }),
          criterion({ id: 'c2', title: 'Второй', position: 1, weight: 12 }),
        ],
      }),
    },
  });
  editor();

  const first = (await screen.findByText('Первый')).closest('li') as HTMLElement;
  // The letter is stored lower case and shown upper case by CSS.
  expect(within(first).getByText('l')).toBeInTheDocument();
  expect(within(first).getByText(/^20\s*%$/)).toBeInTheDocument();
  // 12 is on none of the sizes (10 / 15 / 20): no size letter, the weight is still shown.
  const second = screen.getByText('Второй').closest('li') as HTMLElement;
  expect(within(second).getByText(/^12\s*%$/)).toBeInTheDocument();
  expect(within(second).queryByText(/^[sml]$/)).toBeNull();
  expect(screen.getByText('Заданные веса').nextElementSibling).toHaveTextContent('32%');
});

test('a metric that is gone says so instead of an empty form', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { status: 404, body: envelope('metric.not_found') } });
  editor();

  expect(await screen.findByText('Метрика не найдена')).toBeInTheDocument();
});

const manual = criterion({ id: 'c3', kind: 'manual', title: 'Качество работы', position: 5, weight: null, weights: { s: 10, m: 15, l: 20 }, source: 'free' });
const modeOf = (name: 'Задаю сам' | 'Добавляет сотрудник') => screen.findByRole('button', { name });

test('employee mode: the switch is on it, no add row, the source switch is shown', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric({ criteria: [manual] }) } });
  editor();

  expect(await modeOf('Добавляет сотрудник')).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByRole('group', { name: 'Откуда сотрудник берёт критерии' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Добавить критерий' })).toBeNull();
  expect(screen.queryByText('Ручное заполнение')).toBeNull();
  expect(screen.queryByText('Заданные веса')).toBeNull();
});

test('employee mode keeps the manager\'s criteria as rows and their total', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric({ criteria: [criterion({ id: 'c1', title: 'Первый', weight: 30 }), manual] }) } });
  editor();

  expect(await screen.findByText('Первый')).toBeInTheDocument();
  expect(screen.getByText('Заданные веса').nextElementSibling).toHaveTextContent('30%');
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
});

test('a metric with the manager\'s criteria: "I set them" is on, the switch sits in the criteria section and the list stays', async () => {
  stubApi(base);
  editor();

  const criteria = await screen.findByRole('region', { name: 'Критерии' });
  expect(await within(criteria).findByRole('button', { name: 'Задаю сам' })).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByText('Первый')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Добавить критерий' })).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: /Сотрудник сам добавляет критерии/ })).toBeNull();
});

test('an edited row and the add row never share a DOM id', async () => {
  stubApi({ ...base, 'GET /projects': { body: [{ id: 'pr1', name: 'Альфа', color: '#2f6fdd' }] } });
  editor();

  fireEvent.click(await screen.findByRole('button', { name: 'Изменить критерий «Первый»' }));
  const addForm = (await openAdd()).closest('form') as HTMLElement;
  fireEvent.click(within(addForm).getByRole('button', { name: 'Описание и проект' }));
  await within(addForm).findByLabelText('Описание');

  const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
  expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  // The add row's own labels reach the add row's own fields.
  expect(addForm).toContainElement(within(addForm).getByLabelText('Проект'));
});

test('a viewer without metric.manage sees no empty list and no zero total on a metric with no criteria', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['period.read'] } }, 'GET /metrics/m1': { body: metric({ criteria: [] }) } });
  editor();

  await screen.findByRole('region', { name: 'Критерии' });
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  expect(screen.queryByText('Заданные веса')).toBeNull();
  expect(screen.getByRole('region', { name: 'Критерии' }).querySelector('ul')).toBeNull();
});

test('after a criterion was added, going to the employee mode and back does not pull focus off the switch', async () => {
  let employee = false;
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': () => ({
      body: metric({
        criteria: employee ? [criterion({ id: 'c3', kind: 'manual', title: 'Качество работы', weight: null, weights: { s: 10, m: 15, l: 20 }, source: 'free' })] : [criterion({ id: 'c1', title: 'Первый' })],
      }),
    }),
    'POST /metrics/m1/criteria': async (request) => {
      const body = (await request.clone().json()) as { kind: string };
      if (body.kind === 'manual') employee = true;
      return { status: 201, body: criterion({ id: 'c9', kind: body.kind as 'fixed' | 'manual' }) };
    },
    'DELETE /criteria/c3': () => {
      employee = false;
      return { status: 204 };
    },
  });
  editor();

  fireEvent.change(await openAdd(), { target: { value: 'Третий' } });
  fireEvent.click(await sizeOf('S'));
  fireEvent.submit((await addRow()).closest('form') as HTMLFormElement);
  await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull());

  fireEvent.click(await modeOf('Добавляет сотрудник'));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull());
  fireEvent.click(await modeOf('Задаю сам'));

  expect(screen.queryByRole('textbox', { name: 'Новый критерий' })).toBeNull();
  expect(await screen.findByRole('button', { name: 'Добавить критерий' })).toBeInTheDocument();
});
