export const MAX_SCHEDULE_DAYS_AHEAD = 365;
export const MIN_SCHEDULE_LEAD_MS = 60 * 1000;

function pad2(n) {
  return String(Math.floor(Math.abs(Number(n) || 0))).padStart(2, '0');
}

export function toLocalDateTimeInputValue(value) {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hour = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  return `${year}-${month}-${day}T${hour}:${min}`;
}

export function parseScheduleDateTimeInput(localValue, nowMs = Date.now()) {
  const raw = String(localValue || '').trim();
  if (!raw) {
    return { valid: false, iso: null, ms: null, error: 'required' };
  }
  const parsed = new Date(raw);
  const ms = parsed.getTime();
  if (!Number.isFinite(ms)) {
    return { valid: false, iso: null, ms: null, error: 'invalid' };
  }
  if (ms < nowMs + MIN_SCHEDULE_LEAD_MS) {
    return { valid: false, iso: null, ms: null, error: 'past' };
  }
  const maxMs = nowMs + MAX_SCHEDULE_DAYS_AHEAD * 24 * 60 * 60 * 1000;
  if (ms > maxMs) {
    return { valid: false, iso: null, ms: null, error: 'too_far' };
  }
  return { valid: true, iso: parsed.toISOString(), ms, error: null };
}

export function buildQuickSchedulePresets(nowMs = Date.now(), isAr = true) {
  const now = new Date(nowMs);
  const makeDate = (offsetMs) => new Date(nowMs + offsetMs);
  const makeTomorrowAt = (hour) => {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    return d;
  };

  const candidates = [
    {
      id: 'plus_1h',
      label: isAr ? 'بعد ساعة' : '+1 hour',
      date: makeDate(60 * 60 * 1000),
    },
    {
      id: 'plus_3h',
      label: isAr ? 'بعد 3 ساعات' : '+3 hours',
      date: makeDate(3 * 60 * 60 * 1000),
    },
    {
      id: 'plus_6h',
      label: isAr ? 'بعد 6 ساعات' : '+6 hours',
      date: makeDate(6 * 60 * 60 * 1000),
    },
    {
      id: 'tomorrow_noon',
      label: isAr ? 'غداً 12:00' : 'Tomorrow 12:00',
      date: makeTomorrowAt(12),
    },
    {
      id: 'tomorrow_evening',
      label: isAr ? 'غداً 20:00' : 'Tomorrow 20:00',
      date: makeTomorrowAt(20),
    },
    {
      id: 'plus_3d',
      label: isAr ? 'بعد 3 أيام' : '+3 days',
      date: makeDate(3 * 24 * 60 * 60 * 1000),
    },
    {
      id: 'plus_7d',
      label: isAr ? 'بعد أسبوع' : '+7 days',
      date: makeDate(7 * 24 * 60 * 60 * 1000),
    },
  ];

  return candidates
    .map((item) => {
      // Round seconds/ms to zero so datetime-local value matches ISO closely
      const d = new Date(item.date.getTime());
      d.setSeconds(0, 0);
      return {
        id: item.id,
        label: item.label,
        localValue: toLocalDateTimeInputValue(d),
        iso: d.toISOString(),
        ms: d.getTime(),
      };
    })
    .filter((item) => item.ms >= nowMs + MIN_SCHEDULE_LEAD_MS)
    .sort((a, b) => a.ms - b.ms);
}

export function isPostScheduledFuture(post, nowMs = Date.now()) {
  if (!post?.scheduled_at) return false;
  const ms = Date.parse(String(post.scheduled_at));
  return Number.isFinite(ms) && ms > nowMs;
}

export function formatScheduledCountdown(scheduledAtIso, isAr = true, nowMs = Date.now()) {
  if (!scheduledAtIso) return '';
  const targetMs = Date.parse(String(scheduledAtIso));
  if (!Number.isFinite(targetMs)) return '';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return isAr ? 'تم النشر' : 'Published';
  }
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) {
    return isAr
      ? `بعد ${days} ي${hours > 0 ? ` و ${hours} س` : ''}`
      : `In ${days}d${hours > 0 ? ` ${hours}h` : ''}`;
  }
  if (hours > 0) {
    return isAr
      ? `بعد ${hours} س${mins > 0 ? ` و ${mins} د` : ''}`
      : `In ${hours}h${mins > 0 ? ` ${mins}m` : ''}`;
  }
  return isAr ? `خلال ${mins} د` : `In ${mins}m`;
}
