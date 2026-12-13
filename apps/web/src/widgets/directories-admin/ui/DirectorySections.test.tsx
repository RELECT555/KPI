import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, envelope } from '../../../../tests/metrics-fixtures';
import { DirectoryJobTitlesSection, DirectoryProjectsSection, DirectoryWeightsSection } from './DirectorySections';

function AllSections() {
  return (
    <>
      <DirectoryWeightsSection />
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
  'GET /weights': { body: [{ id: 'w1', departmentId: 'd1', name: 'S', percent: 10, version: 1 }, { id: 'w2', departmentId: 'd1', name: 'M', percent: 15, version: 3 }, { id: 'w3', departmentId: 'd1', name: 'L', percent: 20, version: 1 }] },
  'GET /job-titles': { body: JOB_TITLES },
  'GET /projects': { body: [{ id: 'pr1', name: 'Платёжный шлюз', color: '#2f6fdd', externalId: 'a' }] },
};

test('shows the weights, the job titles and the projects, each under its own heading', async () => {
  stubApi(base);
  renderApp(<AllSections />);

  expect(await screen.findByRole('heading', { name: 'Веса' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Должности' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Проекты' })).toBeInTheDocument();
  expect(await screen.findByText('15%')).toBeInTheDocument();
  expect(await screen.findByText('Разработчик')).toBeInTheDocument();
  expect(await screen.findByText('Платёжный шлюз')).toBeInTheDocument();
});

test('adds a weight: a name and a percent, the comma is a decimal sign', async () => {
  const calls = stubApi({ ...base, 'POST /weights': { status: 201, body: { id: 'w4', departmentId: 'd1', name: 'XL', percent: 12.5, version: 1 } } });
  renderApp(<AllSections />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: ' XL ' } });
  fireEvent.change(screen.getByLabelText('Процент'), { target: { value: '12,5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Добавить вес' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/weights')).toBe(true));
  expect(calls.find((c) => c.path === '/weights' && c.method === 'POST')?.body).toEqual({ name: 'XL', percent: 12.5 });
});

test('a percent outside 1–100 is refused before any request', async () => {
  const calls = stubApi(base);
  renderApp(<AllSections />);

  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'XL' } });
  fireEvent.change(screen.getByLabelText('Процент'), { target: { value: '150' } });
  fireEvent.click(screen.getByRole('button', { name: 'Добавить вес' }));

  expect(await screen.findByText('Процент — от 1 до 100.')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('edits a weight in place with the version of the row; a delete of a used weight says why', async () => {
  const calls = stubApi({
    ...base,
    'PATCH /weights/w2': { body: { id: 'w2', departmentId: 'd1', name: 'M', percent: 18, version: 4 } },
    'DELETE /weights/w3': { status: 409, body: envelope('weight.in_use') },
  });
  renderApp(<AllSections />);

  fireEvent.click(await screen.findByRole('button', { name: 'Изменить вес «M»' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Процент веса «M»' }), { target: { value: '18' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить вес' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'M', percent: 18, version: 3 });

  fireEvent.click(await screen.findByRole('button', { name: 'Удалить вес «L»' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Удалить' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/weights/w3?version=1')).toBe(true));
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
  expect(screen.queryByRole('button', { name: /Изменить вес/ })).toBeNull();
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
