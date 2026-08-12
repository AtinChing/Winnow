import {
  defaultSettings,
  getSettings,
  presetThresholds,
  saveSettings,
  thresholdOverridesFor,
  thresholdsFor,
  type Sensitivity,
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

  const thresholdValues = (): Partial<Thresholds> =>
    Object.fromEntries(ids.map((id) => [id, Number(get<HTMLInputElement>(id).value)])) as Partial<Thresholds>;

  // Changing presets should immediately update values that still come from the
  // old preset, while retaining any value the person changed themselves.
  let displayedSensitivity = settings.sensitivity;
  get<HTMLSelectElement>('sensitivity').onchange = () => {
    const sensitivity = get<HTMLSelectElement>('sensitivity').value as Sensitivity;
    const overrides = thresholdOverridesFor(thresholdValues(), displayedSensitivity);
    const preset = presetThresholds(sensitivity);
    for (const id of ids) {
      get<HTMLInputElement>(id).value = String(overrides[id] ?? preset[id]);
    }
    displayedSensitivity = sensitivity;
  };

  get<HTMLButtonElement>('save').onclick = async () => {
    const sensitivity = get<HTMLSelectElement>('sensitivity').value as Sensitivity;
    const advancedThresholds = thresholdOverridesFor(thresholdValues(), sensitivity);

    await saveSettings({
      sensitivity,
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
