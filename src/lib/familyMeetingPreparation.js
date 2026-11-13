import { Temporal } from '@js-temporal/polyfill';
import i18n from '@/i18n';
import { meetingError } from './familyMeeting.js';

export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export function meetingTimeZones() {
  return [...new Set([localTimeZone(), 'UTC', ...(Intl.supportedValuesOf?.('timeZone') || ['Europe/Oslo','Europe/London','Africa/Cairo','Asia/Riyadh','America/New_York','America/Los_Angeles'])])];
}
export function scheduleInstant(date, time, timeZone, now = Date.now()) {
  let instant;
  try {
    const wall = Temporal.PlainDateTime.from(`${date}T${time}`, { overflow: 'reject' });
    instant = Temporal.ZonedDateTime.from({ year: wall.year, month: wall.month, day: wall.day, hour: wall.hour, minute: wall.minute, timeZone }, { disambiguation: 'reject', overflow: 'reject' }).toInstant();
  } catch { throw new Error('meeting_schedule_invalid'); }
  if (instant.epochMilliseconds <= now) throw new Error('meeting_schedule_past');
  return instant.toString();
}
export function scheduleFields(instant, timeZone = localTimeZone()) {
  const wall = Temporal.Instant.from(instant).toZonedDateTimeISO(timeZone);
  return { date: wall.toPlainDate().toString(), time: `${String(wall.hour).padStart(2,'0')}:${String(wall.minute).padStart(2,'0')}` };
}

const PREP_ERROR_KEYS = new Set([
  'meeting_audience_invalid',
  'meeting_plan_invalid',
  'meeting_schedule_invalid',
  'meeting_schedule_past',
  'meeting_plan_changed',
  'meeting_already_active',
  'meeting_plan_limit',
]);

export function preparationError(error) {
  const code = error?.message;
  if (code && PREP_ERROR_KEYS.has(code)) {
    return i18n.t(`s4.familyMeet.prepErrors.${code}`);
  }
  return meetingError(error);
}

export function invitationStatus(plan, now = Date.now(), _ar = false, zone = localTimeZone()) {
  if (plan.status === 'live') {
    return {
      label: i18n.t('s4.familyMeet.status.liveLabel'),
      detail: i18n.t('s4.familyMeet.status.liveDetail'),
      kind: 'live',
    };
  }
  if (plan.status === 'finished') {
    return {
      label: i18n.t('s4.familyMeet.status.finishedLabel'),
      detail: i18n.t('s4.familyMeet.status.finishedDetail'),
      kind: 'finished',
    };
  }
  const minutes = Math.ceil((Date.parse(plan.starts_at) - now) / 60000);
  if (minutes <= 0) {
    return {
      label: i18n.t('s4.familyMeet.status.readyLabel'),
      detail: i18n.t('s4.familyMeet.status.readyDetail'),
      kind: 'upcoming',
    };
  }
  const today = Temporal.Instant.fromEpochMilliseconds(Math.trunc(now)).toZonedDateTimeISO(zone).toPlainDate();
  const day = Temporal.Instant.from(plan.starts_at).toZonedDateTimeISO(zone).toPlainDate();
  const label = day.equals(today)
    ? i18n.t('s4.familyMeet.status.today')
    : day.equals(today.add({ days: 1 }))
      ? i18n.t('s4.familyMeet.status.tomorrow')
      : i18n.t('s4.familyMeet.status.upcoming');

  let detail;
  if (minutes <= 60) {
    detail = i18n.t(
      minutes === 1 ? 's4.familyMeet.status.startsInOneMinute' : 's4.familyMeet.status.startsInMinutes',
      { minutes }
    );
  } else if (minutes < 1440) {
    detail = i18n.t('s4.familyMeet.status.startsInHoursMinutes', {
      hours: Math.floor(minutes / 60),
      minutes: minutes % 60,
    });
  } else {
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    if (hours) {
      detail = i18n.t(
        days === 1 ? 's4.familyMeet.status.startsInOneDayHours' : 's4.familyMeet.status.startsInDaysHours',
        { days, hours }
      );
    } else {
      detail = i18n.t(
        days === 1 ? 's4.familyMeet.status.startsInOneDay' : 's4.familyMeet.status.startsInDays',
        { days }
      );
    }
  }
  return { label, detail, kind: 'upcoming' };
}

export function invitationDate(plan, _ar = false, zone = plan.time_zone || 'UTC') {
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(new Date(plan.starts_at));
}

// One in-flight request per feed prevents old polls overwriting a saved plan.
export function watchMeetingPreparation({ client, familyId, onState, page = document, view = window, now = Date.now }) {
  let active = true, data = null, busy = false, done = Promise.resolve(), abort;
  async function run(action = 'read', fields = {}) {
    if (!active || !familyId) return null;
    if (busy) { if (action === 'read') return null; await done; return run(action, fields); }
    busy = true;
    let finish; done = new Promise(resolve => { finish = resolve; });
    onState({data,loading:!data,pending:action==='read'?'':action,error:null,now:now()});
    abort = new AbortController();
    const timeout = view.setTimeout(() => abort?.abort(), 12000);
    try {
      const result = await client.rpc('family_meeting_preparation',{p_family_id:familyId,p_action:action,...fields}).abortSignal(abort.signal);
      if (!active) return null;
      if (result.error) throw result.error;
      data = result.data;
      if (action !== 'read') view.dispatchEvent?.(new Event('family-activity-changed'));
      onState({data,loading:false,pending:'',error:null,now:Date.parse(data.server_now) || now()});
      return data;
    } catch (error) {
      if (active) {
        if (['family_membership_required','authentication_required'].includes(error.message)) data = null;
        onState({data,loading:false,pending:'',error,now:now()});
      }
      if (action !== 'read') throw error;
      return null;
    } finally { view.clearTimeout(timeout); busy = false; finish(); }
  }
  const refresh = () => { if (!page.hidden) void run(); };
  const timer = view.setInterval(refresh, 10000);
  page.addEventListener('visibilitychange',refresh); view.addEventListener('focus',refresh);
  void run();
  return { run, refresh, stop() { active = false; abort?.abort(); view.clearInterval(timer); page.removeEventListener('visibilitychange',refresh); view.removeEventListener('focus',refresh); } };
}
