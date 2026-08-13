import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeOptions, type OptionsDependencies } from '../../src/options/app';
import { defaultSettings, presetThresholds, type Settings } from '../../src/shared/settings';

const html = readFileSync(
  resolve(process.cwd(), 'src/options/options.html'), 'utf8'
);

function setup(overrides: Partial<OptionsDependencies> = {}) {
  document.documentElement.innerHTML = html;
  const deps: OptionsDependencies = {
    getSettings: vi.fn(async () => defaultSettings),
    saveSettings: vi.fn(async () => undefined),
    resetSettings: vi.fn(async () => undefined),
    reload: vi.fn(),
    ...overrides
  };
  return { deps };
}

async function click(id: string): Promise<void> {
  document.querySelector<HTMLButtonElement>(`#${id}`)!.click();
  await Promise.resolve();
  await Promise.resolve();
}

describe('options UI', () => {
  beforeEach(() => document.documentElement.innerHTML = '<head></head><body></body>');

  it('renders preset values, parses lists, and saves only genuine overrides', async () => {
    const { deps } = setup();
    await initializeOptions(document, deps);
    expect(document.querySelectorAll('#thresholds input')).toHaveLength(10);
    expect(document.querySelector<HTMLInputElement>('#linkCount')?.value)
      .toBe(String(presetThresholds('medium').linkCount));
    document.querySelector<HTMLTextAreaElement>('#blocklist')!.value = ' one \n\n two ';
    document.querySelector<HTMLTextAreaElement>('#allowlist')!.value = 'safe\nsafe phrase';
    document.querySelector<HTMLInputElement>('#linkCount')!.value = '7';
    await click('save');
    expect(deps.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      sensitivity: 'medium',
      customBlocklist: ['one', 'two'],
      allowlist: ['safe', 'safe phrase'],
      advancedThresholds: { linkCount: 7 },
      filters: expect.objectContaining({ ml:false }),
      mlCategories: defaultSettings.mlCategories,
      mlThresholds: {}
    }));
    expect(document.querySelector('#status')?.textContent).toContain('Settings saved');
  });

  it('switches presets while preserving genuine edits', async () => {
    const { deps } = setup();
    await initializeOptions(document, deps);
    document.querySelector<HTMLInputElement>('#linkCount')!.value = '7';
    const sensitivity = document.querySelector<HTMLSelectElement>('#sensitivity')!;
    sensitivity.value = 'high';
    sensitivity.dispatchEvent(new Event('change'));
    expect(document.querySelector<HTMLInputElement>('#linkCount')?.value).toBe('7');
    expect(document.querySelector<HTMLInputElement>('#floodMessages')?.value)
      .toBe(String(presetThresholds('high').floodMessages));
    await click('save');
    expect(deps.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      sensitivity: 'high', advancedThresholds: { linkCount: 7 }
    }));
  });

  it('renders conservative ML defaults and persists explicit category controls', async () => {
    const { deps } = setup();
    await initializeOptions(document, deps);
    expect(document.querySelectorAll('#ml-categories input')).toHaveLength(6);
    expect(document.querySelector<HTMLInputElement>('#ml-category-harassment')?.checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>('#ml-category-identity_hate')?.checked).toBe(false);
    document.querySelector<HTMLInputElement>('#ml-enabled')!.checked = true;
    document.querySelector<HTMLInputElement>('#ml-category-identity_hate')!.checked = true;
    document.querySelector<HTMLInputElement>('#ml-threshold-harassment')!.value = '0.91';
    await click('save');
    expect(deps.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      filters: expect.objectContaining({ ml:true }),
      mlCategories: expect.objectContaining({ harassment:true, identity_hate:true }),
      mlThresholds: { harassment:.91 }
    }));
  });

  it('rejects an invalid ML threshold and focuses it', async () => {
    const { deps } = setup();
    await initializeOptions(document, deps);
    document.querySelector<HTMLInputElement>('#ml-threshold-threat')!.value = '0.2';
    await click('save');
    expect(deps.saveSettings).not.toHaveBeenCalled();
    expect(document.querySelector('#status')?.textContent).toContain('between 0.5 and 0.999');
    expect(document.activeElement?.id).toBe('ml-threshold-threat');
  });

  it.each([
    ['linkCount', 'NaN', 'must be a number'],
    ['floodMessages', '-1', 'cannot be negative'],
    ['linkRatio', '1.5', 'between 0 and 1'],
    ['capsRatio', '-0.1', 'cannot be negative'],
    ['duplicateCount', '1.5', 'whole number'],
    ['floodWindowSeconds', '0', 'greater than 0']
  ])('rejects invalid %s value %s', async (id, value, expected) => {
    const { deps } = setup();
    await initializeOptions(document, deps);
    document.querySelector<HTMLInputElement>(`#${id}`)!.value = value;
    await click('save');
    expect(deps.saveSettings).not.toHaveBeenCalled();
    expect(document.querySelector('#status')?.textContent).toContain(expected);
    expect(document.activeElement?.id).toBe(id);
  });

  it('loads customized settings and supports reset/reload', async () => {
    const { deps } = setup({
      getSettings: vi.fn(async (): Promise<Settings> => ({
        ...defaultSettings,
        sensitivity: 'high',
        advancedThresholds: { linkCount: 9 },
        customBlocklist: ['one'],
        allowlist: ['safe']
      }))
    });
    await initializeOptions(document, deps);
    expect(document.querySelector<HTMLInputElement>('#linkCount')?.value).toBe('9');
    expect(document.querySelector<HTMLTextAreaElement>('#blocklist')?.value).toBe('one');
    await click('reset');
    expect(deps.resetSettings).toHaveBeenCalledWith(defaultSettings);
    expect(deps.reload).toHaveBeenCalledOnce();
  });

  it('exposes load, save, and reset storage errors as accessible status', async () => {
    let test = setup({ getSettings: vi.fn(async () => { throw new Error('load'); }) });
    await initializeOptions(document, test.deps);
    expect(document.querySelector('#status')?.textContent).toContain('could not load');
    expect(document.querySelector<HTMLButtonElement>('#save')?.disabled).toBe(true);

    test = setup({
      saveSettings: vi.fn(async () => { throw new Error('save'); }),
      resetSettings: vi.fn(async () => { throw new Error('reset'); })
    });
    await initializeOptions(document, test.deps);
    await click('save');
    expect(document.querySelector('#status')?.textContent).toContain('could not be saved');
    await click('reset');
    expect(document.querySelector('#status')?.textContent).toContain('could not be reset');
    expect(document.querySelector('#status')?.getAttribute('aria-live')).toBe('polite');
  });
});
