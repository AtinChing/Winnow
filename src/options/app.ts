import {
  defaultSettings,
  presetThresholds,
  thresholdOverridesFor,
  thresholdsFor,
  validateThresholds,
  type MLCategory,
  type Sensitivity,
  type Settings,
  type Thresholds
} from '../shared/settings';
import { effectiveMLThreshold } from '../filters/ml';

const mlLabels: Record<MLCategory, string> = {
  harassment: 'Targeted harassment',
  threat: 'Threatening language',
  identity_hate: 'Identity-based abuse (experimental low recall; off by default)',
  sexual_harassment: 'Sexual harassment (limited training support; off by default)',
  self_harm: 'Self-harm encouragement (experimental; off by default)',
  toxicity: 'General toxicity (experimental; off by default)'
};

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

const split = (value: string): string[] => value
  .split('\n')
  .map((item) => item.trim())
  .filter(Boolean);

export interface OptionsDependencies {
  getSettings(): Promise<Settings>;
  saveSettings(settings: Partial<Settings>): Promise<void>;
  resetSettings(settings: Settings): Promise<void>;
  reload(): void;
}

function required<T extends Element>(document: Document, selector: string): T {
  const value = document.querySelector<T>(selector);
  if (!value) throw new Error(`Missing options element: ${selector}`);
  return value;
}

