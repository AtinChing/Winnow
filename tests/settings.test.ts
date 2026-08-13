import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultSettings,
  getSettings,
  normalizeAdvancedThresholds,
  presetThresholds,
  thresholdOverridesFor,
  thresholdsFor
} from '../src/shared/settings';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('advanced threshold settings', () => {
  it('stores only values that differ from the selected preset', () => {
    expect(thresholdOverridesFor(presetThresholds('medium'), 'medium')).toEqual({});
    expect(
      thresholdOverridesFor({ ...presetThresholds('medium'), linkCount: 4 }, 'medium')
    ).toEqual({ linkCount: 4 });
  });

  it('keeps intentional overrides when a different sensitivity is selected', () => {
    const overrides = thresholdOverridesFor(
      { ...presetThresholds('medium'), linkCount: 4 },
      'medium'
    );
    const effective = thresholdsFor({
      ...defaultSettings,
      sensitivity: 'high',
      advancedThresholds: overrides
    });

    expect(effective.linkCount).toBe(4);
    expect(effective.floodMessages).toBe(presetThresholds('high').floodMessages);
  });

  it('normalizes legacy settings that saved an entire preset as overrides', async () => {
    const get = vi.fn().mockResolvedValue({
      ...defaultSettings,
      sensitivity: 'medium',
      advancedThresholds: presetThresholds('medium')
    });
    vi.stubGlobal('chrome', { storage: { sync: { get } } });

    const settings = await getSettings();

    expect(settings.advancedThresholds).toEqual({});
  });

  it('restores preset switching when a legacy Medium snapshot remains after selecting High', async () => {
    const get = vi.fn().mockResolvedValue({
      ...defaultSettings,
      sensitivity: 'high',
      advancedThresholds: presetThresholds('medium')
    });
    vi.stubGlobal('chrome', { storage: { sync: { get } } });

    const settings = await getSettings();

    expect(settings.advancedThresholds).toEqual({});
    expect(thresholdsFor(settings)).toEqual(presetThresholds('high'));
  });

  it('preserves an ambiguous customized legacy snapshot without data loss', async () => {
    const legacy = { ...presetThresholds('medium'), linkCount: 7 };
    const get = vi.fn().mockResolvedValue({
      ...defaultSettings,
      sensitivity: 'high',
      advancedThresholds: legacy
    });
    vi.stubGlobal('chrome', { storage: { sync: { get } } });

    const settings = await getSettings();

    expect(thresholdsFor(settings)).toEqual(legacy);
  });

  it('does not erase many intentional values that resemble another preset', () => {
    const medium = presetThresholds('medium');
    const high = presetThresholds('high');
    const keys = Object.keys(medium) as Array<keyof typeof medium>;
    const customized = { ...medium };
    for (const key of keys.slice(0, 6)) customized[key] = high[key];

    const normalized = normalizeAdvancedThresholds(customized, 'medium');

    expect(thresholdsFor({
      ...defaultSettings,
      sensitivity: 'medium',
      advancedThresholds: normalized
    })).toEqual(customized);
  });

  it('retains a partial legacy configuration that cannot safely be recognized as a preset', () => {
    expect(normalizeAdvancedThresholds({ linkCount: 4 }, 'high')).toEqual({ linkCount: 4 });
  });

  it('migrates legacy settings with safe ML category defaults and validates threshold overrides', async () => {
    const get = vi.fn().mockResolvedValue({
      ...defaultSettings,
      mlCategories: undefined,
      mlThresholds: { harassment: 0.91, threat: 2, unknown: 0.7 }
    });
    vi.stubGlobal('chrome', { storage: { sync: { get } } });

    const settings = await getSettings();

    expect(settings.mlCategories).toEqual(defaultSettings.mlCategories);
    expect(settings.mlCategories.sexual_harassment).toBe(false);
    expect(settings.mlThresholds).toEqual({ harassment: 0.91 });
  });
});
