import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { envelope } from '../../../../tests/metrics-fixtures';
import { store } from '@/app/store';
import { UsersPage } from './UsersPage';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const ADD = ['team.member.add', 'directory.read'];
const person = (n: number) => ({ id: `p${n}`, name: `Человек ${n}`, email: `p${n}@example.test` });
const page = (items: unknown[], nextCursor: string | null = null) => ({ body: { items, nextCursor } });

test('lists the saved people; an empty cache says how to fill it', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ADD } }, 'GET /azure/people': page([person(1), person(2)]) });
  renderApp(<UsersPage />);
  expect(await screen.findByText('Человек 1')).toBeInTheDocument();
  expect(screen.getByText('p2@example.test')).toBeInTheDocument();

  cleanup();
  resetApp();
  stubApi({ 'GET /access/me': { body: { actions: ADD } }, 'GET /azure/people': page([]) });
  renderApp(<UsersPage />);
  expect(await screen.findByText('Пока никого нет')).toBeInTheDocument();
});

test('"Show more" asks for the next page only when pressed', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ADD } },
    'GET /azure/people': (request) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      return cursor === 'c2' ? page([person(3)]) : page([person(1), person(2)], 'c2');
    },
  });
  renderApp(<UsersPage />);
  await screen.findByText('Человек 2');
  expect(calls.some((c) => c.path.includes('cursor=c2'))).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
  expect(await screen.findByText('Человек 3')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
});

test('every row has an avatar with the initials of the person', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ADD } }, 'GET /azure/people': page([{ id: 'p1', name: 'Алдонина Наталия Александровна', email: 'aldonina@example.test' }]) });
  renderApp(<UsersPage />);
  expect(await screen.findByText('АН')).toBeInTheDocument();
});

test('the picture kept from the sync is shown; the initials are all there is until it loads or when there is none', async () => {
  const original = window.Image;
  // jsdom never loads an image: this one says it has, so the picture can take the place of the initials.
  window.Image = class {
    complete = false;
    naturalWidth = 0;
    addEventListener() {}
    removeEventListener() {}
    set src(_value: string) {
      this.complete = true;
      this.naturalWidth = 1;
    }
  } as unknown as typeof Image;
  try {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    stubApi({
      'GET /access/me': { body: { actions: ADD } },
      'GET /azure/people': page([
        { id: 'p1', name: 'Анна Белова', email: 'a@example.test', avatar: dataUrl },
        { id: 'p2', name: 'Борис Волков', email: 'b@example.test', avatar: null },
      ]),
    });
    renderApp(<UsersPage />);
    await screen.findByText('Анна Белова');
    expect(await waitFor(() => document.querySelector('img[src^="data:image/png"]') ?? Promise.reject(new Error('no picture')))).toBeTruthy();
    expect(document.querySelectorAll('img')).toHaveLength(1);
    expect(screen.getByText('БВ')).toBeInTheDocument();
  } finally {
    window.Image = original;
  }
});

test('coming back to the page shows the list at once, without asking again', async () => {
  const calls = stubApi({ 'GET /access/me': { body: { actions: ADD } }, 'GET /azure/people': page([person(1)]) });
  const first = renderApp(<UsersPage />);
  await screen.findByText('Человек 1');
  first.unmount();
  renderApp(<UsersPage />);
  expect(screen.getByText('Человек 1')).toBeInTheDocument();
  expect(calls.filter((c) => c.path.startsWith('/azure/people'))).toHaveLength(1);
});

test('the next page is asked for on its own when the end of the list comes near', async () => {
  const callbacks: Array<(entries: unknown[]) => void> = [];
  const original = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = class {
    constructor(callback: (entries: unknown[]) => void) {
      callbacks.push(callback);
    }
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  try {
    const calls = stubApi({
      'GET /access/me': { body: { actions: ADD } },
      'GET /azure/people': (request) => (new URL(request.url).searchParams.get('cursor') === 'c2' ? page([person(3)]) : page([person(1), person(2)], 'c2')),
    });
    renderApp(<UsersPage />);
    await screen.findByText('Человек 2');
    expect(calls.some((c) => c.path.includes('cursor=c2'))).toBe(false);
    callbacks.at(-1)?.([{ isIntersecting: true }]);
    expect(await screen.findByText('Человек 3')).toBeInTheDocument();
  } finally {
    globalThis.IntersectionObserver = original;
  }
});

test('without team.member.add the sync button is absent from the DOM', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ['directory.read'] } }, 'GET /azure/people': page([]) });
  renderApp(<UsersPage />);
  await screen.findByText('Пока никого нет');
  expect(screen.queryByRole('button', { name: 'Загрузить из Azure' })).toBeNull();
});

const typeOrganization = (value = ' acme-corp ') =>
  fireEvent.change(screen.getByLabelText('Организация Azure DevOps'), { target: { value } });

async function openWindow() {
  fireEvent.click(await screen.findByRole('button', { name: 'Загрузить из Azure' }));
  return screen.findByLabelText('Личный токен доступа (PAT)');
}

