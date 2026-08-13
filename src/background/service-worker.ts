import { ServiceWorkerController } from './controller';
import { FilteredCountRecorder, isFilteredCountMessage } from '../shared/filtered-counts';
import { incrementFilteredSessionCount, resetFilteredSessionCount } from '../shared/session-stats';
import { defaultSettings, getSettings } from '../shared/settings';

const settingsArea = chrome.storage.sync ?? chrome.storage.local;
const filteredCounts = new FilteredCountRecorder(settingsArea, incrementFilteredSessionCount);
const controller = new ServiceWorkerController({
  settingsArea,
  defaultSettings,
  getSettings,
  resetSessionCount: resetFilteredSessionCount,
  recordFilteredCount: (count) => filteredCounts.record(count),
  isFilteredCountMessage,
  runtime: chrome.runtime,
  storageOnChanged: chrome.storage.onChanged,
  tabs: chrome.tabs,
  scripting: chrome.scripting
});

controller.listen();
void controller.bootstrap();
