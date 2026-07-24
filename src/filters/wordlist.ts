import { compactNormalized, normalizeText } from '../shared/normalize';
import type { Filter } from './types';

/**
 * Built-in harassment / self-harm bait terms. Kept focused on clear abuse rather than
 * everyday swearing. Users can extend or override via custom blocklist + allowlist.
 * Matching uses compact normalization (spacing, leet, zero-width tricks).
 */
export const bundledTerms = [
  // Self-harm bait
  'kys',
  'kill yourself',
  'kill yourselfs',
  'kill urself',
  'kill yourself please',
  'end yourself',
  'hang yourself',
  'neck yourself',
  'off yourself',
  'unalive yourself',
  'sewer slide',
  // Death / violence bait aimed at a person
  'go die',
  'hope you die',
  'you should die',
  'kill your family',
  'rape you',
  'i will rape',
  // Common extreme slur spam (compact forms catch spaced/leet variants)
  'nigger',
  'niggers',
  'nigga',
  'faggot',
  'faggots',
  'tranny',
  'retard',
  'retards',
  'retarded',
  // Explicit hate spam
  'heil hitler',
  'sieg heil'
];

export const wordlistFilter: Filter = {
  id: 'wordlist',
  enabled: (s) => s.filters.wordlist,
  check(ctx, _state, settings) {
    const normal = normalizeText(ctx.text);
    const compact = compactNormalized(ctx.text);
    const allow = settings.allowlist.map(compactNormalized).filter(Boolean);
    if (allow.some((term) => normal.includes(term) || compact.includes(term))) {
      return { blocked: false };
    }

    const blocked = [...bundledTerms, ...settings.customBlocklist]
      .map(compactNormalized)
      .filter(Boolean);

    return blocked.some((term) => compact.includes(term))
      ? { blocked: true, reason: 'blocked term' }
      : { blocked: false };
  }
};
