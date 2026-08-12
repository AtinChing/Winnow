import { defaultSettings, getSettings } from '../shared/settings';
import { enabledSupportedOrigins, matchesForSupportedOrigins } from '../shared/origins';
import { FilteredCountRecorder, isFilteredCountMessage } from '../shared/filtered-counts';
import { incrementFilteredSessionCount, resetFilteredSessionCount } from '../shared/session-stats';

const CONTENT_SCRIPT_ID = 'winnow-content';
const settingsArea = chrome.storage.sync ?? chrome.storage.local;
const filteredCounts = new FilteredCountRecorder(settingsArea, incrementFilteredSessionCount);

const CONTENT_SETTINGS_KEYS = [
  'enabledOrigins',
  'filters',
  'sensitivity',
  'advancedThresholds',
  'customBlocklist',
  'allowlist'
] as const;

function contentSettingsChanged(changes: Record<string, chrome.storage.StorageChange>): boolean {
  return CONTENT_SETTINGS_KEYS.some((key) => key in changes);
}

function settingsStorageAreaName(area: string): boolean {
  // Chromium/Safari/Firefox may surface settings under sync or local.
  return area === 'sync' || area === 'local';
}

async function enabledOrigins(): Promise<string[]> {
  const settings = await getSettings();
  return enabledSupportedOrigins(settings.enabledOrigins);
}

async function syncContentScripts(): Promise<void> {
  if (!chrome.scripting?.registerContentScripts) return;

  const origins = await enabledOrigins();
  const matches = matchesForSupportedOrigins(origins);

  try {
    await chrome.scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPT_ID] });
  } catch {
    // Script may not be registered yet.
  }

  if (!matches.length) return;

  const registration: chrome.scripting.RegisteredContentScript = {
    id: CONTENT_SCRIPT_ID,
    js: ['content/content.js'],
    matches,
    allFrames: true,
    runAt: 'document_idle'
  };

  // persistAcrossSessions is Chrome-oriented; omit when unsupported.
  try {
    await chrome.scripting.registerContentScripts([
      { ...registration, persistAcrossSessions: true }
    ]);
  } catch {
    await chrome.scripting.registerContentScripts([registration]);
  }
}

async function injectIntoOrigins(origins: string[]): Promise<void> {
  if (!chrome.scripting?.executeScript) return;

  for (const origin of origins) {
    const tabs = await chrome.tabs.query({ url: `${origin}/*` });
    for (const tab of tabs) {
      if (!tab.id) continue;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: ['content/content.js']
        });
      } catch {
        // Tab may reject injection (restricted pages, discarded, etc.).
      }
    }
  }
}

async function notifySettingsChanged(): Promise<void> {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;
    // Omit frameId so every frame with a content-script listener receives the message
    // (needed for nested live-chat iframes such as YouTube Live).
    chrome.tabs.sendMessage(tab.id, { type: 'settings-changed' }).catch(() => undefined);
  }
}

async function bootstrapContentScripts(): Promise<void> {
  await syncContentScripts();
  const origins = await enabledOrigins();
  if (origins.length) await injectIntoOrigins(origins);
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await settingsArea.get();
  if (Object.keys(existing).length === 0) await settingsArea.set(defaultSettings);
  await resetFilteredSessionCount();
  await bootstrapContentScripts();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    await resetFilteredSessionCount();
    await bootstrapContentScripts();
  })();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (!settingsStorageAreaName(area)) return;

  void (async () => {
    if (changes.enabledOrigins) {
      const previous = (changes.enabledOrigins.oldValue ?? {}) as Record<string, boolean>;
      const next = (changes.enabledOrigins.newValue ?? {}) as Record<string, boolean>;
      const newlyEnabled = enabledSupportedOrigins(next).filter((origin) => previous[origin] !== true);

      await syncContentScripts();
      if (newlyEnabled.length) await injectIntoOrigins(newlyEnabled);
    }

    // Ignore lifetimeFilteredCount and other non-filter keys so counter updates
    // do not tear down observers mid-stream.
    if (contentSettingsChanged(changes)) await notifySettingsChanged();
  })();
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isFilteredCountMessage(message)) return;

  void filteredCounts.record(message.count).then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false })
  );
  // Keep the service-worker event alive until both cumulative writes finish.
  return true;
});

void bootstrapContentScripts();
