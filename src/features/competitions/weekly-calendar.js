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
export function monthlyWindow(date) {
 if(!/^\d{4}-\d{2}-01$/.test(date)) throw Error('Choose the first day of a month.');
 const day=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date) throw Error('Choose a valid month start.');
 const nextMonth=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,1)).toISOString().slice(0,10);
 return {cycle_date:date,timezone:WEEKLY_TIMEZONE,starts_at:midnight(date),ends_at:midnight(nextMonth)};
}
export function yearlyWindow(date) {
 if(!/^\d{4}-01-01$/.test(date)) throw Error('Choose January 1st of a year.');
 const year=Number(date.slice(0,4));
 if(!Number.isInteger(year)||year<2020||year>2100) throw Error('Choose a valid year.');
 const nextYear=String(year+1).padStart(4,'0')+'-01-01';
 return {cycle_date:date,timezone:WEEKLY_TIMEZONE,starts_at:midnight(date),ends_at:midnight(nextYear)};
}
export function nextWeeklyDate(now) {
 const day=new Date(osloDate(now)+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+((8-day.getUTCDay())%7||7));return day.toISOString().slice(0,10);
}
export function nextDailyDate(now) {
 return osloDate(now);
}
export function nextMonthlyDate(now) {
 return osloDate(now).slice(0,8)+'01';
}
export function nextYearlyDate(now) {
 return osloDate(now).slice(0,4)+'-01-01';
}
export function nextCycleDateForType(type, now) {
 if(type==='daily_voice_rooms'||type==='broadcaster_daily'||type==='video_creator_daily') return nextDailyDate(now);
 if(type==='broadcaster_monthly'||type==='video_creator_monthly') return nextMonthlyDate(now);
 if(type==='broadcaster_yearly'||type==='video_creator_yearly') return nextYearlyDate(now);
 return nextWeeklyDate(now);
}
export function windowForCompetitionType(type, date) {
 if(type==='daily_voice_rooms'||type==='broadcaster_daily'||type==='video_creator_daily') return dailyWindow(date);
 if(type==='broadcaster_monthly'||type==='video_creator_monthly') return monthlyWindow(date);
 if(type==='broadcaster_yearly'||type==='video_creator_yearly') return yearlyWindow(date);
 return weeklyWindow(date);
}
export function recurringConfiguration(draft) {
 return {
  title:draft.title,
  eligibility_text:draft.eligibility_text,
  banner:structuredClone(draft.banner),
  leaderboard_display_limit:draft.leaderboard_display_limit,
  reward_tiers:(draft.reward_tiers||[]).map(({mode,rank_from,rank_to,rewards})=>({mode,rank_from,rank_to,rewards:structuredClone(rewards)})),
  ...(draft.room_rules?{room_rules:structuredClone(draft.room_rules)}:{}),
  ...(draft.broadcast_rules?{broadcast_rules:structuredClone(draft.broadcast_rules)}:{}),
  ...(draft.creator_rules?{creator_rules:structuredClone(draft.creator_rules)}:{}),
 };
}
