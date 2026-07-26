import {
  defaultSettings,
  getSettings,
  saveSettings,
  thresholdsFor,
  type Thresholds
} from '../shared/settings';

const split = (value: string) =>
  value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);

const thresholdLabels: Record<keyof Thresholds, string> = {
  floodMessages: 'Messages before flood block',
  floodWindowSeconds: 'Flood window (seconds)',
  duplicateCount: 'Repeats before duplicate block',
  duplicateWindowSeconds: 'Duplicate window (seconds)',
  linkCount: 'Links before link-spam block',
  linkRatio: 'Link-to-text ratio limit',
  capsRatio: 'Caps ratio limit',
  capsMinLetters: 'Minimum letters for caps check',
  repeatedCharacters: 'Repeated character run length',
  emoteTokens: 'Emote-like tokens before block'
};

async function init(): Promise<void> {
  const settings = await getSettings();
  const threshold = thresholdsFor(settings);
  const get = <T extends HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!;

  get<HTMLSelectElement>('sensitivity').value = settings.sensitivity;
  get<HTMLTextAreaElement>('blocklist').value = settings.customBlocklist.join('\n');
  get<HTMLTextAreaElement>('allowlist').value = settings.allowlist.join('\n');

  const ids = Object.keys(threshold) as Array<keyof Thresholds>;
  const root = get('thresholds');
  for (const id of ids) {
    const label = document.createElement('label');
    label.htmlFor = id;
    label.append(thresholdLabels[id] ?? id);

    const input = document.createElement('input');
    input.id = id;
    input.type = 'number';
    input.min = '0';
    input.step = id.includes('Ratio') ? '0.05' : '1';
    input.value = String(settings.advancedThresholds[id] ?? threshold[id]);
    input.title = id;

    label.append(input);
    root.append(label);
  }

  get<HTMLButtonElement>('save').onclick = async () => {
    const advancedThresholds = Object.fromEntries(
      ids.map((id) => [id, Number(get<HTMLInputElement>(id).value)])
    ) as Partial<Thresholds>;

    await saveSettings({
      sensitivity: get<HTMLSelectElement>('sensitivity').value as typeof settings.sensitivity,
      customBlocklist: split(get<HTMLTextAreaElement>('blocklist').value),
      allowlist: split(get<HTMLTextAreaElement>('allowlist').value),
      advancedThresholds
    });
    get('status').textContent = 'Settings saved. Open chats will refresh filters shortly.';
  };

  get<HTMLButtonElement>('reset').onclick = async () => {
    await (chrome.storage.sync ?? chrome.storage.local).set(defaultSettings);
    location.reload();
  };
}

void init();
