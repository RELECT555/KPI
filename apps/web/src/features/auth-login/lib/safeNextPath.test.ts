import { describe, expect, it } from '@rstest/core';
import { safeNextPath } from './safeNextPath';

describe('safeNextPath', () => {
  it('keeps a path inside the app, with its query', () => {
    expect(safeNextPath('/team')).toBe('/team');
    expect(safeNextPath('/team/0b6f?tab=review')).toBe('/team/0b6f?tab=review');
    expect(safeNextPath('/metrics?metric=new')).toBe('/metrics?metric=new');
  });

  it('falls back to the overview when there is nothing', () => {
    expect(safeNextPath(null)).toBe('/');
    expect(safeNextPath(undefined)).toBe('/');
    expect(safeNextPath('')).toBe('/');
  });

  it('refuses another host and any scheme', () => {
    expect(safeNextPath('https://evil.example/path')).toBe('/');
    expect(safeNextPath('//evil.example')).toBe('/');
    expect(safeNextPath('javascript:alert(1)')).toBe('/');
    expect(safeNextPath('evil.example')).toBe('/');
  });

  it('refuses backslash and control-character tricks', () => {
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('/\t/evil.example')).toBe('/');
    expect(safeNextPath('/\n/evil.example')).toBe('/');
  });

  it('does not send a signed-in user back to /login', () => {
    expect(safeNextPath('/login')).toBe('/');
    expect(safeNextPath('/login?reason=disabled')).toBe('/');
  });
});
