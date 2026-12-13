import { afterEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  renderApp,
  resetApp,
  stubApi,
  useRussian,
} from '../../../../tests/harness';
import { AppShell } from './AppShell';

afterEach(() => {
  cleanup();
  resetApp();
});

const me = {
  id: 'u',
  email: 'a@kpi.local',
  displayName: 'Ирина Соколова',
  role: 'manager',
  isAdmin: false,
  departmentId: 'd',
  department: { id: 'd', name: 'Отдел' },
  jobTitle: null,
  currentPeriod: null,
};

function shellWith(actions: string[]) {
  stubApi({
    'GET /access/me': { body: { actions } },
    'GET /users/me': { body: me },
  });
  return renderApp(
    <MemoryRouter>
      <AppShell>
        <p>страница</p>
      </AppShell>
    </MemoryRouter>,
  );
}

// The sidebar and the mobile sheet share one list; the sheet is closed here.
const navLinks = () =>
  screen.getAllByRole('navigation')[0]?.querySelectorAll('a') ?? [];

test('shows only the sections the viewer has actions for', async () => {
  await useRussian();
  shellWith(['period.read', 'results.read.department', 'directory.manage']);
  expect(
    await screen.findByRole('link', { name: 'Команда' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Обзор' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Справочники' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Самооценка' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Мой результат' })).toBeNull();
});

test('an employee gets self-assessment and the result, not the team', async () => {
  await useRussian();
  shellWith(['period.read', 'review.self.write', 'results.read.own']);
  expect(
    await screen.findByRole('link', { name: 'Самооценка' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Мой результат' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Команда' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Справочники' })).toBeNull();
});

test('without any action the navigation is empty, not disabled', async () => {
  await useRussian();
  shellWith([]);
  await screen.findByText('страница');
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(navLinks().length).toBe(0);
});

test('the page is inside the main landmark', async () => {
  await useRussian();
  shellWith(['period.read']);
  const main = await screen.findByRole('main');
  expect(main).toHaveTextContent('страница');
});

test('the user menu remains available when the profile request fails', async () => {
  await useRussian();
  stubApi({
    'GET /access/me': { body: { actions: [] } },
    'GET /users/me': {
      status: 500,
      body: { code: 'internal', error: 'x', message: 'x', meta: {} },
    },
  });
  renderApp(
    <MemoryRouter>
      <AppShell>
        <p>страница</p>
      </AppShell>
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole('button', { name: 'Меню пользователя' }),
  ).toBeInTheDocument();
});

test('the sidebar collapses to a rail: names stay accessible, the choice is remembered', async () => {
  await useRussian();
  // Start expanded explicitly: with no stored choice the sidebar follows the window width.
  window.localStorage.setItem('kpi_sidebar', 'expanded');
  shellWith(['period.read', 'results.read.department']);
  await screen.findByRole('link', { name: 'Команда' });

  const sidebar = document.getElementById('app-sidebar');
  const collapse = screen.getByRole('button', { name: 'Свернуть меню' });
  fireEvent.click(collapse);

  expect(sidebar).toHaveAttribute('data-collapsed', 'true');
  // A rail of icons still names every link, and the toggle now offers the opposite.
  expect(screen.getByRole('link', { name: 'Команда' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Обзор' })).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Развернуть меню' }),
  ).toBeInTheDocument();
  expect(window.localStorage.getItem('kpi_sidebar')).toBe('collapsed');

  fireEvent.click(screen.getByRole('button', { name: 'Развернуть меню' }));
  expect(sidebar).toHaveAttribute('data-collapsed', 'false');
  expect(window.localStorage.getItem('kpi_sidebar')).toBe('expanded');
  window.localStorage.removeItem('kpi_sidebar');
});

test('the sidebar is wide by default and its edge resizes it: the width is clamped and remembered', async () => {
  await useRussian();
  window.localStorage.setItem('kpi_sidebar', 'expanded');
  shellWith(['period.read']);
  await screen.findByRole('link', { name: 'Обзор' });

  const handle = screen.getByRole('separator', { name: 'Ширина меню' });
  const column = () =>
    handle
      .closest('aside')
      ?.parentElement?.style.getPropertyValue('--sidebar-w');
  expect(handle).toHaveAttribute('aria-valuenow', '288');
  expect(column()).toBe('288px');

  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  expect(handle).toHaveAttribute('aria-valuenow', '304');
  expect(window.localStorage.getItem('kpi_sidebar_width')).toBe('304');

  fireEvent.keyDown(handle, { key: 'End' });
  expect(handle).toHaveAttribute('aria-valuenow', '448');
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  expect(handle).toHaveAttribute('aria-valuenow', '448');
  fireEvent.keyDown(handle, { key: 'Home' });
  expect(handle).toHaveAttribute('aria-valuenow', '224');

  fireEvent.doubleClick(handle);
  expect(handle).toHaveAttribute('aria-valuenow', '288');
  expect(window.localStorage.getItem('kpi_sidebar_width')).toBeNull();
  window.localStorage.removeItem('kpi_sidebar');
});

test('a collapsed rail has no resize edge', async () => {
  await useRussian();
  window.localStorage.setItem('kpi_sidebar', 'collapsed');
  shellWith(['period.read']);
  await screen.findByRole('link', { name: 'Обзор' });
  expect(screen.queryByRole('separator', { name: 'Ширина меню' })).toBeNull();
  window.localStorage.removeItem('kpi_sidebar');
});

test('a remembered choice wins over the window width', async () => {
  await useRussian();
  window.localStorage.setItem('kpi_sidebar', 'collapsed');
  shellWith(['period.read']);
  await screen.findByRole('link', { name: 'Обзор' });
  expect(document.getElementById('app-sidebar')).toHaveAttribute(
    'data-collapsed',
    'true',
  );
  window.localStorage.removeItem('kpi_sidebar');
});

test('metrics, directories and users sit together under «Администрирование»; the old /metrics is not in the menu', async () => {
  await useRussian();
  shellWith([
    'period.read',
    'results.read.department',
    'metric.manage',
    'directory.manage',
    'team.member.add',
  ]);
  const group = await screen.findByRole('group', { name: 'Администрирование' });
  const hrefs = [...group.querySelectorAll('a')].map((a) =>
    a.getAttribute('href'),
  );
  expect(hrefs).toEqual([
    '/admin/metrics',
    '/admin/directories',
    '/admin/users',
  ]);
  expect(document.querySelector('nav a[href="/metrics"]')).toBeNull();
});

test('an employee has no administration group at all', async () => {
  await useRussian();
  shellWith(['period.read', 'review.self.write', 'results.read.own']);
  await screen.findByRole('link', { name: 'Самооценка' });
  expect(screen.queryByRole('group', { name: 'Администрирование' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Метрики' })).toBeNull();
});

test('quarter management appears for a viewer who can create periods', async () => {
  await useRussian();
  shellWith(['period.read', 'period.create']);
  const group = await screen.findByRole('group', { name: 'Администрирование' });
  expect(group.querySelector('a[href="/admin/quarters"]')).not.toBeNull();
});
