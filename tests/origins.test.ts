import { describe, expect, it } from 'vitest';
import {
  enabledSupportedOrigins,
  matchesForSupportedOrigins,
  originFromPageUrl,
  supportedStoredOrigin
} from '../src/shared/origins';

describe('supported extension origins', () => {
  it('extracts an origin from ordinary HTTP(S) page URLs', () => {
    expect(originFromPageUrl('https://www.twitch.tv')).toBe('https://www.twitch.tv');
    expect(originFromPageUrl('https://youtube.com/watch?v=x')).toBe('https://youtube.com');
    expect(originFromPageUrl('https://example.com/')).toBe('https://example.com');
    expect(originFromPageUrl('http://localhost:3000/chat')).toBe('http://localhost:3000');
  });

  it.each([
    undefined,
    'about:blank',
    'chrome://extensions',
    'chrome://settings',
    'moz-extension://example',
    'file:///Users/example/chat.html',
    'data:text/html,chat',
    'null'
  ])('rejects unsupported page URL %s', (value) => {
    expect(originFromPageUrl(value)).toBeUndefined();
  });

  it.each([
    'https://www.twitch.tv',
    'http://localhost:3000'
  ])('accepts exact stored HTTP(S) origin %s', (value) => {
    expect(supportedStoredOrigin(value)).toBe(value);
  });

  it.each([
    'about:blank',
    'chrome://extensions',
    'file:///Users/example/chat.html',
    'null',
    'https://www.twitch.tv/chat',
    'https://www.twitch.tv/',
    'https://www.twitch.tv:443'
  ])('rejects invalid stored-origin key %s', (value) => {
    expect(supportedStoredOrigin(value)).toBeUndefined();
  });

  it('omits invalid legacy entries before building content-script matches', () => {
    const origins = enabledSupportedOrigins({
      'https://www.twitch.tv': true,
      'about:blank': true,
      'chrome://extensions': true,
      'https://www.youtube.com/live': true,
      'https://disabled.example': false,
      'https://truthy-string.example': 'false',
      'https://truthy-number.example': 1,
      'https://truthy-object.example': {}
    } as unknown as Record<string, boolean>);

    expect(origins).toEqual(['https://www.twitch.tv']);
    expect(matchesForSupportedOrigins(origins)).toEqual(['https://www.twitch.tv/*']);
  });

  it('generates valid portless WebExtension match patterns and deduplicates hosts', () => {
    expect(matchesForSupportedOrigins([
      'http://localhost:3000',
      'http://localhost:4000',
      'https://example.com'
    ])).toEqual(['http://localhost/*', 'https://example.com/*']);
  });
});
