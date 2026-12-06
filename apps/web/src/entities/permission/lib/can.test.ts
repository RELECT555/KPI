import { describe, expect, it } from '@rstest/core';
import { can, canInLoader } from './can';

describe('can', () => {
  it('is false while the answer is unknown', () => {
    expect(can(undefined, 'metric.manage')).toBe(false);
    expect(canInLoader(undefined, 'metric.manage')).toBe(false);
  });

  it('is true only for a listed action', () => {
    expect(can(['metric.manage'], 'metric.manage')).toBe(true);
    expect(can(['metric.manage'], 'period.publish')).toBe(false);
    expect(can([], 'metric.manage')).toBe(false);
  });

  it('the loader and the hook agree', () => {
    const me = { actions: ['directory.manage'] };
    expect(canInLoader(me, 'directory.manage')).toBe(can(me.actions, 'directory.manage'));
    expect(canInLoader(me, 'period.publish')).toBe(can(me.actions, 'period.publish'));
  });

  it('does not match by prefix', () => {
    expect(can(['results.read.own'], 'results.read')).toBe(false);
  });
});
