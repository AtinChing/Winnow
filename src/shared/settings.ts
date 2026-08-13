export type Sensitivity = 'low' | 'medium' | 'high';
export type MLCategory = 'harassment' | 'threat' | 'identity_hate' | 'sexual_harassment' | 'self_harm' | 'toxicity';

export interface Thresholds {
  floodMessages: number;
  floodWindowSeconds: number;
  duplicateCount: number;
  duplicateWindowSeconds: number;
  linkCount: number;
  linkRatio: number;
  capsRatio: number;
  capsMinLetters: number;
  repeatedCharacters: number;
  emoteTokens: number;
}

export interface Settings {
  enabledOrigins: Record<string, boolean>;
  filters: { flood: boolean; duplicate: boolean; links: boolean; emotesCaps: boolean; wordlist: boolean; ml: boolean };
  sensitivity: Sensitivity;
  advancedThresholds: Partial<Thresholds>;
  mlCategories: Record<MLCategory, boolean>;
  mlThresholds: Partial<Record<MLCategory, number>>;
  customBlocklist: string[];
  allowlist: string[];
  lifetimeFilteredCount: number;
}

const presets: Record<Sensitivity, Thresholds> = {
  low: { floodMessages: 8, floodWindowSeconds: 10, duplicateCount: 5, duplicateWindowSeconds: 30, linkCount: 3, linkRatio: 0.45, capsRatio: 0.85, capsMinLetters: 16, repeatedCharacters: 10, emoteTokens: 12 },
  medium: { floodMessages: 5, floodWindowSeconds: 10, duplicateCount: 3, duplicateWindowSeconds: 30, linkCount: 2, linkRatio: 0.35, capsRatio: 0.75, capsMinLetters: 12, repeatedCharacters: 8, emoteTokens: 8 },
  high: { floodMessages: 3, floodWindowSeconds: 10, duplicateCount: 2, duplicateWindowSeconds: 30, linkCount: 2, linkRatio: 0.25, capsRatio: 0.65, capsMinLetters: 10, repeatedCharacters: 6, emoteTokens: 6 }
};

export const defaultSettings: Settings = {
  enabledOrigins: {},
  filters: { flood: true, duplicate: true, links: true, emotesCaps: true, wordlist: true, ml: false },
  sensitivity: 'medium',
  advancedThresholds: {},
  mlCategories: { harassment: true, threat: true, identity_hate: false, sexual_harassment: false, self_harm: false, toxicity: false },
  mlThresholds: {},
  customBlocklist: [], allowlist: [], lifetimeFilteredCount: 0
};

/** Return a copy so callers cannot accidentally alter the preset definitions. */
export function presetThresholds(sensitivity: Sensitivity): Thresholds {
  return { ...presets[sensitivity] };
}

/**
 * Store only values that deliberately differ from the selected preset. This also
 * repairs settings written by earlier versions that saved every displayed value
 * as an "advanced" override.
 */
export function thresholdOverridesFor(
  values: Partial<Thresholds>,
  sensitivity: Sensitivity
): Partial<Thresholds> {
  const preset = presets[sensitivity];
  const overrides: Partial<Thresholds> = {};

  for (const key of Object.keys(preset) as Array<keyof Thresholds>) {
    const value = values[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value !== preset[key]) {
      overrides[key] = value;
    }
  }

  return overrides;
}

const RATIO_KEYS = new Set<keyof Thresholds>(['linkRatio', 'capsRatio']);
const INTEGER_KEYS = new Set<keyof Thresholds>([
  'floodMessages',
  'duplicateCount',
  'linkCount',
  'capsMinLetters',
  'repeatedCharacters',
  'emoteTokens'
]);

/** Validate every advanced field before it is persisted by the options UI. */
export function validateThresholds(values: Partial<Thresholds>): string[] {
  const errors: string[] = [];
  for (const [key, value] of Object.entries(values) as Array<[keyof Thresholds, number]>) {
    if (!Number.isFinite(value)) {
      errors.push(`${key} must be a number`);
    } else if (value < 0) {
      errors.push(`${key} cannot be negative`);
    } else if (RATIO_KEYS.has(key) && value > 1) {
      errors.push(`${key} must be between 0 and 1`);
    } else if (INTEGER_KEYS.has(key) && !Number.isInteger(value)) {
      errors.push(`${key} must be a whole number`);
    } else if ((key === 'floodWindowSeconds' || key === 'duplicateWindowSeconds') && value <= 0) {
      errors.push(`${key} must be greater than 0`);
    }
  }
  return errors;
}

/**
 * Earlier versions stored all displayed fields. Exact preset snapshots are safe
 * to discard; ambiguous complete objects are preserved so migration never erases
 * intentional custom values.
 */
export function normalizeAdvancedThresholds(
  values: Partial<Thresholds>,
  sensitivity: Sensitivity
): Partial<Thresholds> {
  const keys = Object.keys(presets.medium) as Array<keyof Thresholds>;
  const isExactPreset = (preset: Thresholds) =>
    keys.every((key) => typeof values[key] === 'number' && values[key] === preset[key]);
  if (Object.values(presets).some(isExactPreset)) return {};
  return thresholdOverridesFor(values, sensitivity);
}

/** Prefer sync; fall back to local when sync is unavailable (some Safari configurations). */
function settingsArea(): chrome.storage.StorageArea {
  return chrome.storage.sync ?? chrome.storage.local;
}

export function thresholdsFor(settings: Settings): Thresholds {
  return { ...presets[settings.sensitivity], ...settings.advancedThresholds };
}

export async function getSettings(): Promise<Settings> {
  const stored = await settingsArea().get(defaultSettings);
  const settings = {
    ...defaultSettings,
    ...stored,
    filters: { ...defaultSettings.filters, ...stored.filters },
    mlCategories: { ...defaultSettings.mlCategories, ...stored.mlCategories },
    mlThresholds: Object.fromEntries(
      Object.entries(stored.mlThresholds ?? {}).filter((entry): entry is [MLCategory, number] =>
        entry[0] in defaultSettings.mlCategories &&
        typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0.5 && entry[1] <= 0.999
      )
    )
  } as Settings;

  return {
    ...settings,
    advancedThresholds: normalizeAdvancedThresholds(settings.advancedThresholds, settings.sensitivity)
  };
}

export async function saveSettings(settings: Partial<Settings>): Promise<void> {
  await settingsArea().set(settings);
}