test('sends the typed PAT once, closes the window and reads the list again', async () => {
  let loaded = false;
  const calls = stubApi({
    'GET /access/me': { body: { actions: ADD } },
    'GET /azure/people': () => page(loaded ? [person(1)] : []),
    'POST /azure/people/sync': () => ((loaded = true), { body: { synced: 1, ignored: 0 } }),
  });
  renderApp(<UsersPage />);
  const field = await openWindow();
  typeOrganization();
  expect(field).toHaveAttribute('type', 'password');
  expect(field).toHaveAttribute('autocomplete', 'off');

  fireEvent.change(field, { target: { value: ' my-secret-pat ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));

  expect(await screen.findByText('Человек 1')).toBeInTheDocument();
  const sync = calls.find((c) => c.method === 'POST');
  expect(sync?.path).toBe('/azure/people/sync');
  expect(sync?.body).toEqual({ organization: 'acme-corp', pat: 'my-secret-pat' });
  expect(sync?.headers.get('idempotency-key')).toBeNull();
  expect(screen.queryByLabelText('Личный токен доступа (PAT)')).toBeNull();
  // The token is nowhere in the cache of the store once the call is over.
  expect(JSON.stringify(store.getState())).not.toContain('my-secret-pat');
});

test('an address pasted from the browser sends the organization name', async () => {
  const calls = stubApi({
    'GET /access/me': { body: { actions: ADD } },
    'GET /azure/people': page([]),
    'POST /azure/people/sync': { body: { synced: 1, ignored: 0 } },
  });
  renderApp(<UsersPage />);
  const field = await openWindow();
  typeOrganization('https://dev.azure.com/medipalprojects/_usersSettings/tokens');
  fireEvent.change(field, { target: { value: 'pat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ organization: 'medipalprojects', pat: 'pat' });
});

test('an empty token is refused without a request', async () => {
  const calls = stubApi({ 'GET /access/me': { body: { actions: ADD } }, 'GET /azure/people': page([]) });
  renderApp(<UsersPage />);
  await openWindow();
  typeOrganization();
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));
  expect(await screen.findByText('Вставьте токен, не длиннее 512 символов.')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('an organization that cannot be recognized is refused without a request', async () => {
  const calls = stubApi({ 'GET /access/me': { body: { actions: ADD } }, 'GET /azure/people': page([]) });
  renderApp(<UsersPage />);
  const field = await openWindow();
  fireEvent.change(field, { target: { value: 'pat' } });
  for (const value of ['', 'acme/x', 'https://example.com/acme']) {
    typeOrganization(value);
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));
    expect(await screen.findByText(/Не удалось понять организацию/)).toBeInTheDocument();
  }
  expect(screen.getByLabelText('Организация Azure DevOps')).toHaveAttribute('aria-invalid', 'true');
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('an unknown organization is shown at its field and the token is not blamed', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ADD } },
    'GET /azure/people': page([]),
    'POST /azure/people/sync': { status: 422, body: envelope('azure.organization_not_found') },
  });
  renderApp(<UsersPage />);
  const field = await openWindow();
  typeOrganization('typo-corp');
  fireEvent.change(field, { target: { value: 'pat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));
  expect(await screen.findByText(/Такой организации в Azure DevOps нет/)).toBeInTheDocument();
  expect(screen.getByLabelText('Организация Azure DevOps')).toHaveAttribute('aria-invalid', 'true');
  expect(field.hasAttribute('aria-invalid')).toBe(false);
});

test('a refused token is shown at the field, the field is emptied and the window stays open', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ADD } },
    'GET /azure/people': page([]),
    'POST /azure/people/sync': { status: 422, body: envelope('azure.token_rejected') },
  });
  renderApp(<UsersPage />);
  const field = await openWindow();
  typeOrganization();
  fireEvent.change(field, { target: { value: 'expired-pat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));

  expect(await screen.findByText(/не принял токен/)).toBeInTheDocument();
  await waitFor(() => expect(field).toHaveValue(''));
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(JSON.stringify(store.getState())).not.toContain('expired-pat');
});

test('closing the window and opening it again shows empty fields', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ADD } }, 'GET /azure/people': page([]) });
  renderApp(<UsersPage />);
  const field = await openWindow();
  typeOrganization();
  fireEvent.change(field, { target: { value: 'half-typed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(await openWindow()).toHaveValue('');
  expect(screen.getByLabelText('Организация Azure DevOps')).toHaveValue('');
});

test('an outage is a general message that does not blame the token', async () => {
  stubApi({
    'GET /access/me': { body: { actions: ADD } },
    'GET /azure/people': page([]),
    'POST /azure/people/sync': { status: 503, body: envelope('azure.unavailable') },
  });
  renderApp(<UsersPage />);
  const field = await openWindow();
  typeOrganization();
  fireEvent.change(field, { target: { value: 'pat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));
  expect(await screen.findByText(/Azure DevOps сейчас недоступен/)).toBeInTheDocument();
  expect(field.hasAttribute('aria-invalid')).toBe(false);
});
