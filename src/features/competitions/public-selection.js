export function featuredWeekly(cycles = []) {
  const weekly = cycles.filter(c => c.competition_type === 'weekly_gift' && !c.cancellation_reason);
  return weekly.find(c => c.state === 'active') ||
    weekly.filter(c => c.state === 'scheduled').sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0] ||
    weekly.filter(c => ['settlement_pending', 'settled', 'archived'].includes(c.state)).sort((a, b) => Date.parse(b.ends_at) - Date.parse(a.ends_at))[0] ||
    null;
}

export function featuredGrandGifts(cycles = []) {
  const grand = cycles.filter(c => c.competition_type === 'weekly_all_gifts' && !c.cancellation_reason);
  return grand.find(c => c.state === 'active') ||
    grand.filter(c => c.state === 'scheduled').sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0] ||
    grand.filter(c => ['settlement_pending', 'settled', 'archived'].includes(c.state)).sort((a, b) => Date.parse(b.ends_at) - Date.parse(a.ends_at))[0] ||
    null;
}

export function featuredVoiceRooms(cycles = []) {
  const rooms = cycles.filter(c => c.competition_type === 'daily_voice_rooms' && !c.cancellation_reason);
  return rooms.find(c => c.state === 'active') ||
    rooms.filter(c => c.state === 'scheduled').sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0] ||
    rooms.filter(c => ['settlement_pending', 'settled', 'archived'].includes(c.state)).sort((a, b) => Date.parse(b.ends_at) - Date.parse(a.ends_at))[0] ||
    null;
}
