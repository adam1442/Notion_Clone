const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * Turns user input into a safe link target, or null when it is not a link.
 * Bare domains ("example.com/a") get https://; `javascript:`/`data:` and friends are rejected.
 */
export function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (value === '' || /\s/.test(value)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  if (hasScheme) {
    try {
      const url = new URL(value);
      return ALLOWED_PROTOCOLS.has(url.protocol) ? value : null;
    } catch {
      return null;
    }
  }
  // Looks like a domain: labels separated by dots, optional port/path.
  if (/^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(:\d+)?([/?#].*)?$/u.test(value)) {
    try {
      new URL(`https://${value}`);
      return `https://${value}`;
    } catch {
      return null;
    }
  }
  return null;
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
