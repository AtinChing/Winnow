import { filteredCountLabel, normalizedFilteredCount } from '../shared/filtered-counts';
import { originFromPageUrl } from '../shared/origins';
import type { Settings } from '../shared/settings';
import type { ClassifierStatus } from '../ml/types';
import { mlStatusLabel } from './ml-status';

const filterLabels: Partial<Record<keyof Settings['filters'], string>> = {
  flood: 'Message flood',
  duplicate: 'Repeated messages',
  links: 'Link spam',
  emotesCaps: 'Emotes and caps',
  wordlist: 'Blocklist',
  ml: 'On-device toxicity model'
};

export interface PopupDependencies {
  queryActiveTab(): Promise<{ url?: string } | undefined>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Partial<Settings>): Promise<void>;
  getMLStatus(): Promise<ClassifierStatus>;
  getSessionCount(): Promise<number>;
  getLifetimeCount(): Promise<unknown>;
}

function required<T extends Element>(document: Document, selector: string): T {
  const value = document.querySelector<T>(selector);
  if (!value) throw new Error(`Missing popup element: ${selector}`);
  return value;
}

export async function initializePopup(
  document: Document,
  deps: PopupDependencies
): Promise<void> {
  const enabled = required<HTMLInputElement>(document, '#enabled');
  const siteStatus = required<HTMLElement>(document, '#site-status');
  const sensitivity = required<HTMLSelectElement>(document, '#sensitivity');
  const root = required<HTMLElement>(document, '#filters');
  const count = required<HTMLElement>(document, '#count');
  const lifetime = required<HTMLElement>(document, '#lifetime');
  const mlStatus = required<HTMLElement>(document, '#ml-status');
  const controls = [enabled, sensitivity];

  const showError = (message: string): void => {
    siteStatus.hidden = false;
    siteStatus.textContent = message;
    siteStatus.setAttribute('aria-live', 'polite');
  };

  let tab: { url?: string } | undefined;
  let settings: Settings;
  try {
    [tab, settings] = await Promise.all([deps.queryActiveTab(), deps.getSettings()]);
  } catch {
    controls.forEach((control) => { control.disabled = true; });
    showError('Winnow settings are unavailable. Try reopening the popup.');
    count.textContent = filteredCountLabel(0, 'this session');
    lifetime.textContent = filteredCountLabel(0, 'all time');
    mlStatus.textContent = mlStatusLabel(false, 'unavailable');
    return;
  }

  const origin = originFromPageUrl(tab?.url);
  const persist = async (): Promise<void> => {
    try {
      await deps.saveSettings(settings);
      if (origin) siteStatus.hidden = true;
    } catch {
      showError('Winnow could not save this change. Please try again.');
    }
  };
  const refreshMLStatus = async (): Promise<void> => {
    if (!settings.filters.ml) {
      mlStatus.textContent = mlStatusLabel(false, 'idle');
      return;
    }
    mlStatus.textContent = mlStatusLabel(true, 'loading');
    try {
      mlStatus.textContent = mlStatusLabel(true, await deps.getMLStatus());
    } catch {
      mlStatus.textContent = mlStatusLabel(true, 'unavailable');
    }
  };

  if (origin) {
    enabled.checked = settings.enabledOrigins[origin] === true;
    enabled.onchange = () => {
      settings = {
        ...settings,
        enabledOrigins: { ...settings.enabledOrigins, [origin]: enabled.checked }
      };
      void persist();
    };
  } else {
    enabled.checked = false;
    enabled.disabled = true;
    showError('Winnow cannot run on this page.');
  }

  sensitivity.value = settings.sensitivity;
  sensitivity.onchange = () => {
    settings = { ...settings, sensitivity: sensitivity.value as Settings['sensitivity'] };
    void persist();
  };

  root.replaceChildren();
  for (const [id, label] of Object.entries(filterLabels) as Array<[keyof Settings['filters'], string]>) {
    const item = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `filter-${id}`;
    input.checked = settings.filters[id];
    input.onchange = () => {
      settings = { ...settings, filters: { ...settings.filters, [id]: input.checked } };
      void persist().then(() => id === 'ml' ? refreshMLStatus() : undefined);
    };
    item.append(input, document.createTextNode(label));
    root.append(item);
  }
  await refreshMLStatus();

  const [sessionResult, lifetimeResult] = await Promise.allSettled([
    deps.getSessionCount(),
    deps.getLifetimeCount()
  ]);
  count.textContent = filteredCountLabel(
    sessionResult.status === 'fulfilled' ? normalizedFilteredCount(sessionResult.value) : 0,
    'this session'
  );
  lifetime.textContent = filteredCountLabel(
    lifetimeResult.status === 'fulfilled' ? normalizedFilteredCount(lifetimeResult.value) : 0,
    'all time'
  );
  if (sessionResult.status === 'rejected' || lifetimeResult.status === 'rejected') {
    showError('Some filtering statistics are unavailable.');
  }
}
