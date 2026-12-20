import {retainsDuel} from '@/lib/pkGatheringView';
import PkGatheringControls from '@/components/broadcast/PkGatheringControls';
import LiveShellHeader from '@/components/broadcast/LiveShellHeader';
import LiveStageDiscovery from '@/components/broadcast/LiveStageDiscovery';
import LiveEndedScreen from '@/components/broadcast/LiveEndedScreen';
import useLiveViewerFeed from '@/hooks/useLiveViewerFeed';
import useLivePk from '@/hooks/useLivePk';
import useTeamPk from '@/hooks/useTeamPk';
import {teamPkStageSlot} from '@/lib/teamPkStage';
import {useTeamPkLayout} from '@/hooks/useTeamPkLayout';
import '@/components/broadcast/team-pk-mobile.css';
import PkLobbyStage from '@/components/broadcast/PkLobbyStage';
import TeamPkArena from '@/components/broadcast/TeamPkArena';
import {canReadLivePk} from '@/lib/livePkEligibility';
import LivePkArena from '@/components/broadcast/LivePkArena';
import LiveVideoFilters from '@/components/broadcast/LiveVideoFilters';
import {hasExtraLiveAr,readVideoFilter,saveVideoFilter} from '@/lib/liveVideoFilter';
import ClassicStudioTools from '@/components/broadcast/ClassicStudioTools';
import LiveMediaControls from '@/components/broadcast/LiveMediaControls';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link,useParams,useNavigate,useLocation} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Camera,CameraOff,FlipHorizontal2,Mic,MicOff,Music,RefreshCw,Users,MessageCircle,UserPlus,Share2,PhoneOff,Eye,LayoutGrid,Link2,VolumeX,Swords,Target,BarChart3,Zap,Loader2,Layers,SlidersHorizontal,X,MonitorUp} from 'lucide-react';
import {useAuth} from '@/contexts/AuthContext';
import {GiftAudioProvider} from '@/contexts/GiftAudioContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import useBroadcast from '@/hooks/useBroadcast';
import useBroadcastMedia from '@/hooks/useBroadcastMedia';
import ChannelModerators from '@/components/broadcast/ChannelModerators';
import LiveBulkInvites from '@/components/broadcast/LiveBulkInvites';
import ChannelBans from '@/components/broadcast/ChannelBans';
import BroadcastParticipantCard from '@/components/broadcast/BroadcastParticipantCard';
import BroadcastLayoutControls from '@/components/broadcast/BroadcastLayoutControls';
import BroadcastStage from '@/components/broadcast/BroadcastStage';
import PodcastStudio from '@/components/broadcast/PodcastStudio';
import LiveAudioTools from '@/components/broadcast/LiveAudioTools';
import LiveGlobalMessage from '@/components/broadcast/LiveGlobalMessage';
import LiveGiftBox from '@/components/broadcast/LiveGiftBox';
import LiveActivityBar from '@/components/broadcast/LiveActivityBar';
import ClassicLiveChat from '@/components/broadcast/ClassicLiveChat';
import BroadcastAudience from '@/components/broadcast/BroadcastAudience';
import BroadcastToolsSheet from '@/components/broadcast/BroadcastToolsSheet';
import CollaborationUserSearch from '@/components/collaboration/CollaborationUserSearch';
import {livePreviewLease} from '@/lib/livePreviewLease';
import {shouldAutoWatch,joinForInteraction,liveArtwork} from '@/lib/broadcastEntry';
import {actionDescription,liveCounts} from '@/lib/broadcastExperience';
import {AlertDialog,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction} from '@/components/ui/alert-dialog';
import {formatLiveDuration,liveClock,rankedAudience} from '@/lib/liveUx';
import './broadcast.css';
import '@/components/broadcast/invisible-studio.css';
import '@/components/broadcast/classic-studio.css';
import '@/components/broadcast/live-shell.css';
import '@/components/broadcast/live-interactions.css';
import '@/components/broadcast/live-phase53.css';
import '@/components/broadcast/live-phase54.css';
import '@/components/broadcast/live-phase55a.css';
import '@/components/broadcast/live-stage-layouts-55b.css';
import '@/components/broadcast/live-phase55d.css';
import '@/components/broadcast/live-podcast-redesign.css';
import LiveFloatingHearts, { formatEngagementCount } from '@/components/broadcast/LiveFloatingHearts';
import { shouldTriggerScreenEngagementTap } from '@/lib/screenTapEngagement';
import LiveEngagementPanel from '@/components/broadcast/LiveEngagementPanel';
import FamoHeartMark from '@/components/FamoHeartMark';
import { LiveGiftGoalBar, LiveGiftGoalEditor } from '@/components/broadcast/LiveGiftGoalBar';
import LivePollsQaOverlay from '@/components/broadcast/LivePollsQaOverlay';
import LivePollsQaPanel from '@/components/broadcast/LivePollsQaPanel';
import LiveStudioOverlaysStage from '@/components/broadcast/LiveStudioOverlaysStage';
import LiveStudioOverlaysPanel from '@/components/broadcast/LiveStudioOverlaysPanel';
import {useBroadcastStudioOverlays} from '@/lib/broadcastOverlays';
import ContentShareDialog from '@/components/ContentShareDialog';
import { useCoinDrops } from '@/hooks/useCoinDrops';
import { useCoinDropTierConfigs } from '@/hooks/useCoinDropTierConfigs';
import CoinDropOverlay from '@/components/gifts/CoinDropOverlay';
import { CoinDropDetailsModal } from '@/components/gifts/CoinDropChatUI';
import {supabase} from '@/lib/supabaseClient';
import {fetchUserWallet} from '@/lib/walletUtils';
import TriviaGame from '@/components/room/TriviaGame';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
export default function BroadcastPage({sessionId,onEnded,channel,relationshipBusy,onRelationship}){
 const {t}=useTranslation();
 const route=useParams(),{loading,classicEligible,retirementRequired,error,retry}=useClassicLiveEligibility();
 if(loading)return <main className="broadcast-page" role="status">{t('s3.broadcastPage.checkingAccess')}</main>;
 if(error)return <main className="broadcast-page"><p>{t('s3.broadcastPage.accessError')}</p><button onClick={retry}>{t('s3.broadcastPage.retry')}</button><Link to="/">{t('s3.broadcastPage.backToHome')}</Link></main>;
 if(!classicEligible&&!retirementRequired)return <main className="broadcast-page"><p>{t('s3.broadcastPage.unavailableForAccount')}</p><Link to="/">{t('s3.broadcastPage.backToHome')}</Link></main>;
 return <ClassicBroadcastPage key={sessionId||route.broadcastId} sessionId={sessionId} onEnded={onEnded} channel={channel} relationshipBusy={relationshipBusy} onRelationship={onRelationship}/>;
}
function ClassicBroadcastPage({sessionId,onEnded,channel,relationshipBusy,onRelationship}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const params=useParams(),broadcastId=sessionId||params.broadcastId,navigate=useNavigate(),{user}=useAuth(),{state,error,syncError,realtime,busy,actionState,act,refresh,clearError}=useBroadcast(broadcastId,user.id),media=useBroadcastMedia(user.id+':'+broadcastId,state?.broadcast?.stage_presentation?.mode==='classic');
 const [panel,setPanelState]=useState(null),[toolsDockOpen,setToolsDockOpen]=useState(false),[person,setPerson]=useState(null),[confirm,setConfirm]=useState(false),[now,setNow]=useState(Date.now()),[draft,setDraft]=useState(''),[deviceBusy,setDeviceBusy]=useState(''),[transition,setTransition]=useState(false);
 const [copiedSeatLink,setCopiedSeatLink]=useState(false);
 const joinSeatHandled=useRef(false);
 const heartsRef=useRef(null);
 const filtersOpen=panel==='filters';
 const [pkEntryTarget,setPkEntryTarget]=useState(null);
 const [pkOpenSignal,setPkOpenSignal]=useState(0);
 const [pkNotice,setPkNotice]=useState('');
 const [visibilityBusy,setVisibilityBusy]=useState(false);
 const setPanel=useCallback(next=>setPanelState(next),[]);
 const setFiltersOpen=next=>setPanelState(current=>(typeof next==='function'?next(current==='filters'):next)?'filters':null);
 const [ending,setEnding]=useState(false);
 const endLock=useRef(false);
 const filterIdentity=useRef(null);
 const [sessionCover,setSessionCover]=useState(false);
 const [mentionTarget,setMentionTarget]=useState(null),[chatViewport,setChatViewport]=useState({typing:false});
 const clearMention=useCallback(()=>setMentionTarget(null),[]);
 const startActive=useRef(false);
 useEffect(()=>{startActive.current=true;return()=>{startActive.current=false;};},[]);
 const location=useLocation(),startIntent=useRef(location.state?.studioStart||null),startConsumed=useRef(false),pendingLayout=useRef(null);
 const [audienceView,setAudienceView]=useState(false),[podcastFailed,setPodcastFailed]=useState(false),[chromeHidden,setChromeHidden]=useState(false);
 const [showTriviaGame,setShowTriviaGame]=useState(false),[triviaMinimized,setTriviaMinimized]=useState(false),[activeTriviaSession,setActiveTriviaSession]=useState(null),[triviaAutoOpenSetup,setTriviaAutoOpenSetup]=useState(false),[broadcastUserCoins,setBroadcastUserCoins]=useState(0),[dismissedTriviaSessionId,setDismissedTriviaSessionId]=useState(null);
 const activeTriviaSessionRef=useRef(null);activeTriviaSessionRef.current=activeTriviaSession;
 const dismissedTriviaSessionIdRef=useRef(null);dismissedTriviaSessionIdRef.current=dismissedTriviaSessionId;
 const refreshTriviaWallet=useCallback(()=>{if(!user?.id)return;fetchUserWallet(user.id).then(({data})=>{if(data)setBroadcastUserCoins(Number(data.coins||0));}).catch(()=>{});},[user?.id]);
 useEffect(()=>{refreshTriviaWallet();},[refreshTriviaWallet]);
 const failPodcast=useCallback(()=>setPodcastFailed(true),[]);
 const podcast=state?.broadcast?.stage_presentation?.mode==='podcast'&&!podcastFailed;
 useEffect(()=>setPodcastFailed(false),[broadcastId,state?.broadcast?.stage_presentation?.mode]);
 const joining=useRef(false),autoPreview=useRef(false),credentialIdentity=useRef(null),wanted=useRef(false),deviceLock=useRef(false);
 const autoRecoverMediaRef=useRef({camera:false,mic:false}),autoReconnectAttempts=useRef(0),autoReconnectTimer=useRef(null);
 const [autoReconnecting,setAutoReconnecting]=useState(false);
 const b=state?.broadcast,isHost=b?.host_id===user.id,ended=b?.state==='ended',social=!!b?.qa_test||['friends_beta','classic'].includes(b?.rollout_scope),preLive=isHost&&b?.state==='preparing';
 const storedStudio=React.useMemo(()=>{
  try{
   const raw=sessionStorage.getItem('famo_last_live_studio');
   if(!raw)return null;
   const parsed=JSON.parse(raw);
   return parsed?.id===b?.id?parsed:null;
  }catch{return null;}
 },[b?.id]);
 const effectiveCategory=String(b?.category||channel?.category||state?.channel?.category||startIntent.current?.category||storedStudio?.category||'').trim().toLowerCase();
 const isGaming=Boolean(
  startIntent.current?.studio==='gaming'||
  storedStudio?.studio==='gaming'||
  ['ألعاب','العاب','gaming','games','game'].includes(effectiveCategory)
 );
 const [screenShareUnsupportedOpen,setScreenShareUnsupportedOpen]=useState(false);
 const handleToggleScreenShare=async()=>{
  if(media.screenSharing){void media.screenShare(false);return;}
  if(typeof navigator!=='undefined'&&typeof navigator?.mediaDevices?.getDisplayMedia==='function'){
   const ok=await media.screenShare(true);
   if(!ok&&/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent||'')){
    setScreenShareUnsupportedOpen(true);
   }
  }else{
   setScreenShareUnsupportedOpen(true);
  }
 };
 const [engagementSummary,setEngagementSummary]=useState(null);
 const [giftRecipientId,setGiftRecipientId]=useState(null);
 const {tierConfigs:coinDropTierConfigs}=useCoinDropTierConfigs();
 const coinDrops=useCoinDrops({surface:'broadcast',contextId:b?.id||null,userId:user?.id||null});
 const [watchInviteBusy,setWatchInviteBusy]=useState(false);
 const [watchInviteStatus,setWatchInviteStatus]=useState(null);
 const [guestInviteTab,setGuestInviteTab]=useState('seat');
 const [seatInviteStatus,setSeatInviteStatus]=useState(null);
 useEffect(()=>{setWatchInviteStatus(null);setSeatInviteStatus(null);if(panel==='guests')setGuestInviteTab('seat');},[panel,broadcastId]);
 const inviteUserToSeat=useCallback(async person=>{
  if(!b?.id||!person?.id||busy)return;
  setSeatInviteStatus(null);
  const res=await act('guest_invite',{userId:person.id});
  if(res){
   setSeatInviteStatus({
    type:'ok',
    text:isAr?`تم إرسال دعوة الصعود للمقعد إلى ${person.name||'المستخدم'} ✓`:`Seat invite sent to ${person.name||'user'} ✓`,
   });
  }else{
   setSeatInviteStatus({
    type:'error',
    text:isAr?'تعذّر إرسال دعوة المقعد. تأكد أن المقاعد غير ممتلئة وأن المستخدم متاح.':'Could not send seat invite.',
   });
  }
 },[b?.id,busy,act,isAr]);
 const inviteUserToWatch=useCallback(async person=>{
  if(!b?.id||!person?.id||watchInviteBusy)return;
  setWatchInviteBusy(true);
  setWatchInviteStatus(null);
  try{
   const {error:rpcErr}=await supabase.rpc('invite_user_to_watch_broadcast',{p_broadcast_id:b.id,p_target_user_id:person.id});
   if(rpcErr)throw rpcErr;
   setWatchInviteStatus({
    type:'ok',
    text:isAr?`تم إرسال دعوة لمشاهدة البث إلى ${person.name||'المستخدم'} ✓`:`Watch invite sent to ${person.name||'user'} ✓`,
   });
   if(b.visibility==='private')void refresh();
  }catch(e){
   const msg=String(e?.message||'');
   setWatchInviteStatus({
    type:'error',
    text:msg.includes('broadcast_invite_target_unavailable')
     ?(isAr?'لا يمكن إرسال دعوة لهذا المستخدم حالياً (عدم الإزعاج أو قيود التواصل).':'This user cannot receive broadcast invites right now.')
     :(isAr?'تعذّر إرسال دعوة المشاهدة. حاول مجدداً.':'Could not send watch invite. Please try again.'),
   });
  }finally{
   setWatchInviteBusy(false);
  }
 },[b?.id,b?.visibility,watchInviteBusy,isAr,refresh]);
 const loadEngagementSummary=useCallback(async()=>{
  if(!b?.id||ended)return;
  try{
   const {data}=await supabase.rpc('get_broadcast_engagement_summary',{p_broadcast_id:b.id});
   if(data?.success)setEngagementSummary(data);
  }catch{}
 },[b?.id,ended]);
 useEffect(()=>{
  if(!b?.id||preLive||ended)return;
  void loadEngagementSummary();
  const id=setInterval(()=>{if(!document.hidden)void loadEngagementSummary();},30000);
  return()=>clearInterval(id);
 },[b?.id,preLive,ended,b?.like_count,state?.giftEvents?.length,loadEngagementSummary]);
 useEffect(()=>{if(panel!=='gifts'&&giftRecipientId)setGiftRecipientId(null);},[panel,giftRecipientId]);
 const effectiveEngagementPoints=typeof engagementSummary?.total_points==='number'?engagementSummary.total_points:Number(b?.like_count||0);
 const isBroadcastEngagementMod=Boolean(isHost||state?.self?.moderator);
 const broadcastTapPointerRef=useRef(null);
 const handleBroadcastScreenPointerDown=useCallback(e=>{broadcastTapPointerRef.current={x:e.clientX,y:e.clientY};},[]);
 const handleBroadcastScreenClick=useCallback(e=>{
  const startPoint=broadcastTapPointerRef.current;
  broadcastTapPointerRef.current=null;
  if(preLive||ended||!social||isBroadcastEngagementMod||panel||chatViewport.typing||chromeHidden)return;
  const selectedText=typeof window!=='undefined'?window.getSelection?.()?.toString?.()||'':'';
  if(!shouldTriggerScreenEngagementTap({target:e.target,startPoint,endPoint:{x:e.clientX,y:e.clientY},selectedText}))return;
  heartsRef.current?.triggerLike?.(e.clientX);
 },[preLive,ended,social,isBroadcastEngagementMod,panel,chatViewport.typing,chromeHidden]);
 const lobbyAudioHandoff=useRef(()=>{}),duelAudioHandoff=useRef(()=>{});
 const [duelHandoff,setDuelHandoff]=useState(null);
 const [teamConnected,setTeamConnected]=useState(false);
 const pk=useLivePk({broadcastId,beforeAudio:()=>duelAudioHandoff.current(),suppressPreview:!!teamConnected,enabled:canReadLivePk({broadcast:b,self:state?.self,context:state?.context,broadcastId,podcast}),host:isHost,sourceProgress:media.sourceProgress});
 const hidePriorTeam=!!duelHandoff&&duelHandoff.from===pk.state?.arena?.pkId;
 const teamPk=useTeamPk({broadcastId,gatheringId:pk.state?.gathering?.id,arenaId:hidePriorTeam?null:pk.state?.arena?.pkId,beforeAudio:()=>lobbyAudioHandoff.current(),enabled:canReadLivePk({broadcast:b,self:state?.self,context:state?.context,broadcastId,podcast})});
 // Once the authorized Team export is ready, retire previews before joining.
 // A stale read must not restart twelve preview receivers during Team recovery.
 useEffect(()=>{const s=teamPk.snapshot;setTeamConnected(current=>!s?.pkId||s.result&&!s.gathering?false:current===s.pkId||s.mediaReady||['connected','reconnecting'].includes(teamPk.media.status)?s.pkId:false);},[teamPk.snapshot?.pkId,teamPk.snapshot?.mediaReady,teamPk.snapshot?.gathering,teamPk.snapshot?.result,teamPk.media.status]);
 lobbyAudioHandoff.current=()=>{if(!pk.duelId)pk.stopPreview();};
 duelAudioHandoff.current=()=>{if(pk.duelId){void teamPk.stop();setDuelHandoff({from:pk.state.arena.pkId,to:pk.duelId});}};
 useEffect(()=>{if(pk.duelId&&Object.entries(pk.received||{}).some(([key,value])=>key.startsWith(pk.duelId+':')&&value.status==='connected'))duelAudioHandoff.current();},[pk.duelId,pk.received]);
 useEffect(()=>setDuelHandoff(null),[broadcastId]);
 // Authorized stage identity survives receiver retries; RTC leases still expire independently.
 const teamSlot=hidePriorTeam?null:teamPkStageSlot(teamPk.snapshot,broadcastId);
 const lobbyIndex=teamSlot?undefined:(pk.state?.lobby?.slots||pk.state?.lobby?.hosts)?.findIndex(h=>h.broadcast_id===broadcastId);
 const teamLayoutEnabled=!!teamSlot||!!(teamPk.snapshot&&(!teamPk.snapshot.result||teamPk.snapshot.gathering))||!!pk.state?.lobby?.session?.lobby_expanded||(pk.state?.lobby?.hosts?.length||0)>2;
 const teamLayout=useTeamPkLayout(teamLayoutEnabled,`${teamSlot||''}:${lobbyIndex??''}:${teamPk.snapshot?.state||''}:${Boolean(b?.pk_penalty)}`);
 const pkActive=!!teamPk.snapshot?.gathering||!!pk.state?.lobby||!!teamSlot||['setup','countdown','battle'].includes(pk.state?.session?.state);
 // Keep the accepted split layout while a completed duel's gathering is retained.
 // Presentation only: media hooks and guest authority continue to use pkActive.
 const pkLayoutActive=pkActive||retainsDuel(pk.state,broadcastId);
 const guestRestricted=pkActive||state?.guestManagementRestricted===true;
 const leaveMedia=media.leave,connectMedia=media.connect,enableMediaDevice=media.device;
 const feed=useLiveViewerFeed({userId:user.id,broadcastId,state,syncError,disabled:!!panel||filtersOpen||confirm||transition||busy||!!isHost||state?.self?.role==='guest',onRetire:()=>{wanted.current=false;autoPreview.current=true;credentialIdentity.current=null;}});
 useEffect(()=>{if(ended&&!endLock.current)onEnded?.();},[ended,onEnded]);
 useEffect(()=>{autoPreview.current=false;credentialIdentity.current=null;wanted.current=false;autoReconnectAttempts.current=0;setAutoReconnecting(false);clearTimeout(autoReconnectTimer.current);setDraft('');setPanel(null);setToolsDockOpen(false);},[broadcastId,user.id]);
 useEffect(()=>{if(panel)setToolsDockOpen(false);},[panel]);
 useEffect(()=>{if(ended){setConfirm(false);window.dispatchEvent(new CustomEvent('famo-live-ended',{detail:{broadcastId}}));wanted.current=false;autoReconnectAttempts.current=0;setAutoReconnecting(false);clearTimeout(autoReconnectTimer.current);void leaveMedia();setPanel(null);setShowTriviaGame(false);setTriviaAutoOpenSetup(false);}},[ended,broadcastId,leaveMedia]);
 useEffect(()=>{if(pkActive){setShowTriviaGame(false);setTriviaAutoOpenSetup(false);}},[pkActive]);
 useEffect(()=>{setShowTriviaGame(false);setTriviaMinimized(false);setActiveTriviaSession(null);setTriviaAutoOpenSetup(false);setDismissedTriviaSessionId(null);},[broadcastId,user.id]);
 useEffect(()=>{
  if(!broadcastId||ended)return undefined;
  let active=true;
  supabase
   .from('room_trivia_sessions')
   .select('id,broadcast_id,status,entry_cost,mode,topic_label,time_per_question,points_per_question,current_question,host_user_id,created_by,winner_id,winner_coins')
   .eq('broadcast_id',broadcastId)
   .in('status',['waiting','active'])
   .order('created_at',{ascending:false})
   .limit(1)
   .maybeSingle()
   .then(({data})=>{
    if(!active)return;
    setActiveTriviaSession(data||null);
    if(data?.id&&!pkActive&&String(dismissedTriviaSessionIdRef.current)!==String(data.id)){
     setShowTriviaGame(true);
    }
   },()=>{});
  const ch=supabase
   .channel(`broadcast_trivia_sessions_${broadcastId}`)
   .on(
    'postgres_changes',
    {event:'*',schema:'public',table:'room_trivia_sessions',filter:`broadcast_id=eq.${broadcastId}`},
    payload=>{
     const sess=payload?.new;
     if(sess?.status==='waiting'||sess?.status==='active'){
      setActiveTriviaSession(sess);
      if(!pkActive&&String(dismissedTriviaSessionIdRef.current)!==String(sess.id)){
       setShowTriviaGame(true);
      }
     }else if(sess?.status==='cancelled'||sess?.status==='finished'){
      const curId=activeTriviaSessionRef.current?.id;
      if(!curId||(sess?.id&&String(sess.id)===String(curId))){
       setActiveTriviaSession(null);
       setTriviaMinimized(false);
       if(sess?.status==='cancelled')setDismissedTriviaSessionId(null);
      }
     }
    }
   )
   .subscribe();
  return()=>{active=false;supabase.removeChannel(ch);};
 },[broadcastId,ended,pkActive]);
 useEffect(()=>{
  if(!b?.id||ended||pkActive)return;
  const qs=new URLSearchParams(location.search||'');
  const wantsTrivia=qs.get('game')==='trivia'||Boolean(location.state?.autoOpenTrivia);
  if(!wantsTrivia)return;
  const wantCreate=qs.get('create')==='1'||Boolean(location.state?.autoOpenTriviaSetup);
  setDismissedTriviaSessionId(null);
  setTriviaMinimized(false);
  setTriviaAutoOpenSetup(Boolean(wantCreate));
  setShowTriviaGame(true);
  if(qs.has('game')||qs.has('create')||location.state?.autoOpenTrivia||location.state?.autoOpenTriviaSetup){
   if(startIntent.current&&!startConsumed.current)return;
   qs.delete('game');
   qs.delete('create');
   const nextSearch=qs.toString();
   let nextState=location.state;
   if(nextState&&typeof nextState==='object'&&(nextState.autoOpenTrivia||nextState.autoOpenTriviaSetup)){
    const rest={...nextState};
    delete rest.autoOpenTrivia;
    delete rest.autoOpenTriviaSetup;
    nextState=Object.keys(rest).length?rest:null;
   }
   navigate(nextSearch?`${location.pathname}?${nextSearch}`:location.pathname,{replace:true,state:nextState});
  }
 },[b?.id,ended,pkActive,location.search,location.pathname,location.state,navigate]);
 useEffect(()=>{if(!error)return undefined;const timer=setTimeout(()=>clearError(),7000);return()=>clearTimeout(timer);},[error,clearError]);
 useEffect(()=>{if(!pkNotice)return undefined;const timer=setTimeout(()=>setPkNotice(''),6000);return()=>clearTimeout(timer);},[pkNotice]);
 useEffect(()=>{if(ended)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[ended]);
 const join=useCallback(async({skipContextCheck=false}={})=>{if(joining.current||feed.blocked.current)return false;joining.current=true;wanted.current=true;setTransition(true);try{await livePreviewLease.stop();const s=await act('enter',skipContextCheck?{skipContextCheck:true}:{});if(s?.token&&wanted.current){credentialIdentity.current=s.self.identity;return Boolean(await connectMedia(s));}if(!s)feed.joinFailed();return false;}finally{joining.current=false;setTransition(false);}},[act,connectMedia,feed]);
 const acceptGuestInvite=useCallback(async invitationId=>{
  const result=await act('guest_accept',{invitationId,skipContextCheck:true});
  if(!result)return null;
  setPanel(null);
  if(result?.self?.identity&&result.self.identity!==credentialIdentity.current){
   credentialIdentity.current=null;
   void join({skipContextCheck:true});
  }
  return result;
 },[act,join,setPanel]);
 // One foreground recovery attempt per interruption, using the normal enter path.
 const sleepReconnect=useRef(false);
 useEffect(()=>{
  const recover=()=>{if(document.hidden){sleepReconnect.current=false;return;}if(isHost&&!ended&&!b?.host_away&&media.sleeping&&media.status==='disconnected'&&wanted.current&&!sleepReconnect.current){sleepReconnect.current=true;void join();}};
  if(!media.sleeping)sleepReconnect.current=false;
  document.addEventListener('visibilitychange',recover);recover();
  return()=>document.removeEventListener('visibilitychange',recover);
 },[isHost,ended,b?.host_away,media.sleeping,media.status,join]);
 const leave=async()=>{if(joining.current||busy)return;joining.current=true;wanted.current=false;const identity=credentialIdentity.current;const mediaStop=media.leave().catch(()=>{});try{if(!isHost){const result=await act('leave',{identity});if(!result)return;}credentialIdentity.current=null;await mediaStop;if(!isHost)navigate('/live');}finally{joining.current=false;}};
 useEffect(()=>{if(state?.retirementOnly){wanted.current=false;credentialIdentity.current=null;void leaveMedia();}},[state?.retirementOnly,leaveMedia]);
 const end=async()=>{if(endLock.current)return;endLock.current=true;setEnding(true);try{const result=await act('end');if(result?.broadcast?.state!=='ended'&&state?.broadcast?.state!=='ended')return;wanted.current=false;credentialIdentity.current=null;setConfirm(false);window.dispatchEvent(new CustomEvent('famo-live-ended',{detail:{broadcastId}}));void media.leave().catch(()=>{});onEnded?.();}finally{endLock.current=false;setEnding(false);}};
 useEffect(()=>{if(!feed.blocked.current&&shouldAutoWatch(state,isHost)&&!autoPreview.current){autoPreview.current=true;if(state.self?.admitted&&media.retainedIdentity&&media.retainedIdentity===state.self?.identity&&['connected','reconnecting'].includes(media.status)){credentialIdentity.current=media.retainedIdentity;wanted.current=true;}else void join();}},[state,isHost,ended,join,media.retainedHost,media.retainedIdentity,media.status,feed.blocked]);
 // Reconnect to rotated server credentials, never automatically open devices.
 // A kick must not automatically re-admit the removed viewer.
 useEffect(()=>{if(feed.blocked.current||!credentialIdentity.current||!state?.self?.identity||state?.self?.identity===credentialIdentity.current||joining.current||busy)return;credentialIdentity.current=null;if(wanted.current&&state?.self?.admitted&&!ended)void join({skipContextCheck:true});else{wanted.current=false;void leaveMedia();}},[state?.self?.identity,state?.self?.admitted,ended,busy,join,leaveMedia,feed.blocked]);
 const joined=!!state?.self?.joined_at,isGuest=state?.self?.role==='guest',publisher=isHost||isGuest,canModerate=isHost||!!state?.self?.moderator;
 useEffect(()=>{if(media.status==='connected'&&publisher){autoRecoverMediaRef.current={camera:Boolean(media.camera||media.intendedCamera),mic:Boolean(media.mic||media.intendedMic)};}},[media.status,publisher,media.camera,media.intendedCamera,media.mic,media.intendedMic]);
 useEffect(()=>{
  if(media.status==='connected'){autoReconnectAttempts.current=0;setAutoReconnecting(false);clearTimeout(autoReconnectTimer.current);return undefined;}
  if(ended||b?.host_away||document.hidden||!wanted.current||joining.current||busy||state?.retirementOnly||media.sleeping||feed.blocked.current||media.status!=='disconnected'||media.disconnectReason==='client_initiated')return undefined;
  if(autoReconnectAttempts.current>=4){setAutoReconnecting(false);return undefined;}
  const delay=[1200,2500,4500,7000][autoReconnectAttempts.current]||5000;
  autoReconnectAttempts.current+=1;
  setAutoReconnecting(true);
  let cancelled=false;
  autoReconnectTimer.current=setTimeout(()=>{
   void(async()=>{
    const ok=await join();
    if(cancelled||!ok||document.hidden||b?.host_away)return;
    if(publisher){
     const want=autoRecoverMediaRef.current;
     if(want.camera)await enableMediaDevice('camera',true);
     if(!cancelled&&!document.hidden&&want.mic)await enableMediaDevice('mic',true);
    }
   })();
  },delay);
  return()=>{cancelled=true;clearTimeout(autoReconnectTimer.current);};
 },[media.status,media.disconnectReason,media.sleeping,ended,b?.host_away,busy,state?.retirementOnly,join,publisher,enableMediaDevice,feed.blocked]);
 useEffect(()=>{
  const handleOnline=()=>{
   if(ended||b?.host_away||document.hidden||!wanted.current||joining.current||state?.retirementOnly||media.status!=='disconnected'||media.disconnectReason==='client_initiated')return;
   autoReconnectAttempts.current=0;setAutoReconnecting(true);
   void(async()=>{
    const ok=await join();
    if(ok&&publisher&&!document.hidden&&!b?.host_away){
     const want=autoRecoverMediaRef.current;
     if(want.camera)await enableMediaDevice('camera',true);
     if(!document.hidden&&want.mic)await enableMediaDevice('mic',true);
    }
   })();
  };
  window.addEventListener('online',handleOnline);
  return()=>window.removeEventListener('online',handleOnline);
 },[ended,b?.host_away,state?.retirementOnly,media.status,media.disconnectReason,join,publisher,enableMediaDevice]);
 const canPlayMusic=isHost||(canModerate&&state?.self?.music_allowed===true);
 const ChatComponent=ClassicLiveChat;
 const clock=liveClock(b,now);
 const duration=b?.started_at?Math.max(0,Math.floor(((b.ended_at?Date.parse(b.ended_at):now)-Date.parse(b.started_at))/1000)):0;
 const connected=media.status==='connected',counts=liveCounts(state),pending=(state?.requests||[]).filter(r=>r.status==='pending'),incomingPendingCount=canModerate?pending.filter(r=>r.kind==='request').length:pending.filter(r=>r.kind==='invite'&&r.user_id===user.id).length;
 useEffect(()=>{if(!connected||!publisher)return;const identity=state?.self?.identity;if(identity&&filterIdentity.current!==identity){filterIdentity.current=identity;void media.setVideoFilter(startIntent.current?.videoFilter||readVideoFilter(user.id));}},[connected,publisher,state?.self?.identity,user.id,media.setVideoFilter]);
 useEffect(()=>{if(connected)void refresh();},[connected,refresh]);
 const interact=async target=>{if(busy||joining.current||!connected)return;setPanel(target);if(!isHost&&!joined)await joinForInteraction({joined,act});};
 const requestSeat=()=>joinForInteraction({joined,act,next:()=>act(state.self?.moderator?'moderator_guest_join':'guest_request')});
 const leaveSeat=async()=>{if(busy||deviceLock.current)return;deviceLock.current=true;setDeviceBusy('leave');try{await media.stopPublishing();return await act('guest_leave');}finally{deviceLock.current=false;setDeviceBusy('');}};
 const participantAct=(action,body)=>action==='guest_leave'?leaveSeat():act(action,body);
 const selectPerson=p=>{setPerson(p);setPanel('participant');};
 const selectedPerson=person&&(person.user_id===b?.host_id?{...state.host,user_id:b.host_id}:state?.guests?.find(p=>p.user_id===person.user_id)||state?.audience?.find(p=>p.user_id===person.user_id)||state?.requests?.find(p=>p.user_id===person.user_id)||person);
 const away=async()=>{await media.suspend();await refresh();};
 const toggleAwayOrReturn=async()=>{if(!isHost||busy)return;if(b?.host_away)await act('host_return',{identity:state?.self?.identity});else await away();};
 const changeVisibility=async nextVis=>{if(!isHost||visibilityBusy||nextVis===b?.visibility)return;setVisibilityBusy(true);try{await act('visibility_set',{visibility:nextVis});}finally{setVisibilityBusy(false);}};
 const handleToggleMirror=useCallback(()=>{
  const cur=media.videoFilter||{id:'original',intensity:0};
  const next={...cur,mirror:!cur.mirror};
  saveVideoFilter(user.id,next);
  void media.setVideoFilter(next);
 },[media,user.id]);
 const toggleDevice=async(kind,enabled)=>{if(enabled&&state.self?.media_suspended&&isGuest){joining.current=true;try{const resumed=await act('guest_resume',{identity:state.self.identity});if(!resumed)return;const credential=await act('join');if(!credential?.token)return;credentialIdentity.current=credential.self.identity;await connectMedia(credential);}finally{joining.current=false;}}await media.device(kind,enabled);};
 const device=async(kind,fn)=>{if(deviceLock.current)return;deviceLock.current=true;setDeviceBusy(kind);try{await fn();}finally{deviceLock.current=false;setDeviceBusy('');}};
 // A one-shot explicit Start Live intent from LOCAL preparation; never persisted
 // in credentials or replayed by refresh/recovery. Device enable still uses the
 // existing authorized host media controller and actual permission result.
 useEffect(()=>{const intent=startIntent.current;if(!intent||startConsumed.current||!preLive||!connected||!isHost||intent.broadcastId!==broadcastId)return;startConsumed.current=true;navigate(location.pathname+location.search,{replace:true,state:null});void(async()=>{const deviceTasks=[];if(intent.camera)deviceTasks.push(enableMediaDevice('camera',true));if(intent.mic)deviceTasks.push(enableMediaDevice('mic',true));const results=deviceTasks.length?await Promise.all(deviceTasks):[];const ok=results.every(r=>r!==false);if(!startActive.current||document.hidden)return;if(ok&&startActive.current&&!document.hidden){pendingLayout.current={layout:intent.layout,maxGuestSeats:intent.maxGuestSeats,presentation:intent.presentation};await act('start');}})();},[preLive,connected,isHost,broadcastId,enableMediaDevice,act,navigate,location.pathname,location.search]);
 useEffect(()=>{if(!isHost||b?.state!=='live'||busy||!pendingLayout.current)return;const selection=pendingLayout.current;pendingLayout.current=null;void(async()=>{const{maxGuestSeats,...layoutPayload}=selection;if(maxGuestSeats&&maxGuestSeats!==4)await act('stage_seats_configure',{maxGuestSeats});await act('stage_layout',{...layoutPayload,order:[b.host_id,...(state.guests||[]).map(g=>g.user_id)]});})();},[b?.state,b?.host_id,isHost,busy,act,state?.guests]);
 useEffect(()=>{if(joinSeatHandled.current||!connected||!b||ended||isHost||isGuest||podcast)return;const sp=new URLSearchParams(location.search);if(sp.get('joinSeat')==='1'){joinSeatHandled.current=true;setPanel('guests');sp.delete('joinSeat');const next=sp.toString();navigate(next?`${location.pathname}?${next}`:location.pathname,{replace:true,state:location.state});}},[connected,b,ended,isHost,isGuest,podcast,location.search,location.pathname,location.state,navigate,setPanel]);
 const actionLabel=actionState?.action?t(`s3.actions.${actionState.action}`,{defaultValue:actionDescription(actionState.action)}):'';
 const status=actionState&&(actionState.status==='pending'||now-actionState.at<7000)?(actionState.status==='pending'?t('s3.broadcastPage.actionPending',{action:actionLabel}):actionState.status==='success'?t('s3.broadcastPage.actionDone',{action:actionLabel}):''):'';
 const showFeaturePills=Boolean(!preLive&&social&&b&&!ended&&!chromeHidden&&!chatViewport.typing&&!panel&&!b?.host_away&&(isHost||canModerate||Boolean(activeTriviaSession?.id)));
 const studioOverlays=useBroadcastStudioOverlays(b?.id,Boolean(b?.id&&!preLive&&social&&!ended));
 const hasActiveQuickTool=Boolean(pkActive||b?.gift_goal||activeTriviaSession?.id||studioOverlays.overlays?.media_layer||studioOverlays.overlays?.text_layer||b?.active_poll||state?.qa?.enabled);
 // One terminal owner: stale errors, posters and handoff controls cannot stack here.
 if(state?.retirementOnly)return <main className="broadcast-page"><h1>{ended?t('s3.broadcastPage.liveEnded'):t('s3.broadcastPage.liveAccessEnded')}</h1><p>{ended?t('s3.broadcastPage.yourLiveFinished'):t('s3.broadcastPage.finishExistingLive')}</p>{!ended&&<button disabled={busy} onClick={()=>act(isHost?'end':'leave',isHost?{}:{identity:state.retirementIdentity})}>{isHost?t('s3.broadcastPage.endLive'):t('s3.broadcastPage.leaveLive')}</button>}{error&&<p role="alert">{error}</p>}<Link to="/live">{t('s3.broadcastPage.backToLiveDiscovery')}</Link></main>;
 if(ended)return <LiveEndedScreen host={isHost} broadcast={b} state={state} duration={duration} cleanupPending={state.mediaCleanupPending} hasAlternative={!isHost&&feed.hasAlternative} switching={feed.status==='switching'} onNext={feed.next} handlers={isHost?{}:feed.handlers}/>;
 return <GiftAudioProvider surface="broadcast" contextId={broadcastId} isHost={isHost} userId={user.id}><main ref={teamLayout.ref} data-team-layout={teamLayoutEnabled||undefined} {...feed.handlers} onPointerDown={handleBroadcastScreenPointerDown} onClick={handleBroadcastScreenClick} data-live-dragging={!!feed.drag||undefined} data-live-feed={feed.enabled||feed.status!=='idle'||undefined} data-pk={pkLayoutActive||undefined} data-team-pk={teamSlot||undefined} data-lobby-index={lobbyIndex>=0?lobbyIndex:undefined} data-ui1 data-ui11={true} data-stage-guests={!!state?.guests?.length||undefined} data-has-feature-pills={showFeaturePills||undefined} data-tool-open={!!panel||undefined} style={{...chatViewport.style,...teamLayout.style,'--live-feed-drag':feed.drag+'px'}} data-keyboard={chatViewport.typing||undefined} className="broadcast-page live-experience invisible-live" data-audience-view={audienceView||undefined} data-podcast={podcast||undefined} data-classic={true} data-layout={b?.stage_layout||'solo'} data-anchor={b?.stage_presentation?.anchor||'right'} data-chrome-hidden={chromeHidden||undefined}>
 <LiveShellHeader compact={true} channel={channel} relationshipBusy={relationshipBusy} onRelationship={onRelationship} onRequestEnd={()=>{setPanel(null);setConfirm(true);}} onRequestLeave={leave} onChangeVisibility={changeVisibility} onToggleAway={toggleAwayOrReturn} visibilityBusy={visibilityBusy} pkActive={pkActive} b={b} state={state} isHost={isHost} ended={ended} connected={connected} media={media} clock={clock} setPanel={setPanel} selectPerson={selectPerson}/>
 {actionState?.status==='pending'&&!ended&&<div className="live-busy-pill" role="status"><Loader2 size={14} className="live-spin"/><span>{actionLabel}</span></div>}
 {showFeaturePills&&<div className="live-feature-pills" data-open={toolsDockOpen?'true':'false'} role="toolbar" aria-label={isAr?'أدوات البث السريعة':'Quick Live tools'}>
  <button type="button" className="live-feature-dock-toggle" data-testid="live-quick-tools-toggle" data-active={hasActiveQuickTool||undefined} aria-expanded={toolsDockOpen} aria-label={toolsDockOpen?(isAr?'إخفاء أدوات البث':'Hide live tools'):(isAr?'أدوات البث السريعة':'Quick live tools')} onClick={()=>setToolsDockOpen(v=>!v)}>
   {toolsDockOpen?<X size={15}/>:<SlidersHorizontal size={15}/>}
   {!toolsDockOpen&&hasActiveQuickTool&&<span className="live-feature-dock-dot"/>}
  </button>
  {toolsDockOpen&&<div className="live-feature-pills-tray">
   {isHost&&<button type="button" className="live-feature-pill" data-pill="pk" data-active={pkActive||undefined} onClick={()=>{
    setToolsDockOpen(false);
    if(podcast){
     setPkNotice(isAr?'تحدي PK متاح في وضع البث المباشر الكلاسيكي فقط (غير متاح في وضع البودكاست).':'PK is available in Classic Live only (not in Podcast mode).');
    }else if(!['public','unlisted'].includes(b?.visibility)){
     setPkNotice(isAr?'تحدي PK متاح للبث «العام» و«غير المدرج» فقط — يمكنك تغيير الخصوصية من مؤقت البث بالأعلى.':'PK is available on Public and Unlisted Lives only — switch visibility from the top Live pill.');
    }else{
     setPkNotice('');
     setPkOpenSignal(s=>s+1);
    }
   }}><Swords size={13}/><span>PK</span></button>}
   {isHost&&<button type="button" className="live-feature-pill" data-pill="goal" data-active={Boolean(b.gift_goal)||undefined} onClick={()=>{setToolsDockOpen(false);setPanel('goal');}}><Target size={13}/><span>{isAr?'هدف الهدايا':'Gift Goal'}</span></button>}
   {(isHost||canModerate||Boolean(activeTriviaSession?.id))&&<button type="button" className="live-feature-pill" data-pill="dash" data-active={Boolean(activeTriviaSession?.id)||undefined} disabled={Boolean(pkActive)||Boolean(b?.host_away)} onClick={()=>{setToolsDockOpen(false);setDismissedTriviaSessionId(null);setTriviaMinimized(false);setShowTriviaGame(true);}}><Zap size={13}/><span>{isAr?'مسابقة داش':'Dash Quiz'}</span></button>}
   {(isHost||canModerate)&&<button type="button" className="live-feature-pill" data-pill="overlays" data-active={Boolean(studioOverlays.overlays?.media_layer||studioOverlays.overlays?.text_layer)||undefined} onClick={()=>{setToolsDockOpen(false);setPanel('overlays');}}><Layers size={13}/><span>{isAr?'طبقات الشاشة':'Overlays'}</span></button>}
   {(canModerate||Boolean(b.active_poll)||Boolean(state.qa?.enabled))&&<button type="button" className="live-feature-pill" data-pill="poll" data-active={Boolean(b.active_poll||state.qa?.enabled)||undefined} onClick={()=>{setToolsDockOpen(false);setPanel('interact');}}><BarChart3 size={13}/><span>{isAr?'استطلاع وأسئلة':'Polls & Q&A'}</span></button>}
  </div>}
 </div>}
 {!b&&<p role="status">{t('s3.broadcastPage.loadingLive')}</p>}{b&&<>
 <>

 {filtersOpen&&!ended&&publisher&&<LiveVideoFilters value={media.videoFilter} error={media.videoFilterError} onClose={()=>setFiltersOpen(false)} onChange={value=>{const next=media.videoFilter?.mirror?{...value,mirror:true}:value;saveVideoFilter(user.id,next);void media.setVideoFilter(next);}}/>}
 {isGaming&&isHost&&!preLive&&!ended&&!pkActive&&!b?.host_away&&!chromeHidden&&!panel&&!media.screenSharing&&<button type="button" className="live-gaming-share-cta" data-testid="gaming-share-screen-cta" onClick={handleToggleScreenShare}><MonitorUp size={15}/><span>{isAr?'مشاركة شاشة اللعبة':'Share Game Screen'}</span></button>}
 {preLive&&<div className="live-prelive-heading"><h1>{t('s3.broadcastPage.beforeYouGoLive')}</h1><p>{t('s3.broadcastPage.preliveSubtitle')}</p></div>}{podcast?<PodcastStudio state={state} media={media} isHost={isHost} preLive={preLive} selfId={user.id} onDevice={publisher?(kind,enabled)=>device(kind,()=>toggleDevice(kind,enabled)):undefined} deviceBusy={deviceBusy} onSwitchCamera={publisher?()=>device('switch',media.switchCamera):undefined} onLeaveSeat={isGuest?leaveSeat:undefined} seatGifts={engagementSummary?.seat_gifts||{}} onGiftSeat={uid=>{setGiftRecipientId(uid);setPanel('gifts');}} onSelect={selectPerson} onOpenGuests={()=>setPanel('guests')} onRequestSeat={requestSeat} onToggleSeatLock={(seat,lock)=>{const cur=new Set((b.locked_seats||[]).map(Number));if(lock)cur.add(seat);else cur.delete(seat);void act('stage_seats_configure',{lockedSeats:[...cur].sort((x,y)=>x-y)});}} onConfigureSeats={maxGuestSeats=>void act('stage_seats_configure',{maxGuestSeats})} onFallback={failPodcast}/>:<BroadcastStage state={state} media={media} isHost={isHost} preLive={preLive} onSelect={selectPerson} selfId={user.id} onLeaveSeat={isGuest?leaveSeat:undefined} onSwitchCamera={publisher?()=>device('switch',media.switchCamera):undefined} deviceBusy={deviceBusy} pkActive={pkActive} now={now} onRequestSeat={requestSeat} onOpenGuests={()=>setPanel('guests')} onToggleSeatLock={(seat,lock)=>{const cur=new Set((b.locked_seats||[]).map(Number));if(lock)cur.add(seat);else cur.delete(seat);void act('stage_seats_configure',{lockedSeats:[...cur].sort((x,y)=>x-y)});}} onSpotlight={(uid,enable)=>void act(enable?'stage_delegate':'stage_reclaim',enable?{userId:uid}:{})} onDevice={publisher?(kind,enabled)=>device(kind,()=>toggleDevice(kind,enabled)):undefined} onStopScreenShare={isHost?()=>void media.screenShare(false):undefined} isGaming={isGaming} seatGifts={engagementSummary?.seat_gifts||{}} onGiftSeat={uid=>{setGiftRecipientId(uid);setPanel('gifts');}}/>}
 {!preLive&&!chromeHidden&&!pkActive&&<LiveStudioOverlaysStage overlays={studioOverlays.overlays} canModerate={canModerate} onSave={studioOverlays.saveOverlays} onOpenPanel={setPanel}/>}
 <PkLobbyStage pk={pk} broadcastId={broadcastId} hidden={!!teamSlot}/><TeamPkArena gatheringControls={pk.state?.gathering?<PkGatheringControls pk={pk} broadcastId={broadcastId}/>:null} team={teamPk} hidden={hidePriorTeam||(!teamSlot&&!teamPk.snapshot?.result)} broadcastId={broadcastId} user={user} isHost={isHost} pkPenalty={b?.pk_penalty||null} onPkPenalty={payload=>act('pk_penalty_set',payload)}/><LivePkArena openLobbySignal={pkOpenSignal} teamActive={!!teamSlot} entryTarget={pkEntryTarget} onEntryOpen={()=>setPanel(null)} pk={pk} broadcastId={broadcastId} user={user} isHost={isHost} sourceProgress={media.sourceProgress} guestCount={(state.guests||[]).length} onClearGuests={async()=>Boolean(await act('guests_clear_all'))} pkPenalty={b?.pk_penalty||null} onPkPenalty={payload=>act('pk_penalty_set',payload)}/>{podcastFailed&&<p className="studio-render-notice" role="status">{t('s3.broadcastPage.sharedStudioUnavailable')}</p>}{social&&!preLive&&isHost&&!b.host_away&&!panel&&!chatViewport.typing&&!chromeHidden&&<LiveMediaControls camera={media.camera} mic={media.mic} busy={deviceBusy} connected={connected} micBlocked={state.self?.mic_blocked} onDevice={(kind,enabled)=>device(kind,()=>toggleDevice(kind,enabled))} onSwitchCamera={()=>device('switch',media.switchCamera)} mirrored={Boolean(media.videoFilter?.mirror)} onToggleMirror={handleToggleMirror} onFilters={()=>setFiltersOpen(true)} filterActive={media.videoFilter?.id!=='original'||hasExtraLiveAr(media.videoFilter)} onStage={()=>setPanel('layout')} guestCount={(state.guests||[]).length} pkActive={pkActive} screenSharing={!!media.screenSharing} onScreenShare={handleToggleScreenShare} isGaming={isGaming}/>}{social&&!preLive&&<ChatComponent mediaControls={null} onMusic={canPlayMusic&&connected&&!b.host_away?()=>setPanel('music'):undefined} musicPlaying={!!media.musicPlaying} onGuests={()=>setPanel('guests')} onShare={()=>setPanel('share')} onMore={()=>setPanel('more')} pendingGuests={incomingPendingCount} toolOpen={!!panel} giftEvents={state.giftEvents||[]} onGlobalMessage={()=>setPanel('globalMessage')} onViewport={setChatViewport} mentionTarget={mentionTarget} onMentionConsumed={clearMention} onGift={()=>setPanel('gifts')} people={[{...state.host,user_id:b.host_id},...(state.audience||[]),...(state.guests||[])]} onSelect={selectPerson} id={b.id} expanded={panel==='chat'} onOpen={()=>interact('chat')} onClose={()=>setPanel(null)} canWrite={(isHost||joined)&&!state.self?.chat_muted} onJoin={()=>joinForInteraction({joined,act})} inlineComposer={true} muted={!!state.self?.chat_muted} moderator={canModerate} onModerate={act} actionBusy={busy} draft={draft} onDraft={setDraft} pinnedMessage={state.pinnedMessage||null} slowModeSeconds={Number(b?.slow_mode_seconds||0)} qaEnabled={Boolean(state.qa?.enabled)} onOpenQa={()=>setPanel('interact')} settledCoinDrops={coinDrops.settledDrops} coinDropTierConfigs={coinDropTierConfigs} onOpenCoinDropDetails={coinDrops.setSelectedDropId}/>}
 {!preLive&&<LiveActivityBar state={state} following={channel?.following} pkActive={pkActive} teamPk={teamPk}/>}
 {!preLive&&!chromeHidden&&!pkActive&&<LiveGiftGoalBar goal={b.gift_goal} onClick={()=>setPanel(isHost?'goal':'gifts')}/>}
 {!preLive&&!chromeHidden&&!pkActive&&<LivePollsQaOverlay state={state} canModerate={canModerate} busy={busy} now={now} act={act} onOpenQaSheet={()=>setPanel('interact')} pollPos={studioOverlays.overlays?.poll_pos} onSavePollPos={pos=>void studioOverlays.saveOverlays({poll_pos:pos})}/>}
 {!preLive&&social&&<div className="live-hud-right-rail" data-has-media-rail={isHost&&!b.host_away?'true':undefined}><LiveFloatingHearts ref={heartsRef} broadcastId={b.id} serverLikeCount={effectiveEngagementPoints} isHost={isBroadcastEngagementMod} canLike={!isBroadcastEngagementMod&&!panel&&!chatViewport.typing&&!chromeHidden&&!preLive&&!ended} ended={ended} onOptimisticPointDelta={delta=>setEngagementSummary(prev=>({...(prev||{}),total_points:Number(prev?.total_points??b?.like_count??0)+delta}))} onPointsChange={pts=>setEngagementSummary(prev=>({...(prev||{}),total_points:pts}))}/></div>}
 {!preLive&&<div className="live-top-metrics-bar"><button className="live-presence-bar" onClick={()=>social&&setPanel('audience')} aria-label={t('s3.broadcastPage.openAudience')}><span className="live-audience-faces">{rankedAudience(state.audience).slice(0,3).map(p=><img key={p.user_id} src={p.avatar_url||'/default-avatar.svg'} alt=""/>)}{counts.joined>3&&<small>+{counts.joined-3}</small>}</span><span aria-label={t('s3.broadcastPage.joinedCountAria',{count:social?counts.joined:b.viewer_count})}><Eye size={15}/>{social?counts.joined:b.viewer_count}</span></button>{social&&<button type="button" className="live-engagement-pill" data-testid="live-engagement-heart-btn" aria-label={isBroadcastEngagementMod?(isAr?'سجل تفاعل المشاهدين':'Viewer engagement breakdown'):(isAr?'تفاعل بالإعجاب':'Tap to engage')} onClick={()=>{if(isBroadcastEngagementMod){setPanel('engagement');}else{heartsRef.current?.triggerLike?.();}}}><FamoHeartMark size={14}/><span>{formatEngagementCount(effectiveEngagementPoints)}</span></button>}</div>}
 <div className="live-connection" role="status">{transition?(isHost?t('s3.broadcastPage.preparingLive'):t('s3.broadcastPage.openingLive')):autoReconnecting?(isAr?'جارٍ استعادة اتصال البث تلقائياً…':'Reconnecting live automatically…'):media.status==='reconnecting'?t('s3.broadcastPage.reconnectingMedia'):!connected?(b.state==='preparing'&&!isHost?t('s3.broadcastPage.hostGettingReady'):t('s3.broadcastPage.connectionPaused')):!isHost&&!state.presence?.connected?t('s3.broadcastPage.confirmingPresence'):isGuest?t('s3.broadcastPage.guestSeatConnected'):isHost?(preLive?t('s3.broadcastPage.onlyYouSeePreview'):t('s3.broadcastPage.youAreHosting')):joined?t('s3.broadcastPage.joinedCanChat'):t('s3.broadcastPage.joiningConversation')}{b.state==='reconnecting'&&<span> {Date.parse(b.host_navigation_until)>now?t('s3.broadcastPage.sleepingReturnWithin',{seconds:Math.max(0,Math.ceil((Date.parse(b.host_navigation_until)-now)/1000))}):t('s3.broadcastPage.hostCanReturnIn',{seconds:Math.max(0,Math.ceil((Date.parse(b.disconnect_deadline)-now)/1000))})}</span>}</div>
 {pending.filter(r=>r.user_id===user.id&&r.kind==='invite').slice(0,1).map(r=><div className="live-invitation-banner" role="status" aria-live="polite" key={r.id}><span>{isAr?'لديك دعوة للصعود على مقعد ضيف':'Invited to join stage seat'}</span><div className="live-invitation-banner-actions"><button type="button" className="live-accept" disabled={busy} onClick={()=>void acceptGuestInvite(r.id)}>{isAr?'قبول وصعود الآن':'Accept & Join'}</button><button type="button" className="live-decline" disabled={busy} onClick={()=>void act('guest_decline',{invitationId:r.id})}>{isAr?'رفض':'Decline'}</button></div></div>)}
 <div className="live-primary-controls" data-recovery={!preLive&&social&&!connected?true:undefined}>{isHost&&!preLive&&b.host_away&&(<><p className="live-away-notice" role="status">{t('s3.broadcastPage.awayDevicesOff',{time:clock.text})}</p><button className="live-return-cta" disabled={busy} onClick={()=>act('host_return',{identity:state.self.identity})}>{t('s3.broadcastPage.returnKeepMediaOff')}</button></>)}{!connected&&!['connecting','reconnecting'].includes(media.status)&&<button disabled={busy||transition} onClick={join}>{isHost?t('s3.broadcastPage.retryPreparation'):t('s3.broadcastPage.watchLive')}</button>}{connected&&!media.audio&&<button onClick={media.startAudio}>{t('s3.broadcastPage.enableSound')}</button>}
 {publisher&&connected&&!b.host_away&&(media.intendedCamera&&!media.camera||media.intendedMic&&!media.mic)&&<p className="live-hint">{t('s3.broadcastPage.previousPreferencesHint')}</p>}{publisher&&connected&&preLive&&(!isHost||!b.host_away)&&<><button className={!media.camera?'live-device-off':''} aria-pressed={media.camera} disabled={!!deviceBusy} onClick={()=>device('camera',()=>toggleDevice('camera',!media.camera))}>{media.camera?<Camera/>:<CameraOff/>} {deviceBusy==='camera'?t('s3.broadcastPage.updating'):media.camera?t('s3.broadcastPage.cameraOn'):t('s3.broadcastPage.cameraOff')}</button><button className={!media.mic?'live-device-off':''} aria-pressed={media.mic} disabled={!!deviceBusy||(state.self.mic_blocked&&!media.mic)} onClick={()=>device('mic',()=>toggleDevice('mic',!media.mic))}>{media.mic?<Mic/>:<MicOff/>} {deviceBusy==='mic'?t('s3.broadcastPage.updating'):media.mic?t('s3.broadcastPage.micOn'):t('s3.broadcastPage.micOff')}</button><button disabled={!!deviceBusy||!media.camera} onClick={()=>device('switch',media.switchCamera)}><RefreshCw/>{t('s3.broadcastPage.switch')}</button>{isHost&&<button type="button" data-testid="prelive-mirror-btn" aria-pressed={Boolean(media.videoFilter?.mirror)} disabled={!!deviceBusy||!media.camera} onClick={handleToggleMirror}><FlipHorizontal2/>{isAr?'وضع المرآة':'Mirror'}</button>}</>}
 {isHost&&b.state==='preparing'&&<button className="live-join" disabled={busy||!connected||(!media.camera&&!media.mic)} onClick={()=>act('start')}>{busy?t('s3.broadcastPage.starting'):t('s3.broadcastPage.startLive')}</button>}{isHost&&preLive&&<button className="live-end" disabled={busy} onClick={()=>{setPanel(null);setConfirm(true);}}><PhoneOff size={20}/>{preLive?t('s3.broadcastPage.cancelLive'):t('s3.broadcastPage.endLive')}</button>}</div>
 {chromeHidden&&<button className="live-chrome-toggle" aria-label={chromeHidden?t('s3.broadcastPage.showLiveControls'):t('s3.broadcastPage.hideLiveControls')} aria-pressed={chromeHidden} onClick={()=>setChromeHidden(v=>!v)}><LayoutGrid size={18}/></button>}{audienceView&&<button className="studio-audience-return" onClick={()=>setAudienceView(false)}>{t('s3.broadcastPage.audiencePreviewReturn')}</button>}{(preLive||!social)&&<nav className="live-tools-nav" aria-label={t('s3.broadcastPage.liveToolsAria')}><button onClick={()=>setPanel('more')}>{t('s3.broadcastPage.more')}</button>{canPlayMusic&&<button disabled={!connected||!!b.host_away} onClick={()=>setPanel('music')}><Music size={20}/>{t('s3.broadcastPage.music')}</button>}{publisher&&<button disabled={!connected||!!b.host_away} onClick={()=>setPanel('audio')}><Mic size={20}/>{t('s3.broadcastPage.audio')}</button>}{isHost&&<><button onClick={()=>setPanel('layout')}><LayoutGrid size={20}/>{t('s3.broadcastPage.stage')}</button></>}{social&&!preLive&&<><button onClick={()=>setPanel('guests')}><UserPlus size={20}/>{t('s3.broadcastPage.guests')}{incomingPendingCount>0&&<b>{incomingPendingCount}</b>}</button></>}<button onClick={()=>setPanel('share')}><Share2 size={20}/>{t('s3.broadcastPage.share')}</button></nav>}
 {state.self?.mic_blocked&&<p role="status">{t('s3.broadcastPage.micMutedByModeration')}</p>}{isHost&&b.state==='preparing'&&<p className="live-hint">{t('s3.broadcastPage.cameraMicChoiceHint')}</p>}{preLive&&b.visibility==='private'&&<button onClick={()=>setPanel('guests')}>{t('s3.broadcastPage.chooseWhoCanWatch')}</button>}{isHost&&b.start_requested_at&&b.state==='preparing'&&<p role="status">{t('s3.broadcastPage.confirmingMediaConnection')}</p>}

 {isHost&&b.main_stage_user_id&&<button className="live-reclaim" disabled={busy} onClick={()=>act('stage_reclaim')}>{t('s3.broadcastPage.reclaimMainStage')}</button>}
 <BroadcastToolsSheet classic={true} panel={['share','chat','filters'].includes(panel)?null:panel} onClose={()=>setPanel(null)}><div className="live-action-feedback" role="status">{status}</div>{error&&<p role="alert">{error} <button onClick={refresh}>{t('s3.broadcastPage.refreshStatus')}</button></p>}
 {panel==='gifts'&&<LiveGiftBox state={state} user={user} pk={pk} teamPk={teamPk} initialRecipientId={giftRecipientId} onDelivered={()=>{void refresh();void pk.refresh();void loadEngagementSummary();}} onClose={()=>setPanel(null)}/>}
 {panel==='engagement'&&isBroadcastEngagementMod&&<LiveEngagementPanel broadcastId={b.id} onSelect={selectPerson}/>}
 {panel==='globalMessage'&&(isHost||joined)&&!state.self?.chat_muted&&<LiveGlobalMessage broadcastId={b.id} userId={user.id} onSent={()=>{setPanel(null);void loadEngagementSummary();}}/>}
 {((panel==='audio'&&publisher)||(panel==='music'&&(publisher||canPlayMusic))||(panel==='soundboard'&&publisher))&&<LiveAudioTools key={panel} initialTab={panel==='soundboard'?'soundboard':panel==='music'?'music':'voice'} userId={user.id} media={media} canPlayMusic={canPlayMusic}/>}
 {panel==='goal'&&isHost&&<LiveGiftGoalEditor currentGoal={b.gift_goal} busy={busy} act={act} onClose={()=>setPanel(null)}/>}
 {panel==='interact'&&<LivePollsQaPanel state={state} canModerate={canModerate} busy={busy} act={act} onClose={()=>setPanel(null)}/>}
 {panel==='overlays'&&canModerate&&<LiveStudioOverlaysPanel userId={user.id} overlays={studioOverlays.overlays} saving={studioOverlays.saving} error={studioOverlays.error} onSave={studioOverlays.saveOverlays} onClose={()=>setPanel(null)}/>}
 {panel==='layout'&&isHost&&<BroadcastLayoutControls state={state} busy={busy} act={act} pkActive={pkActive}/>}
 {['studio','more'].includes(panel)&&<ClassicStudioTools pkEntryRef={setPkEntryTarget} onLeave={(connected||media.status==='reconnecting')?leave:undefined} leaveDisabled={busy||transition} chromeHidden={chromeHidden} onToggleChrome={()=>{setChromeHidden(v=>!v);setPanel(null);}} pkDiagnostics={pk.diagnostics} state={state} userId={user.id} media={media} isHost={isHost} publisher={publisher} canPlayMusic={canPlayMusic} canModerate={canModerate} onChatSettings={settings=>act('chat_settings',settings)} onScreenShare={isHost?handleToggleScreenShare:undefined} onChangeVisibility={changeVisibility} visibilityBusy={visibilityBusy} connected={connected} busy={busy} deviceBusy={deviceBusy} preLive={preLive} setPanel={setPanel} setAudienceView={setAudienceView} sessionCover={sessionCover} setSessionCover={setSessionCover} onCamera={()=>device('camera',()=>toggleDevice('camera',!media.camera))} onMic={()=>device('mic',()=>toggleDevice('mic',!media.mic))} onSwitch={()=>device('switch',media.switchCamera)} onToggleMirror={isHost?handleToggleMirror:undefined} onAway={away} onEnd={()=>{setPanel(null);setConfirm(true);}} onOpenTrivia={(canModerate||Boolean(activeTriviaSession?.id))?()=>{setDismissedTriviaSessionId(null);setTriviaMinimized(false);setShowTriviaGame(true);}:undefined} triviaActive={Boolean(activeTriviaSession?.id)} pkActive={pkActive} onAppearance={async value=>{const result=await act('presentation_save',{...value,scope:sessionCover?'session':'channel'});if(!result)throw Error(t('s3.broadcastPage.couldNotSaveAppearance'));await refresh();}}/>}
 {panel==='moderators'&&<ChannelModerators channelId={b.channel_id} onChanged={refresh}/>}
 {panel==='participant'&&<BroadcastParticipantCard person={selectedPerson} state={{...state,guestManagementRestricted:guestRestricted}} isHost={isHost} canModerate={canModerate} busy={busy} act={participantAct} selfId={user.id} onMention={(isHost||joined)&&!state.self?.chat_muted?p=>{setMentionTarget(p);setPanel(null);}:undefined}/>}
 <div hidden={panel!=='audience'}>{panel==='audience'&&canModerate&&<details><summary>{t('s3.broadcastPage.bannedUsers')}</summary><ChannelBans channelId={b.channel_id} broadcastId={b.id}/></details>}{panel==='audience'&&<BroadcastAudience state={state} isHost={isHost} canModerate={canModerate} busy={busy} act={act} onSelect={selectPerson} engagementSummary={engagementSummary}/>}</div>
 <section hidden={panel!=='guests'} className="live-guest-tools">{guestRestricted?<><p role="status">{t('s3.broadcastPage.guestsUnavailableDuringPk')}</p><p>{t('s3.broadcastPage.hostOnlyStage')}</p></>:<>{!isHost&&!isGuest&&<button disabled={busy||!connected||pending.some(r=>r.user_id===user.id&&r.kind==='request')||b.guest_join_mode==='invite_only'} onClick={requestSeat}>{busy?t('s3.broadcastPage.updating'):b.guest_join_mode==='invite_only'?(isAr?'الصعود بالدعوة فقط':'Invite-only stage'):b.guest_join_mode==='open'?(isAr?'صعود مباشر للمنصة':'Join Stage Now'):state.self?.moderator?t('s3.broadcastPage.takeGuestSeat'):joined?t('s3.broadcastPage.requestGuestSeat'):t('s3.broadcastPage.joinAndRequestSeat')}</button>}{isGuest&&<button disabled={busy} onClick={leaveSeat}>{t('s3.broadcastPage.leaveGuestSeatKeepWatching')}</button>}
 {canModerate&&<div className="broadcast-controls mb-2">
  <button type="button" onClick={()=>{const seatUrl=`${window.location.origin}${b.channel_id?'/live/channel/'+b.channel_id:'/live/'+b.id}?joinSeat=1`;void navigator.clipboard?.writeText(seatUrl).then(()=>{setCopiedSeatLink(true);setTimeout(()=>setCopiedSeatLink(false),2500);}).catch(()=>{});}}><Link2 size={15}/><span>{copiedSeatLink?(isAr?'تم نسخ رابط الصعود ✓':'Seat link copied ✓'):(isAr?'نسخ رابط دعوة للمنصة':'Copy Seat Invite Link')}</span></button>
  {isHost&&<button type="button" disabled={busy} onClick={()=>setPanel('layout')}><LayoutGrid size={15}/><span>{isAr?'تخطيط ومقاعد':'Stage & Seats'}</span></button>}
 </div>}
 {canModerate&&<h2>{t('s3.broadcastPage.requests')}</h2>}{canModerate&&!pending.some(r=>r.kind==='request')&&<p>{t('s3.broadcastPage.noPendingRequests')}</p>}{pending.filter(r=>r.kind==='request').map(r=>{const expSec=r.expires_at?Math.max(0,Math.ceil((Date.parse(r.expires_at)-now)/1000)):null;return <article className="live-request" key={r.id}><button className="live-request-identity" onClick={()=>selectPerson(r)}><img src={(state.audience||[]).find(p=>p.user_id===r.user_id)?.avatar_url||'/default-avatar.svg'} alt=""/><strong>{r.name}</strong></button><small>{t('s3.broadcastPage.guestRequestLabel')}{expSec!==null?` · ${formatLiveDuration(expSec)}`:''}</small><div className="broadcast-controls">{(canModerate&&r.kind==='request'||!isHost&&r.user_id===user.id&&r.kind==='invite')&&<><button className="live-accept" disabled={busy} onClick={()=>act('guest_accept',{invitationId:r.id,skipContextCheck:canModerate&&r.kind==='request'})}>{t('s3.broadcastPage.accept')}</button><button className="live-decline" disabled={busy} onClick={()=>act('guest_decline',{invitationId:r.id})}>{t('s3.broadcastPage.decline')}</button></>}{(canModerate||r.user_id===user.id)&&<button disabled={busy} onClick={()=>act('guest_cancel',{invitationId:r.id})}>{t('s3.broadcastPage.cancel')}</button>}</div></article>;})}
 {(canModerate||pending.some(r=>r.kind==='invite'&&r.user_id===user.id))&&<h2>{t('s3.broadcastPage.invitations')}</h2>}{pending.filter(r=>r.kind==='invite').map(r=>{const expSec=r.expires_at?Math.max(0,Math.ceil((Date.parse(r.expires_at)-now)/1000)):null;return <article className="live-request" key={r.id}><strong>{r.name}</strong>{expSec!==null&&<small>{formatLiveDuration(expSec)}</small>}{r.user_id===user.id?<div className="broadcast-controls"><button className="live-accept" disabled={busy} onClick={()=>void acceptGuestInvite(r.id)}>{t('s3.broadcastPage.acceptInvitation')}</button><button className="live-decline" disabled={busy} onClick={()=>act('guest_decline',{invitationId:r.id})}>{t('s3.broadcastPage.decline')}</button></div>:<button disabled={busy} onClick={()=>act('guest_cancel',{invitationId:r.id})}>{t('s3.broadcastPage.cancelInvitation')}</button>}</article>;})}
 {canModerate&&(isHost||b.visibility!=='private')&&<div className="live-invite-mode-tabs" data-testid="guests-invite-mode-tabs" role="tablist" aria-label={isAr?'نوع الدعوة':'Invitation type'}>
  <button type="button" role="tab" data-testid="guests-tab-seat" aria-selected={guestInviteTab==='seat'} data-kind="seat" onClick={()=>setGuestInviteTab('seat')}><UserPlus size={14}/><span>{isAr?'دعوة لمقعد ضيف':'Invite to Stage Seat'}</span></button>
  <button type="button" role="tab" data-testid="guests-tab-watch" aria-selected={guestInviteTab==='watch'} data-kind="watch" onClick={()=>setGuestInviteTab('watch')}><Eye size={14}/><span>{isAr?'دعوة للمشاهدة فقط':'Invite to Watch'}</span></button>
 </div>}
 {canModerate&&panel==='guests'&&guestInviteTab==='seat'&&<LiveStageDiscovery state={state} busy={busy} act={act} onSelect={selectPerson}/>}
 {canModerate&&guestInviteTab==='seat'&&<section className="live-invite-split-card" data-kind="seat" data-testid="guests-invite-seat-card">
  <div className="live-invite-split-head"><UserPlus size={15}/><span>{isAr?'دعوة للصعود على مقعد ضيف':'Invite to Stage Seat (Guest)'}</span></div>
  <p className="live-invite-split-desc">{isAr?'يرسل دعوة مباشرة للصعود إلى المنصة بالصوت والكاميرا على أحد المقاعد.':'Invites a user directly to join an on-stage guest seat with mic/camera.'}</p>
  <CollaborationUserSearch disabled={busy||(state.guests||[]).length>=Math.max(1,Math.min(podcast?5:8,Number(b.max_guest_seats||(podcast?3:4))))} onSelect={person=>void inviteUserToSeat(person)}/>
  {seatInviteStatus?.text&&<div className="live-invite-status-pill" data-type={seatInviteStatus.type} role="status">{seatInviteStatus.text}</div>}
 </section>}
 {canModerate&&(isHost||b.visibility!=='private')&&guestInviteTab==='watch'&&<section className="live-invite-split-card" data-kind="watch" data-testid="guests-invite-watch-card">
  <div className="live-invite-split-head"><Eye size={15}/><span>{isAr?'دعوة لمشاهدة البث فقط (بدون مقعد)':'Invite to Watch Live (Viewer Only)'}</span></div>
  <p className="live-invite-split-desc">{b.visibility==='private'?(isAr?'يرسل إشعار دعوة للمشاهدة ويمنحه صلاحية دخول البث الخاص دون إجباره على الصعود لمقعد.':'Sends a watch notification & grants private access without a stage seat.'):(isAr?'يرسل إشعار دعوة لمشاهدة البث كمشاهد فقط بدون دعوته لمقعد ضيف.':'Sends a watch-only invitation without inviting onto a guest seat.')}</p>
  <CollaborationUserSearch selectOnly disabled={watchInviteBusy} onSelect={person=>void inviteUserToWatch(person)}/>
  {watchInviteStatus?.text&&<div className="live-invite-status-pill" data-type={watchInviteStatus.type} role="status">{watchInviteStatus.text}</div>}
 </section>}
 {canModerate&&<h2>{t('s3.broadcastPage.onStage')} ({(state.guests||[]).length}/{Math.max(1,Math.min(podcast?5:8,Number(b.max_guest_seats||(podcast?3:4))))})</h2>}
 {isHost&&(state.guests||[]).length>0&&<div className="broadcast-controls mb-2">
  <button type="button" disabled={busy} onClick={()=>void act('guests_mute_all')}><VolumeX size={14}/><span>{isAr?'كتم كل الضيوف':'Mute All Guests'}</span></button>
  <button type="button" className="live-decline" disabled={busy} onClick={()=>void act('guests_clear_all')}><span>{isAr?'إنزال كل الضيوف':'Clear All Guests'}</span></button>
 </div>}
 {canModerate&&(state.guests||[]).map(g=>{const turnRem=g.seat_expires_at?Math.max(0,Math.ceil((Date.parse(g.seat_expires_at)-now)/1000)):null;return <article className="live-request" key={g.user_id}><strong>{g.seat?`#${g.seat} `:''}{g.name}</strong><small>{g.connected?t('s3.broadcastPage.connected'):t('s3.broadcastPage.connecting')}{g.moderator?` · ${t('s3.broadcastPage.moderatorBadge')}`:''}{g.audio_only?(isAr?' · صوتي فقط':' · Audio only'):''}{turnRem!==null?` · ⏱ ${formatLiveDuration(turnRem)}`:''}</small>{canModerate&&(isHost||!g.moderator)&&<div className="broadcast-controls"><button disabled={busy} onClick={()=>act('guest_remove',{userId:g.user_id})}>{t('s3.broadcastPage.removeSeat')}</button><button disabled={busy} onClick={()=>act(g.mic_blocked?'guest_allow_mic':'guest_mute',{userId:g.user_id})}>{g.mic_blocked?t('s3.broadcastPage.allowMicUse'):t('s3.broadcastPage.muteMic')}</button><button disabled={busy} onClick={()=>act(g.camera_blocked?'guest_camera_allow':'guest_camera_block',{userId:g.user_id})}>{g.camera_blocked?(isAr?'فتح الكاميرا':'Allow Cam'):(isAr?'إغلاق الكاميرا':'Block Cam')}</button><button disabled={busy} onClick={()=>act('guest_audio_mode',{userId:g.user_id,enabled:!g.audio_only})}>{g.audio_only?(isAr?'فيديو+صوت':'Enable Video'):(isAr?'صوتي فقط':'Audio Only')}</button>{isHost&&<>{b.main_stage_user_id===g.user_id?<span>{t('s3.broadcastPage.onMainStage')}</span>:<button disabled={busy||!g.connected||!b.host_connected||b.host_away} onClick={()=>act('stage_delegate',{userId:g.user_id})}>{t('s3.broadcastPage.giveMainStage')}</button>}<button disabled={busy} onClick={()=>act('guest_set_turn',{userId:g.user_id,seconds:turnRem!==null?null:180})}>{turnRem!==null?(isAr?'إلغاء المؤقت':'Clear Timer'):(isAr?'مؤقت 3 د':'3m Timer')}</button><button disabled={busy} onClick={()=>act('moderator_set',{userId:g.user_id,enabled:!g.moderator,permanent:true})}>{g.moderator?t('s3.broadcastPage.removeChannelModerator'):t('s3.broadcastPage.makeChannelModerator')}</button></>}</div>}</article>;})}
 {isHost&&b.main_stage_user_id&&<button className="live-reclaim" disabled={busy} onClick={()=>act('stage_reclaim')}>{t('s3.broadcastPage.reclaimMainStage')}</button>}{isHost&&b.visibility==='private'&&<><h2>{t('s3.broadcastPage.privateAccess')}</h2><CollaborationUserSearch selectOnly disabled={busy} onSelect={person=>act('allow',{userId:person.id})}/>{(state.access||[]).map(p=><div key={p.user_id}>{p.name} <button disabled={busy} onClick={()=>act('revoke',{userId:p.user_id})}>{t('s3.broadcastPage.revokeAccess')}</button></div>)}</>}
 </>}</section></BroadcastToolsSheet><ContentShareDialog open={panel==='share'} onOpenChange={open=>{if(!open)setPanel(null);}} content={{kind:'live',id:b.channel_id||b.id}}>{social&&['live','reconnecting'].includes(b.state)&&<LiveBulkInvites broadcastId={b.id} onInviteUser={inviteUserToWatch} directInviteBusy={watchInviteBusy} directInviteStatus={watchInviteStatus} isPrivate={b.visibility==='private'}/>}</ContentShareDialog>
 </></>}
 {!panel&&<div className="live-action-feedback" role="status">{status}</div>}{!panel&&!error&&pkNotice&&<div className="live-floating-error" data-testid="pk-availability-notice" role="status"><span>{pkNotice}</span><button type="button" className="live-floating-error-close" aria-label={t('common.close',{defaultValue:'Close'})} onClick={()=>setPkNotice('')}><X size={14}/></button></div>}{!panel&&error&&<div className="live-floating-error" role="status"><span>{error}</span><button type="button" onClick={()=>{clearError();void refresh();}}>{t('s3.broadcastPage.refreshStatus')}</button><button type="button" className="live-floating-error-close" aria-label={t('common.close',{defaultValue:'Close'})} onClick={clearError}><X size={14}/></button></div>}{syncError&&<p className="live-sync-warning" role="status">{syncError} <button onClick={refresh}>{t('s3.broadcastPage.sync')}</button></p>}{media.error&&<p role="alert">{media.error}</p>}{social&&!ended&&!realtime&&!syncError&&<small className="live-hint">{t('s3.broadcastPage.reconnectingUpdatesHint')}</small>}
 <AlertDialog open={confirm} onOpenChange={open=>{if(!endLock.current)setConfirm(open);}}><AlertDialogContent className="live-end-dialog"><AlertDialogHeader><AlertDialogTitle>{preLive?t('s3.broadcastPage.cancelThisLiveQuestion'):t('s3.broadcastPage.endYourLiveQuestion')}</AlertDialogTitle><AlertDialogDescription>{t('s3.broadcastPage.endBroadcastForEveryone')}</AlertDialogDescription></AlertDialogHeader>{error&&<p role="alert">{error}</p>}<AlertDialogFooter><AlertDialogCancel disabled={ending}>{t('s3.broadcastPage.cancel')}</AlertDialogCancel><AlertDialogAction className="live-end-confirm" disabled={ending} onClick={e=>{e.preventDefault();void end();}}>{ending?t('s3.broadcastPage.ending'):t('s3.broadcastPage.endLive')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 <AlertDialog open={screenShareUnsupportedOpen} onOpenChange={setScreenShareUnsupportedOpen}><AlertDialogContent className="live-end-dialog" dir={isAr?'rtl':'ltr'}><AlertDialogHeader><AlertDialogTitle>{isAr?'مشاركة شاشة اللعبة على الهاتف':'Game Screen Share on Mobile'}</AlertDialogTitle><AlertDialogDescription>{isAr?'متصفح الهاتف يمنع التقاط شاشة الألعاب والتطبيقات الأخرى (قيود المتصفح على Android و iOS). لمشاركة شاشة اللعبة مباشرة الآن افتح البث من متصفح الكمبيوتر (Chrome/Edge)، وسيتم دعم مشاركة شاشة الهاتف كاملة داخل تطبيق فامو الرسمي قريباً، مع إمكانية إظهار الكاميرا الدائرية القابلة للسحب وتغيير الحجم.':'Mobile web browsers block system-wide screen capture (getDisplayMedia). To share your live game screen now, start the broadcast from Desktop Chrome/Edge; full phone screen capture will also be supported inside the Famo Mobile App (with the draggable pinch-to-zoom circular camera bubble).'}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogAction onClick={()=>setScreenShareUnsupportedOpen(false)}>{isAr?'فهمت':'Got it'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 {(feed.destinationVisual||location.state?.feedPoster&&!connected)&&feed.status!=='neutral'&&<section className="live-feed-destination" aria-label={t('s3.broadcastPage.selectedLiveAria')}><img src={liveArtwork(feed.destinationVisual||location.state.feedPoster)} alt=""/><div><strong>{(feed.destinationVisual||location.state.feedPoster)?.name||t('s3.broadcastPage.liveFallbackName')}</strong><small role="status">{t('s3.broadcastPage.connecting')}</small></div></section>}
 {feed.status==='neutral'?<section className="live-feed-neutral" role="status"><strong>{t('s3.broadcastPage.liveUnavailable')}</strong><p>{feed.message}</p><div><button onClick={feed.previous}>{t('s3.broadcastPage.previousLive')}</button><button onClick={feed.retry}>{t('s3.broadcastPage.retryHandoff')}</button><button onClick={feed.next}>{t('s3.broadcastPage.nextLive')}</button><Link to="/live">{t('s3.broadcastPage.backToLive')}</Link></div></section>:feed.message&&<p className="live-feed-message" role="status">{feed.message}</p>}
 </main>
 {b&&!ended&&!pkActive&&Boolean(activeTriviaSession?.id)&&!showTriviaGame?(
  <button
   type="button"
   data-testid="broadcast-trivia-live-pill"
   onClick={()=>{
    setDismissedTriviaSessionId(null);
    setTriviaMinimized(false);
    setShowTriviaGame(true);
   }}
   className="fixed top-[108px] end-3 z-[75] inline-flex items-center gap-1.5 rounded-full bg-slate-950/[0.92] border border-violet-400/55 px-2.5 py-1.5 text-xs font-black text-white shadow-lg hover:bg-slate-800 transition active:scale-95"
  >
   <TriviaGameIcon className="w-5 h-5" live />
   <span>{t('s2.gamesLobby.triviaName',{defaultValue:'Dash Quiz'})}</span>
   <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
    {t('s2.gamesLobby.live',{defaultValue:'LIVE'})}
   </span>
  </button>
 ):null}
 {b&&!ended?(
  <TriviaGame
   key={`broadcast_trivia:${user?.id||'guest'}:${broadcastId}`}
   surface="broadcast"
   inlineStage
   open={showTriviaGame&&!pkActive}
   minimized={triviaMinimized}
   onMinimizeChange={setTriviaMinimized}
   onSessionChange={setActiveTriviaSession}
   autoOpenSetup={triviaAutoOpenSetup}
   onClose={(closedId)=>{
    const sid=closedId||activeTriviaSessionRef.current?.id||null;
    if(sid)setDismissedTriviaSessionId(String(sid));
    setShowTriviaGame(false);
    setTriviaMinimized(false);
    setTriviaAutoOpenSetup(false);
   }}
   broadcastId={broadcastId}
   user={user}
   canModerate={canModerate}
   userCoins={broadcastUserCoins}
   onCoinsUpdated={refreshTriviaWallet}
   isVIP={false}
  />
 ):null}
 <CoinDropOverlay drops={coinDrops.activeDrops} surface="broadcast" userId={user?.id} nowMs={coinDrops.nowMs} claimingDropId={coinDrops.claimingDropId} hiddenRainDropIds={coinDrops.hiddenRainDropIds} tierConfigs={coinDropTierConfigs} onClaim={coinDrops.claimDrop} onOpenDetails={coinDrops.setSelectedDropId} onDismissRain={coinDrops.dismissRain}/>
 <CoinDropDetailsModal drop={coinDrops.selectedDrop} tierConfigs={coinDropTierConfigs} open={Boolean(coinDrops.selectedDrop)} onOpenChange={(open)=>{if(!open)coinDrops.setSelectedDropId(null);}}/>
 </GiftAudioProvider>;
}
