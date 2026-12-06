import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { MANAGER, criterion, envelope, metric, summary } from '../../../../tests/metrics-fixtures';
import { SaveCriterionForm } from './SaveCriterionForm';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const base = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
  'GET /projects': { body: [{ id: 'pr1', name: 'Альфа', color: '#2f6fdd' }] },
  'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 1 } },
  'GET /metrics/summary': { body: summary() },
  'GET /metrics/m1': { body: metric({ criteria: [] }) },
};

const weightField = () => screen.findByLabelText('Вес');
const submit = () => screen.findByRole('button', { name: 'Добавить критерий' });

test.each([['0'], ['101'], ['abc'], ['']])('weight "%s" is refused: nothing is sent', async (typed) => {
  const calls = stubApi(base);
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Сроки' } });
  fireEvent.change(await weightField(), { target: { value: typed } });
  fireEvent.click(await submit());

  await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('shows how the sum of fixed weights changes: 40 + 35 leaves 25 %', async () => {
  stubApi(base);
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.change(await weightField(), { target: { value: '35' } });

  expect(await screen.findByText('После сохранения сумма заданных весов — 75%, останется 25%.')).toBeInTheDocument();
});

test('a sum over 100 % is shown as a warning but does not block the save', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': { status: 201, body: criterion({ id: 'c2', weight: 70 }) } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Много' } });
  fireEvent.change(await weightField(), { target: { value: '70' } });

  expect(await screen.findByText(/больше 100% на 10%/)).toBeInTheDocument();
  fireEvent.click(await submit());
  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
    kind: 'fixed',
    title: 'Много',
    description: '',
    weight: 70,
    projectId: null,
  });
});

test('a comma is a decimal separator: 12,5 is sent as 12.5', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': { status: 201, body: criterion({ id: 'c2' }) } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Дробный' } });
  fireEvent.change(await weightField(), { target: { value: '12,5' } });
  fireEvent.click(await submit());

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect((calls.find((c) => c.method === 'POST')?.body as { weight: number }).weight).toBe(12.5);
});

test('a manual criterion shows the scale it will copy and sends no weight', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': { status: 201, body: criterion({ id: 'c3', kind: 'manual' }) } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Ручное заполнение' }));
  const sizes = await screen.findByText('Веса по размеру');
  const group = sizes.parentElement as HTMLElement;
  expect(await within(group).findByText('15')).toBeInTheDocument();
  expect(screen.queryByLabelText('Вес')).toBeNull();

  fireEvent.change(screen.getByLabelText('Название критерия'), { target: { value: 'Проекты' } });
  fireEvent.click(await submit());

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
    kind: 'manual',
    title: 'Проекты',
    description: '',
    source: 'free',
  });
});

test('changing the kind of a saved criterion asks to confirm the reset, then repeats with the flag', async () => {
  let attempt = 0;
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric() },
    'PATCH /criteria/c1': () => {
      attempt += 1;
      return attempt === 1
        ? { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 2, reviews: 2, items: 2 } }) }
        : { body: criterion({ kind: 'manual', version: 2 }) };
    },
  });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="c1" onDone={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Ручное заполнение' }));
  expect(await screen.findByText(/Смена типа сбросит ответы/)).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить критерий' }));

  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Сбросить и сохранить' }));

  await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2));
  const [first, second] = calls.filter((c) => c.method === 'PATCH');
  expect(first?.body).not.toHaveProperty('confirmReset');
  expect(second?.body).toMatchObject({ kind: 'manual', version: 1, confirmReset: true });
});
