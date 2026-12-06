import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { getToken } from '@/shared/api';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { InvitePage } from './InvitePage';

function renderInvite() {
  return renderApp(
    <MemoryRouter initialEntries={['/invite']}>
      <Routes>
        <Route path="/invite" element={<InvitePage />} />
        <Route path="/" element={<p>HOME</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const info = { body: { email: 'anna@example.test', displayName: 'Анна Иванова', expiresAt: '2026-12-20T00:00:00.000Z' } };
const session = { body: { token: 'a.b.c', expiresAt: '2026-12-21T00:00:00.000Z' } };
const setHash = (hash: string) => window.history.replaceState(null, '', `/invite${hash}`);

describe('InvitePage', () => {
  beforeEach(useRussian);
  afterEach(() => {
    cleanup();
    resetApp();
    window.history.replaceState(null, '', '/');
  });

  it('no fragment: the link is invalid and nothing is requested', async () => {
    setHash('');
    const calls = stubApi({});
    renderInvite();
    expect(await screen.findByText('Ссылка недействительна')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('checks the token once and shows who was invited', async () => {
    setHash('#tok_en-1');
    const calls = stubApi({ 'POST /auth/invite/check': info });
    renderInvite();
    expect(await screen.findByText('Анна Иванова')).toBeInTheDocument();
    expect(screen.getByText('anna@example.test')).toBeInTheDocument();
    const checks = calls.filter((c) => c.path === '/auth/invite/check');
    expect(checks).toHaveLength(1);
    expect(checks[0]?.body).toEqual({ token: 'tok_en-1' });
  });

  it('a 404 invite.invalid is the invalid-link state', async () => {
    setHash('#tok');
    stubApi({
      'POST /auth/invite/check': {
        status: 404,
        body: { error: 'NotFound', code: 'invite.invalid', message: 'x', meta: {} },
      },
    });
    renderInvite();
    expect(await screen.findByText('Ссылка недействительна')).toBeInTheDocument();
  });

  it('wipes the fragment before accepting, stores the session and goes home', async () => {
    setHash('#tok');
    let hashAtAccept: string | undefined;
    const calls = stubApi({
      'POST /auth/invite/check': info,
      'POST /auth/invite/accept': () => {
        hashAtAccept = window.location.hash;
        return session;
      },
    });
    renderInvite();
    await screen.findByText('Анна Иванова');
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'long-enough-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Задать пароль и войти' }));

    expect(await screen.findByText('HOME')).toBeInTheDocument();
    expect(hashAtAccept).toBe('');
    expect(window.location.hash).toBe('');
    expect(getToken()).toBe('a.b.c');
    expect(calls.find((c) => c.path === '/auth/invite/accept')?.body).toEqual({
      token: 'tok',
      password: 'long-enough-1',
    });
  });

  it('a password shorter than 8 is named and nothing is sent', async () => {
    setHash('#tok');
    const calls = stubApi({ 'POST /auth/invite/check': info });
    renderInvite();
    await screen.findByText('Анна Иванова');
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Задать пароль и войти' }));

    expect(await screen.findByText('Пароль не короче 8 символов.')).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/auth/invite/accept')).toBe(false));
  });
});
