import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AzurePerson } from '@/shared/api/generated/azure';
import type { RosterMember, User } from '@/shared/api/generated/users';
import { Toaster } from '@/shared/ui';
import { renderApp, resetApp, stubApi, useRussian, type Stub } from '../../../../tests/harness';
import { envelope } from '../../../../tests/metrics-fixtures';
import { TeamBoard } from './TeamBoard';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const user = (over: Partial<RosterMember>): RosterMember => ({
  id: 'u',
  email: 'u@example.test',
  displayName: 'Сотрудник',
  role: 'employee',
  isAdmin: false,
  departmentId: 'd1',
  jobTitleId: null,
  status: 'pending',
  version: 1,
  avatar: null,
  ...over,
});

/** What the writes answer: the account alone. The picture is the roster's, and a move or an add never changes it. */
const plain = ({ avatar: _avatar, ...account }: RosterMember): User => account;

const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';

/** jsdom never loads an image: this one says it has, so a picture can take the place of the initials. */
async function withLoadedImages(run: () => Promise<void>) {
  const original = window.Image;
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
    await run();
  } finally {
    window.Image = original;
  }
}

const pictures = (scope: HTMLElement) => scope.querySelectorAll('img[src^="data:image/png"]');

const TITLES = [
  { id: 'dev', departmentId: 'd1', name: 'Разработчик', version: 1 },
  { id: 'an', departmentId: 'd1', name: 'Аналитик', version: 1 },
];
const ANNA: AzurePerson = { id: 'a1', name: 'Анна Белова', email: 'anna@example.test', avatar: null };
const me = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  email: 'boss@example.test',
  displayName: 'Руководитель',
  role: 'manager',
  isAdmin: false,
  departmentId: 'd1',
  department: { id: 'd1', name: 'Отдел' },
  jobTitle: null,
  currentPeriod: null,
  version: 1,
  ...over,
});

function setup(initial: RosterMember[], extra: Stub = {}) {
  const roster = [...initial];
  const stub: Stub = {
    'GET /access/me': { body: { actions: ['team.member.add'] } },
    'GET /users/me': { body: me() },
    'GET /users': () => ({ body: roster }),
    'GET /job-titles': { body: TITLES },
    'GET /azure/people': { body: { items: [ANNA], nextCursor: null } },
    ...extra,
  };
  const calls = stubApi(stub);
  renderApp(
    <MemoryRouter>
      <TeamBoard panelOpen onClosePanel={() => undefined} />
      <Toaster />
    </MemoryRouter>,
  );
  return { calls, roster };
}

/** Opens the Radix menu of a trigger the way a keyboard does. */
const open = (name: string | RegExp) => fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' });

test('puts every member in the column of their job title; people without one wait in «Без должности»', async () => {
  setup([
    user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'dev', status: 'active' }),
    user({ id: 'u2', displayName: 'Мария Ким', jobTitleId: 'an' }),
    user({ id: 'u3', displayName: 'Олег Рем', jobTitleId: null }),
  ]);

  const dev = await screen.findByRole('region', { name: 'Разработчик' });
  expect(within(dev).getByText('Иван Орлов')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Аналитик' })).getByText('Мария Ким')).toBeInTheDocument();
  const none = screen.getByRole('region', { name: 'Без должности' });
  expect(within(none).getByText('Олег Рем')).toBeInTheDocument();
  // Only the one who has not signed in yet is marked, and he is the one who can still be sent a link.
  expect(screen.getAllByText('Ожидает входа')).toHaveLength(2);
  expect(await screen.findByText('Анна Белова')).toBeInTheDocument();
});

test('a member with a picture shows it on the card, the others keep their initials', async () => {
  await withLoadedImages(async () => {
    setup([
      user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'dev', avatar: PICTURE }),
      user({ id: 'u2', displayName: 'Мария Ким', jobTitleId: 'dev' }),
    ]);

    const dev = await screen.findByRole('region', { name: 'Разработчик' });
    await waitFor(() => expect(pictures(dev)).toHaveLength(1));
    expect(within(dev).getByText('МК')).toBeInTheDocument();
    expect(within(dev).queryByText('ИО')).toBeNull();
  });
});

// The server's list is read again after every drop, but until it answers the card is drawn from the answer to
// the drop, which is a plain user: the picture must not blink out and back.
const never = new Promise<never>(() => undefined);
const readsOnce = (first: RosterMember[]): (() => { body: RosterMember[] } | Promise<never>) => {
  let reads = 0;
  return () => (reads++ === 0 ? { body: first } : never);
};

test('a member keeps the picture after moving to another column', async () => {
  await withLoadedImages(async () => {
    const orlov = user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'dev', version: 4, avatar: PICTURE });
    const { calls } = setup([orlov], {
      'GET /users': readsOnce([orlov]),
      'PUT /users/u1/job-title': { body: plain({ ...orlov, jobTitleId: 'an', version: 5 }) },
    });

    await screen.findByText('Иван Орлов');
    open('Действия: Иван Орлов');
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Аналитик' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    // The card is no longer busy once the answer is in the list.
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
    const analysts = screen.getByRole('region', { name: 'Аналитик' });
    expect(within(analysts).getByText('Иван Орлов')).toBeInTheDocument();
    await waitFor(() => expect(pictures(analysts)).toHaveLength(1));
  });
});

