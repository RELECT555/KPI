import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { metric } from '../../../../tests/metrics-fixtures';
import { QuartersPage } from './QuartersPage';

beforeEach(async () => { await useRussian(); });
afterEach(() => { cleanup(); resetApp(); });

test('switching quarters protects unsaved changes and shows a published plan', async () => {
  const common = { departmentId: 'd1', startsOn: '2026-01-01', endsOn: '2026-03-31', deadlineOn: '2026-04-14', version: 1, year: 2026 };
  stubApi({
    'GET /periods': { body: [
      { ...common, id: 'p1', title: 'Q2 2026', quarter: 2, status: 'active', publishedAt: null },
      { ...common, id: 'p2', title: 'Q1 2026', quarter: 1, status: 'published', publishedAt: '2026-04-15T00:00:00Z' },
    ] },
    'GET /periods/p1/metrics': { body: { version: 1, metrics: [] } },
    'GET /periods/p2/metrics': { body: { version: 2, metrics: [{ id: 'old', title: 'Прошлый план' }] } },
    'GET /metrics': { body: [metric({ id: 'm1', title: 'Качество' })] },
  });
  renderApp(<MemoryRouter><QuartersPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить метрику Качество в план' }));
  fireEvent.click(screen.getByRole('button', { name: 'Выбранный квартал: Q2 2026' }));
  expect(await screen.findByText('Выберите квартал')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Q1 2026/ }));
  expect(await screen.findByText('Несохранённые изменения плана будут потеряны.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Перейти без сохранения' }));
  expect(await screen.findByText('Прошлый план')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сохранить план' })).toBeNull();
});

test('another quarter can be opened when the selected plan fails to load', async () => {
  const common = { departmentId: 'd1', startsOn: '2026-01-01', endsOn: '2026-03-31', deadlineOn: '2026-04-14', version: 1, year: 2026 };
  stubApi({
    'GET /periods': { body: [
      { ...common, id: 'p1', title: 'Q2 2026', quarter: 2, status: 'active', publishedAt: null },
      { ...common, id: 'p2', title: 'Q1 2026', quarter: 1, status: 'published', publishedAt: '2026-04-15T00:00:00Z' },
    ] },
    'GET /periods/p1/metrics': { status: 500, body: { code: 'internal' } },
    'GET /periods/p2/metrics': { body: { version: 2, metrics: [{ id: 'old', title: 'Прошлый план' }] } },
    'GET /metrics': { body: [] },
  });
  renderApp(<MemoryRouter><QuartersPage /></MemoryRouter>);
  expect(await screen.findByText('Не удалось загрузить план метрик.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Выбранный квартал: Q2 2026' }));
  fireEvent.click(await screen.findByRole('button', { name: /Q1 2026/ }));
  expect(await screen.findByText('Прошлый план')).toBeInTheDocument();
});

test('a standard quarter that is not started is created from the selector; unavailable while one is active', async () => {
  const year = new Date().getFullYear();
  const common = { departmentId: 'd1', startsOn: `${year}-01-01`, endsOn: `${year}-03-31`, deadlineOn: `${year}-04-14`, version: 1, year };
  stubApi({
    'GET /periods': { body: [{ ...common, id: 'p1', title: `Q1 ${year}`, quarter: 1, status: 'active', publishedAt: null }] },
    'GET /periods/p1/metrics': { body: { version: 1, metrics: [] } },
    'GET /metrics': { body: [] },
  });
  renderApp(<MemoryRouter><QuartersPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: `Выбранный квартал: Q1 ${year}` }));
  const next = await screen.findByRole('button', { name: new RegExp(`Q2 ${year}.*Не начат`) });
  expect(next).toBeDisabled();
});
