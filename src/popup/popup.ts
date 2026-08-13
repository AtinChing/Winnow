import { getFilteredSessionCount } from '../shared/session-stats';
import { getSettings, saveSettings } from '../shared/settings';
import { initializePopup } from './app';

void initializePopup(document, {
  queryActiveTab: async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
  getSettings,
  saveSettings,
  getSessionCount: getFilteredSessionCount,
  getLifetimeCount: async () => {
    const stored = await (chrome.storage.sync ?? chrome.storage.local).get({ lifetimeFilteredCount: 0 });
    return stored.lifetimeFilteredCount;
  }
});
