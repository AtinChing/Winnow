import { getFilteredSessionCount } from '../shared/session-stats';
import { filteredCountLabel, normalizedFilteredCount } from '../shared/filtered-counts';
import { originFromPageUrl } from '../shared/origins';
import { getSettings, saveSettings, type Settings } from '../shared/settings';

const filterLabels: Partial<Record<keyof Settings['filters'], string>> = {
  flood: 'Message flood',
  duplicate: 'Repeated messages',
  links: 'Link spam',
  emotesCaps: 'Emotes and caps',
  wordlist: 'Blocklist'
  // ml intentionally omitted until a real on-device classifier ships
};

async function init(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const origin = originFromPageUrl(tab?.url);
  let settings = await getSettings();

  const enabled = document.querySelector<HTMLInputElement>('#enabled')!;
  const siteStatus = document.querySelector<HTMLElement>('#site-status')!;
  const sensitivity = document.querySelector<HTMLSelectElement>('#sensitivity')!;
  const root = document.querySelector('#filters')!;
  const count = document.querySelector('#count')!;
  const lifetime = document.querySelector('#lifetime');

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
    siteStatus.hidden = false;
    siteStatus.textContent = 'Winnow cannot run on this page.';
  }
  sensitivity.value = settings.sensitivity;

  const persist = async () => {
    await saveSettings(settings);
  };

  sensitivity.onchange = () => {
    settings = { ...settings, sensitivity: sensitivity.value as Settings['sensitivity'] };
    void persist();
  };

  for (const [id, label] of Object.entries(filterLabels) as Array<[keyof Settings['filters'], string]>) {
    const item = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = settings.filters[id];
    input.onchange = () => {
      settings = {
        ...settings,
        filters: { ...settings.filters, [id]: input.checked }
      };
      void persist();
    };
    item.append(input, document.createTextNode(label));
    root.append(item);
  }

  const [sessionCount, stored] = await Promise.all([
    getFilteredSessionCount(),
    (chrome.storage.sync ?? chrome.storage.local).get({ lifetimeFilteredCount: 0 })
  ]);
  count.textContent = filteredCountLabel(sessionCount, 'this session');
  if (lifetime) {
    lifetime.textContent = filteredCountLabel(normalizedFilteredCount(stored.lifetimeFilteredCount), 'all time');
  }
}

void init();
