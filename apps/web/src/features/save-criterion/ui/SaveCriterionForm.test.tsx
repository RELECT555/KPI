import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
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

const size = (name: 'S' | 'M' | 'L') => screen.findByRole('button', { name: (accessibleName) => accessibleName.startsWith(`${name} `) });
const submit = () => screen.findByRole('button', { name: 'Добавить критерий' });

test('a new criterion offers S, M and L with the percent of the scale and no free percent field', async () => {
  stubApi(base);
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  expect(await size('S')).toHaveTextContent('10%');
  expect(await size('M')).toHaveTextContent('15%');
  expect(await size('L')).toHaveTextContent('20%');
  expect(screen.queryByLabelText('Вес')).toBeNull();
  expect(screen.queryByText(/100%/)).toBeNull();
});

test('no size picked: the criterion is refused and nothing is sent', async () => {
  const calls = stubApi(base);
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Сроки' } });
  fireEvent.click(await submit());

  expect(await screen.findByText('Выберите размер: S, M или L.')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('the chosen size sends its scale value as the weight', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': { status: 201, body: criterion({ id: 'c2', weight: 20 }) } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Название критерия'), { target: { value: 'Много' } });
  fireEvent.click(await size('L'));
  fireEvent.click(await submit());

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
    kind: 'fixed',
    title: 'Много',
    description: '',
    weight: 20,
    projectId: null,
  });
});

test('a saved criterion whose weight is on the scale shows that size pressed', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric({ criteria: [criterion({ weight: 15 })] }) } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="c1" onDone={() => {}} />);

  expect(await size('M')).toHaveAttribute('aria-pressed', 'true');
  expect(await size('S')).toHaveAttribute('aria-pressed', 'false');
});

test('an old weight that is not on the scale is named, no size is pressed, and saving keeps it', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ criteria: [criterion({ weight: 40 })] }) },
    'PATCH /criteria/c1': { body: criterion({ weight: 40, version: 2 }) },
  });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="c1" onDone={() => {}} />);

  expect(await screen.findByText(/Сейчас вес 40%, его нет в шкале/)).toBeInTheDocument();
  for (const name of ['S', 'M', 'L'] as const) expect(await size(name)).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить критерий' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ kind: 'fixed', weight: 40, version: 1 });
});

test('there is no choice of a criterion type: a criterion is a title and a size', async () => {
  stubApi(base);
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  await screen.findByLabelText('Название критерия');
  expect(screen.queryByText('Тип критерия')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Ручное заполнение' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Размер задаёте вы' })).toBeNull();
});
