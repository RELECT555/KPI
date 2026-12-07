import { afterEach, beforeEach, expect, rs, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Toaster } from '@/shared/ui';
import { renderApp, resetApp, stubApi, useRussian, type Stub } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, criterion, envelope, metric, summary } from '../../../../tests/metrics-fixtures';
import { CreateMetricForm } from './CreateMetricForm';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const created = { status: 201, body: metric({ id: 'm9', title: 'Новая', criteria: [] }) };
const createdCriterion = { status: 201, body: criterion({ id: 'c9', metricId: 'm9' }) };

const base: Stub = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /projects': { body: [{ id: 'pr1', name: 'Альфа', color: '#2f6fdd' }] },
  'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 1 } },
  'GET /metrics/summary': { body: summary() },
  'POST /metrics': created,
  'POST /metrics/m9/criteria': createdCriterion,
};

function setup(stub: Stub = base) {
  const calls = stubApi(stub);
  const onDone = rs.fn();
  const onPartial = rs.fn();
  const onCancel = rs.fn();
  renderApp(
    <>
      <CreateMetricForm onDone={onDone} onPartial={onPartial} onCancel={onCancel} />
      <Toaster />
    </>,
  );
  return { calls, onDone, onPartial, onCancel };
}

const titleField = () => screen.findByLabelText('Название');
const rowTitles = () => screen.getAllByLabelText('Название критерия');
/** The S/M/L button of a row: the label is the size, the text beside it is the percent from the scale. */
const sizeButton = (row: number, size: 'S' | 'M' | 'L') =>
  within(rowTitles()[row]?.closest('li') as HTMLElement).findByRole('button', { name: (accessibleName) => accessibleName.startsWith(`${size} `) });
const submit = () => screen.findByRole('button', { name: 'Создать метрику' });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const posts = (calls: ReturnType<typeof stubApi>) => calls.filter((c) => c.method === 'POST');

/** Fills the nth criterion row (0-based); the form adds a blank row after a filled one by itself. */
async function fillRow(index: number, title: string, size?: 'S' | 'M' | 'L') {
  await waitFor(() => expect(rowTitles().length).toBeGreaterThan(index));
  type(rowTitles()[index] as HTMLElement, title);
  if (size) fireEvent.click(await sizeButton(index, size));
}

test('creates the metric, then its criteria in row order, then closes', async () => {
  const { calls, onDone, onPartial } = setup();

  type(await titleField(), '  Качество поставки  ');
  await fillRow(0, 'Срок', 'M');
  await fillRow(1, 'Дефекты', 'M');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  expect(posts(calls).map((c) => `${c.method} ${c.path}`)).toEqual([
    'POST /metrics',
    'POST /metrics/m9/criteria',
    'POST /metrics/m9/criteria',
  ]);
  expect(posts(calls)[0]?.body).toEqual({ title: 'Качество поставки', description: '', jobTitleIds: [] });
  expect(posts(calls)[1]?.body).toEqual({ kind: 'fixed', title: 'Срок', description: '', weight: 15 });
  expect(posts(calls)[2]?.body).toEqual({ kind: 'fixed', title: 'Дефекты', description: '', weight: 15 });
  expect(onPartial).not.toHaveBeenCalled();
});

test('sends the chosen job titles', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Командная работа');
  fireEvent.click(await screen.findByRole('button', { name: 'Аналитик' }));
  await fillRow(0, 'Помощь коллегам', 'L');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)[0]?.body).toEqual({ title: 'Командная работа', description: '', jobTitleIds: ['j2'] });
});

test('"Вся команда" is pressed by default; picking a job title replaces it and picking it again sends nobody', async () => {
  const { calls, onDone } = setup();

  const all = await screen.findByRole('button', { name: 'Вся команда' });
  expect(all).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await screen.findByRole('button', { name: 'Аналитик' }));
  expect(all).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(all);
  expect(all).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Аналитик' })).toHaveAttribute('aria-pressed', 'false');

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)[0]?.body).toEqual({ title: 'Метрика', description: '', jobTitleIds: [] });
});

