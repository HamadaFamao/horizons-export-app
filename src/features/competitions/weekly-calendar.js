// Display helper only. PostgreSQL independently computes the canonical boundaries.
export const WEEKLY_TIMEZONE = 'Europe/Oslo';
const parts = value => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:WEEKLY_TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
export function osloDate(value) { const p=parts(value); return p.year+'-'+p.month+'-'+p.day; }
function midnight(date) {
 const target=Date.parse(date+'T00:00:00Z');let guess=target;
 for(let i=0;i<3;i++){const p=parts(guess), represented=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z');guess+=target-represented;}
 return new Date(guess).toISOString();
}
export function weeklyWindow(date) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Choose a Monday.');
 const day=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date||day.getUTCDay()!==1) throw Error('Choose a Monday.');
 const end=new Date(day.getTime()+7*86400000).toISOString().slice(0,10);
 return {cycle_date:date,timezone:WEEKLY_TIMEZONE,starts_at:midnight(date),ends_at:midnight(end)};
}
export function dailyWindow(date) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Choose a date.');
 const day=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date) throw Error('Choose a valid date.');
 const end=new Date(day.getTime()+86400000).toISOString().slice(0,10);
 return {cycle_date:date,timezone:WEEKLY_TIMEZONE,starts_at:midnight(date),ends_at:midnight(end)};
}
export function nextWeeklyDate(now) {
 const day=new Date(osloDate(now)+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+((8-day.getUTCDay())%7||7));return day.toISOString().slice(0,10);
}
export function nextDailyDate(now) {
 return osloDate(now);
}
export function recurringConfiguration(draft) {
 return {
  title:draft.title,
  eligibility_text:draft.eligibility_text,
  banner:structuredClone(draft.banner),
  leaderboard_display_limit:draft.leaderboard_display_limit,
  reward_tiers:(draft.reward_tiers||[]).map(({mode,rank_from,rank_to,rewards})=>({mode,rank_from,rank_to,rewards:structuredClone(rewards)})),
  ...(draft.room_rules?{room_rules:structuredClone(draft.room_rules)}:{}),
 };
}
