// Auth refresh carries session claims, not the hydrated Famo profile. Preserve
// that profile only for the same account; never carry identity across accounts.
export function refreshedIdentity(previous, authenticated) {
  return previous?.id === authenticated?.id
    ? { ...previous, ...authenticated }
    : authenticated;
}
