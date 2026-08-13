import type { ModelArtifact } from './artifact';

const URL_RE = /(?:https?:\/\/|www\.)\S+/giu;
const USER_RE = /(^|[^\p{L}\p{N}_])@[\p{L}\p{N}_.-]+/giu;
const TOKEN_RE = /<url>|<user>|[\p{L}\p{N}_]+(?:['’][\p{L}\p{N}_]+)?|[^\p{L}\p{N}_\s]/gu;

export function normalizeModelText(text: string, maxCharacters = 1000): string {
  // Python trains on Unicode code points; avoid splitting a UTF-16 surrogate pair.
  return [...text]
    .slice(0, maxCharacters)
    .join('')
    .normalize('NFKC')
    .replace(/[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, '')
    .replace(URL_RE, ' <url> ')
    .replace(USER_RE, '$1 <user> ')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

export function fnv1a32(value: string): number {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(value);
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function addFeature(counts: Map<string, number>, value: string): void {
  counts.set(value, (counts.get(value) ?? 0) + 1);
}

export function hashedModelFeatures(
  text: string,
  features: ModelArtifact['features'],
  maxCharacters = 1000
): Map<number, number> {
  const normalized = normalizeModelText(text, maxCharacters);
  const words = normalized.match(TOKEN_RE) ?? [];
  const terms = new Map<string, number>();
  for (const width of features.wordNgrams) {
    for (let index = 0; index <= words.length - width; index++) {
      addFeature(terms, `w${width}:${words.slice(index, index + width).join('\x1f')}`);
    }
  }
  const characters = `^${normalized}$`;
  for (const width of features.charNgrams) {
    // Python slicing counts Unicode code points, not UTF-16 code units.
    const points = [...characters];
    for (let index = 0; index <= points.length - width; index++) {
      addFeature(terms, `c${width}:${points.slice(index, index + width).join('')}`);
    }
  }
  const accumulated = new Map<number, number>();
  for (const [term, count] of terms) {
    const hash = fnv1a32(term);
    const index = hash & (features.dimension - 1);
    const sign = (hash & 0x80000000) !== 0 ? -1 : 1;
    accumulated.set(index, (accumulated.get(index) ?? 0) + sign * (1 + Math.log(count)));
  }
  const norm = Math.sqrt([...accumulated.values()].reduce((sum, value) => sum + value * value, 0)) || 1;
  for (const [index, value] of accumulated) accumulated.set(index, value / norm);
  return accumulated;
}

export function languageDisposition(normalized: string): 'en' | 'unsupported-language' | 'insufficient-signal' {
  const letters = normalized.match(/\p{L}/gu) ?? [];
  if (letters.length < 3) return 'insufficient-signal';
  const latin = normalized.match(/\p{Script=Latin}/gu)?.length ?? 0;
  if (letters.length >= 8 && latin / letters.length < 0.7) return 'unsupported-language';
  return 'en';
}
