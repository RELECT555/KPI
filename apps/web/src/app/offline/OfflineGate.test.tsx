import { afterEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@/shared/i18n/i18n';
import { i18n } from '@/shared/i18n';
import { OfflineGate } from './OfflineGate';

afterEach(() => {
  cleanup();
  delete (navigator as { onLine?: boolean }).onLine;
});

test('preserves the current form while offline and returns after reconnecting', async () => {
  await i18n.changeLanguage('ru');
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  let reconnects = 0;
  render(<OfflineGate onReconnect={() => { reconnects += 1; }}><input aria-label="Черновик" /></OfflineGate>);
  const input = screen.getByLabelText('Черновик');
  fireEvent.change(input, { target: { value: 'Сохранённый текст' } });

  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  fireEvent(window, new Event('offline'));
  expect(screen.getByRole('heading', { name: 'Нет подключения к интернету' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Проверить подключение' }));
  expect(screen.getByRole('status')).toHaveTextContent('Подключения пока нет');

  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  fireEvent(window, new Event('online'));
  expect(screen.queryByRole('heading', { name: 'Нет подключения к интернету' })).toBeNull();
  expect(screen.getByLabelText('Черновик')).toHaveValue('Сохранённый текст');
  expect(reconnects).toBe(1);
});