test('a person added from the list keeps the picture they had there', async () => {
  await withLoadedImages(async () => {
    const anna = { ...ANNA, avatar: PICTURE };
    const added = user({ id: 'u9', displayName: anna.name, email: anna.email, jobTitleId: 'dev', avatar: PICTURE });
    const { calls } = setup([], {
      'GET /users': readsOnce([]),
      'GET /azure/people': { body: { items: [anna], nextCursor: null } },
      'POST /team/members': { status: 201, body: plain(added) },
    });

    await screen.findByText('Анна Белова');
    open('Добавить в команду: Анна Белова');
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Разработчик' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
    const dev = screen.getByRole('region', { name: 'Разработчик' });
    expect(within(dev).getByText('Анна Белова')).toBeInTheDocument();
    await waitFor(() => expect(pictures(dev)).toHaveLength(1));
  });
});

test('adding a person from the list puts them in the chosen column at once and takes them off the list', async () => {
  const { calls, roster } = setup([], {
    'POST /team/members': (request) => {
      void request;
      const created = user({ id: 'u9', displayName: 'Анна Белова', email: ANNA.email, jobTitleId: 'dev' });
      roster.push(created);
      return { status: 201, body: created };
    },
  });

  await screen.findByText('Анна Белова');
  open('Добавить в команду: Анна Белова');
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Разработчик' }));

  const dev = screen.getByRole('region', { name: 'Разработчик' });
  await waitFor(() => expect(within(dev).getByText('Анна Белова')).toBeInTheDocument());
  const post = calls.find((c) => c.method === 'POST' && c.path === '/team/members');
  expect(post?.body).toEqual({ azurePersonId: 'a1', role: 'employee', jobTitleId: 'dev' });
  // Not twice: the list no longer offers the person who is on the board.
  await waitFor(() => expect(screen.getAllByText('Анна Белова')).toHaveLength(1));
});

test('a job title changed from the card menu is sent with the version of the row', async () => {
  const { calls } = setup([user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'dev', version: 4 })], {
    'PUT /users/u1/job-title': { body: user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'an', version: 5 }) },
  });

  await screen.findByText('Иван Орлов');
  open('Действия: Иван Орлов');
  fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Аналитик' }));

  await waitFor(() => expect(within(screen.getByRole('region', { name: 'Аналитик' })).getByText('Иван Орлов')).toBeInTheDocument());
  const put = calls.find((c) => c.method === 'PUT');
  expect(put?.path).toBe('/users/u1/job-title');
  expect(put?.body).toEqual({ jobTitleId: 'an', version: 4 });
});

test('when the change would reset scores, the card waits for a yes and the same request goes again with the flag', async () => {
  const answers = [
    { status: 409, body: envelope('user.reset_confirmation_required', { affected: { reviews: 1, items: 3 } }) },
    { status: 200, body: user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'an', version: 5 }) },
  ];
  const { calls } = setup([user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'dev', status: 'active', version: 4 })], {
    'PUT /users/u1/job-title': () => answers.shift() ?? { status: 500 },
  });

  await screen.findByText('Иван Орлов');
  open('Действия: Иван Орлов');
  fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Аналитик' }));

  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('оценок — 1');
  expect(dialog).toHaveTextContent('позиций с баллами — 3');
  expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
  expect(calls[calls.length - 1]?.path).not.toContain('confirmReset');

  fireEvent.click(within(dialog).getByRole('button', { name: 'Сменить и сбросить баллы' }));
  await waitFor(() => expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(2));
  expect(calls.filter((c) => c.method === 'PUT')[1]?.path).toContain('confirmReset=true');
});

test('a pending member can be taken out of the team and an active one cannot', async () => {
  const { calls } = setup(
    [user({ id: 'u1', displayName: 'Иван Орлов', jobTitleId: 'dev', status: 'active' }), user({ id: 'u2', displayName: 'Мария Ким', jobTitleId: 'dev' })],
    { 'DELETE /team/members/u2': { status: 204 } },
  );

  await screen.findByText('Иван Орлов');
  // The one who has signed in has no way out in the menu; the other one has.
  open('Действия: Иван Орлов');
  expect(screen.queryByRole('menuitem', { name: 'Убрать из команды' })).toBeNull();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

  open('Действия: Мария Ким');
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Убрать из команды' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/team/members/u2')).toBe(true));
});

test('an administrator without a department is told the board is not for them', async () => {
  setup([], { 'GET /users/me': { body: me({ isAdmin: true, departmentId: null, department: null }) } });
  expect(await screen.findByText('Доска доступна руководителю подразделения')).toBeInTheDocument();
});
