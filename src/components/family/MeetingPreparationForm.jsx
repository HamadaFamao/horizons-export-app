import React, { useRef, useState } from 'react';
import { CalendarDays, Sparkles, Users } from 'lucide-react';
import { localTimeZone, meetingTimeZones, preparationError, scheduleFields, scheduleInstant } from '@/lib/familyMeetingPreparation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import './meeting-preparation.css';

export function MeetingPreparationForm({ plan = null, members = [], ar = false, busy = false, hasLive = false, now = Date.now(), onSubmit, onClose }) {
  const t = (en, arabic) => ar ? arabic : en;
  const [audience,setAudience] = useState(plan?.audience || 'everyone');
  const [selected,setSelected] = useState((plan?.selected_members || []).filter(id=>members.some(person=>person.id===id&&person.role!=='leader')));
  const [filter,setFilter] = useState('');
  const [title,setTitle] = useState(plan?.title || '');
  const [mode,setMode] = useState(plan?.mode || (hasLive ? 'scheduled' : 'now'));
  const [zone,setZone] = useState(plan?.time_zone || localTimeZone());
  const initial = useRef(scheduleFields(plan?.starts_at || new Date(now+3600000).toISOString(),plan?.time_zone || localTimeZone()));
  const [date,setDate] = useState(initial.current.date);
  const [time,setTime] = useState(initial.current.time);
  const [error,setError] = useState(null);
  const [sending,setSending] = useState(false);
  const locked = busy || sending;
  const submit = async event => {
    event.preventDefault(); if (locked) return;
    setError(null);
    try {
      if (!title.trim() || [...title.trim()].length > 120) throw new Error('meeting_plan_invalid');
      if(audience==='selected'&&!selected.length)throw new Error('meeting_audience_invalid');
      const startsAt = mode === 'scheduled' ? scheduleInstant(date,time,zone,now) : null;
      setSending(true);
      await onSubmit({title:title.trim(),mode,time_zone:zone,starts_at:startsAt,audience,selected_members:audience==='selected'?selected:[]});
    } catch (e) { setError(e); } finally { setSending(false); }
  };
  return <form className="meeting-preparation-form" onSubmit={submit} dir={ar ? 'rtl':'ltr'}>
    <fieldset disabled={locked}>
      <label htmlFor="preparation-title">{t('Meeting title','عنوان اللقاء')}</label>
      <input id="preparation-title" name="title" dir="auto" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required placeholder={t('e.g. Weekly Planning','مثال: تخطيط الأسبوع')} autoComplete="off" />
      <p className="preparation-hint">{t('Give your Family something to look forward to.','خلّي عيلتكم عارفة إيه اللي هيجمعها.')}</p>
      <div className="preparation-mode" role="group" aria-label={t('When to meet','ميعاد اللقاء')}>
        <button type="button" aria-pressed={mode==='now'} disabled={hasLive} onClick={()=>setMode('now')}><Sparkles size={17} />{t('Start Now','ابدأ دلوقتي')}</button>
        <button type="button" aria-pressed={mode==='scheduled'} onClick={()=>setMode('scheduled')}><CalendarDays size={17} />{t('Schedule Meeting','حدّد موعد')}</button>
      </div>
      {mode === 'scheduled' ? <div className="preparation-schedule">
        <div><label htmlFor="preparation-date">{t('Date','التاريخ')}</label><input id="preparation-date" type="date" required value={date} onChange={e=>setDate(e.target.value)} /></div>
        <div><label htmlFor="preparation-time">{t('Time','الوقت')}</label><input id="preparation-time" type="time" required value={time} onChange={e=>setTime(e.target.value)} /></div>
        <div className="preparation-zone"><label htmlFor="preparation-zone">{t('Timezone','المنطقة الزمنية')}</label><select id="preparation-zone" dir="ltr" value={zone} onChange={e=>setZone(e.target.value)}>{[...new Set([zone,...meetingTimeZones()])].map(value=><option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></div>
        <p className="preparation-hint">{t('The date and time above use this timezone. You start the meeting when you’re ready.','التاريخ والوقت حسب المنطقة الزمنية دي. إنت اللي هتبدأ اللقاء لما تكون جاهز.')}</p>
      </div> : <p className="preparation-hint">{t('Your meeting opens next. Join and connect your microphone when you’re ready.','غرفة اللقاء هتفتح. انضم وشغّل ميكروفونك لما تكون جاهز.')}</p>}
      <div className="preparation-audience"><label htmlFor="preparation-audience"><Users size={15} />{t('Who can join','مين يقدر ينضم')}</label><select id="preparation-audience" value={audience} onChange={e=>setAudience(e.target.value)}><option value="everyone">{t('Everyone','الكل')}</option><option value="moderators">{t('Moderators Only','المشرفون فقط')}</option><option value="selected">{t('Selected Members','أعضاء محددون')}</option></select>
      {audience==='selected'&&<><label htmlFor="audience-search">{t('Find Family members','ابحث عن أعضاء العيلة')}</label><input id="audience-search" type="search" value={filter} onChange={e=>setFilter(e.target.value)}/><p role="status">{selected.length} {t('selected · The Leader always has access.','محددون · القائد يقدر يدخل دائمًا.')}</p><div className="preparation-members" role="group" aria-label={t('Select Family members','اختيار أعضاء العيلة')}>{members.filter(person=>person.role!=='leader'&&person.name?.toLowerCase().includes(filter.toLowerCase())).map(person=><label key={person.id}><input type="checkbox" checked={selected.includes(person.id)} onChange={e=>setSelected(previous=>e.target.checked?[...previous,person.id]:previous.filter(id=>id!==person.id))}/><img src={person.avatar_url||'/default-avatar.svg'} alt=""/><span dir="auto">{person.name}</span>{person.role==='moderator'&&<small>{t('Moderator','مشرف')}</small>}</label>)}</div>{!members.some(p=>p.role!=='leader')&&<p>{t('No other Family members yet.','لا يوجد أعضاء آخرون بعد.')}</p>}</>}
      <p className="preparation-hint">{t('Only this audience sees the invitation and can access the meeting and its materials.','الجمهور المحدد فقط يقدر يشوف الدعوة ويدخل اللقاء وملفاته.')}</p></div>
    </fieldset>
    {error && <p role="alert" className="preparation-error">{preparationError(error,ar)}</p>}
    <div className="preparation-form-actions"><button type="button" className="preparation-button" disabled={locked} onClick={onClose}>{t('Back','رجوع')}</button><button type="submit" className="preparation-button preparation-button--primary" disabled={locked || (mode==='now' && hasLive)}>{locked ? t('Preparing…','بنجهّز…') : mode==='now' ? t('Start meeting now','ابدأ اللقاء دلوقتي') : plan ? t('Save changes','احفظ التعديلات') : t('Schedule meeting','احفظ الموعد')}</button></div>
    <p className="preparation-hint preparation-sharing-note">{t('Your invitation appears in Family Studio and Family Chat.','الدعوة هتظهر في استوديو العيلة وشات العيلة.')}</p>
  </form>;
}

export default function MeetingPreparationDialog({ open, onClose, plan, ar = false, ...props }) {
  return <Dialog open={open} onOpenChange={value=>{if(!value && !props.busy)onClose();}}><DialogContent className="meeting-preparation-dialog" dir={ar?'rtl':'ltr'} onInteractOutside={e=>{if(props.busy)e.preventDefault();}}><DialogHeader><DialogTitle>{ar ? (plan?'تجهيز اللقاء':'إيه اللي هيجمعكم؟') : (plan?'Prepare your meeting':'What will bring you together?')}</DialogTitle><DialogDescription>{ar?'عنوان واضح. وقت يجمعكم. وفكرة تبدأوا منها.':'A clear title. A little time together. A place to begin.'}</DialogDescription></DialogHeader>{open && <MeetingPreparationForm key={plan?.id || 'new'} plan={plan} ar={ar} onClose={onClose} {...props}/>}</DialogContent></Dialog>;
}
