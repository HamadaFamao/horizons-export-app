import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, Users, Mic, MicOff, Video, VideoOff, LogIn, LogOut, Circle, Coffee, Crown, Folder } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useFamilyMeeting from '@/hooks/useFamilyMeeting';
import useTemporaryMeetingRecording from '@/hooks/useTemporaryMeetingRecording';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { canManageMeeting, meetingError } from '@/lib/familyMeeting';
import { emptyMedia, mediaMessage } from '@/lib/familyMeetingMedia';
import FamilyHeadquarters from './FamilyHeadquarters';
import MeetingPreparation from './MeetingPreparation.jsx';
import { MeetingSharedScreen, MeetingScreenControls, MeetingScreenStatus } from './MeetingScreenShare.jsx';
import MeetingBackgroundControl from './MeetingBackgroundControl.jsx';
import MeetingFiles from './MeetingFiles.jsx';
import MeetingNotes from './MeetingNotes.jsx';
import {FAMILY_ARCHIVE_PATH} from '@/lib/familyMeetingAssets';
import {TemporaryRecordingControl,TemporaryRecordingNotice} from './TemporaryMeetingRecording.jsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import './family-meeting.css';

export default function FamilyMeetingRoom({ family }) {
  const { user } = useAuth();
  const state = useFamilyMeeting(family?.id, user?.id);
  const recording=useTemporaryMeetingRecording(family?.id,user?.id,state);
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  if (!family) return <FamilyHeadquarters family={null} />;
  return <FamilyMeetingView family={family} userId={user?.id} state={state} recording={recording} ar={i18n.language?.startsWith('ar')} invitationMeetingId={search.get('meeting')} initialPanel={search.get('panel')} preparation={<MeetingPreparation family={family} room onStarted={state.refresh}/>} onBack={() => navigate(FAMILY_STUDIO_PATH)} />;
}

function CameraTrack({track,local,name}) {
  const video=useRef(null);
  useEffect(()=>{const element=video.current;if(!track||!element)return;track.attach(element);return()=>{track.detach(element);};},[track]);
  return <video ref={video} autoPlay playsInline muted={local} className="meeting-person__video" aria-label={`${name} camera`} />;
}

