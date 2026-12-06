import { afterEach, expect, test } from '@rstest/core';
import { cleanup, screen } from '@testing-library/react';
import { renderApp, resetApp, stubApi } from '../../../../tests/harness';
import { Can } from './Can';

afterEach(() => {
  cleanup();
  resetApp();
});

const ui = (
  <Can action="metric.manage">
    <button type="button">Создать метрику</button>
  </Can>
);

test('renders the children when the action is granted', async () => {
  stubApi({ 'GET /access/me': { body: { actions: ['metric.manage'] } } });
  renderApp(ui);
  expect(await screen.findByRole('button', { name: 'Создать метрику' })).toBeInTheDocument();
});

test('an action that is not granted is absent from the DOM, not disabled', async () => {
  const calls = stubApi({ 'GET /access/me': { body: { actions: ['period.read'] } } });
  const { container } = renderApp(ui);
  // Wait for the answer, then assert the control never appeared.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(calls.some((c) => c.path === '/access/me')).toBe(true);
  expect(screen.queryByRole('button')).toBeNull();
  expect(container.textContent).toBe('');
});

test('is absent while the answer has not arrived (unknown means no)', () => {
  stubApi({ 'GET /access/me': () => new Promise(() => {}) });
  renderApp(ui);
  expect(screen.queryByRole('button')).toBeNull();
});

test('is absent when the lookup fails', async () => {
  stubApi({ 'GET /access/me': { status: 500, body: { error: 'InternalError', code: 'internal', message: 'x', meta: {} } } });
  renderApp(ui);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole('button')).toBeNull();
});
