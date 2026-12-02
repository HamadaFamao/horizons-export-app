/**
 * Converts a 2-letter ISO 3166-1 alpha-2 country code into its Unicode flag emoji.
 * Returns a globe fallback if the code is missing or invalid.
 */
export function countryCodeToFlag(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  const offset = 127397;
  return String.fromCodePoint(code.charCodeAt(0) + offset, code.charCodeAt(1) + offset);
}

/**
 * Resolves a localized country display name for a 2-letter ISO code using Intl.DisplayNames.
 * Safely falls back to the uppercase code if Intl.DisplayNames is unavailable or rejects input.
 */
export function getCountryDisplayName(countryCode, locale = 'en') {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return code || '';
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const display = new Intl.DisplayNames([locale || 'en'], { type: 'region' });
      const label = display.of(code);
      if (label && label !== code) return label;
    }
  } catch {
    /* ignore unsupported locale or code */
  }
  return code;
}
