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
const createdCriterion = { status: 201, body: criterion({ id: 'c9', metricId: 'm9', kind: 'manual', weight: null, source: 'free' }) };

const base: Stub = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /projects': { body: [{ id: 'pr1', name: 'Альфа', color: '#2f6fdd' }] },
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
const submit = () => screen.findByRole('button', { name: 'Создать метрику' });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const posts = (calls: ReturnType<typeof stubApi>) => calls.filter((c) => c.method === 'POST');
const typeButton = (name: 'Текст' | 'Список') => screen.findByRole('button', { name });

test('creates the metric, then its one container criterion (type «Текст» by default), then closes', async () => {
  const { calls, onDone, onPartial } = setup();

  type(await titleField(), '  Качество поставки  ');
  expect(await typeButton('Текст')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  expect(posts(calls).map((c) => `${c.method} ${c.path}`)).toEqual(['POST /metrics', 'POST /metrics/m9/criteria']);
  expect(posts(calls)[0]?.body).toEqual({ title: 'Качество поставки', description: '', jobTitleIds: [] });
  expect(posts(calls)[1]?.body).toEqual({ kind: 'manual', title: 'Качество поставки', description: '', source: 'free' });
  expect(onPartial).not.toHaveBeenCalled();
});

test('«Список» makes the container take its criteria from the directory: source is projects', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Проекты');
  fireEvent.click(await typeButton('Список'));
  expect(await typeButton('Список')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText(/Критерий выбирают из справочника/)).toBeInTheDocument();
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)[1]?.body).toEqual({ kind: 'manual', title: 'Проекты', description: '', source: 'projects' });
});

test('there is no way to write a criterion with a fixed weight here: no rows, no sizes, no percent', async () => {
  setup();

  await titleField();
  expect(screen.queryByLabelText('Название критерия')).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /Сотрудник сам добавляет критерии/ })).toBeNull();
  expect(screen.queryByText('Размер')).toBeNull();
});

test('sends the chosen job titles', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Командная работа');
  fireEvent.click(await screen.findByRole('button', { name: 'Аналитик' }));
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
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)[0]?.body).toEqual({ title: 'Метрика', description: '', jobTitleIds: [] });
});

test('the description is optional and goes with the metric when it is written', async () => {
  const { calls, onDone } = setup();

  type(await titleField(), 'Метрика');
  type(await screen.findByLabelText('Описание'), 'Как мы это измеряем');
  fireEvent.click(await submit());

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts(calls)[0]?.body).toEqual({ title: 'Метрика', description: 'Как мы это измеряем', jobTitleIds: [] });
});

test('a description of 1001 characters is refused: nothing is sent', async () => {
  const { calls } = setup();

  type(await titleField(), 'Метрика');
  type(await screen.findByLabelText('Описание'), 'о'.repeat(1001));
  fireEvent.click(await submit());

  expect(await screen.findByText('Не длиннее 1000 символов.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

test('an empty metric title is refused', async () => {
  const { calls } = setup();

  fireEvent.click(await submit());

  expect(await screen.findByText('Введите название.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

test('a failing container keeps the metric: onPartial(id) and a toast saying the type was not saved', async () => {
  const { onDone, onPartial } = setup({ ...base, 'POST /metrics/m9/criteria': { status: 500, body: envelope('internal') } });

  type(await titleField(), 'Метрика');
  fireEvent.click(await submit());

  await waitFor(() => expect(onPartial).toHaveBeenCalledWith('m9'));
  expect(onDone).not.toHaveBeenCalled();
  expect(await screen.findByText(/тип критериев не сохранён/)).toBeInTheDocument();
});

test('a container that needs a reset confirmation asks first, then repeats with confirmReset', async () => {
  const { calls, onDone, onPartial } = setup({
    ...base,
    'POST /metrics/m9/criteria': async (request) => {
      const body = (await request.clone().json()) as { confirmReset?: boolean };
      return body.confirmReset !== true
        ? { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 2, reviews: 2, items: 2 } }) }
        : createdCriterion;
    },
  });

  type(await titleField(), 'Метрика');
  fireEvent.click(await submit());

  const dialog = await screen.findByRole('dialog');
  expect(onDone).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Сбросить и сохранить' }));

  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  expect(onPartial).not.toHaveBeenCalled();
  expect(posts(calls).filter((c) => c.path === '/metrics/m9/criteria').map((c) => (c.body as { confirmReset?: boolean }).confirmReset)).toEqual([undefined, true]);
});

test('declining the reset keeps the metric: onPartial(id), nothing more is sent', async () => {
  const { calls, onDone, onPartial } = setup({
    ...base,
    'POST /metrics/m9/criteria': { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 1, reviews: 1, items: 1 } }) },
  });

  type(await titleField(), 'Метрика');
  fireEvent.click(await submit());
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Не менять' }));

  await waitFor(() => expect(onPartial).toHaveBeenCalledWith('m9'));
  expect(onDone).not.toHaveBeenCalled();
  expect(posts(calls)).toHaveLength(2);
});

test('a failing metric create keeps the form and calls nothing back', async () => {
  const { calls, onDone, onPartial } = setup({ ...base, 'POST /metrics': { status: 500, body: envelope('internal') } });

  type(await titleField(), 'Метрика');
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
});

test('a published quarter: no form in the DOM', async () => {
  setup({ ...base, 'GET /periods/current': { body: { id: 'p1', status: 'published', title: 'Q4 2026' } } });

  await waitFor(() => expect(screen.queryByLabelText('Название')).toBeNull());
  expect(screen.queryByRole('button', { name: 'Создать метрику' })).toBeNull();
});
