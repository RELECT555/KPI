import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, envelope } from '../../../../tests/metrics-fixtures';
import { DirectoriesPage } from './DirectoriesPage';
import { JobTitlesTab, ProjectsTab, ScaleTab } from './DirectoryTabs';

beforeEach(async () => {
  await useRussian();
  stubApi({
    'GET /access/me': { body: { actions: MANAGER } },
    'GET /periods/current': { status: 404, body: envelope('period.not_found') },
    'GET /weight-scale': { body: { s: 10, m: 15, l: 20, version: 1 } },
    'GET /job-titles': { body: JOB_TITLES },
    'GET /projects': { body: [] },
  });
});
afterEach(() => {
  cleanup();
  resetApp();
});

const page = (entry: string) =>
  renderApp(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="admin/directories" element={<DirectoriesPage />}>
          <Route path="scale" element={<ScaleTab />} />
          <Route path="job-titles" element={<JobTitlesTab />} />
          <Route path="projects" element={<ProjectsTab />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

test('shows one directory at a time and switches with the tabs', async () => {
  page('/admin/directories/scale');

  expect(await screen.findByRole('heading', { name: 'Шкала весов S/M/L' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Должности' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Шкала весов' })).toHaveAttribute('aria-current', 'page');

  fireEvent.click(screen.getByRole('link', { name: 'Должности' }));

  expect(await screen.findByRole('heading', { name: 'Должности' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Шкала весов S/M/L' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Должности' })).toHaveAttribute('aria-current', 'page');
});