export async function initializeOptions(
  document: Document,
  deps: OptionsDependencies
): Promise<void> {
  const status = required<HTMLElement>(document, '#status');
  const save = required<HTMLButtonElement>(document, '#save');
  const reset = required<HTMLButtonElement>(document, '#reset');
  const sensitivitySelect = required<HTMLSelectElement>(document, '#sensitivity');
  const blocklist = required<HTMLTextAreaElement>(document, '#blocklist');
  const allowlist = required<HTMLTextAreaElement>(document, '#allowlist');
  const root = required<HTMLElement>(document, '#thresholds');
  const mlEnabled = required<HTMLInputElement>(document, '#ml-enabled');
  const mlCategoryRoot = required<HTMLElement>(document, '#ml-categories');
  const mlThresholdRoot = required<HTMLElement>(document, '#ml-thresholds');
  status.setAttribute('aria-live', 'polite');

  let settings: Settings;
  try {
    settings = await deps.getSettings();
  } catch {
    status.textContent = 'Winnow could not load settings. Reload this page to try again.';
    save.disabled = true;
    reset.disabled = true;
    sensitivitySelect.disabled = true;
    mlEnabled.disabled = true;
    return;
  }

  const threshold = thresholdsFor(settings);
  const ids = Object.keys(threshold) as Array<keyof Thresholds>;
  sensitivitySelect.value = settings.sensitivity;
  mlEnabled.checked = settings.filters.ml;
  blocklist.value = settings.customBlocklist.join('\n');
  allowlist.value = settings.allowlist.join('\n');
  root.replaceChildren();
  mlCategoryRoot.replaceChildren();
  mlThresholdRoot.replaceChildren();

  for (const id of ids) {
    const label = document.createElement('label');
    label.htmlFor = id;
    label.append(thresholdLabels[id]);
    const input = document.createElement('input');
    input.id = id;
    input.type = 'number';
    input.min = '0';
    if (id === 'floodWindowSeconds' || id === 'duplicateWindowSeconds') input.min = '0.01';
    if (id === 'linkRatio' || id === 'capsRatio') input.max = '1';
    input.step = id.includes('Ratio') || id.includes('Seconds') ? '0.05' : '1';
    input.value = String(settings.advancedThresholds[id] ?? threshold[id]);
    input.title = id;
    label.append(input);
    root.append(label);
  }

  for (const category of Object.keys(mlLabels) as MLCategory[]) {
    const categoryLabel = document.createElement('label');
    const categoryInput = document.createElement('input');
    categoryInput.type = 'checkbox';
    categoryInput.id = `ml-category-${category}`;
    categoryInput.checked = settings.mlCategories[category];
    categoryLabel.append(categoryInput, document.createTextNode(mlLabels[category]));
    mlCategoryRoot.append(categoryLabel);

    const thresholdLabel = document.createElement('label');
    thresholdLabel.htmlFor = `ml-threshold-${category}`;
    thresholdLabel.append(`${mlLabels[category]} threshold override`);
    const thresholdInput = document.createElement('input');
    thresholdInput.id = `ml-threshold-${category}`;
    thresholdInput.type = 'number';
    thresholdInput.min = '0.5';
    thresholdInput.max = '0.999';
    thresholdInput.step = '0.005';
    thresholdInput.value = settings.mlThresholds[category]?.toString() ?? '';
    thresholdInput.placeholder = effectiveMLThreshold(category, settings).toFixed(3);
    thresholdLabel.append(thresholdInput);
    mlThresholdRoot.append(thresholdLabel);
  }

  const input = (id: keyof Thresholds): HTMLInputElement =>
    required<HTMLInputElement>(document, `#${id}`);
  const thresholdValues = (): Partial<Thresholds> => Object.fromEntries(
    ids.map((id) => {
      const raw = input(id).value.trim();
      return [id, raw === '' ? Number.NaN : Number(raw)];
    })
  ) as Partial<Thresholds>;

  let displayedSensitivity = settings.sensitivity;
  sensitivitySelect.onchange = () => {
    const sensitivity = sensitivitySelect.value as Sensitivity;
    const overrides = thresholdOverridesFor(thresholdValues(), displayedSensitivity);
    const preset = presetThresholds(sensitivity);
    for (const id of ids) input(id).value = String(overrides[id] ?? preset[id]);
    for (const category of Object.keys(mlLabels) as MLCategory[]) {
      required<HTMLInputElement>(document, `#ml-threshold-${category}`).placeholder = effectiveMLThreshold(
        category,
        { ...settings, sensitivity }
      ).toFixed(3);
    }
    displayedSensitivity = sensitivity;
    status.textContent = '';
  };

  save.onclick = async () => {
    status.textContent = '';
    const sensitivity = sensitivitySelect.value as Sensitivity;
    const values = thresholdValues();
    const errors = validateThresholds(values);
    if (errors.length) {
      status.textContent = `Settings were not saved: ${errors[0]}.`;
      const invalidKey = errors[0].split(' ')[0] as keyof Thresholds;
      input(invalidKey).focus();
      return;
    }
    const mlThresholdInputs = (Object.keys(mlLabels) as MLCategory[]).map((category) => ({
      category,
      input: required<HTMLInputElement>(document, `#ml-threshold-${category}`)
    }));
    const invalidML = mlThresholdInputs.find(({ input }) => {
      const raw = input.value.trim();
      const value = Number(raw);
      return raw !== '' && (!Number.isFinite(value) || value < 0.5 || value > 0.999);
    });
    if (invalidML) {
      status.textContent = 'Settings were not saved: ML threshold overrides must be between 0.5 and 0.999.';
      invalidML.input.focus();
      return;
    }
    const mlCategories = Object.fromEntries(
      (Object.keys(mlLabels) as MLCategory[]).map((category) => [
        category,
        required<HTMLInputElement>(document, `#ml-category-${category}`).checked
      ])
    ) as Settings['mlCategories'];
    const mlThresholds = Object.fromEntries(
      mlThresholdInputs.flatMap(({ category, input }) => {
        const raw = input.value.trim();
        return raw === '' ? [] : [[category, Number(raw)]];
      })
    ) as Settings['mlThresholds'];
    save.disabled = true;
    try {
      await deps.saveSettings({
        filters: { ...settings.filters, ml: mlEnabled.checked },
        sensitivity,
        customBlocklist: split(blocklist.value),
        allowlist: split(allowlist.value),
        advancedThresholds: thresholdOverridesFor(values, sensitivity),
        mlCategories,
        mlThresholds
      });
      status.textContent = 'Settings saved. Open chats will refresh filters shortly.';
    } catch {
      status.textContent = 'Settings could not be saved. Please try again.';
    } finally {
      save.disabled = false;
    }
  };

  reset.onclick = async () => {
    status.textContent = '';
    reset.disabled = true;
    try {
      await deps.resetSettings(defaultSettings);
      deps.reload();
    } catch {
      reset.disabled = false;
      status.textContent = 'Settings could not be reset. Please try again.';
    }
  };
}
