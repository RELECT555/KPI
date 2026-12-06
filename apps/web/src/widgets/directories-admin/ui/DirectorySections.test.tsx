import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, envelope } from '../../../../tests/metrics-fixtures';
import { DirectoryJobTitlesSection, DirectoryProjectsSection, DirectoryScaleSection } from './DirectorySections';

function AllSections() {
  return (
    <>
      <DirectoryScaleSection />
      <DirectoryJobTitlesSection />
      <DirectoryProjectsSection />
    </>
  );
}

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
  'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 1 } },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /projects': { body: [{ id: 'pr1', name: 'Платёжный шлюз', color: '#2f6fdd', externalId: 'a' }] },
};

test('shows the scale, the job titles and the projects, each under its own heading', async () => {
  stubApi(base);
  renderApp(<AllSections />);

  expect(await screen.findByRole('heading', { name: 'Шкала весов S/M/L' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Должности' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Проекты' })).toBeInTheDocument();
  expect(await screen.findByLabelText('S')).toHaveValue('10');
  expect(await screen.findByText('Разработчик')).toBeInTheDocument();
  expect(await screen.findByText('Платёжный шлюз')).toBeInTheDocument();
});

test('adds a job title', async () => {
  const calls = stubApi({ ...base, 'POST /job-titles': { status: 201, body: { id: 'j3', name: 'Тестировщик', version: 1 } } });
  renderApp(<AllSections />);

  fireEvent.change(await screen.findByLabelText('Новая должность'), { target: { value: ' Тестировщик ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Тестировщик' });
});

test('an empty name is refused', async () => {
  const calls = stubApi(base);
  renderApp(<AllSections />);

  fireEvent.click(await screen.findByRole('button', { name: 'Добавить' }));

  expect(await screen.findByText('Введите название, не длиннее 100 символов.')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('renames in place with the version of the row', async () => {
  const calls = stubApi({ ...base, 'PATCH /job-titles/j1': { body: { id: 'j1', name: 'Инженер', version: 2 } } });
  renderApp(<AllSections />);

  fireEvent.click(await screen.findByRole('button', { name: 'Переименовать должность «Разработчик»' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Новое название должности «Разработчик»' }), { target: { value: 'Инженер' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить название' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Инженер', version: 1 });
});

test('a rename conflict is an inline banner inside the row', async () => {
  stubApi({ ...base, 'PATCH /job-titles/j1': { status: 409, body: envelope('job_title.version_conflict', { currentVersion: 2 }) } });
  renderApp(<AllSections />);

  fireEvent.click(await screen.findByRole('button', { name: 'Переименовать должность «Разработчик»' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Новое название должности «Разработчик»' }), { target: { value: 'Инженер' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить название' }));

  const list = screen.getByRole('list', { name: 'Должности подразделения' });
  expect(await within(list).findByRole('alert')).toHaveTextContent('Это изменил другой пользователь');
  expect(screen.getByRole('textbox', { name: 'Новое название должности «Разработчик»' })).toHaveValue('Инженер');
});

test('deleting asks first, then sends the version', async () => {
  const calls = stubApi({ ...base, 'DELETE /job-titles/j2': { status: 204 } });
  renderApp(<AllSections />);

  fireEvent.click(await screen.findByRole('button', { name: 'Удалить должность «Аналитик»' }));
  const dialog = await screen.findByRole('dialog');
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  expect(calls.find((c) => c.method === 'DELETE')?.path).toBe('/job-titles/j2?version=1');
});

test('without directory.manage the lists are text only: no add, rename or delete in the DOM', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['directory.read'] } } });
  renderApp(<AllSections />);

  expect(await screen.findByText('Разработчик')).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(screen.queryByRole('button', { name: 'Добавить' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Переименовать/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Удалить/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Сохранить шкалу' })).toBeNull();
});

test('empty projects and a failing job titles list are said in words', async () => {
  stubApi({
    ...base,
    'GET /projects': { body: [] },
    'GET /job-titles': { status: 500, body: envelope('internal') },
  });
  renderApp(<AllSections />);

  expect(await screen.findByText('Проектов пока нет')).toBeInTheDocument();
  expect(await screen.findByText('Не удалось загрузить должности')).toBeInTheDocument();
});
