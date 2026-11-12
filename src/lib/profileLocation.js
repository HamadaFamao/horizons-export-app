const text = value => typeof value === 'string' ? value.trim() : '';
export function normalizeCountry(value) {
  const stored = text(value);
  // Older forms stored flagcdn URLs in these fields.
  const flag = stored.match(/^https?:\/\/(?:www\.)?flagcdn\.com\/(?:[^/?#]+\/)*([a-z]{2})\.(?:png|svg|webp)(?:[?#].*)?$/i);
  const code = flag?.[1] || stored;
  return /^[a-z]{2}$/i.test(code) ? code.toUpperCase() : stored;
}
export function profileLocations(profile = {}) {
  const first = (...values) => values.map(normalizeCountry).find(Boolean) || '';
  const living = first(profile.living_in_code, profile.country_code, profile.country, profile.living_in);
  const origin = first(profile.from_code, profile.from_country);
  const location = text(profile.location);
  return { living, origin: origin.toLowerCase() === living.toLowerCase() ? '' : origin, location: location.toLowerCase() === living.toLowerCase() ? '' : location };
}