test('the description is optional and goes with the metric when it is written', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Метрика');
  type(await screen.findByLabelText('Описание'), 'Как мы это измеряем');
  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)[0]?.body).toEqual({ title: 'Метрика', description: 'Как мы это измеряем', jobTitleIds: [] });
});

test('a description of 1001 characters is refused: nothing is sent', async () => {
  const { calls } = setup();

  type(await titleField(), 'Метрика');
  type(await screen.findByLabelText('Описание'), 'о'.repeat(1001));
  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await submit());

  expect(await screen.findByText('Не длиннее 1000 символов.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

test('without any criterion nothing is sent and the form says why', async () => {
  const { calls } = setup();

  type(await titleField(), 'Пустая');
  fireEvent.click(await submit());

  expect(await screen.findByText('Добавьте хотя бы один критерий.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

test('an empty metric title is refused', async () => {
  const { calls } = setup();

  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await submit());

  expect(await screen.findByText('Введите название.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

test('a row with a weight but no title is refused in that row', async () => {
  const { calls } = setup();

  type(await titleField(), 'Метрика');
  await fillRow(0, '', 'M');
  fireEvent.click(await submit());

  expect(await screen.findByText('Введите название.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

const employeeBox = () => screen.findByRole('checkbox', { name: /Сотрудник сам добавляет критерии/ });

test('a trailing blank row appears by itself and is never sent', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Метрика');
  await waitFor(() => expect(rowTitles()).toHaveLength(1));
  type(rowTitles()[0] as HTMLElement, 'Срок');
  await waitFor(() => expect(rowTitles()).toHaveLength(2));
  fireEvent.click(await sizeButton(0, 'M'));
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)).toHaveLength(2);
});

test('Enter in a row moves to the next row instead of submitting', async () => {
  const { calls } = setup();

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  await waitFor(() => expect(rowTitles()).toHaveLength(2));
  fireEvent.keyDown(rowTitles()[0] as HTMLElement, { key: 'Enter' });

  await waitFor(() => expect(rowTitles()[1]).toHaveFocus());
  expect(posts(calls)).toHaveLength(0);
});

test('a filled row can be removed', async () => {
  setup();

  await fillRow(0, 'Срок', 'M');
  await waitFor(() => expect(rowTitles()).toHaveLength(2));
  fireEvent.click(screen.getByRole('button', { name: 'Убрать критерий «Срок»' }));

  await waitFor(() => expect(rowTitles()).toHaveLength(1));
  expect(rowTitles()[0]).toHaveValue('');
});

test.each([
  ['a metric title of 101 characters', 'м'.repeat(101), 'Срок', 'Не длиннее 100 символов.'],
  ['a criterion title of 101 characters', 'Метрика', 'к'.repeat(101), 'Не длиннее 100 символов.'],
])('refuses %s: nothing is sent', async (_name, metricTitle, rowTitle, message) => {
  const { calls } = setup();

  type(await titleField(), metricTitle);
  await fillRow(0, rowTitle, 'M');
  fireEvent.click(await submit());

  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

test('every row shows the three sizes with the percent of the scale; there is no free percent field', async () => {
  setup();

  await fillRow(0, 'Срок');

  expect(await sizeButton(0, 'S')).toHaveTextContent('10%');
  expect(await sizeButton(0, 'M')).toHaveTextContent('15%');
  expect(await sizeButton(0, 'L')).toHaveTextContent('20%');
  expect(screen.queryByLabelText('Вес')).toBeNull();
  expect(screen.queryByRole('textbox', { name: /Вес/ })).toBeNull();
});

test('the chosen size is pressed, the others are not; picking another moves the choice', async () => {
  setup();

  await fillRow(0, 'Срок', 'M');
  expect(await sizeButton(0, 'M')).toHaveAttribute('aria-pressed', 'true');
  expect(await sizeButton(0, 'S')).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(await sizeButton(0, 'L'));
  expect(await sizeButton(0, 'L')).toHaveAttribute('aria-pressed', 'true');
  expect(await sizeButton(0, 'M')).toHaveAttribute('aria-pressed', 'false');
});

test('a row with a title but no size is refused: ask to pick one, send nothing', async () => {
  const { calls } = setup();

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок');
  fireEvent.click(await submit());

  expect(await screen.findByText('Выберите размер: S, M или L.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

test('the weight sent is the scale value of the chosen size', async () => {
  const { calls, onDone } = setup({ ...base, 'GET /weight-scale': { body: { s: 5, m: 12.5, l: 40, version: 2 } } });

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Дробный', 'M');
  await fillRow(1, 'Крупный', 'L');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls).slice(1).map((c) => (c.body as { weight: number }).weight)).toEqual([12.5, 40]);
});

test('the sum of weights is not mentioned: only sizes matter, the formula does not use them', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Первый', 'L');
  await fillRow(1, 'Второй', 'L');
  await fillRow(2, 'Третий', 'L');
  await fillRow(3, 'Четвёртый', 'L');
  await fillRow(4, 'Пятый', 'L');
  await fillRow(5, 'Шестой', 'L');

  expect(screen.queryByText(/100%/)).toBeNull();
  fireEvent.click(await submit());
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)).toHaveLength(7);
});

test('the employee-fills box is off by default and the criterion rows are there', async () => {
  setup();

  expect(await employeeBox()).toHaveAttribute('aria-checked', 'false');
  expect(await screen.findByLabelText('Название критерия')).toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Откуда сотрудник берёт критерии' })).toBeNull();
});

test('with the box ticked the rows are gone and one manual criterion named like the metric is created', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Проекты квартала');
  fireEvent.click(await employeeBox());
  await waitFor(() => expect(screen.queryByLabelText('Название критерия')).toBeNull());
  expect(screen.queryByRole('button', { name: (n) => n.startsWith('S ') })).toBeNull();
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls).map((c) => c.path)).toEqual(['/metrics', '/metrics/m9/criteria']);
  expect(posts(calls)[1]?.body).toEqual({ kind: 'manual', title: 'Проекты квартала', description: '', source: 'free' });
});

test('the employee may pick projects from the directory instead of typing: source is projects', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Проекты квартала');
  fireEvent.click(await employeeBox());
  expect(await screen.findByRole('button', { name: 'Свободный ввод' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await screen.findByRole('button', { name: 'Справочник «Проекты»' }));
  expect(await screen.findByRole('button', { name: 'Справочник «Проекты»' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect((posts(calls)[1]?.body as { source: string }).source).toBe('projects');
});

test('ticked, rows typed earlier are ignored: only the manual criterion is sent', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await employeeBox());
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)).toHaveLength(2);
  expect((posts(calls)[1]?.body as { kind: string }).kind).toBe('manual');
});

test('unticking brings the rows back with what was typed', async () => {
  setup();

  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await employeeBox());
  fireEvent.click(await employeeBox());

  expect(await screen.findByDisplayValue('Срок')).toBeInTheDocument();
});

test('a failing second criterion keeps the metric: onPartial(id) and a toast naming it', async () => {
  let attempt = 0;
  const { onDone, onPartial } = setup({
    ...base,
    'POST /metrics/m9/criteria': () => {
      attempt += 1;
      return attempt === 1 ? createdCriterion : { status: 500, body: envelope('internal') };
    },
  });

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  await fillRow(1, 'Дефекты', 'M');
  fireEvent.click(await submit());

  await waitFor(() => expect(onPartial).toHaveBeenCalledWith('m9'));
  expect(onDone).not.toHaveBeenCalled();
  expect(await screen.findByText(/критерий «Дефекты» не сохранён/)).toBeInTheDocument();
});

test('a criterion that needs a reset confirmation asks first, then continues from that row with confirmReset', async () => {
  const { calls, onDone, onPartial } = setup({
    ...base,
    'POST /metrics/m9/criteria': async (request) => {
      const body = (await request.clone().json()) as { title: string; confirmReset?: boolean };
      return body.title === 'Дефекты' && body.confirmReset !== true
        ? { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 2, reviews: 2, items: 2 } }) }
        : createdCriterion;
    },
  });

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  await fillRow(1, 'Дефекты', 'M');
  await fillRow(2, 'Сроки ревью', 'S');
  fireEvent.click(await submit());

  const dialog = await screen.findByRole('dialog');
  expect(onDone).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Сбросить и сохранить' }));

  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  expect(onPartial).not.toHaveBeenCalled();
  const sent = posts(calls)
    .filter((c) => c.path === '/metrics/m9/criteria')
    .map((c) => c.body as { title: string; confirmReset?: boolean });
  expect(sent).toEqual([
    { kind: 'fixed', title: 'Срок', description: '', weight: 15 },
    { kind: 'fixed', title: 'Дефекты', description: '', weight: 15 },
    { kind: 'fixed', title: 'Дефекты', description: '', weight: 15, confirmReset: true },
    { kind: 'fixed', title: 'Сроки ревью', description: '', weight: 10, confirmReset: true },
  ]);
});

test('declining the reset keeps the metric: onPartial(id), nothing more is sent', async () => {
  const { calls, onDone, onPartial } = setup({
    ...base,
    'POST /metrics/m9/criteria': async (request) => {
      const body = (await request.clone().json()) as { title: string };
      return body.title === 'Дефекты'
        ? { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 1, reviews: 1, items: 1 } }) }
        : createdCriterion;
    },
  });

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  await fillRow(1, 'Дефекты', 'M');
  fireEvent.click(await submit());
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Не менять' }));

  await waitFor(() => expect(onPartial).toHaveBeenCalledWith('m9'));
  expect(onDone).not.toHaveBeenCalled();
  expect(posts(calls)).toHaveLength(3);
});

test('a failing metric create keeps the form and calls nothing back', async () => {
  const { calls, onDone, onPartial } = setup({ ...base, 'POST /metrics': { status: 500, body: envelope('internal') } });

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await submit());

  await waitFor(() => expect(posts(calls)).toHaveLength(1));
  expect(onDone).not.toHaveBeenCalled();
  expect(onPartial).not.toHaveBeenCalled();
  expect(await titleField()).toHaveValue('Метрика');
});

test('a double click on the button creates one metric', async () => {
  const { calls, onDone } = setup({
    ...base,
    'POST /metrics': async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return created;
    },
  });

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  const button = await submit();
  fireEvent.click(button);
  fireEvent.click(button);

  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  expect(posts(calls).filter((c) => c.path === '/metrics')).toHaveLength(1);
});

