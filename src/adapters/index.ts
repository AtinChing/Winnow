import type { ChatAdapter } from './types';
import { genericAdapter } from './generic';
import { kickAdapter } from './kick';
import { twitchAdapter } from './twitch';
import { youtubeLiveAdapter } from './youtube-live';

const belongsTo = (hostname: string, domain: string): boolean =>
  hostname === domain || hostname.endsWith(`.${domain}`);

export function getAdapter(hostname: string): ChatAdapter {
  if (belongsTo(hostname, 'twitch.tv')) return twitchAdapter;
  if (belongsTo(hostname, 'youtube.com')) return youtubeLiveAdapter;
  if (belongsTo(hostname, 'kick.com')) return kickAdapter;
  return genericAdapter;
}
