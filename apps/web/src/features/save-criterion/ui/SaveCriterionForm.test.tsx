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
// Enter in the title: the add row has no button of its own.
const submit = async () => (await title()).closest('form') as HTMLFormElement;
const title = () => screen.findByRole('textbox', { name: 'Новый критерий' });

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

  fireEvent.change(await title(), { target: { value: 'Сроки' } });
  fireEvent.submit(await submit());

  expect(await screen.findByText('Выберите размер: S, M или L.')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('the chosen size sends its scale value as the weight', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': { status: 201, body: criterion({ id: 'c2', weight: 20 }) } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" onDone={() => {}} />);

  fireEvent.change(await title(), { target: { value: 'Много' } });
  fireEvent.click(await size('L'));
  fireEvent.submit(await submit());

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

  await title();
  expect(screen.queryByText('Тип критерия')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Ручное заполнение' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Размер задаёте вы' })).toBeNull();
});

const added = { status: 201, body: criterion({ id: 'c2', title: 'Сроки', weight: 15 }) };

test('Enter in the title saves the criterion', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': added });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" />);

  const input = await title();
  fireEvent.change(input, { target: { value: 'Сроки' } });
  fireEvent.click(await size('M'));
  fireEvent.submit(input.closest('form') as HTMLFormElement);

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ kind: 'fixed', title: 'Сроки', description: '', weight: 15, projectId: null });
});

test('a second submit while the first is in flight sends one POST', async () => {
  let release = () => {};
  const calls = stubApi({
    ...base,
    'POST /metrics/m1/criteria': () => new Promise((resolve) => (release = () => resolve(added))),
  });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" />);

  const input = await title();
  fireEvent.change(input, { target: { value: 'Сроки' } });
  fireEvent.click(await size('M'));
  const form = input.closest('form') as HTMLFormElement;
  fireEvent.submit(form);
  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  fireEvent.submit(form);
  await new Promise((resolve) => setTimeout(resolve, 80));
  release();

  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
});

test('a failed save keeps what was typed', async () => {
  const calls = stubApi({ ...base, 'POST /metrics/m1/criteria': { status: 500, body: envelope('internal') } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" />);

  fireEvent.change(await title(), { target: { value: 'Сроки' } });
  fireEvent.click(await size('M'));
  fireEvent.submit(await submit());

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(await title()).toHaveValue('Сроки');
  expect(await size('M')).toHaveAttribute('aria-pressed', 'true');
});

test('description and project wait behind "More"', async () => {
  stubApi(base);
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" />);

  await title();
  expect(screen.queryByLabelText('Описание')).toBeNull();
  expect(screen.queryByLabelText('Проект')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Описание и проект' }));

  expect(await screen.findByLabelText('Описание')).toBeInTheDocument();
  expect(await screen.findByLabelText('Проект')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Описание и проект' })).toBeNull();
});

test('the add row has no Done button and takes focus only when asked to', async () => {
  stubApi(base);
  const { unmount } = renderApp(<SaveCriterionForm metricId="m1" criterionId="new" />);

  expect(document.activeElement).not.toBe(await title());
  expect(screen.queryByRole('button', { name: 'Готово' })).toBeNull();
  unmount();

  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" autoFocus />);
  expect(await title()).toHaveFocus();
});

test('editing a saved criterion still opens in its title, with the description link and Cancel', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric({ criteria: [criterion({ weight: 15 })] }) } });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="c1" onDone={() => {}} />);

  expect(await screen.findByLabelText('Название критерия')).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Отмена' })).toBeInTheDocument();
  expect(await screen.findByLabelText('Проект')).toBeInTheDocument();
});

test('while a criterion is being saved the add row ignores typing, so nothing typed next is wiped by the reset', async () => {
  let release = () => {};
  const calls = stubApi({
    ...base,
    'POST /metrics/m1/criteria': () => new Promise((resolve) => (release = () => resolve(added))),
  });
  renderApp(<SaveCriterionForm metricId="m1" criterionId="new" />);

  const input = await title();
  fireEvent.change(input, { target: { value: 'Сроки' } });
  fireEvent.click(await size('M'));
  fireEvent.submit(input.closest('form') as HTMLFormElement);

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  await waitFor(() => expect(input.hasAttribute('readonly')).toBe(true));
  release();
  await waitFor(() => expect(input.hasAttribute('readonly')).toBe(false));
});
