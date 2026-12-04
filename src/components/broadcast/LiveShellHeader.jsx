import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {ChevronDown,Settings2,Heart,Bookmark,X,Globe,Link2,Lock,Coffee,Square,Loader2} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {GiftAudioControlPill} from '@/contexts/GiftAudioContext';

const VISIBILITY_CHOICES=[
 {id:'public',Icon:Globe,ar:'عام',en:'Public',arHelp:'يظهر في صفحة البث المباشر الرئيسية والجميع يستطيع الدخول والمشاهدة.',enHelp:'Listed in Live Discovery so anyone can find and join.'},
 {id:'unlisted',Icon:Link2,ar:'غير مدرج',en:'Unlisted',arHelp:'لا يظهر في البحث أو القائمة العامة، ولا يدخله إلا من يملك الرابط أو الدعوة.',enHelp:'Hidden from discovery; only people with the direct link can join.'},
 {id:'private',Icon:Lock,ar:'خاص',en:'Private',arHelp:'مغلق ولا يدخله إلا المصرّح لهم أو من تدعوهم شخصيًا.',enHelp:'Invite-only; locked to people you explicitly invite.'},
];

export default function LiveShellHeader({b,state,isHost,ended,connected,media,clock,setPanel,selectPerson,compact=false,channel,relationshipBusy,onRelationship,onRequestEnd,onRequestLeave,onChangeVisibility,onToggleAway,visibilityBusy=false,pkActive=false}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const [menuOpen,setMenuOpen]=useState(false);
 const controlsRef=useRef(null);
 const currentVis=b?.visibility||'public';
 const activeVisMeta=VISIBILITY_CHOICES.find(v=>v.id===currentVis)||VISIBILITY_CHOICES[0];

 useEffect(()=>{
  if(!menuOpen)return;
  const onDown=e=>{if(controlsRef.current&&!controlsRef.current.contains(e.target))setMenuOpen(false);};
  const onKey=e=>{if(e.key==='Escape')setMenuOpen(false);};
  document.addEventListener('pointerdown',onDown);
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('pointerdown',onDown);document.removeEventListener('keydown',onKey);};
 },[menuOpen]);

 const hudStatus=media.quality?t('s3.studioTools.quality_'+media.quality,{defaultValue:media.quality}):media.status?t('s3.studioTools.status_'+media.status,{defaultValue:media.status}):'';
 const qualityTone=!connected?'offline':(media.quality==='poor'?'poor':'good');
 const liveStateTag=ended?'ended':b?.host_away?'away':b?.state==='live'?'live':'other';
 const timerLabelText=ended?t('s3.shellHeader.offline'):b?.host_away?t('s3.shellHeader.away'):b?.state==='live'?t('s3.shellHeader.live'):b?.state==='reconnecting'?t('s3.shellHeader.reconnecting'):t('s3.shellHeader.not_live');

 return <header className="live-unified-topbar" data-compact={compact||undefined}>
  <div className="live-topbar-identity">
   <Link to="/live" className="live-minimize-btn" aria-label={isAr?'تصغير البث':'Minimize live'} title={isAr?'تصغير البث':'Minimize live'}><ChevronDown size={18}/></Link>
   {b&&<button type="button" className="live-host-chip" onClick={()=>selectPerson({...state.host,user_id:b.host_id})}>
    <img className="broadcast-avatar" src={state.host.avatar_url||'/default-avatar.svg'} alt=""/>
    <span className="live-host-chip-text">
     <strong className="live-host-chip-name">{state.host.name}</strong>
     {b.title&&<small className="live-host-chip-title" dir="auto">{b.title}</small>}
    </span>
   </button>}
   {b&&compact&&!isHost&&channel&&onRelationship&&<div className="live-header-relationships">
    <button type="button" aria-label={channel.following?t('s3.shellHeader.unfollow_creator'):t('s3.shellHeader.follow_creator')} title={channel.following?t('s3.shellHeader.following'):t('s3.shellHeader.follow_creator')} aria-pressed={!!channel.following} disabled={relationshipBusy} onClick={()=>onRelationship(true)}><Heart size={15}/></button>
    <button type="button" aria-label={channel.favorite?t('s3.shellHeader.unsave_live'):t('s3.shellHeader.save_live')} title={channel.favorite?t('s3.shellHeader.saved'):t('s3.shellHeader.save_live')} aria-pressed={!!channel.favorite} disabled={relationshipBusy} onClick={()=>onRelationship(false)}><Bookmark size={15}/></button>
   </div>}
  </div>
  <div className="live-topbar-controls" ref={controlsRef}>
   <span className="live-hud-quality" data-quality={qualityTone} aria-label={hudStatus} title={hudStatus}>●</span>
   {b&&<button
    type="button"
    className="live-timer-trigger"
    data-live-state={liveStateTag}
    aria-expanded={isHost&&!ended?menuOpen:undefined}
    aria-haspopup={isHost&&!ended?'dialog':undefined}
    disabled={!isHost||ended}
    onClick={()=>{if(isHost&&!ended)setMenuOpen(v=>!v);}}
    title={isHost&&!ended?(isAr?'تحكم سريع بالبث والخصوصية':'Quick Live controls & privacy'):timerLabelText}
   >
    {!ended&&<span className="live-timer-dot" aria-hidden="true"/>}
    <span>{timerLabelText}</span>
    <small aria-label={clock.away?t('s3.shellHeader.away_time_remaining'):t('s3.shellHeader.live_elapsed_time')}>{clock.text}</small>
    {isHost&&!ended&&<span className="live-timer-vis-pill" title={isAr?activeVisMeta.ar:activeVisMeta.en}><activeVisMeta.Icon size={11}/></span>}
   </button>}
   {isHost&&!ended&&!compact&&<button type="button" className="live-studio-gear-btn" aria-label={t('s3.shellHeader.studio_tools')} onClick={()=>setPanel('studio')}><Settings2 size={17}/></button>}
   {b&&!ended&&<div className={compact?'live-topline-audio':'pointer-events-auto'}><GiftAudioControlPill compact className="!min-h-0 !h-8 !px-2 !py-0 !rounded-full data-[muted=true]:!bg-rose-950/90 data-[muted=true]:!border-rose-400/60 data-[gift-audio-state=personal-unmuted]:!bg-amber-950/90 data-[gift-audio-state=personal-unmuted]:!border-amber-400/60"/></div>}
   {b&&!ended&&(isHost?onRequestEnd:onRequestLeave)&&<button type="button" className="live-exit-btn" data-host-end={isHost||undefined} onClick={()=>{setMenuOpen(false);(isHost?onRequestEnd:onRequestLeave)();}} aria-label={isHost?t('s3.broadcastPage.endLive'):t('s3.broadcastPage.leaveLive')} title={isHost?t('s3.broadcastPage.endLive'):t('s3.broadcastPage.leaveLive')}><X size={16}/></button>}
   {isHost&&!ended&&menuOpen&&<div className="live-timer-popover" role="dialog" aria-label={isAr?'قائمة التحكم السريع':'Quick Live controls'}>
    <div className="live-popover-head">
     <span>{isAr?'خصوصية البث الحالي':'Current Live Privacy'}</span>
     {visibilityBusy&&<Loader2 size={14} className="live-spin text-sky-400"/>}
    </div>
    <div className="live-vis-switch" role="group" aria-label={isAr?'تبديل خصوصية البث':'Switch visibility'}>
     {VISIBILITY_CHOICES.map(({id,Icon,ar,en})=><button
      key={id}
      type="button"
      className="live-vis-btn"
      aria-pressed={currentVis===id}
      disabled={visibilityBusy||(pkActive&&id!==currentVis)}
      onClick={()=>onChangeVisibility?.(id)}
     >
      <Icon size={14}/>
      <span>{isAr?ar:en}</span>
     </button>)}
    </div>
    <div className="live-visibility-helper">
     {pkActive
       ?(isAr?'لا يمكن تغيير الخصوصية أثناء معركة PK النشطة.':'Visibility is locked while a PK battle is active.')
       :(isAr?activeVisMeta.arHelp:activeVisMeta.enHelp)}
    </div>
    <div className="live-popover-actions">
     {onToggleAway&&<button type="button" className="live-popover-action" onClick={()=>{setMenuOpen(false);onToggleAway();}}>
      <Coffee size={14}/>
      <span>{b?.host_away?(isAr?'العودة للبث':'Return Live'):(isAr?'استراحة مؤقتة':'Step Away')}</span>
     </button>}
     {onRequestEnd&&<button type="button" className="live-popover-end" onClick={()=>{setMenuOpen(false);onRequestEnd();}}>
      <Square size={13}/>
      <span>{isAr?'إنهاء البث':'End Live'}</span>
     </button>}
    </div>
   </div>}
  </div>
 </header>;
}
