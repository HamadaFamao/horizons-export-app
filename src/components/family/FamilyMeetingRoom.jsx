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
  const recording = useTemporaryMeetingRecording(family?.id, user?.id, state);
  const navigate = useNavigate();
  const [search] = useSearchParams();
  if (!family) return <FamilyHeadquarters family={null} />;
  return <FamilyMeetingView family={family} userId={user?.id} state={state} recording={recording} invitationMeetingId={search.get('meeting')} initialPanel={search.get('panel')} preparation={<MeetingPreparation family={family} room onStarted={state.refresh}/>} onBack={() => navigate(FAMILY_STUDIO_PATH)} />;
}

function CameraTrack({ track, local, name }) {
  const { t } = useTranslation();
  const video = useRef(null);
  useEffect(() => { const element = video.current; if (!track || !element) return; track.attach(element); return () => { track.detach(element); }; }, [track]);
  return <video ref={video} autoPlay playsInline muted={local} className="meeting-person__video" aria-label={t('s4.familyMeet.room.personCamera', { name: name || t('s4.familyMeet.room.familyMember') })} />;
}

export function FamilyMeetingView({ family, userId, state, recording, onBack, preparation, invitationMeetingId, initialPanel }) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const { data, loading, pending, error, run, refresh } = state;
  const media = state.media || emptyMedia;
  const [showParticipants, setShowParticipants] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [showFiles, setShowFiles] = useState(initialPanel === 'files');
  const [showNotes, setShowNotes] = useState(initialPanel === 'notes');
  const lastMeeting = useRef(null);
  const [finishedMeeting, setFinishedMeeting] = useState(null);
  const heading = useRef(null);
  const toolbar = useRef(null);
  const [toolbarHeight, setToolbarHeight] = useState(160);
  useEffect(() => { if (!toolbar.current || typeof ResizeObserver === 'undefined') return; const observer = new ResizeObserver(entries => setToolbarHeight(entries[0].borderBoxSize?.[0]?.blockSize || entries[0].contentRect.height + 36)); observer.observe(toolbar.current); return () => observer.disconnect(); }, []);
  useEffect(() => { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); }, []);
  const meeting = data?.meeting;
  useEffect(() => { if (meeting) { lastMeeting.current = meeting; setFinishedMeeting(null); } else if (data && !loading && lastMeeting.current) { setFinishedMeeting(lastMeeting.current); lastMeeting.current = null; } }, [meeting, data, loading]);
  useEffect(() => { setConfirmation(null); }, [meeting?.id]);
  const joined = ['connecting', 'connected', 'reconnecting'].includes(media.status);
  const leader = canManageMeeting(data);
  const moderator = data?.can_moderate === true || leader;
  const livePeople = new Map(media.participants.map(p => [p.user_id, p]));
  const participants = (data?.participants || []).filter(person => media.status !== 'connected' || livePeople.has(person.user_id) || person.connection !== 'connected').map(person => ({ ...person, ...livePeople.get(person.user_id), role: person.role, connection: livePeople.has(person.user_id) ? (media.status === 'reconnecting' ? 'reconnecting' : 'connected') : joined && person.connection === 'connected' ? 'disconnected' : person.connection || 'connecting' }));
  for (const person of media.participants) if (!participants.some(p => p.user_id === person.user_id)) participants.push({ ...person, connection: media.status });
  const self = livePeople.get(userId);
  const disabled = loading || !!pending || !!error;
  const leaveAndBack = async () => { if (!joined || await run('leave')) onBack(); };
  const confirm = async () => {
    if (await run(confirmation.action, confirmation.userId)) setConfirmation(null);
  };
  if (invitationMeetingId && data && !loading && meeting?.id !== invitationMeetingId) return <main className="family-meeting" dir={dir}><div className="family-meeting__shell"><div className="family-meeting__empty"><Coffee size={38}/><h1>{t('s4.familyMeet.room.finishedOrChangedTitle')}</h1><p>{t('s4.familyMeet.room.finishedOrChangedSubtitle')}</p><Link className="meeting-button" to={FAMILY_ARCHIVE_PATH + '&meeting=' + encodeURIComponent(invitationMeetingId)}>{t('s4.familyMeet.room.openMeetingCard')}</Link><Link className="meeting-button" to={FAMILY_STUDIO_PATH}>{t('s4.familyMeet.room.backToStudio')}</Link></div></div></main>;
  return <main className={`family-meeting family-meeting--collaboration${data?.screen?.active ? ' family-meeting--sharing' : ''}`} style={{ '--meeting-toolbar-height': `${toolbarHeight}px` }} dir={dir}>
    <Helmet><title>{t('s4.familyMeet.room.pageTitle')}</title><meta name="robots" content="noindex" /></Helmet>
    <div className="family-meeting__shell">
      <header className="family-meeting__navigation">
        {joined ? <button onClick={leaveAndBack}><ArrowLeft size={16} />{t('s4.familyMeet.room.leaveAndReturn')}</button> : <Link to={FAMILY_STUDIO_PATH}><ArrowLeft size={16} />{t('s4.familyMeet.room.backToStudio')}</Link>}
        <span><img src="/branding/famo-mark-approved-transparent.png" alt="Famo" /> {t('s4.familyMeet.room.brandStudio')}</span>
      </header>
      <section className="family-meeting__room" aria-labelledby="meeting-title">
        <header className="family-meeting__heading">
          <div><p className="family-meeting__eyebrow" dir="auto">{data?.family_name || family.name || t('s4.familyMeet.room.yourFamily')}</p><h1 id="meeting-title" ref={heading} tabIndex={-1} dir="auto">{meeting?.title || t('s4.familyMeet.room.familyMeeting')}</h1><p>{t('s4.familyMeet.room.roomTagline')}</p></div>
          <div className="family-meeting__status"><span><Circle size={8} fill="currentColor" />{meeting ? t('s4.familyMeet.room.meetingActive') : t('s4.familyMeet.room.waiting')}</span><span aria-live="polite"><Users size={16} />{t(participants.length === 1 ? 's4.familyMeet.room.participantOne' : 's4.familyMeet.room.participantOther', { count: participants.length })}</span>{meeting && leader && <button className="meeting-button meeting-button--end" disabled={disabled} onClick={() => setConfirmation({ action: 'end' })}>{t('s4.familyMeet.room.endMeeting')}</button>}</div>
        </header>
        <p className="family-meeting__notice" role="status"><Mic size={15} />{media.status === 'connecting' ? mediaMessage('joining') : media.status === 'reconnecting' ? mediaMessage('reconnecting') : t('s4.familyMeet.room.cameraChoiceNotice')}</p>
        {media.error && <div className="family-meeting__error" role="alert"><p>{mediaMessage(media.error)}</p></div>}
        {pending === 'leave' && <p className="family-meeting__notice" role="status">{t('s4.familyMeet.room.leavingMeeting')}</p>}
        {media.devicePending && !self?.[media.devicePending] && <p className="family-meeting__notice" role="status">{media.devicePending === 'microphone' ? t('s4.familyMeet.room.startingMicrophone') : t('s4.familyMeet.room.startingCamera')}</p>}
        {joined && !media.canPlayAudio && <div className="family-meeting__error" role="status"><p>{t('s4.familyMeet.room.tapToHear')}</p><button className="meeting-button" onClick={state.startAudio}>{t('s4.familyMeet.room.enableSound')}</button></div>}
        {joined && media.mutedByLeader && <p className="family-meeting__notice" role="status">{t('s4.familyMeet.room.mutedByHostNotice')}</p>}
        {error && <div className="family-meeting__error" role="alert"><p>{meetingError(error)}</p><button className="meeting-button" onClick={refresh} disabled={!!pending}>{t('s4.familyMeet.room.retry')}</button></div>}
        <MeetingScreenStatus state={state} leader={moderator}/>
        <TemporaryRecordingNotice recording={recording}/>{finishedMeeting && <Link className="meeting-button" to={FAMILY_ARCHIVE_PATH + '&meeting=' + encodeURIComponent(finishedMeeting.id)}>{t('s4.familyMeet.room.openFinishedCard')}</Link>}
        <div className={`family-meeting__body${showParticipants ? ' family-meeting__body--with-list' : ''}`}>
          <div className="family-meeting__stage" aria-busy={loading || !!pending}>
            {loading ? <p role="status">{t('s4.familyMeet.room.openingRoom')}</p> : !data ? <div className="family-meeting__empty"><Coffee size={38} /><h2>{t('s4.familyMeet.room.letsReconnect')}</h2><p>{t('s4.familyMeet.room.reconnectHint')}</p></div> : !meeting ? <div className="family-meeting__empty">
              <span className="family-meeting__table"><Coffee size={38} strokeWidth={1.3} /></span><p className="family-meeting__eyebrow">{t('s4.familyMeet.room.nextIdeaEyebrow')}</p><h2>{t('s4.familyMeet.room.noActiveMeeting')}</h2><p>{leader ? t('s4.familyMeet.room.bringFamilyTogether') : t('s4.familyMeet.room.waitingForLeader')}</p>
              {data?.role === 'moderator' && leader ? <button className="meeting-button meeting-button--primary" disabled={disabled} onClick={() => run('start')}><LogIn size={17}/>{t('s4.familyMeet.room.startMeeting')}</button> : preparation || (leader && <Link className="meeting-button meeting-button--primary" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}><LogIn size={17}/>{t('s4.familyMeet.room.startMeeting')}</Link>)}
            </div> : <>
              <div className="family-meeting__presence" role="status">{data.self?.removed ? t('s4.familyMeet.room.removedByHost') : joined ? t('s4.familyMeet.room.youAreInMeeting') : t('s4.familyMeet.room.familyIsHere')}</div>
              <MeetingSharedScreen state={state} userId={userId} leader={moderator}/>
              {participants.length ? <div className="family-meeting__cards" aria-label={t('s4.familyMeet.room.meetingParticipantsAria')}>{participants.map(person => {
                const displayName = person.name || t('s4.familyMeet.room.familyMember');
                return <article className="meeting-person" key={person.user_id}>
                  {person.camera && person.videoTrack ? <CameraTrack track={person.videoTrack} local={person.user_id === userId} name={displayName} /> : <div className="meeting-person__avatar"><img src={person.avatar_url || '/default-avatar.svg'} alt="" onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = '/default-avatar.svg'; }} /></div>}
                  <span className={`meeting-person__connection${person.speaking ? ' meeting-person__connection--speaking' : ''}`}><Circle size={7} fill="currentColor" />{person.speaking ? t('s4.familyMeet.room.speaking') : person.connection === 'connected' ? t('s4.familyMeet.room.connected') : person.connection === 'reconnecting' ? t('s4.familyMeet.room.reconnecting') : person.connection === 'disconnected' ? t('s4.familyMeet.room.disconnected') : t('s4.familyMeet.room.connecting')}</span>
                  <h2 dir="auto">{displayName}{person.user_id === userId && <small> ({t('s4.familyMeet.room.you')})</small>}</h2>
                  {person.role === 'leader' ? <span className="meeting-person__role"><Crown size={13} />{t('s4.familyMeet.room.roleLeader')}</span> : person.role === 'moderator' ? <span className="meeting-person__role">{t('s4.familyMeet.room.roleModerator')}</span> : <span className="meeting-person__role">{t('s4.familyMeet.room.roleMember')}</span>}
                  <p className="meeting-person__microphone">{person.microphone ? <Mic size={14}/> : <MicOff size={14} />}{person.muted_by_leader ? t('s4.familyMeet.room.mutedByHost') : person.microphone ? t('s4.familyMeet.room.micOn') : t('s4.familyMeet.room.micMuted')}</p>
                  <p className="meeting-person__microphone">{person.camera ? <Video size={14}/> : <VideoOff size={14}/>} {person.camera ? t('s4.familyMeet.room.cameraOn') : t('s4.familyMeet.room.cameraOff')}</p>
                  {moderator && person.user_id !== userId && (data?.role === 'leader' || person.role !== 'leader') && <div className="meeting-person__actions"><button disabled={disabled || person.muted_by_leader} onClick={() => run('mute', person.user_id)} aria-label={t('s4.familyMeet.room.mutePersonAria', { name: displayName })}>{t('s4.familyMeet.room.mute')}</button><button disabled={disabled} onClick={() => setConfirmation({ action: 'remove', userId: person.user_id, name: displayName })} aria-label={t('s4.familyMeet.room.removePersonAria', { name: displayName })}>{t('s4.familyMeet.room.remove')}</button></div>}
                </article>;
              })}</div> : <div className="family-meeting__empty"><Users size={36} /><h2>{t('s4.familyMeet.room.placeWaitingTitle')}</h2><p>{t('s4.familyMeet.room.beFirstToJoin')}</p></div>}
            </>}
          </div>
          {showParticipants && <aside className="family-meeting__participants" id="meeting-participant-list" aria-label={t('s4.familyMeet.room.participantsListAria')}><h2>{t('s4.familyMeet.room.participants')} <span>{participants.length}</span></h2>{participants.length ? <ul>{participants.map(person => <li key={person.user_id}><img src={person.avatar_url || '/default-avatar.svg'} alt="" /><span dir="auto">{person.name || t('s4.familyMeet.room.familyMember')}</span>{person.microphone ? <Mic size={14}/> : <MicOff size={14}/>}</li>)}</ul> : <p>{t('s4.familyMeet.room.everyoneHasPlace')}</p>}</aside>}
        </div>
      </section>
      <footer ref={toolbar} className="family-meeting__toolbar" aria-label={t('s4.familyMeet.room.meetingControlsAria')}>
        <button className={`meeting-button ${joined ? 'meeting-button--end' : 'meeting-button--primary'}`} disabled={!joined && (disabled || !meeting || data?.self?.removed)} onClick={() => run(joined ? 'leave' : 'join')}>{joined ? <LogOut size={18} /> : <LogIn size={18} />}{joined ? t('s4.familyMeet.room.leaveMeeting') : t('s4.familyMeet.room.joinMeeting')}</button>
        <div className="family-meeting__media-controls"><button disabled={media.status !== 'connected' || !!media.devicePending || media.mutedByLeader} aria-pressed={self?.microphone === true} onClick={() => state.device('microphone', !self?.microphone)}>{self?.microphone ? <Mic size={20}/> : <MicOff size={20}/>}<span>{t('s4.familyMeet.room.microphone')}</span><small>{self?.microphone ? t('s4.familyMeet.room.micStateOn') : t('s4.familyMeet.room.micStateMuted')}</small></button><button disabled={media.status !== 'connected' || !!media.devicePending} aria-pressed={self?.camera === true} onClick={() => state.device('camera', !self?.camera)}>{self?.camera ? <Video size={20}/> : <VideoOff size={20}/>}<span>{t('s4.familyMeet.room.camera')}</span><small>{self?.camera ? t('s4.familyMeet.room.camStateOn') : t('s4.familyMeet.room.camStateOff')}</small></button></div>
        <button className="meeting-button meeting-button--participants" aria-expanded={showParticipants} aria-controls="meeting-participant-list" onClick={() => setShowParticipants(value => !value)}><Users size={19} /><span>{t('s4.familyMeet.room.participants')}</span><b>{participants.length}</b></button>
        <MeetingScreenControls state={state} userId={userId} leader={moderator} participants={participants}/>
        <MeetingBackgroundControl state={state}/>
        <button className="meeting-button" disabled={!meeting || data?.self?.removed} onClick={() => setShowFiles(true)}><Folder size={17}/>{t('s4.familyMeet.room.files')}</button>
        <button className="meeting-button" disabled={!meeting || data?.self?.removed} onClick={() => setShowNotes(true)}>{t('s4.familyMeet.room.notes')}</button>
        <TemporaryRecordingControl recording={recording} host={leader} connected={media.status === 'connected'}/>
      </footer>
    </div>
    <Dialog open={showNotes && !!meeting} onOpenChange={setShowNotes}><DialogContent className="meeting-content-dialog" dir={dir}><DialogHeader><DialogTitle>{t('s4.familyMeet.room.sharedNotesTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.room.sharedNotesDesc')}</DialogDescription></DialogHeader>{meeting && <MeetingNotes familyId={family.id} meetingId={meeting.id}/>}</DialogContent></Dialog>
    <Dialog open={showFiles && !!meeting} onOpenChange={setShowFiles}><DialogContent className="meeting-content-dialog" dir={dir}><DialogHeader><DialogTitle>{t('s4.familyMeet.room.meetingFilesTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.room.meetingFilesDesc')}</DialogDescription></DialogHeader>{meeting && <MeetingFiles familyId={family.id} meetingId={meeting.id} canUpload={media.status === 'connected'}/>}</DialogContent></Dialog>
    <Dialog open={!!confirmation} onOpenChange={open => { if (!open && !pending) setConfirmation(null); }}><DialogContent dir={dir}><DialogHeader><DialogTitle>{confirmation?.action === 'end' ? t('s4.familyMeet.room.endConfirmTitle') : t('s4.familyMeet.room.removeConfirmTitle')}</DialogTitle><DialogDescription>{confirmation?.action === 'end' ? t('s4.familyMeet.room.endConfirmDesc') : t('s4.familyMeet.room.removeConfirmDesc', { name: confirmation?.name || t('s4.familyMeet.room.thisMember') })}</DialogDescription></DialogHeader><DialogFooter><button className="meeting-button" disabled={!!pending} onClick={() => setConfirmation(null)}>{t('s4.familyMeet.room.cancel')}</button><button className="meeting-button meeting-button--end" disabled={disabled} onClick={confirm}>{confirmation?.action === 'end' ? t('s4.familyMeet.room.endMeeting') : t('s4.familyMeet.room.removeParticipant')}</button></DialogFooter></DialogContent></Dialog>
  </main>;
}