test('a failing job-titles list shows a retry and the form still works', async () => {
  const { calls, onDone } = setup({ ...base, 'GET /job-titles': { status: 500, body: envelope('internal') } });

  expect(await screen.findByText('Не удалось загрузить должности')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)[0]?.body).toEqual({ title: 'Метрика', description: '', jobTitleIds: [] });
});

test('while saving, cancel is not available', async () => {
  const { onCancel } = setup({
    ...base,
    'POST /metrics': async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
      return created;
    },
  });

  type(await titleField(), 'Метрика');
  await fillRow(0, 'Срок', 'M');
  fireEvent.click(await submit());

  const cancel = await screen.findByRole('button', { name: 'Отмена' });
  await waitFor(() => expect(cancel).toBeDisabled());
  fireEvent.click(cancel);
  expect(onCancel).not.toHaveBeenCalled();
});

test('the cancel button calls onCancel and sends nothing', async () => {
  const { calls, onCancel } = setup();

  fireEvent.click(await screen.findByRole('button', { name: 'Отмена' }));

  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(posts(calls)).toHaveLength(0);
});

test('without metric.manage the form is absent from the DOM', async () => {
  setup({ ...base, 'GET /access/me': { body: { actions: ['period.read'] } } });

  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(screen.queryByLabelText('Название')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Создать метрику' })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /Сотрудник сам добавляет критерии/ })).toBeNull();
});

test('a published quarter: no form in the DOM', async () => {
  setup({ ...base, 'GET /periods/current': { body: { id: 'p1', status: 'published', title: 'Q4 2026' } } });

  await waitFor(() => expect(screen.queryByLabelText('Название')).toBeNull());
  expect(screen.queryByRole('button', { name: 'Создать метрику' })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /Сотрудник сам добавляет критерии/ })).toBeNull();
});
