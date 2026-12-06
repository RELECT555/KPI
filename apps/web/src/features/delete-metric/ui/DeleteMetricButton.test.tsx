import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { MANAGER, envelope, metric } from '../../../../tests/metrics-fixtures';
import { DeleteMetricButton } from './DeleteMetricButton';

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
  'GET /metrics/m1': { body: metric() },
};

test('delete asks twice only when answers would be lost: confirm, then the reset question, then the flag', async () => {
  let attempt = 0;
  let deleted = false;
  const calls = stubApi({
    ...base,
    'DELETE /metrics/m1': () => {
      attempt += 1;
      if (attempt === 1) {
        return { status: 409, body: envelope('metric.reset_confirmation_required', { affected: { employees: 4, reviews: 4, items: 12 } }) };
      }
      deleted = true;
      return { status: 204 };
    },
  });
  renderApp(<DeleteMetricButton metricId="m1" onDeleted={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Удалить метрику' }));
  const first = await screen.findByRole('dialog');
  fireEvent.click(within(first).getByRole('button', { name: 'Удалить' }));

  const reset = await screen.findByText(/Сотрудников: 4, оценок: 4, ответов: 12/);
  expect(reset).toBeInTheDocument();
  expect(calls.find((c) => c.method === 'DELETE')?.path).toBe('/metrics/m1?version=3');

  fireEvent.click(await screen.findByRole('button', { name: 'Сбросить и сохранить' }));
  await waitFor(() => expect(deleted).toBe(true));
  expect(calls.filter((c) => c.method === 'DELETE')[1]?.path).toBe('/metrics/m1?version=3&confirmReset=true');
});

test('without metric.manage the delete button is not in the DOM', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['period.read'] } } });
  renderApp(<DeleteMetricButton metricId="m1" onDeleted={() => {}} />);

  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(screen.queryByRole('button', { name: 'Удалить метрику' })).toBeNull();
});

test('a conflict while deleting is said inside the dialog, not as a toast', async () => {
  stubApi({
    ...base,
    'DELETE /metrics/m1': { status: 409, body: envelope('metric.version_conflict', { currentVersion: 4 }) },
  });
  renderApp(<DeleteMetricButton metricId="m1" onDeleted={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Удалить метрику' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Удалить' }));

  expect(await screen.findByText('Метрику изменил другой пользователь')).toBeInTheDocument();
});
