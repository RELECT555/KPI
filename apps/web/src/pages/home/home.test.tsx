import { afterEach, expect, test } from '@rstest/core';
import { cleanup, screen } from '@testing-library/react';
import { renderApp, resetApp, useRussian } from '../../../tests/harness';
import { HomePage } from './index';

afterEach(() => {
  cleanup();
  resetApp();
});

test('home shows the product name and tagline in Russian', async () => {
  await useRussian();
  renderApp(<HomePage />);
  expect(screen.getByRole('heading', { name: 'KPI' })).toBeInTheDocument();
  expect(screen.getByText('Квартальное премирование')).toBeInTheDocument();
});
