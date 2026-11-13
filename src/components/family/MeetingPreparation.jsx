import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Plus } from 'lucide-react';
import useMeetingPreparation from '@/hooks/useMeetingPreparation';
import { supabase } from '@/lib/supabaseClient';
import { callMeeting } from '@/lib/familyMeetingApi';
import { FAMILY_MEETING_PATH } from '@/lib/familyMeeting';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { preparationError } from '@/lib/familyMeetingPreparation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import MeetingInvitation from './MeetingInvitation.jsx';
import MeetingPreparationDialog from './MeetingPreparationForm.jsx';

export default function MeetingPreparation({ family, compact = false, room = false, onStarted }) {
  const state = useMeetingPreparation(family?.id);
  const navigate = useNavigate();
  const start = async plan => {
    const result = await callMeeting(supabase, { familyId: family.id, action: 'start', planId: plan.id });
    state.refresh();
    window.dispatchEvent(new Event('family-activity-changed'));
    if (onStarted) onStarted();
    else navigate(`${FAMILY_MEETING_PATH}&meeting=${encodeURIComponent(result.state.meeting.id)}`);
  };
  return <MeetingPreparationView key={`${family?.id}:${state.userId || 'loading'}`} state={state} family={family} compact={compact} room={room} onStart={start} />;
}

export function MeetingPreparationView({ state, family, compact = false, room = false, onStart }) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const [form, setForm] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [noticeKey, setNoticeKey] = useState('');
  const draftId = useRef(null);
  const savedDraft = useRef(null);
  const leader = state.data?.role === 'leader';
  const plans = state.data?.plans || [];
  const hasLive = plans.some(p => p.status === 'live');
  const busy = pending || !!state.pending;
  const actionable = !busy && !state.error;
  const shown = compact ? plans.filter(p => p.status !== 'finished').slice(0, 2) : expanded ? plans : plans.slice(0, 3);
  const openForm = plan => { draftId.current = plan?.id || crypto.randomUUID(); savedDraft.current = null; setFailure(null); setForm({ plan }); };
  const closeForm = () => { if (!busy) setForm(null); };
  const save = async values => {
    setPending(true);
    setFailure(null);
    try {
      const previous = savedDraft.current || form.plan;
      const data = await state.save({ p_action: previous ? 'update' : 'create', p_plan_id: draftId.current, p_audience: values.audience, p_selected_members: values.selected_members, p_title: values.title, p_starts_at: values.starts_at, p_time_zone: values.time_zone, p_mode: values.mode, p_revision: previous?.updated_at || null });
      if (!data) throw new Error('authentication_required');
      const plan = data.plans.find(p => p.id === draftId.current);
      savedDraft.current = plan;
      if (values.mode === 'now') await onStart(plan);
      setNoticeKey(values.mode === 'now' ? 'noticeReady' : 'noticeSaved');
      setForm(null);
    } finally {
      setPending(false);
    }
  };
  const confirmAction = async () => {
    if (busy) return;
    setPending(true);
    setFailure(null);
    try {
      if (confirm.action === 'start') await onStart(confirm.plan);
      else await state.save({ p_action: 'cancel', p_plan_id: confirm.plan.id, p_revision: confirm.plan.updated_at });
      setNoticeKey(confirm.action === 'cancel' ? 'noticeCancelled' : 'noticeReady');
      setConfirm(null);
    } catch (error) {
      setFailure(error);
    } finally {
      setPending(false);
    }
  };
  if (!family?.id || (compact && !state.loading && !state.error && !shown.length)) return null;
  return <section id={compact ? undefined : 'studio-meetings'} className={`meeting-preparation${compact ? ' meeting-preparation--compact' : ''}${room ? ' meeting-preparation--room' : ''}`} aria-label={t('s4.familyMeet.prep.sectionAria')} dir={dir}>
    <div className="meeting-preparation__heading"><div><p><CalendarDays size={15}/>{t('s4.familyMeet.prep.eyebrow')}</p><h2>{t('s4.familyMeet.prep.heading')}</h2></div>{leader && !compact && <button className="preparation-button preparation-button--primary" disabled={!actionable} onClick={() => openForm(null)}><Plus size={16}/>{room ? t('s4.familyMeet.prep.startMeetingBtn') : t('s4.familyMeet.prep.prepareMeetingBtn')}</button>}</div>
    {state.loading && <p className="preparation-hint" role="status">{t('s4.familyMeet.prep.loadingInvitations')}</p>}
    {(state.error || failure) && !confirm && !form && <div role="alert" className="preparation-error">{preparationError(failure || state.error)} <button className="preparation-button" disabled={busy} onClick={() => { setFailure(null); state.refresh(); }}>{t('s4.familyMeet.prep.refresh')}</button></div>}
    {noticeKey && <p role="status" className="preparation-hint">{t(`s4.familyMeet.prep.${noticeKey}`)}</p>}
    {!state.loading && !state.error && !plans.length && <p className="preparation-hint">{leader ? t('s4.familyMeet.prep.emptyLeaderHint') : t('s4.familyMeet.prep.emptyMemberHint')}</p>}
    <div className="meeting-preparation__cards">{shown.map(plan => <MeetingInvitation key={plan.id} plan={plan} familyName={family.name} now={state.now} leader={leader} compact={compact} hasLive={hasLive} busy={!actionable} onStart={p => { setFailure(null); setConfirm({ action: 'start', plan: p }); }} onEdit={openForm} onCancel={p => { setFailure(null); setConfirm({ action: 'cancel', plan: p }); }} />)}</div>
    {compact ? <Link className="preparation-studio-link" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}>{t('s4.familyMeet.prep.allMeetingsInStudio')} {dir === 'rtl' ? '←' : '→'}</Link> : plans.length > 3 && <button className="preparation-button preparation-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? t('s4.familyMeet.prep.showLess') : t('s4.familyMeet.prep.showAllMeetings', { count: plans.length })}</button>}
    {leader && !compact && <>
      <MeetingPreparationDialog open={!!form} onClose={closeForm} plan={form?.plan} members={state.data?.members || []} busy={busy} hasLive={hasLive} now={state.now} onSubmit={save}/>
      <Dialog open={!!confirm} onOpenChange={open => { if (!open && !busy) setConfirm(null); }}><DialogContent className="meeting-preparation-dialog" dir={dir}><DialogHeader><DialogTitle>{confirm?.action === 'start' ? t('s4.familyMeet.prep.confirmStartTitle') : t('s4.familyMeet.prep.confirmCancelTitle')}</DialogTitle><DialogDescription><span dir="auto">{confirm?.plan.title}</span><br/>{confirm?.action === 'start' ? t('s4.familyMeet.prep.confirmStartDesc') : t('s4.familyMeet.prep.confirmCancelDesc')}</DialogDescription></DialogHeader>{failure && <p className="preparation-error" role="alert">{preparationError(failure)}</p>}<DialogFooter><button className="preparation-button" disabled={busy} onClick={() => setConfirm(null)}>{t('s4.familyMeet.prep.back')}</button><button className="preparation-button preparation-button--primary" disabled={busy} onClick={confirmAction}>{busy ? t('s4.familyMeet.prep.updating') : confirm?.action === 'start' ? t('s4.familyMeet.prep.startMeeting') : t('s4.familyMeet.prep.cancelMeeting')}</button></DialogFooter></DialogContent></Dialog>
    </>}
  </section>;
}
