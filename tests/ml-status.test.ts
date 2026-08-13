import { describe, expect, it } from 'vitest';
import { mlStatusLabel } from '../src/popup/ml-status';

describe('ML status accessibility text', () => {
  it('states local loading and deterministic fail-open behavior', () => {
    expect(mlStatusLabel(true, 'loading')).toContain('local English model');
    expect(mlStatusLabel(true, 'error')).toContain('deterministic filters continue');
    expect(mlStatusLabel(false, 'ready')).toBe('Learned model is off.');
  });
});
