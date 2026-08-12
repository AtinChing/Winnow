import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getFilteredSessionCount,
  incrementFilteredSessionCount,
  resetFilteredSessionCount
} from '../../src/shared/session-stats';
import { MockStorageArea } from '../helpers/chrome-mock';

afterEach(() => vi.unstubAllGlobals());

describe('session count storage', () => {
  it('uses session storage when available and normalizes malformed values', async () => {
    const session = new MockStorageArea({ filteredCount: 'bad' });
    const local = new MockStorageArea();
    vi.stubGlobal('chrome', { storage: { session, local } });
    expect(await getFilteredSessionCount()).toBe(0);
    expect(await incrementFilteredSessionCount(2)).toBe(2);
    expect(session.values.filteredCount).toBe(2);
    expect(local.set).not.toHaveBeenCalled();
    await resetFilteredSessionCount();
    expect(session.values.filteredCount).toBe(0);
  });

  it('falls back to local storage and resets the fallback at browser startup', async () => {
    const local = new MockStorageArea({ winnowSessionFilteredCount: 4 });
    vi.stubGlobal('chrome', { storage: { local } });
    expect(await getFilteredSessionCount()).toBe(4);
    expect(await incrementFilteredSessionCount(3)).toBe(7);
    expect(local.values.winnowSessionFilteredCount).toBe(7);
    await resetFilteredSessionCount();
    expect(local.values.winnowSessionFilteredCount).toBe(0);
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects invalid increment %s', async (count) => {
    vi.stubGlobal('chrome', { storage: { local: new MockStorageArea() } });
    await expect(incrementFilteredSessionCount(count)).rejects.toThrow(TypeError);
  });
});
