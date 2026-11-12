import { Temporal } from '@js-temporal/polyfill';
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
export function preparationError(error, ar = false) {
  const messages = {
    meeting_audience_invalid: ['Select at least one current Family member. Refresh if membership changed.','اختار عضو واحد على الأقل من العيلة. حدّث الصفحة لو العضوية اتغيّرت.'],
    meeting_plan_invalid: ['Add a title (up to 120 characters) and a valid date, time and timezone.', 'اكتب عنوان (لحد ١٢٠ حرف) وموعد ومنطقة زمنية صحيحين.'],
    meeting_schedule_invalid: ['Choose a valid time. This time may be skipped or repeated when clocks change; choose another time.', 'اختار وقت صحيح. الوقت ده ممكن يتكرر أو يتخطّى وقت تغيير الساعة؛ اختار وقت تاني.'],
    meeting_schedule_past: ['Choose a future date and time, or use Start Now.', 'اختار موعد جاي، أو اختار ابدأ دلوقتي.'],
    meeting_plan_changed: ['This invitation has changed. Refresh and try again.', 'الدعوة اتغيّرت. حدّث الصفحة وحاول تاني.'],
    meeting_already_active: ['A meeting is already live. Open it, or finish it before starting another.', 'فيه لقاء شغّال. ادخله، أو انهيه قبل ما تبدأ لقاء تاني.'],
    meeting_plan_limit: ['Your Family has 20 upcoming meetings. Finish or cancel one before adding another.', 'عيلتكم عندها ٢٠ لقاء جاي. انهي أو الغي واحد قبل ما تضيف لقاء تاني.'],
  };
  return messages[error?.message]?.[ar ? 1 : 0] || meetingError(error, ar);
}
export function invitationStatus(plan, now = Date.now(), ar = false, zone = localTimeZone()) {
  const t = (en, arabic) => ar ? arabic : en;
  if (plan.status === 'live') return { label: t('Live Now','شغّال دلوقتي'), detail: t('Meeting is now live. Your Family can join.','اللقاء بدأ. عيلتكم تقدر تنضم دلوقتي.'), kind: 'live' };
  if (plan.status === 'finished') return { label: t('Meeting Finished','اللقاء انتهى'), detail: t('Thank you for building together.','شكرًا على الوقت اللي جمّعكم.'), kind: 'finished' };
  const minutes = Math.ceil((Date.parse(plan.starts_at) - now) / 60000);
  if (minutes <= 0) return { label: t('Ready to begin','جاهز يبدأ'), detail: t('Waiting for the Family Leader to start.','في انتظار قائد العيلة يبدأ اللقاء.'), kind: 'upcoming' };
  const today = Temporal.Instant.fromEpochMilliseconds(Math.trunc(now)).toZonedDateTimeISO(zone).toPlainDate();
  const day = Temporal.Instant.from(plan.starts_at).toZonedDateTimeISO(zone).toPlainDate();
  const label = day.equals(today) ? t('Today','النهارده') : day.equals(today.add({days:1})) ? t('Tomorrow','بكرة') : t('Upcoming Meeting','لقاء قادم');
  const detail = minutes <= 60 ? t(`Meeting starts in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`, `اللقاء هيبدأ خلال ${minutes} دقيقة.`)
    : minutes < 1440 ? t(`Starts in ${Math.floor(minutes/60)}h ${minutes%60}m`, `يبدأ خلال ${Math.floor(minutes/60)} ساعة و${minutes%60} دقيقة`)
    : t(`Starts in ${Math.floor(minutes/1440)} ${Math.floor(minutes/1440)===1?'day':'days'}${Math.floor(minutes%1440/60)?` ${Math.floor(minutes%1440/60)}h`:''}`, `يبدأ خلال ${Math.floor(minutes/1440)} يوم و${Math.floor(minutes%1440/60)} ساعة`);
  return { label, detail, kind: 'upcoming' };
}
export function invitationDate(plan, ar = false, zone = plan.time_zone || 'UTC') {
  return new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { dateStyle:'medium', timeStyle:'short', timeZone:zone }).format(new Date(plan.starts_at));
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
