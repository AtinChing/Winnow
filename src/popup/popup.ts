import { getFilteredSessionCount } from '../shared/session-stats';
import { getSettings, saveSettings } from '../shared/settings';
import { ML_PROTOCOL_SCOPE, ML_PROTOCOL_VERSION, runtimeRequest, type RuntimeResponse } from '../ml/protocol';
import { initializePopup } from './app';

void initializePopup(document, {
  queryActiveTab: async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
  getSettings,
  saveSettings,
  getMLStatus: async () => {
    const response = await chrome.runtime.sendMessage(runtimeRequest({ type: 'status' })) as RuntimeResponse;
    if (
      response?.scope !== ML_PROTOCOL_SCOPE ||
      response.version !== ML_PROTOCOL_VERSION ||
      response.type !== 'status'
    ) throw new Error('Invalid local model status response');
    return response.status;
  },
  getSessionCount: getFilteredSessionCount,
  getLifetimeCount: async () => {
    const stored = await (chrome.storage.sync ?? chrome.storage.local).get({ lifetimeFilteredCount: 0 });
    return stored.lifetimeFilteredCount;
  }
});
