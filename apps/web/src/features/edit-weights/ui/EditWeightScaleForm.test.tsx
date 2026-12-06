import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { MANAGER, envelope } from '../../../../tests/metrics-fixtures';
import { EditWeightScaleForm } from './EditWeightScaleForm';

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
  'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 2 } },
};

const field = (size: 'S' | 'M' | 'L') => screen.findByLabelText(size);

test('S not below M is refused with the reason and the save button stays off', async () => {
  const calls = stubApi(base);
  renderApp(<EditWeightScaleForm />);

  fireEvent.change(await field('S'), { target: { value: '15' } });

  expect(await screen.findByText('Значения должны строго расти: S меньше M, M меньше L.')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Сохранить шкалу' })).toBeDisabled();
  expect(calls.some((c) => c.method === 'PUT')).toBe(false);
});

test.each([
  ['0', '15', '20', 'Каждое значение — от 1 до 100.'],
  ['10', '15', '101', 'Каждое значение — от 1 до 100.'],
  ['10', '15.5', '20', 'Введите целые числа во все три поля.'],
  ['', '15', '20', 'Введите целые числа во все три поля.'],
])('S=%s M=%s L=%s: %s', async (s, m, l, message) => {
  stubApi(base);
  renderApp(<EditWeightScaleForm />);

  fireEvent.change(await field('S'), { target: { value: s } });
  fireEvent.change(await field('M'), { target: { value: m } });
  fireEvent.change(await field('L'), { target: { value: l } });

  expect(await screen.findByText(message)).toBeInTheDocument();
});

test('a valid scale is saved with the version it was read at', async () => {
  const calls = stubApi({ ...base, 'PUT /weight-scale': { body: { s: 5, m: 15, l: 20, version: 3 } } });
  renderApp(<EditWeightScaleForm />);

  fireEvent.change(await field('S'), { target: { value: '5' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить шкалу' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
  expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ s: 5, m: 15, l: 20, version: 2 });
});

test('the boundary 1 < 2 < 100 is valid', async () => {
  stubApi(base);
  renderApp(<EditWeightScaleForm />);

  fireEvent.change(await field('S'), { target: { value: '1' } });
  fireEvent.change(await field('M'), { target: { value: '2' } });
  fireEvent.change(await field('L'), { target: { value: '100' } });

  expect(await screen.findByRole('button', { name: 'Сохранить шкалу' })).toBeEnabled();
});

test('a published quarter: fields are read-only and the save button is absent', async () => {
  stubApi({ ...base, 'GET /periods/current': { body: { id: 'p1', status: 'published' } } });
  renderApp(<EditWeightScaleForm />);

  expect(await screen.findByText('Квартал опубликован')).toBeInTheDocument();
  expect(await field('S')).toHaveAttribute('readonly');
  expect(screen.queryByRole('button', { name: 'Сохранить шкалу' })).toBeNull();
});

test('a version conflict is an inline banner and the typed values stay', async () => {
  stubApi({
    ...base,
    'PUT /weight-scale': { status: 409, body: envelope('weight_scale.version_conflict', { currentVersion: 3 }) },
  });
  renderApp(<EditWeightScaleForm />);

  fireEvent.change(await field('S'), { target: { value: '5' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить шкалу' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Это изменил другой пользователь');
  expect(await field('S')).toHaveValue('5');
});
