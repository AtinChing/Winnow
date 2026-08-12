import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initializePopup, type PopupDependencies } from '../../src/popup/app';
import { defaultSettings } from '../../src/shared/settings';

const html = readFileSync(
  resolve(process.cwd(), 'src/popup/popup.html'), 'utf8'
);

function setup(overrides: Partial<PopupDependencies> = {}) {
  document.documentElement.innerHTML = html;
  const deps: PopupDependencies = {
    queryActiveTab: vi.fn(async () => ({ url: 'https://chat.example/path?q=1#live' })),
    getSettings: vi.fn(async () => defaultSettings),
    saveSettings: vi.fn(async () => undefined),
    getSessionCount: vi.fn(async () => 2),
    getLifetimeCount: vi.fn(async () => 9),
    ...overrides
  };
  return { deps };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('popup UI', () => {
  beforeEach(() => document.documentElement.innerHTML = '<head></head><body></body>');

  it('initializes real markup for a URL path and persists origin, sensitivity, and filters', async () => {
    const { deps } = setup({
      getSettings: vi.fn(async () => ({
        ...defaultSettings,
        enabledOrigins: { 'https://chat.example': true }
      }))
    });
    await initializePopup(document, deps);
    const enabled = document.querySelector<HTMLInputElement>('#enabled')!;
    expect(enabled.checked).toBe(true);
    enabled.click();
    const sensitivity = document.querySelector<HTMLSelectElement>('#sensitivity')!;
    sensitivity.value = 'high';
    sensitivity.dispatchEvent(new Event('change'));
    const firstFilter = document.querySelector<HTMLInputElement>('#filters input')!;
    firstFilter.click();
    await flush();
    expect(deps.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      enabledOrigins: { 'https://chat.example': false }
    }));
    expect(deps.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ sensitivity: 'high' }));
    expect(deps.saveSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      filters: expect.objectContaining({ flood: false })
    }));
    expect(document.querySelector('#count')?.textContent).toBe('2 messages filtered this session');
    expect(document.querySelector('#lifetime')?.textContent).toBe('9 messages filtered all time');
    expect(document.querySelectorAll('#filters label')).toHaveLength(5);
  });

  it.each([
    undefined,
    'about:blank',
    'file:///tmp/chat.html',
    'chrome://extensions',
    'moz-extension://id/popup.html'
  ])('disables site access for unsupported tab URL %s', async (url) => {
    const { deps } = setup({ queryActiveTab: vi.fn(async () => url === undefined ? undefined : { url }) });
    await initializePopup(document, deps);
    expect(document.querySelector<HTMLInputElement>('#enabled')?.disabled).toBe(true);
    expect(document.querySelector('#site-status')?.textContent).toBe('Winnow cannot run on this page.');
  });

  it('normalizes malformed counts without breaking the popup', async () => {
    const { deps } = setup({
      getSessionCount: vi.fn(async () => Number.NaN),
      getLifetimeCount: vi.fn(async () => -5)
    });
    await initializePopup(document, deps);
    expect(document.querySelector('#count')?.textContent).toBe('0 messages filtered this session');
    expect(document.querySelector('#lifetime')?.textContent).toBe('0 messages filtered all time');
  });

  it('shows accessible status when settings are unavailable', async () => {
    const { deps } = setup({ getSettings: vi.fn(async () => { throw new Error('storage'); }) });
    await initializePopup(document, deps);
    const status = document.querySelector('#site-status')!;
    expect(status.textContent).toContain('settings are unavailable');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(document.querySelector<HTMLInputElement>('#enabled')?.disabled).toBe(true);
    expect(document.querySelector<HTMLSelectElement>('#sensitivity')?.disabled).toBe(true);
  });

  it('reports save and statistics failures instead of silently rejecting', async () => {
    const { deps } = setup({
      saveSettings: vi.fn(async () => { throw new Error('quota'); }),
      getSessionCount: vi.fn(async () => { throw new Error('session'); })
    });
    await initializePopup(document, deps);
    expect(document.querySelector('#site-status')?.textContent).toContain('statistics are unavailable');
    document.querySelector<HTMLInputElement>('#enabled')!.click();
    await flush();
    expect(document.querySelector('#site-status')?.textContent).toContain('could not save');
  });
});
