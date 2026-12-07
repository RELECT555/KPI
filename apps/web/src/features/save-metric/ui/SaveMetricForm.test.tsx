import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, envelope, metric } from '../../../../tests/metrics-fixtures';
import { SaveMetricForm } from './SaveMetricForm';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const base = {
  'GET /access/me': { body: { actions: MANAGER } },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /periods/current': { status: 404, body: envelope('period.not_found') },
};

test('a change that would reset answers asks first, then repeats the SAME request with confirmReset', async () => {
  let attempt = 0;
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric() },
    'PATCH /metrics/m1': () => {
      attempt += 1;
      return attempt === 1
        ? { status: 409, body: envelope('metric.reset_confirmation_required', { metricId: 'm1', affected: { employees: 3, reviews: 3, items: 8 } }) }
        : { body: metric({ jobTitleIds: ['j1'], version: 4 }) };
    },
  });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Разработчик' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }));

  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('Сбросить ответы сотрудников?')).toBeInTheDocument();
  expect(within(dialog).getByText(/Сотрудников: 3, оценок: 3, ответов: 8/)).toBeInTheDocument();
  // Nothing was confirmed yet: the first request went out without the flag.
  const first = calls.filter((c) => c.method === 'PATCH');
  expect(first).toHaveLength(1);
  expect(first[0]?.body).toEqual({ jobTitleIds: ['j1'], version: 3 });

  fireEvent.click(within(dialog).getByRole('button', { name: 'Сбросить и сохранить' }));
  await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'PATCH')[1]?.body).toEqual({ jobTitleIds: ['j1'], version: 3, confirmReset: true });
});

test('"Вся команда" is pressed while nobody is picked: a job title replaces it, picking it again clears the choice', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric({ jobTitleIds: ['j1'] }) },
    'PATCH /metrics/m1': { body: metric({ jobTitleIds: [], version: 4 }) },
  });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  const all = await screen.findByRole('button', { name: 'Вся команда' });
  const developer = screen.getByRole('button', { name: 'Разработчик' });
  expect(all).toHaveAttribute('aria-pressed', 'false');
  expect(developer).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(all);
  expect(all).toHaveAttribute('aria-pressed', 'true');
  expect(developer).toHaveAttribute('aria-pressed', 'false');
  // Pressing the chosen "all" again must not leave it unpressed with nothing else picked.
  fireEvent.click(all);
  expect(all).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ jobTitleIds: [], version: 3 });
});

test('changing the assignment warns that answers may be reset, before anything is sent', async () => {
  stubApi({ ...base, 'GET /metrics/m1': { body: metric() } });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  expect(screen.queryByText(/Смена назначения может сбросить ответы/)).toBeNull();
  await screen.findByLabelText('Название');
  fireEvent.click(await screen.findByRole('button', { name: 'Разработчик' }));

  expect(await screen.findByText(/Смена назначения может сбросить ответы/)).toBeInTheDocument();
});

test('declining the reset sends nothing more', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric() },
    'PATCH /metrics/m1': {
      status: 409,
      body: envelope('metric.reset_confirmation_required', { affected: { employees: 1, reviews: 1, items: 2 } }),
    },
  });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Разработчик' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Не менять' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1);
});

test('a title change alone sends only the title: no reset question', async () => {
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': { body: metric() },
    'PATCH /metrics/m1': { body: metric({ title: 'Иначе', version: 4 }) },
  });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Иначе' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ title: 'Иначе', version: 3 });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a version conflict is an inline banner that keeps what was typed; "apply mine" repeats on the new version', async () => {
  let version = 3;
  let attempt = 0;
  const calls = stubApi({
    ...base,
    'GET /metrics/m1': () => ({ body: metric({ version }) }),
    'PATCH /metrics/m1': () => {
      attempt += 1;
      if (attempt === 1) {
        version = 4; // someone saved first; the re-read below brings 4
        return { status: 409, body: envelope('metric.version_conflict', { currentVersion: 4 }) };
      }
      return { body: metric({ title: 'Мой вариант', version: 5 }) };
    },
  });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Мой вариант' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }));

  const banner = await screen.findByRole('alert');
  expect(banner).toHaveTextContent('Это изменил другой пользователь');
  expect(screen.getByLabelText('Название')).toHaveValue('Мой вариант');

  // Wait for the re-read: only then is the new version known.
  await waitFor(() => expect(calls.filter((c) => c.path === '/metrics/m1' && c.method === 'GET').length).toBeGreaterThan(1));
  fireEvent.click(within(banner).getByRole('button', { name: 'Применить моё' }));

  await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'PATCH')[1]?.body).toEqual({ title: 'Мой вариант', version: 4 });
});

test('a published quarter makes the form read-only: no save button in the DOM', async () => {
  stubApi({
    ...base,
    'GET /metrics/m1': { body: metric() },
    'GET /periods/current': { body: { id: 'p1', status: 'published', title: 'Q4 2026' } },
  });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  const title = await screen.findByLabelText('Название');
  await waitFor(() => expect(title).toBeDisabled());
  expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull();
});

test('without metric.manage there is no save button', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['period.read'] } }, 'GET /metrics/m1': { body: metric() } });
  renderApp(<SaveMetricForm metricId="m1" onSaved={() => {}} />);

  await screen.findByLabelText('Название');
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull();
});
