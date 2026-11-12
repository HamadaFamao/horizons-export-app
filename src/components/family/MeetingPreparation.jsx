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
  const { i18n } = useTranslation();
  const ar = i18n.language?.startsWith('ar');
  const start = async plan => {
    const result = await callMeeting(supabase,{familyId:family.id,action:'start',planId:plan.id});
    state.refresh();
    window.dispatchEvent(new Event('family-activity-changed'));
    if (onStarted) onStarted();
    else navigate(`${FAMILY_MEETING_PATH}&meeting=${encodeURIComponent(result.state.meeting.id)}`);
  };
  return <MeetingPreparationView key={`${family?.id}:${state.userId || 'loading'}`} state={state} family={family} compact={compact} room={room} ar={ar} onStart={start} />;
}

export function MeetingPreparationView({state,family,compact=false,room=false,ar=false,onStart}) {
  const t=(en,arabic)=>ar?arabic:en;
  const [form,setForm]=useState(null);
  const [confirm,setConfirm]=useState(null);
  const [pending,setPending]=useState(false);
  const [failure,setFailure]=useState(null);
  const [expanded,setExpanded]=useState(false);
  const [notice,setNotice]=useState('');
  const draftId=useRef(null);
  const savedDraft=useRef(null);
  const leader=state.data?.role==='leader';
  const plans=state.data?.plans || [];
  const hasLive=plans.some(p=>p.status==='live');
  const busy=pending || !!state.pending;
  const actionable=!busy && !state.error;
  const shown=compact?plans.filter(p=>p.status!=='finished').slice(0,2):expanded?plans:plans.slice(0,3);
  const openForm=plan=>{draftId.current=plan?.id || crypto.randomUUID();savedDraft.current=null;setFailure(null);setForm({plan});};
  const closeForm=()=>{if(!busy)setForm(null);};
  const save=async values=>{
    setPending(true);setFailure(null);
    try {
      const previous=savedDraft.current || form.plan;
      const data=await state.save({p_action:previous?'update':'create',p_plan_id:draftId.current,p_audience:values.audience,p_selected_members:values.selected_members,p_title:values.title,p_starts_at:values.starts_at,p_time_zone:values.time_zone,p_mode:values.mode,p_revision:previous?.updated_at || null});
      if(!data)throw new Error('authentication_required');
      const plan=data.plans.find(p=>p.id===draftId.current);
      savedDraft.current=plan;
      if(values.mode==='now')await onStart(plan);
      setNotice(values.mode==='now'?t('Your meeting is ready.','اللقاء جاهز.'):t('Invitation saved in Studio and Family Chat.','الدعوة اتحفظت في الاستوديو وشات العيلة.'));
      setForm(null);
    } finally {setPending(false);}
  };
  const confirmAction=async()=>{
    if(busy)return;setPending(true);setFailure(null);
    try {
      if(confirm.action==='start')await onStart(confirm.plan);
      else await state.save({p_action:'cancel',p_plan_id:confirm.plan.id,p_revision:confirm.plan.updated_at});
      setNotice(confirm.action==='cancel'?t('Meeting cancelled. Its invitation has been removed.','اللقاء اتلغى والدعوة اتشالت.'):t('Your meeting is ready.','اللقاء جاهز.'));
      setConfirm(null);
    } catch(error){setFailure(error);}finally{setPending(false);}
  };
  if(!family?.id || (compact && !state.loading && !state.error && !shown.length))return null;
  return <section id={compact?undefined:'studio-meetings'} className={`meeting-preparation${compact?' meeting-preparation--compact':''}${room?' meeting-preparation--room':''}`} aria-label={t('Family meetings','لقاءات العيلة')} dir={ar?'rtl':'ltr'}>
    <div className="meeting-preparation__heading"><div><p><CalendarDays size={15}/>{t('TIME TOGETHER','وقت يجمعكم')}</p><h2>{t('Something to look forward to.','حاجة حلوة تستنوها سوا.')}</h2></div>{leader && !compact && <button className="preparation-button preparation-button--primary" disabled={!actionable} onClick={()=>openForm(null)}><Plus size={16}/>{room?t('Start Meeting','ابدأ اللقاء'):t('Prepare a meeting','جهّز لقاء')}</button>}</div>
    {state.loading && <p className="preparation-hint" role="status">{t('Opening your invitations…','بنفتح الدعوات…')}</p>}
    {(state.error || failure) && !confirm && !form && <div role="alert" className="preparation-error">{preparationError(failure || state.error,ar)} <button className="preparation-button" disabled={busy} onClick={()=>{setFailure(null);state.refresh();}}>{t('Refresh','تحديث')}</button></div>}
    {notice && <p role="status" className="preparation-hint">{notice}</p>}
    {!state.loading && !state.error && !plans.length && <p className="preparation-hint">{leader?t('An idea, a title, a moment to build together.','فكرة وعنوان ووقت تبنوا فيه سوا.'):t('Your Family Leader’s invitations will appear here.','دعوات قائد العيلة هتظهر هنا.')}</p>}
    <div className="meeting-preparation__cards">{shown.map(plan=><MeetingInvitation key={plan.id} plan={plan} familyName={family.name} ar={ar} now={state.now} leader={leader} compact={compact} hasLive={hasLive} busy={!actionable} onStart={p=>{setFailure(null);setConfirm({action:'start',plan:p});}} onEdit={openForm} onCancel={p=>{setFailure(null);setConfirm({action:'cancel',plan:p});}} />)}</div>
    {compact ? <Link className="preparation-studio-link" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}>{t('All meetings in Studio','كل اللقاءات في الاستوديو')} →</Link> : plans.length>3 && <button className="preparation-button preparation-more" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?t('Show less','عرض أقل'):t(`Show all ${plans.length} meetings`,`اعرض كل اللقاءات (${plans.length})`)}</button>}
    {leader && !compact && <>
      <MeetingPreparationDialog open={!!form} onClose={closeForm} plan={form?.plan} members={state.data?.members || []} ar={ar} busy={busy} hasLive={hasLive} now={state.now} onSubmit={save}/>
      <Dialog open={!!confirm} onOpenChange={open=>{if(!open&&!busy)setConfirm(null);}}><DialogContent className="meeting-preparation-dialog" dir={ar?'rtl':'ltr'}><DialogHeader><DialogTitle>{confirm?.action==='start'?t('Bring your Family together?','جاهزين تتجمعوا؟'):t('Cancel this meeting?','إلغاء اللقاء ده؟')}</DialogTitle><DialogDescription><span dir="auto">{confirm?.plan.title}</span><br/>{confirm?.action==='start'?t('The meeting will be live now, even if its scheduled time is later.','اللقاء هيبدأ دلوقتي، حتى لو موعده لسه جاي.'):t('The invitation will disappear from Studio and Family Chat.','الدعوة هتتشال من الاستوديو وشات العيلة.')}</DialogDescription></DialogHeader>{failure && <p className="preparation-error" role="alert">{preparationError(failure,ar)}</p>}<DialogFooter><button className="preparation-button" disabled={busy} onClick={()=>setConfirm(null)}>{t('Back','رجوع')}</button><button className="preparation-button preparation-button--primary" disabled={busy} onClick={confirmAction}>{busy?t('Updating…','بنحدّث…'):confirm?.action==='start'?t('Start meeting','ابدأ اللقاء'):t('Cancel meeting','إلغاء اللقاء')}</button></DialogFooter></DialogContent></Dialog>
    </>}
  </section>;
}
