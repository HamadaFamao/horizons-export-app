import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Sparkles, Users } from 'lucide-react';
import { localTimeZone, meetingTimeZones, preparationError, scheduleFields, scheduleInstant } from '@/lib/familyMeetingPreparation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import './meeting-preparation.css';

export function MeetingPreparationForm({ plan = null, members = [], busy = false, hasLive = false, now = Date.now(), onSubmit, onClose }) {
  const { t, i18n } = useTranslation();
  const [audience, setAudience] = useState(plan?.audience || 'everyone');
  const [selected, setSelected] = useState((plan?.selected_members || []).filter(id => members.some(person => person.id === id && person.role !== 'leader')));
  const [filter, setFilter] = useState('');
  const [title, setTitle] = useState(plan?.title || '');
  const [mode, setMode] = useState(plan?.mode || (hasLive ? 'scheduled' : 'now'));
  const [zone, setZone] = useState(plan?.time_zone || localTimeZone());
  const initial = useRef(scheduleFields(plan?.starts_at || new Date(now + 3600000).toISOString(), plan?.time_zone || localTimeZone()));
  const [date, setDate] = useState(initial.current.date);
  const [time, setTime] = useState(initial.current.time);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const locked = busy || sending;
  const submit = async event => {
    event.preventDefault();
    if (locked) return;
    setError(null);
    try {
      if (!title.trim() || [...title.trim()].length > 120) throw new Error('meeting_plan_invalid');
      if (audience === 'selected' && !selected.length) throw new Error('meeting_audience_invalid');
      const startsAt = mode === 'scheduled' ? scheduleInstant(date, time, zone, now) : null;
      setSending(true);
      await onSubmit({ title: title.trim(), mode, time_zone: zone, starts_at: startsAt, audience, selected_members: audience === 'selected' ? selected : [] });
    } catch (e) {
      setError(e);
    } finally {
      setSending(false);
    }
  };
  return <form className="meeting-preparation-form" onSubmit={submit} dir={i18n.dir()}>
    <fieldset disabled={locked}>
      <label htmlFor="preparation-title">{t('s4.familyMeet.prepForm.meetingTitleLabel')}</label>
      <input id="preparation-title" name="title" dir="auto" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} required placeholder={t('s4.familyMeet.prepForm.meetingTitlePlaceholder')} autoComplete="off" />
      <p className="preparation-hint">{t('s4.familyMeet.prepForm.titleHint')}</p>
      <div className="preparation-mode" role="group" aria-label={t('s4.familyMeet.prepForm.whenToMeetAria')}>
        <button type="button" aria-pressed={mode === 'now'} disabled={hasLive} onClick={() => setMode('now')}><Sparkles size={17} />{t('s4.familyMeet.prepForm.startNow')}</button>
        <button type="button" aria-pressed={mode === 'scheduled'} onClick={() => setMode('scheduled')}><CalendarDays size={17} />{t('s4.familyMeet.prepForm.scheduleMeetingTab')}</button>
      </div>
      {mode === 'scheduled' ? <div className="preparation-schedule">
        <div><label htmlFor="preparation-date">{t('s4.familyMeet.prepForm.dateLabel')}</label><input id="preparation-date" type="date" required value={date} onChange={e => setDate(e.target.value)} /></div>
        <div><label htmlFor="preparation-time">{t('s4.familyMeet.prepForm.timeLabel')}</label><input id="preparation-time" type="time" required value={time} onChange={e => setTime(e.target.value)} /></div>
        <div className="preparation-zone"><label htmlFor="preparation-zone">{t('s4.familyMeet.prepForm.timezoneLabel')}</label><select id="preparation-zone" dir="ltr" value={zone} onChange={e => setZone(e.target.value)}>{[...new Set([zone, ...meetingTimeZones()])].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></div>
        <p className="preparation-hint">{t('s4.familyMeet.prepForm.scheduleHint')}</p>
      </div> : <p className="preparation-hint">{t('s4.familyMeet.prepForm.startNowHint')}</p>}
      <div className="preparation-audience">
        <label htmlFor="preparation-audience"><Users size={15} />{t('s4.familyMeet.prepForm.whoCanJoinLabel')}</label>
        <select id="preparation-audience" value={audience} onChange={e => setAudience(e.target.value)}>
          <option value="everyone">{t('s4.familyMeet.prepForm.audienceEveryone')}</option>
          <option value="moderators">{t('s4.familyMeet.prepForm.audienceModerators')}</option>
          <option value="selected">{t('s4.familyMeet.prepForm.audienceSelected')}</option>
        </select>
        {audience === 'selected' && <>
          <label htmlFor="audience-search">{t('s4.familyMeet.prepForm.findMembersLabel')}</label>
          <input id="audience-search" type="search" value={filter} onChange={e => setFilter(e.target.value)}/>
          <p role="status">{t('s4.familyMeet.prepForm.selectedCountNote', { count: selected.length })}</p>
          <div className="preparation-members" role="group" aria-label={t('s4.familyMeet.prepForm.selectMembersAria')}>{members.filter(person => person.role !== 'leader' && person.name?.toLowerCase().includes(filter.toLowerCase())).map(person => <label key={person.id}><input type="checkbox" checked={selected.includes(person.id)} onChange={e => setSelected(previous => e.target.checked ? [...previous, person.id] : previous.filter(id => id !== person.id))}/><img src={person.avatar_url || '/default-avatar.svg'} alt=""/><span dir="auto">{person.name}</span>{person.role === 'moderator' && <small>{t('s4.familyMeet.prepForm.moderatorBadge')}</small>}</label>)}</div>
          {!members.some(p => p.role !== 'leader') && <p>{t('s4.familyMeet.prepForm.noOtherMembers')}</p>}
        </>}
        <p className="preparation-hint">{t('s4.familyMeet.prepForm.audienceHint')}</p>
      </div>
    </fieldset>
    {error && <p role="alert" className="preparation-error">{preparationError(error)}</p>}
    <div className="preparation-form-actions"><button type="button" className="preparation-button" disabled={locked} onClick={onClose}>{t('s4.familyMeet.prepForm.back')}</button><button type="submit" className="preparation-button preparation-button--primary" disabled={locked || (mode === 'now' && hasLive)}>{locked ? t('s4.familyMeet.prepForm.preparing') : mode === 'now' ? t('s4.familyMeet.prepForm.startMeetingNow') : plan ? t('s4.familyMeet.prepForm.saveChanges') : t('s4.familyMeet.prepForm.scheduleMeetingSubmit')}</button></div>
    <p className="preparation-hint preparation-sharing-note">{t('s4.familyMeet.prepForm.sharingNote')}</p>
  </form>;
}

export default function MeetingPreparationDialog({ open, onClose, plan, ...props }) {
  const { t, i18n } = useTranslation();
  return <Dialog open={open} onOpenChange={value => { if (!value && !props.busy) onClose(); }}><DialogContent className="meeting-preparation-dialog" dir={i18n.dir()} onInteractOutside={e => { if (props.busy) e.preventDefault(); }}><DialogHeader><DialogTitle>{plan ? t('s4.familyMeet.prepForm.dialogEditTitle') : t('s4.familyMeet.prepForm.dialogNewTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.prepForm.dialogDesc')}</DialogDescription></DialogHeader>{open && <MeetingPreparationForm key={plan?.id || 'new'} plan={plan} onClose={onClose} {...props}/>}</DialogContent></Dialog>;
}
