import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { JOB_TITLES, MANAGER, envelope } from '../../../../tests/metrics-fixtures';
import { DirectoriesPage } from './DirectoriesPage';
import { JobTitlesTab, ProjectsTab, WeightsTab } from './DirectoryTabs';

beforeEach(async () => {
  await useRussian();
  stubApi({
    'GET /access/me': { body: { actions: MANAGER } },
    'GET /periods/current': { status: 404, body: envelope('period.not_found') },
    'GET /weights': { body: [{ id: 'w1', departmentId: 'd1', name: 'S', percent: 10, version: 1 }, { id: 'w2', departmentId: 'd1', name: 'M', percent: 15, version: 3 }, { id: 'w3', departmentId: 'd1', name: 'L', percent: 20, version: 1 }] },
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
          <Route path="weights" element={<WeightsTab />} />
          <Route path="job-titles" element={<JobTitlesTab />} />
          <Route path="projects" element={<ProjectsTab />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

test('shows one directory at a time and switches with the tabs', async () => {
  page('/admin/directories/weights');

  expect(await screen.findByRole('heading', { name: 'Веса' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Должности' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Веса' })).toHaveAttribute('aria-current', 'page');

  fireEvent.click(screen.getByRole('link', { name: 'Должности' }));

  expect(await screen.findByRole('heading', { name: 'Должности' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Веса' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Должности' })).toHaveAttribute('aria-current', 'page');
});
