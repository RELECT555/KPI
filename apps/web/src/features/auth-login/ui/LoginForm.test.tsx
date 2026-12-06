import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { getToken } from '@/shared/api';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { LoginForm } from './LoginForm';

function renderLogin(path = '/login') {
  return renderApp(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginForm />} />
        <Route path="/" element={<p>HOME</p>} />
        <Route path="/team" element={<p>TEAM</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fillAndSubmit(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('Рабочая почта'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
}

const session = { body: { token: 'a.b.c', expiresAt: '2026-12-07T00:00:00.000Z' } };

describe('LoginForm', () => {
  beforeEach(useRussian);
  afterEach(() => {
    cleanup();
    resetApp();
  });

  it('a wrong password is answered in place, the token is not stored', async () => {
    stubApi({
      'POST /auth/login': {
        status: 401,
        body: { error: 'Unauthorized', code: 'auth.invalid_credentials', message: 'x', meta: {} },
      },
    });
    renderLogin();
    fillAndSubmit('anna@example.test', 'wrong');

    expect(await screen.findByRole('alert')).toHaveTextContent('Неверная почта или пароль.');
    expect(getToken()).toBeNull();
  });

  it('a right password stores the session token and goes home', async () => {
    const calls = stubApi({ 'POST /auth/login': session });
    renderLogin();
    fillAndSubmit(' anna@example.test ', 'secret');

    expect(await screen.findByText('HOME')).toBeInTheDocument();
    expect(getToken()).toBe('a.b.c');
    const login = calls.find((c) => c.path === '/auth/login');
    expect(login?.body).toEqual({ email: 'anna@example.test', password: 'secret' });
  });

  it('returns to the page the visitor wanted', async () => {
    stubApi({ 'POST /auth/login': session });
    renderLogin('/login?next=%2Fteam');
    fillAndSubmit('anna@example.test', 'secret');
    expect(await screen.findByText('TEAM')).toBeInTheDocument();
  });

  it('too many attempts: says how long to wait, in minutes', async () => {
    stubApi({
      'POST /auth/login': {
        status: 429,
        body: { error: 'TooManyRequests', code: 'auth.rate_limited', message: 'x', meta: { retryAfter: 125 } },
      },
    });
    renderLogin();
    fillAndSubmit('anna@example.test', 'secret');
    expect(await screen.findByRole('alert')).toHaveTextContent('Повторите через 3 мин.');
  });

  it('empty fields are named, and nothing is sent', async () => {
    const calls = stubApi({});
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Введите почту.')).toBeInTheDocument();
    expect(screen.getByText('Введите пароль.')).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/auth/login')).toBe(false));
  });

  it('a deactivated account (from a redirect) is shown before any typing', () => {
    stubApi({});
    renderApp(
      <MemoryRouter>
        <LoginForm accountDisabled />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Учётная запись отключена');
  });
});
