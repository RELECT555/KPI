import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { TeamMember } from '@/entities/team-member';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { TeamTable } from './TeamTable';

const member = (over: Partial<TeamMember>): TeamMember => ({
  reviewId: 'r',
  employeeId: 'e',
  displayName: 'Алексей Громов',
  jobTitle: { id: 'dev', name: 'Разработчик' },
  status: 'draft',
  returned: false,
  scored: 0,
  total: 4,
  percent: null,
  ...over,
});

const TEAM: TeamMember[] = [
  member({ reviewId: 'r1', employeeId: 'e1', displayName: 'Алексей Громов', status: 'submitted', scored: 2, percent: 76.7 }),
  member({ reviewId: 'r2', employeeId: 'e2', displayName: 'Мария Ковалёва', status: 'reviewed', scored: 4, percent: 84.2, jobTitle: { id: 'an', name: 'Аналитик' } }),
  member({ reviewId: 'r3', employeeId: 'e3', displayName: 'Дмитрий Орлов', status: 'draft', returned: true, jobTitle: { id: 'ds', name: 'Дизайнер' } }),
];

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

const mount = (url: string) =>
  renderApp(
    <MemoryRouter initialEntries={[url]}>
      <TeamTable periodId="p1" />
      <Where />
    </MemoryRouter>,
  );

const names = () => screen.queryAllByRole('link').map((a) => a.textContent ?? '');

test('shows available employee photos and keeps initials when there is no photo', async () => {
  const original = window.Image;
  window.Image = class {
    complete = false;
    naturalWidth = 0;
    addEventListener() {}
    removeEventListener() {}
    set src(_value: string) { this.complete = true; this.naturalWidth = 1; }
  } as unknown as typeof Image;
  try {
    stubApi({ 'GET /periods/p1/reviews': { body: TEAM }, 'GET /users': { body: [{ id: 'e1', avatar: 'data:image/png;base64,iVBORw0KGgo=' }, { id: 'e2', avatar: null }] } });
    mount('/team');
    const first = await screen.findByRole('link', { name: /Алексей Громов/ });
    await waitFor(() => expect(first.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo='));
    expect(within(screen.getByRole('link', { name: /Мария Ковалёва/ })).getByText('МК')).toBeInTheDocument();
  } finally {
    window.Image = original;
  }
});

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

test('lists the team with status, progress and percent', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: TEAM } });
  mount('/team');

  expect(await screen.findByText('Алексей Громов')).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByText('76,7%')).toBeInTheDocument();
  expect(screen.getByText('Оценено 2 из 4')).toBeInTheDocument();
  // A returned review reads differently from one that waits for the first submit.
  expect(screen.getByText('На доработке')).toBeInTheDocument();
  expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  expect(screen.getByRole('link', { name: /Алексей Громов/ })).toHaveAttribute('href', '/team/e1');
});

test('a percent of an unfinished review is marked preliminary, a reviewed one is not', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: TEAM } });
  mount('/team');
  await screen.findByText('Алексей Громов');

  // Only Алексей (submitted, 2 of 4) is preliminary; Мария is reviewed; Дмитрий has no percent to mark.
  expect(screen.getAllByText('предв.')).toHaveLength(1);
  expect(screen.getByText('76,7%').parentElement?.textContent).toContain('предв.');
  expect(screen.getByText('84,2%').parentElement?.textContent).not.toContain('предв.');
});

test('the status filter narrows the list and lives in the URL', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: TEAM } });
  mount('/team');
  await screen.findByText('Алексей Громов');

  fireEvent.click(screen.getByRole('button', { name: /На проверке/ }));
  expect(names()).toHaveLength(1);
  expect(names()[0]).toContain('Алексей Громов');
  expect(screen.getByTestId('where')).toHaveTextContent('/team?status=submitted');

  fireEvent.click(screen.getByRole('button', { name: /^Все\s*\d/ }));
  expect(names()).toHaveLength(3);
  expect(screen.getByTestId('where')).toHaveTextContent(/^\/team$/);
});

test('search by name ignores case and is kept in the URL', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: TEAM } });
  mount('/team');
  await screen.findByText('Алексей Громов');

  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по имени' }), { target: { value: 'КОВАЛ' } });
  expect(names()).toHaveLength(1);
  expect(names()[0]).toContain('Мария Ковалёва');
  expect(screen.getByTestId('where')).toHaveTextContent('q=');
});

test('filters arrive from the URL, including the job title', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: TEAM } });
  mount('/team?status=reviewed&jobTitle=an');

  expect(await screen.findByText('Мария Ковалёва')).toBeInTheDocument();
  expect(names()).toHaveLength(1);
  expect(screen.getByRole('button', { name: /^Проверено/ })).toHaveAttribute('aria-pressed', 'true');
});

test('nothing matches: one sentence and a way to reset', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: TEAM } });
  mount('/team?q=zzz');

  expect(await screen.findByText('Никого не нашли')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
  expect(names()).toHaveLength(3);
  expect(screen.getByTestId('where')).toHaveTextContent(/^\/team$/);
});

test('rows of a past quarter keep ?period= in the link', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: TEAM } });
  mount('/team?period=p1');
  await screen.findByText('Алексей Громов');
  expect(screen.getByRole('link', { name: /Алексей Громов/ })).toHaveAttribute('href', '/team/e1?period=p1');
});

test('an empty quarter, a failing server and a foreign quarter are three different states', async () => {
  stubApi({ 'GET /periods/p1/reviews': { body: [] } });
  const first = mount('/team');
  expect(await screen.findByText('В квартале нет сотрудников')).toBeInTheDocument();
  first.unmount();
  resetApp();

  stubApi({ 'GET /periods/p1/reviews': { status: 500, body: { error: 'InternalError', code: 'internal', message: 'x', meta: {} } } });
  const second = mount('/team');
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить команду');
  second.unmount();
  resetApp();

  stubApi({ 'GET /periods/p1/reviews': { status: 404, body: { error: 'NotFound', code: 'period.not_found', message: 'x', meta: {} } } });
  mount('/team');
  expect(await screen.findByText('Квартал не найден')).toBeInTheDocument();
});

test('a published quarter shows the percent of the snapshot, not the live one of the list', async () => {
  stubApi({
    'GET /periods/p1/reviews': { body: TEAM },
    'GET /periods/p1/results': {
      body: {
        periodId: 'p1',
        status: 'published',
        formulaVersion: 'weighted-v2',
        publishedAt: '2026-10-02T09:30:00.000Z',
        members: [
          { reviewId: 'r1', employeeId: 'e1', displayName: 'Алексей Громов', jobTitle: { id: 'dev', name: 'Разработчик' }, status: 'reviewed', percent: 70.1 },
        ],
      },
    },
  });
  renderApp(
    <MemoryRouter initialEntries={['/team']}>
      <TeamTable periodId="p1" published />
    </MemoryRouter>,
  );

  expect(await screen.findByText('70,1%')).toBeInTheDocument();
  expect(screen.queryByText('76,7%')).toBeNull();
  // Someone absent from the snapshot keeps the list's figure.
  expect(screen.getByText('84,2%')).toBeInTheDocument();
});
