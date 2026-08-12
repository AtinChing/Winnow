import { describe, expect, it, vi } from 'vitest';
import {
  FilteredCountRecorder,
  filteredCountLabel,
  isFilteredCountMessage,
  normalizedFilteredCount
} from '../src/shared/filtered-counts';

describe('filtered cumulative counts', () => {
  it('accepts only bounded positive integer count messages', () => {
    expect(isFilteredCountMessage({ type: 'filtered', count: 2 })).toBe(true);
    expect(isFilteredCountMessage({ type: 'filtered', count: 0 })).toBe(false);
    expect(isFilteredCountMessage({ type: 'filtered', count: -1 })).toBe(false);
    expect(isFilteredCountMessage({ type: 'filtered', count: 1.5 })).toBe(false);
    expect(isFilteredCountMessage({ type: 'filtered', count: Number.NaN })).toBe(false);
    expect(isFilteredCountMessage({ type: 'filtered', count: 100_001 })).toBe(false);
    expect(isFilteredCountMessage({ type: 'filtered', delta: -1 })).toBe(false);
    expect(isFilteredCountMessage(null)).toBe(false);
  });

  it('serializes concurrent read-modify-write updates', async () => {
    let lifetimeFilteredCount = 0;
    let sessionFilteredCount = 0;
    const area = {
      get: vi.fn(async () => {
        const snapshot = lifetimeFilteredCount;
        await Promise.resolve();
        return { lifetimeFilteredCount: snapshot };
      }),
      set: vi.fn(async (values: { lifetimeFilteredCount: number }) => {
        await Promise.resolve();
        lifetimeFilteredCount = values.lifetimeFilteredCount;
      })
    };
    const recorder = new FilteredCountRecorder(area as never, async (count) => {
      const snapshot = sessionFilteredCount;
      await Promise.resolve();
      sessionFilteredCount = snapshot + count;
      return sessionFilteredCount;
    });

    await Promise.all([recorder.record(1), recorder.record(2), recorder.record(3)]);

    expect(lifetimeFilteredCount).toBe(6);
    expect(sessionFilteredCount).toBe(6);
  });

  it('continues processing after a failed write', async () => {
    let lifetimeFilteredCount = 0;
    let fail = true;
    const area = {
      get: vi.fn(async () => ({ lifetimeFilteredCount })),
      set: vi.fn(async (values: { lifetimeFilteredCount: number }) => {
        if (fail) {
          fail = false;
          throw new Error('quota');
        }
        lifetimeFilteredCount = values.lifetimeFilteredCount;
      })
    };
    const recorder = new FilteredCountRecorder(area as never, async () => 0);

    await expect(recorder.record(1)).rejects.toThrow('quota');
    await expect(recorder.record(2)).resolves.toBeUndefined();
    expect(lifetimeFilteredCount).toBe(2);
  });

  it('normalizes stored values and formats truthful cumulative labels', () => {
    expect(normalizedFilteredCount('4')).toBe(4);
    expect(normalizedFilteredCount(-1)).toBe(0);
    expect(normalizedFilteredCount(Number.POSITIVE_INFINITY)).toBe(0);
    expect(filteredCountLabel(1, 'this session')).toBe('1 message filtered this session');
    expect(filteredCountLabel(3, 'all time')).toBe('3 messages filtered all time');
  });
});
