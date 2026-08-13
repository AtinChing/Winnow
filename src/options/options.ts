import { getSettings, saveSettings } from '../shared/settings';
import { initializeOptions } from './app';

void initializeOptions(document, {
  getSettings,
  saveSettings,
  resetSettings: (settings) => (chrome.storage.sync ?? chrome.storage.local).set(settings),
  reload: () => location.reload()
});
