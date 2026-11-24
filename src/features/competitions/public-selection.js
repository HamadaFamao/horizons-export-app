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

function pickCycleBySeriesType(cycles = [], type) {
  const items = cycles.filter(c => c.competition_type === type && !c.cancellation_reason);
  return items.find(c => c.state === 'active') ||
    items.filter(c => c.state === 'scheduled').sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0] ||
    items.filter(c => ['settlement_pending', 'settled', 'archived'].includes(c.state)).sort((a, b) => Date.parse(b.ends_at) - Date.parse(a.ends_at))[0] ||
    null;
}

export function featuredBroadcasterByHorizon(cycles = []) {
  return {
    daily: pickCycleBySeriesType(cycles, 'broadcaster_daily'),
    weekly: pickCycleBySeriesType(cycles, 'broadcaster_weekly'),
    monthly: pickCycleBySeriesType(cycles, 'broadcaster_monthly'),
    yearly: pickCycleBySeriesType(cycles, 'broadcaster_yearly'),
  };
}

export function featuredBroadcasters(cycles = []) {
  const byHorizon = featuredBroadcasterByHorizon(cycles);
  const ordered = [byHorizon.daily, byHorizon.weekly, byHorizon.monthly, byHorizon.yearly].filter(Boolean);
  return ordered.find(c => c.state === 'active') ||
    ordered.find(c => c.state === 'scheduled') ||
    ordered[0] ||
    null;
}

export function featuredCreatorByHorizon(cycles = []) {
  return {
    daily: pickCycleBySeriesType(cycles, 'video_creator_daily'),
    weekly: pickCycleBySeriesType(cycles, 'video_creator_weekly'),
    monthly: pickCycleBySeriesType(cycles, 'video_creator_monthly'),
    yearly: pickCycleBySeriesType(cycles, 'video_creator_yearly'),
  };
}

export function featuredCreators(cycles = []) {
  const byHorizon = featuredCreatorByHorizon(cycles);
  return byHorizon.weekly || byHorizon.daily || byHorizon.monthly || byHorizon.yearly || null;
}
