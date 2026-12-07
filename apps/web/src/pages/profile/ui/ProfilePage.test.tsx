import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { ProfilePage } from './ProfilePage';

beforeEach(useRussian);

afterEach(() => {
  cleanup();
  resetApp();
});

const quarter = { id: 'p', year: 2026, quarter: 4, title: 'Q4 2026', status: 'active', deadline: '2999-12-31' };

const me = {
  id: 'u',
  email: 'm@kpi.local',
  displayName: 'Ирина Соколова',
  role: 'manager',
  isAdmin: false,
  departmentId: 'd',
  department: { id: 'd', name: 'Продуктовая разработка' },
  jobTitle: null,
  currentPeriod: null,
};

function open(profile: object, actions: string[] = []) {
  stubApi({ 'GET /users/me': { body: profile }, 'GET /access/me': { body: { actions } } });
  renderApp(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>,
  );
}

test('shows who the person is', async () => {
  open(me);
  expect(await screen.findByText('Ирина Соколова')).toBeInTheDocument();
  expect(screen.getByText('ИС')).toBeInTheDocument();
  expect(screen.getByText('m@kpi.local')).toBeInTheDocument();
  expect(screen.getByText('Продуктовая разработка')).toBeInTheDocument();
  expect(screen.getByText('Не указано')).toBeInTheDocument();
  expect(screen.getByText('Руководитель')).toBeInTheDocument();
  expect(screen.queryByText('Администратор')).toBeNull();
});

test('an administrator outside a department says so and has no quarter', async () => {
  open({ ...me, departmentId: null, department: null, role: 'employee', isAdmin: true });
  expect(await screen.findByText('Вне подразделения')).toBeInTheDocument();
  expect(screen.getByText('Сотрудник')).toBeInTheDocument();
  expect(screen.getByText('Администратор')).toBeInTheDocument();
  expect(screen.queryByText('Текущий квартал')).toBeNull();
});

test('a failed load offers to retry', async () => {
  stubApi({ 'GET /users/me': { status: 500, body: { code: 'internal', error: 'x', message: 'x', meta: {} } } });
  renderApp(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>,
  );
  expect(await screen.findByRole('button', { name: 'Повторить' })).toBeInTheDocument();
});

test('the address is copied from the button, which says so', async () => {
  const written: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => void written.push(text) },
  });
  open(me);
  fireEvent.click(await screen.findByRole('button', { name: 'Скопировать адрес электронной почты' }));
  await waitFor(() => expect(written).toEqual(['m@kpi.local']));
  expect(await screen.findByText('Скопировано', { selector: '[role="status"]' })).toBeInTheDocument();
});

test('both languages are shown, the current one pressed, and a click switches at once', async () => {
  open(me);
  const russian = await screen.findByRole('button', { name: 'Русский' });
  const english = screen.getByRole('button', { name: 'English' });
  expect(russian).toHaveAttribute('aria-pressed', 'true');
  expect(english).toHaveAttribute('aria-pressed', 'false');

  fireEvent.click(english);
  expect(await screen.findByRole('heading', { level: 1, name: 'Profile' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');

  // Pressing the pressed one changes nothing.
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
});

test('an employee in an open quarter sees the time left and goes on to the self-assessment', async () => {
  open({ ...me, role: 'employee', currentPeriod: quarter }, ['review.self.write', 'results.read.own']);
  expect(await screen.findByText('Текущий квартал')).toBeInTheDocument();
  expect(screen.getByText('Q4 2026')).toBeInTheDocument();
  expect(screen.getByText('Идёт оценка')).toBeInTheDocument();
  expect(screen.getByText(/^До срока/)).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Открыть самооценку' })).toHaveAttribute('href', '/self-assessment');
});

test('a missed deadline is said in words', async () => {
  open({ ...me, role: 'employee', currentPeriod: { ...quarter, deadline: '2000-01-01' } }, ['review.self.write']);
  expect(await screen.findByText(/^Срок прошёл/)).toBeInTheDocument();
});

test('a published quarter leads an employee to the result', async () => {
  open({ ...me, role: 'employee', currentPeriod: { ...quarter, status: 'published' } }, ['review.self.write', 'results.read.own']);
  expect(await screen.findByText('Итоги опубликованы')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Открыть результат' })).toHaveAttribute('href', '/result');
  expect(screen.queryByText(/^До срока/)).toBeNull();
});

test('a manager is led to the team, by the granted action and not by the role', async () => {
  open({ ...me, currentPeriod: quarter }, ['results.read.department']);
  expect(await screen.findByRole('link', { name: 'Открыть команду' })).toHaveAttribute('href', '/team');
});

test('with no action that fits there is no link at all', async () => {
  open({ ...me, currentPeriod: quarter }, []);
  expect(await screen.findByText('Идёт оценка')).toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
});

test('without a quarter the card says why, and lets whoever may create one do it', async () => {
  open(me, ['period.create']);
  expect(await screen.findByText('Кварталов пока нет')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Создать квартал' })).toHaveAttribute('href', '/team?create=period');
});

test('without a quarter and without the right to create one there is only the explanation', async () => {
  open(me, ['results.read.own']);
  expect(await screen.findByText('Кварталов пока нет')).toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
});
