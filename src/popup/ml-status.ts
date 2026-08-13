import type { ClassifierStatus } from '../ml/types';

export function mlStatusLabel(enabled: boolean, status: ClassifierStatus): string {
  if (!enabled) return 'Learned model is off.';
  const labels: Record<ClassifierStatus, string> = {
    idle: 'Enabled · loads locally when chat needs scoring.',
    loading: 'Loading the local English model…',
    ready: 'Ready · English model is running locally.',
    unavailable: 'Unavailable · deterministic filters continue.',
    error: 'Model error · deterministic filters continue.',
    closed: 'Model stopped · deterministic filters continue.'
  };
  return labels[status];
}
