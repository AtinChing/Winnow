/** Return the HTTP(S) origin for an ordinary browser page URL. */
export function originFromPageUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.origin === 'null') {
      return undefined;
    }

    return url.origin;
  } catch {
    return undefined;
  }
}

/** Browser extension content-script settings must contain exact HTTP(S) origins. */
export function supportedStoredOrigin(value: string | undefined): string | undefined {
  const origin = originFromPageUrl(value);
  if (!origin) return undefined;

  // Stored settings must be exact origins, rather than URLs with a path,
  // credentials, query string, or a trailing slash.
  return origin === value ? origin : undefined;
}

export function enabledSupportedOrigins(origins: Record<string, boolean>): string[] {
  return Object.entries(origins)
    .filter(([, enabled]) => enabled === true)
    .map(([origin]) => supportedStoredOrigin(origin))
    .filter((origin): origin is string => origin !== undefined);
}

export function matchesForSupportedOrigins(origins: string[]): string[] {
  return [...new Set(origins.map((origin) => {
    const url = new URL(origin);
    // WebExtension match patterns do not accept ports; a host pattern covers every port.
    return `${url.protocol}//${url.hostname}/*`;
  }))];
}
