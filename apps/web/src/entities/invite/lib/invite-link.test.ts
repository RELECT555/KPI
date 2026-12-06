import { describe, expect, it } from '@rstest/core';
import { inviteLink, readInviteToken } from './invite-link';

describe('inviteLink', () => {
  it('puts the token in the fragment', () => {
    expect(inviteLink('abc', 'https://kpi.test')).toBe('https://kpi.test/invite#abc');
  });
});

describe('readInviteToken', () => {
  it('reads a url-safe token', () => {
    expect(readInviteToken('#abc_-9')).toBe('abc_-9');
  });
  it.each(['', '#', '#a b'])('%j is no token', (hash) => {
    expect(readInviteToken(hash)).toBeNull();
  });
});