export function FamilyMeetingView({ family, userId, state, recording, ar = false, onBack, preparation, invitationMeetingId, initialPanel }) {
  const { data, loading, pending, error, run, refresh } = state;
  const media=state.media || emptyMedia;
  const [showParticipants, setShowParticipants] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [showFiles,setShowFiles]=useState(initialPanel==='files');
  const [showNotes,setShowNotes]=useState(initialPanel==='notes');
  const lastMeeting=useRef(null);
  const [finishedMeeting,setFinishedMeeting]=useState(null);
  const heading = useRef(null);
  const toolbar = useRef(null);
  const [toolbarHeight,setToolbarHeight]=useState(160);
  useEffect(()=>{if(!toolbar.current||typeof ResizeObserver==='undefined')return;const observer=new ResizeObserver(entries=>setToolbarHeight(entries[0].borderBoxSize?.[0]?.blockSize||entries[0].contentRect.height+36));observer.observe(toolbar.current);return()=>observer.disconnect();},[]);
  useEffect(() => { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); }, []);
  const t = (en, arabic) => ar ? arabic : en;
  const meeting = data?.meeting;
  useEffect(()=>{if(meeting){lastMeeting.current=meeting;setFinishedMeeting(null);}else if(data&&!loading&&lastMeeting.current){setFinishedMeeting(lastMeeting.current);lastMeeting.current=null;}},[meeting,data,loading]);
  useEffect(() => { setConfirmation(null); }, [meeting?.id]);
  const joined = ['connecting','connected','reconnecting'].includes(media.status);
  const leader = canManageMeeting(data);
  const moderator = data?.can_moderate === true || leader;
  const livePeople=new Map(media.participants.map(p=>[p.user_id,p]));
  const participants = (data?.participants || []).filter(person=>media.status!=='connected'||livePeople.has(person.user_id)||person.connection!=='connected').map(person=>({...person,...livePeople.get(person.user_id),role:person.role,connection:livePeople.has(person.user_id)?(media.status==='reconnecting'?'reconnecting':'connected'):joined && person.connection==='connected'?'disconnected':person.connection||'connecting'}));
  for(const person of media.participants)if(!participants.some(p=>p.user_id===person.user_id))participants.push({...person,connection:media.status});
  const self=livePeople.get(userId);
  const disabled = loading || !!pending || !!error;
  const leaveAndBack = async () => { if (!joined || await run('leave')) onBack(); };
  const confirm = async () => {
    if (await run(confirmation.action, confirmation.userId)) setConfirmation(null);
  };
  if (invitationMeetingId && data && !loading && meeting?.id !== invitationMeetingId) return <main className="family-meeting" dir={ar?'rtl':'ltr'}><div className="family-meeting__shell"><div className="family-meeting__empty"><Coffee size={38}/><h1>{t('This meeting has finished or changed.','اللقاء ده انتهى أو اتغيّر.')}</h1><p>{t('Visit Studio for your Family’s current invitations.','افتح الاستوديو علشان تشوف دعوات عيلتكم الحالية.')}</p><Link className="meeting-button" to={FAMILY_ARCHIVE_PATH+'&meeting='+encodeURIComponent(invitationMeetingId)}>{t('Open meeting card','افتح بطاقة اللقاء')}</Link><Link className="meeting-button" to={FAMILY_STUDIO_PATH}>{t('Back to Studio','الرجوع للاستوديو')}</Link></div></div></main>;
  return <main className={`family-meeting family-meeting--collaboration${data?.screen?.active?' family-meeting--sharing':''}`} style={{'--meeting-toolbar-height':`${toolbarHeight}px`}} dir={ar ? 'rtl' : 'ltr'}>
    <Helmet><title>{t('Meeting Room', 'غرفة اللقاء')} · Famo</title><meta name="robots" content="noindex" /></Helmet>
    <div className="family-meeting__shell">
      <header className="family-meeting__navigation">
        {joined ? <button onClick={leaveAndBack}><ArrowLeft size={16} />{t('Leave & return to Studio', 'غادر وارجع للاستوديو')}</button> : <Link to={FAMILY_STUDIO_PATH}><ArrowLeft size={16} />{t('Back to Studio', 'الرجوع للاستوديو')}</Link>}
        <span><img src="/branding/famo-mark-approved-transparent.png" alt="Famo" /> FAMILY STUDIO</span>
      </header>
      <section className="family-meeting__room" aria-labelledby="meeting-title">
        <header className="family-meeting__heading">
          <div><p className="family-meeting__eyebrow" dir="auto">{data?.family_name || family.name || t('Your Family', 'عيلتك')}</p><h1 id="meeting-title" ref={heading} tabIndex={-1} dir="auto">{meeting?.title || t('Family Meeting', 'لقاء العيلة')}</h1><p>{t('A little time to build together.', 'وقت يجمعكم وتبنوا فيه سوا.')}</p></div>
          <div className="family-meeting__status"><span><Circle size={8} fill="currentColor" />{meeting ? t('Meeting active', 'اللقاء شغّال') : t('Waiting', 'في الانتظار')}</span><span aria-live="polite"><Users size={16} />{participants.length} {t(participants.length === 1 ? 'participant' : 'participants', 'مشاركين')}</span>{meeting && leader && <button className="meeting-button meeting-button--end" disabled={disabled} onClick={() => setConfirmation({ action: 'end' })}>{t('End meeting', 'إنهاء اللقاء')}</button>}</div>
        </header>
        <p className="family-meeting__notice" role="status"><Mic size={15} />{media.status==='connecting'?mediaMessage('joining',ar):media.status==='reconnecting'?mediaMessage('reconnecting',ar):t('A shared space to talk and build. Your camera is always your choice.', 'مساحة للكلام والشغل سوا. تشغيل الكاميرا دايمًا اختيارك.')}</p>
        {media.error && <div className="family-meeting__error" role="alert"><p>{mediaMessage(media.error,ar)}</p></div>}
        {pending==='leave' && <p className="family-meeting__notice" role="status">{t('Leaving the meeting…','بنغادر اللقاء…')}</p>}
        {media.devicePending && !self?.[media.devicePending] && <p className="family-meeting__notice" role="status">{media.devicePending==='microphone'?t('Starting your microphone. If your browser asks, allow microphone access. You can keep listening while you decide.','بنشغّل الميكروفون. لو المتصفح طلب إذن، اسمح باستخدامه. تقدر تفضل تسمع لحد ما تقرر.'):t('Starting your camera. If your browser asks, allow camera access.','بنشغّل الكاميرا. لو المتصفح طلب إذن، اسمح باستخدامها.')}</p>}
        {joined && !media.canPlayAudio && <div className="family-meeting__error" role="status"><p>{t('Tap to hear your Family. Your browser paused audio playback.', 'اضغط علشان تسمع عيلتك. المتصفح وقّف تشغيل الصوت.')}</p><button className="meeting-button" onClick={state.startAudio}>{t('Enable sound', 'تشغيل الصوت')}</button></div>}
        {joined && media.mutedByLeader && <p className="family-meeting__notice" role="status">{t('The meeting host muted your microphone for this meeting. You can still listen and use your camera.', 'المسؤول عن اللقاء كتم ميكروفونك. تقدر تسمع وتشغّل الكاميرا.')}</p>}
        {error && <div className="family-meeting__error" role="alert"><p>{meetingError(error, ar)}</p><button className="meeting-button" onClick={refresh} disabled={!!pending}>{t('Retry', 'حاول تاني')}</button></div>}
        <MeetingScreenStatus state={state} leader={moderator} ar={ar}/>
        <TemporaryRecordingNotice recording={recording} ar={ar}/>{finishedMeeting&&<Link className="meeting-button" to={FAMILY_ARCHIVE_PATH+'&meeting='+encodeURIComponent(finishedMeeting.id)}>{t('Open finished meeting card','افتح بطاقة اللقاء المنتهي')}</Link>}
        <div className={`family-meeting__body${showParticipants ? ' family-meeting__body--with-list' : ''}`}>
          <div className="family-meeting__stage" aria-busy={loading || !!pending}>
            {loading ? <p role="status">{t('Opening your meeting room…', 'بنفتح غرفة اللقاء…')}</p> : !data ? <div className="family-meeting__empty"><Coffee size={38} /><h2>{t('Let’s reconnect.', 'خلّينا نتصل من جديد.')}</h2><p>{t('Your meeting will appear when the connection is restored.', 'اللقاء هيظهر لما الاتصال يرجع.')}</p></div> : !meeting ? <div className="family-meeting__empty">
              <span className="family-meeting__table"><Coffee size={38} strokeWidth={1.3} /></span><p className="family-meeting__eyebrow">{t('ROOM FOR YOUR NEXT IDEA', 'مساحة لفكرتكم الجاية')}</p><h2>{t('No meeting is currently active.', 'مفيش لقاء شغّال دلوقتي.')}</h2><p>{leader ? t('Bring your Family together when you’re ready.', 'اجمع عيلتك هنا لما تكون جاهز.') : t('Waiting for the Family Leader.', 'في انتظار قائد العيلة.')}</p>
              {data?.role==='moderator'&&leader?<button className="meeting-button meeting-button--primary" disabled={disabled} onClick={()=>run('start')}><LogIn size={17}/>{t('Start Meeting','ابدأ اللقاء')}</button>:preparation || (leader && <Link className="meeting-button meeting-button--primary" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}><LogIn size={17}/>{t('Start Meeting','ابدأ اللقاء')}</Link>)}
            </div> : <>
              <div className="family-meeting__presence" role="status">{data.self?.removed ? t('The meeting host removed you from this meeting.', 'المسؤول عن اللقاء أخرجك.') : joined ? t('You’re in the meeting. Make yourself at home.', 'إنت موجود في اللقاء. خُد راحتك.') : t('Your Family is here. Join when you’re ready.', 'عيلتك هنا. انضم لما تكون جاهز.')}</div>
              <MeetingSharedScreen state={state} userId={userId} leader={moderator} ar={ar}/>
              {participants.length ? <div className="family-meeting__cards" aria-label={t('Meeting participants', 'المشاركون في اللقاء')}>{participants.map(person => <article className="meeting-person" key={person.user_id}>
                {person.camera && person.videoTrack ? <CameraTrack track={person.videoTrack} local={person.user_id===userId} name={person.name} /> : <div className="meeting-person__avatar"><img src={person.avatar_url || '/default-avatar.svg'} alt="" onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = '/default-avatar.svg'; }} /></div>}
                <span className={`meeting-person__connection${person.speaking?' meeting-person__connection--speaking':''}`}><Circle size={7} fill="currentColor" />{person.speaking?t('Speaking','بيتكلم'):person.connection==='connected'?t('Connected','متصل'):person.connection==='reconnecting'?t('Reconnecting…','جاري إعادة الاتصال…'):person.connection==='disconnected'?t('Disconnected','غير متصل'):t('Connecting…','جاري الاتصال…')}</span>
                <h2 dir="auto">{person.name || t('Family member', 'عضو في العيلة')}{person.user_id === userId && <small>{t(' (you)', ' (إنت)')}</small>}</h2>
                {person.role === 'leader' ? <span className="meeting-person__role"><Crown size={13} />{t('Family Leader', 'قائد العيلة')}</span> : person.role === 'moderator' ? <span className="meeting-person__role">{t('Family Moderator', 'مشرف العيلة')}</span> : <span className="meeting-person__role">{t('Family Member', 'عضو العيلة')}</span>}
                <p className="meeting-person__microphone">{person.microphone?<Mic size={14}/>:<MicOff size={14} />}{person.muted_by_leader ? t('Muted by host', 'المسؤول كتم الميكروفون') : person.microphone?t('Microphone On','الميكروفون شغّال'):t('Microphone Muted','الميكروفون مكتوم')}</p>
                <p className="meeting-person__microphone">{person.camera?<Video size={14}/>:<VideoOff size={14}/>} {person.camera?t('Camera On','الكاميرا شغّالة'):t('Camera Off','الكاميرا مقفولة')}</p>
                {moderator && person.user_id !== userId && (data?.role==='leader'||person.role!=='leader') && <div className="meeting-person__actions"><button disabled={disabled || person.muted_by_leader} onClick={() => run('mute', person.user_id)} aria-label={`${t('Mute', 'كتم')} ${person.name}`}>{t('Mute', 'كتم')}</button><button disabled={disabled} onClick={() => setConfirmation({ action: 'remove', userId: person.user_id, name: person.name })} aria-label={`${t('Remove', 'إخراج')} ${person.name}`}>{t('Remove', 'إخراج')}</button></div>}
              </article>)}</div> : <div className="family-meeting__empty"><Users size={36} /><h2>{t('A place is waiting for you.', 'مكانك مستنيك.')}</h2><p>{t('Be the first to join this meeting.', 'كن أول واحد ينضم للقاء.')}</p></div>}
            </>}
          </div>
          {showParticipants && <aside className="family-meeting__participants" id="meeting-participant-list" aria-label={t('Participants list', 'قائمة المشاركين')}><h2>{t('Participants', 'المشاركون')} <span>{participants.length}</span></h2>{participants.length ? <ul>{participants.map(person => <li key={person.user_id}><img src={person.avatar_url || '/default-avatar.svg'} alt="" /><span dir="auto">{person.name || t('Family member', 'عضو العيلة')}</span>{person.microphone?<Mic size={14}/>:<MicOff size={14}/>}</li>)}</ul> : <p>{t('Everyone has a place here.', 'هنا فيه مكان لكل واحد.')}</p>}</aside>}
        </div>
      </section>
      <footer ref={toolbar} className="family-meeting__toolbar" aria-label={t('Meeting controls', 'أدوات اللقاء')}>
        <button className={`meeting-button ${joined ? 'meeting-button--end' : 'meeting-button--primary'}`} disabled={!joined && (disabled || !meeting || data?.self?.removed)} onClick={() => run(joined ? 'leave' : 'join')}>{joined ? <LogOut size={18} /> : <LogIn size={18} />}{joined ? t('Leave meeting', 'مغادرة اللقاء') : t('Join meeting', 'انضم للقاء')}</button>
        <div className="family-meeting__media-controls"><button disabled={media.status!=='connected'||!!media.devicePending||media.mutedByLeader} aria-pressed={self?.microphone===true} onClick={()=>state.device('microphone',!self?.microphone)}>{self?.microphone?<Mic size={20}/>:<MicOff size={20}/>}<span>{t('Microphone', 'الميكروفون')}</span><small>{self?.microphone?t('On','شغّال'):t('Muted','مكتوم')}</small></button><button disabled={media.status!=='connected'||!!media.devicePending} aria-pressed={self?.camera===true} onClick={()=>state.device('camera',!self?.camera)}>{self?.camera?<Video size={20}/>:<VideoOff size={20}/>}<span>{t('Camera', 'الكاميرا')}</span><small>{self?.camera?t('On','شغّالة'):t('Off','مقفولة')}</small></button></div>
        <button className="meeting-button meeting-button--participants" aria-expanded={showParticipants} aria-controls="meeting-participant-list" onClick={() => setShowParticipants(value => !value)}><Users size={19} /><span>{t('Participants', 'المشاركون')}</span><b>{participants.length}</b></button>
        <MeetingScreenControls state={state} userId={userId} leader={moderator} participants={participants} ar={ar}/>
        <MeetingBackgroundControl state={state} ar={ar}/>
        <button className="meeting-button" disabled={!meeting||data?.self?.removed} onClick={()=>setShowFiles(true)}><Folder size={17}/>{t('Files','الملفات')}</button>
        <button className="meeting-button" disabled={!meeting||data?.self?.removed} onClick={()=>setShowNotes(true)}>{t('Notes','الملاحظات')}</button>
        <TemporaryRecordingControl recording={recording} host={leader} connected={media.status==='connected'} ar={ar}/>
      </footer>
    </div>
    <Dialog open={showNotes&&!!meeting} onOpenChange={setShowNotes}><DialogContent className="meeting-content-dialog" dir={ar?'rtl':'ltr'}><DialogHeader><DialogTitle>{t('Shared Notes','الملاحظات المشتركة')}</DialogTitle><DialogDescription>{t('Your notes stay with this meeting. Leaders and Moderators can edit.','ملاحظاتكم بتفضل مع اللقاء. القائد والمشرفون يقدروا يعدّلوا.')}</DialogDescription></DialogHeader>{meeting&&<MeetingNotes familyId={family.id} meetingId={meeting.id} ar={ar}/>}</DialogContent></Dialog>
    <Dialog open={showFiles&&!!meeting} onOpenChange={setShowFiles}><DialogContent className="meeting-content-dialog" dir={ar?'rtl':'ltr'}><DialogHeader><DialogTitle>{t('Meeting files','ملفات اللقاء')}</DialogTitle><DialogDescription>{t('Shared with your Family and kept in this meeting’s archive.','بتتشارك مع عيلتك وبتتحفظ في أرشيف اللقاء.')}</DialogDescription></DialogHeader>{meeting&&<MeetingFiles familyId={family.id} meetingId={meeting.id} canUpload={media.status==='connected'} ar={ar}/>}</DialogContent></Dialog>
    <Dialog open={!!confirmation} onOpenChange={open => { if (!open && !pending) setConfirmation(null); }}><DialogContent><DialogHeader><DialogTitle>{confirmation?.action === 'end' ? t('End meeting for everyone?', 'إنهاء اللقاء للجميع؟') : t('Remove this participant?', 'إخراج المشارك ده؟')}</DialogTitle><DialogDescription>{confirmation?.action === 'end' ? t('Everyone will return to the waiting room.', 'الكل هيرجع لحالة الانتظار.') : t(`${confirmation?.name || 'This member'} will be unable to rejoin this meeting.`, 'العضو مش هيقدر يرجع لنفس اللقاء.')}</DialogDescription></DialogHeader><DialogFooter><button className="meeting-button" disabled={!!pending} onClick={() => setConfirmation(null)}>{t('Cancel', 'إلغاء')}</button><button className="meeting-button meeting-button--end" disabled={disabled} onClick={confirm}>{confirmation?.action === 'end' ? t('End meeting', 'إنهاء اللقاء') : t('Remove participant', 'إخراج المشارك')}</button></DialogFooter></DialogContent></Dialog>
  </main>;
}
