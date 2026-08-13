import {
  enabledSupportedOrigins,
  matchesForSupportedOrigins,
  originFromPageUrl
} from '../shared/origins';
import type { Settings } from '../shared/settings';

export const CONTENT_SCRIPT_ID = 'winnow-content';

const CONTENT_SETTINGS_KEYS = [
  'enabledOrigins',
  'filters',
  'sensitivity',
  'advancedThresholds',
  'mlCategories',
  'mlThresholds',
  'customBlocklist',
  'allowlist'
] as const;

interface ExtensionEvent<Listener extends (...args: never[]) => unknown> {
  addListener(listener: Listener): void;
}

type InstalledListener = () => void;
type StartupListener = () => void;
type ChangedListener = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string
) => void;
type MessageListener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
) => boolean | void;

export interface ServiceWorkerDependencies {
  settingsArea: Pick<chrome.storage.StorageArea, 'get' | 'set'>;
  defaultSettings: Settings;
  getSettings(): Promise<Settings>;
  resetSessionCount(): Promise<void>;
  recordFilteredCount(count: number): Promise<void>;
  isFilteredCountMessage(message: unknown): message is { type: 'filtered'; count: number };
  localRuntime?(message: unknown):
    | { handled: true; response: unknown }
    | { handled: false };
  runtime: {
    onInstalled: ExtensionEvent<InstalledListener>;
    onStartup: ExtensionEvent<StartupListener>;
    onMessage: ExtensionEvent<MessageListener>;
  };
  storageOnChanged: ExtensionEvent<ChangedListener>;
  tabs: Pick<typeof chrome.tabs, 'query' | 'sendMessage'>;
  scripting?: Pick<typeof chrome.scripting, 'registerContentScripts' | 'unregisterContentScripts' | 'executeScript'>;
}

function contentSettingsChanged(changes: Record<string, chrome.storage.StorageChange>): boolean {
  return CONTENT_SETTINGS_KEYS.some((key) => key in changes);
}

function settingsStorageAreaName(area: string): boolean {
  return area === 'sync' || area === 'local';
}

/** Event-driven background logic with explicit APIs for deterministic integration tests. */
export class ServiceWorkerController {
  private readonly tasks = new Set<Promise<void>>();

  constructor(private readonly deps: ServiceWorkerDependencies) {}

  listen(): void {
    this.deps.runtime.onInstalled.addListener(() => this.track(this.handleInstalled()));
    this.deps.runtime.onStartup.addListener(() => this.track(this.handleStartup()));
    this.deps.storageOnChanged.addListener((changes, area) => {
      if (settingsStorageAreaName(area)) this.track(this.handleStorageChanged(changes));
    });
    this.deps.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      const local = this.deps.localRuntime?.(message);
      if (local?.handled) {
        sendResponse(local.response);
        return;
      }
      if (!this.deps.isFilteredCountMessage(message)) return;
      this.track(
        this.deps.recordFilteredCount(message.count).then(
          () => sendResponse({ ok: true }),
          () => sendResponse({ ok: false })
        )
      );
      // Chrome requires this exact signal to retain sendResponse for asynchronous work.
      return true;
    });
  }

  bootstrap(): Promise<void> {
    return this.syncAndInjectAll();
  }

  async idle(): Promise<void> {
    while (this.tasks.size) await Promise.all([...this.tasks]);
  }

  private track(task: Promise<void>): void {
    const settled = task.catch(() => undefined).finally(() => this.tasks.delete(settled));
    this.tasks.add(settled);
  }

  private async handleInstalled(): Promise<void> {
    const existing = await this.deps.settingsArea.get();
    if (Object.keys(existing).length === 0) await this.deps.settingsArea.set(this.deps.defaultSettings);
    await this.deps.resetSessionCount();
    await this.syncAndInjectAll();
  }

  private async handleStartup(): Promise<void> {
    await this.deps.resetSessionCount();
    await this.syncAndInjectAll();
  }

  private async enabledOrigins(): Promise<string[]> {
    const settings = await this.deps.getSettings();
    return enabledSupportedOrigins(settings.enabledOrigins);
  }

  private async syncContentScripts(): Promise<void> {
    const scripting = this.deps.scripting;
    if (!scripting?.registerContentScripts) return;
    const matches = matchesForSupportedOrigins(await this.enabledOrigins());

    try {
      await scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPT_ID] });
    } catch {
      // Absence of a previous registration is expected on first run.
    }
    if (!matches.length) return;

    const registration: chrome.scripting.RegisteredContentScript = {
      id: CONTENT_SCRIPT_ID,
      js: ['content/content.js'],
      matches,
      allFrames: true,
      runAt: 'document_idle'
    };
    try {
      await scripting.registerContentScripts([{ ...registration, persistAcrossSessions: true }]);
    } catch {
      await scripting.registerContentScripts([registration]);
    }
  }

  private async injectIntoOrigins(origins: string[]): Promise<void> {
    if (!this.deps.scripting?.executeScript) return;
    for (const origin of origins) {
      let tabs: chrome.tabs.Tab[];
      try {
        tabs = await this.deps.tabs.query({ url: matchesForSupportedOrigins([origin])[0] });
      } catch {
        continue;
      }
      for (const tab of tabs) {
        if (tab.id === undefined) continue;
        // Match patterns cover every port, while enablement is exact-origin scoped.
        if (tab.url && originFromPageUrl(tab.url) !== origin) continue;
        try {
          await this.deps.scripting.executeScript({
            target: { tabId: tab.id, allFrames: true },
            files: ['content/content.js']
          });
        } catch {
          // Restricted, discarded, and closing tabs can reject injection.
        }
      }
    }
  }

  private async notifySettingsChanged(): Promise<void> {
    let tabs: chrome.tabs.Tab[];
    try {
      tabs = await this.deps.tabs.query({});
    } catch {
      return;
    }
    await Promise.all(
      tabs.map(async (tab) => {
        if (tab.id === undefined) return;
        try {
          await this.deps.tabs.sendMessage(tab.id, { type: 'settings-changed' });
        } catch {
          // Most tabs do not have the content listener, which is not an error.
        }
      })
    );
  }

  private async syncAndInjectAll(): Promise<void> {
    await this.syncContentScripts();
    const origins = await this.enabledOrigins();
    if (origins.length) await this.injectIntoOrigins(origins);
  }

  private async handleStorageChanged(
    changes: Record<string, chrome.storage.StorageChange>
  ): Promise<void> {
    if (changes.enabledOrigins) {
      const previous = (changes.enabledOrigins.oldValue ?? {}) as Record<string, boolean>;
      const next = (changes.enabledOrigins.newValue ?? {}) as Record<string, boolean>;
      const newlyEnabled = enabledSupportedOrigins(next).filter((origin) => previous[origin] !== true);
      await this.syncContentScripts();
      if (newlyEnabled.length) await this.injectIntoOrigins(newlyEnabled);
    }
    if (contentSettingsChanged(changes)) await this.notifySettingsChanged();
  }
}
