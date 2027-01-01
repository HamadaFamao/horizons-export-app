import LiveVideoFilters from './LiveVideoFilters';
import {readVideoFilter,saveVideoFilter} from '@/lib/liveVideoFilter';
import {isProArStudioEnabled} from '@/lib/proArEngine';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Calendar,Camera,CameraOff,ChevronDown,ChevronUp,Coins,Crown,Film,FlipHorizontal2,Gamepad2,Globe,Image as ImageIcon,LayoutGrid,Link2,Lock,Mic,MicOff,MonitorUp,Music,Plus,Radio,RefreshCw,Eye,Settings2,ShieldCheck,Sparkles,Store,Wallet,Wand2,X} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {createLivePractice} from '@/lib/livePractice';
import {formatLiveDuration} from '@/lib/liveUx';
import {resolveVisibleSeatCount,SIDE_RAIL_LAYOUTS} from '@/lib/broadcastStageLayout';
import StageLayoutPicker from './StageLayoutPicker';
import PodcastStudio from './PodcastStudio';
import {studioPresentation,studioPresets,studioShots} from '@/lib/liveStudioPresentation';
import BroadcastToolsSheet from './BroadcastToolsSheet';
import MusicLibraryManager from '@/components/audio/MusicLibraryManager';
import CreatorMonetizationPanel from '@/components/monetization/CreatorMonetizationPanel';
import CelebrityAdEligibilityPanel from '@/components/family/CelebrityAdEligibilityPanel';
import AiVideoGeneratorModal from '@/components/studio/AiVideoGeneratorModal';
import './invisible-studio.css';
import './live-shell.css';
import './live-phase55a.css';
import './live-stage-layouts-55b.css';

const PREP_STUDIOS=[
 {id:'live',ar:'بث مباشر',en:'Live',Icon:Radio},
 {id:'podcast',ar:'بودكاست',en:'Podcast',Icon:Mic},
 {id:'gaming',ar:'ألعاب',en:'Gaming',Icon:Gamepad2},
 {id:'music',ar:'صوت وموسيقى',en:'Music',Icon:Music},
 {id:'create',ar:'فيديو ولحظات',en:'Create',Icon:Film},
 {id:'earnings',ar:'الأرباح والمتجر',en:'Earnings & Store',Icon:Coins},
];

// No LiveKit connection or server session exists in this local rehearsal.
export default function LivePreparation({title,onTitleChange,category='',onCategoryChange,visibility,onVisibilityChange,facing,ready,busy,error,children,onStart,onClose,onSchedule,avatar,userId,initialStudio=''}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const [preview,setPreview]=useState({camera:false,mic:false,stream:null,pending:false,error:''}),[practice,setPractice]=useState(false),[practiceSeconds,setPracticeSeconds]=useState(0),[micLevel,setMicLevel]=useState(0),[countdown,setCountdown]=useState(null),[titleNeeded,setTitleNeeded]=useState(false),[audience,setAudience]=useState(false),[panel,setPanel]=useState(null),[filterStartTab,setFilterStartTab]=useState(()=>isProArStudioEnabled()?'ar':'beauty'),[layout,setLayout]=useState('solo'),[maxGuestSeats,setMaxGuestSeats]=useState(()=>initialStudio==='podcast'?3:4),[presentation,setPresentation]=useState(()=>studioPresentation({mode:initialStudio==='podcast'?'podcast':'classic'})),[studioFailed,setStudioFailed]=useState(false),[aiModalOpen,setAiModalOpen]=useState(false);
 const [activeStudio,setActiveStudio]=useState(()=>PREP_STUDIOS.some(s=>s.id===initialStudio)?initialStudio:'live');
 const [setupCollapsed,setSetupCollapsed]=useState(false);
 const [showCelebrityProgram,setShowCelebrityProgram]=useState(false);
 const filtersOpen=panel==='filters',setFiltersOpen=next=>setPanel(current=>(typeof next==='function'?next(current==='filters'):next)?'filters':null);
 const fallback=useCallback(()=>setStudioFailed(true),[]);
 const localTrack=useMemo(()=>preview.stream?{attach(element){element.srcObject=preview.stream;return element;},detach(element){element.srcObject=null;}}:null,[preview.stream]);
 const localState={broadcast:{host_id:'local',title,stage_layout:layout,max_guest_seats:maxGuestSeats,stage_presentation:presentation,state:'preparing'},host:{name:t('s3.preparation.you'),avatar_url:avatar},hostIdentity:'local-camera',guests:[]};
 const controller=useRef(null),video=useRef(null),starting=useRef(false),initialFacing=useRef(facing),titleInputRef=useRef(null);

 useEffect(()=>{
  const normalized=String(initialStudio||'').trim().toLowerCase();
  if(!PREP_STUDIOS.some(s=>s.id===normalized))return;
  setActiveStudio(normalized);
  if(normalized==='podcast'){
   setStudioFailed(false);
   setPresentation(p=>({...p,mode:'podcast'}));
   onCategoryChange?.(isAr?'بودكاست':'Podcast');
  }else if(normalized==='gaming'){
   setPresentation(p=>({...p,mode:'classic'}));
   onCategoryChange?.(isAr?'ألعاب':'Games');
  }else if(normalized==='music'){
   setPresentation(p=>({...p,mode:'classic'}));
   onCategoryChange?.(isAr?'موسيقى':'Music');
  }else if(normalized==='live'){
   setPresentation(p=>({...p,mode:'classic'}));
  }
 },[initialStudio]); // eslint-disable-line react-hooks/exhaustive-deps

 const selectStudioTab=id=>{
  setActiveStudio(id);
  if(id==='podcast'){
   setStudioFailed(false);
   setPresentation(p=>({...p,mode:'podcast'}));
   setMaxGuestSeats(v=>(v===4||v>5?3:v));
   onCategoryChange?.(isAr?'بودكاست':'Podcast');
  }else if(id==='live'){
   setPresentation(p=>({...p,mode:'classic'}));
   setMaxGuestSeats(v=>(v===3?4:v));
   if(['بودكاست','podcast'].includes(String(category||'').trim().toLowerCase()))onCategoryChange?.('');
  }else if(id==='gaming'){
   setPresentation(p=>({...p,mode:'classic'}));
   onCategoryChange?.(isAr?'ألعاب':'Games');
  }else if(id==='music'){
   setPresentation(p=>({...p,mode:'classic'}));
   onCategoryChange?.(isAr?'موسيقى':'Music');
   setPanel('music-lib');
  }else if(id==='create'){
   setPanel('create-tools');
  }else if(id==='earnings'){
   setPanel('earnings');
  }
 };

 useEffect(()=>{const c=createLivePractice({mediaDevices:navigator.mediaDevices,document,onChange:patch=>setPreview(s=>({...s,...patch}))});controller.current=c;void c.setVideoFilter(readVideoFilter(userId));void c.open({camera:true,mic:false,cameraFacing:initialFacing.current});return()=>{c.dispose();controller.current=null;};},[]); // Opening Studio asks permission once; never re-open on foreground.
 useEffect(()=>{if(video.current)video.current.srcObject=preview.stream;},[preview.stream]);
 useEffect(()=>{
  if(!practice){setPracticeSeconds(0);return;}
  const id=setInterval(()=>setPracticeSeconds(s=>s+1),1000);
  return()=>clearInterval(id);
 },[practice]);
 useEffect(()=>{
  if(!preview.mic||!preview.stream){setMicLevel(0);return;}
  const tracks=preview.stream.getAudioTracks();
  if(!tracks.length||typeof window==='undefined')return;
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(!Ctx)return;
  let ctx=null,src=null,timer=null;
  try{
   ctx=new Ctx();
   if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
   const analyser=ctx.createAnalyser();
   analyser.fftSize=256;
   src=ctx.createMediaStreamSource(new MediaStream([tracks[0]]));
   src.connect(analyser);
   const data=new Uint8Array(analyser.frequencyBinCount);
   timer=setInterval(()=>{
    analyser.getByteTimeDomainData(data);
    let sum=0;
    for(let i=0;i<data.length;i++){const v=(data[i]-128)/128;sum+=v*v;}
    const rms=Math.sqrt(sum/data.length);
    setMicLevel(Math.min(100,Math.round(rms*280)));
   },120);
  }catch{setMicLevel(0);}
  return()=>{clearInterval(timer);try{src?.disconnect();}catch{}try{void ctx?.close();}catch{}};
 },[preview.mic,preview.stream]);
 const device=(camera,mic,cameraFacing=preview.facing||facing)=>controller.current?.open({camera,mic,cameraFacing});
 const handleTogglePrepMirror=useCallback(()=>{
  const cur=preview.videoFilter||{id:'original',intensity:0};
  const next={...cur,mirror:!cur.mirror};
  saveVideoFilter(userId,next);
  void controller.current?.setVideoFilter(next);
 },[preview.videoFilter,userId]);
 const executeStart=useCallback(async()=>{
  if(starting.current||busy||!ready)return;
  starting.current=true;
  const devices={camera:preview.camera,mic:preview.mic,facing:preview.facing||facing,layout,maxGuestSeats,presentation,videoFilter:preview.videoFilter,studio:activeStudio,category};
  controller.current?.stop();
  try{await onStart(devices);}finally{starting.current=false;}
 },[busy,ready,preview.camera,preview.mic,preview.facing,preview.videoFilter,facing,layout,maxGuestSeats,presentation,activeStudio,category,onStart]);
 useEffect(()=>{
  if(countdown===null)return;
  if(countdown<=0){setCountdown(null);void executeStart();return;}
  const timer=setTimeout(()=>setCountdown(c=>(c===null?null:c-1)),850);
  return()=>clearTimeout(timer);
 },[countdown,executeStart]);
 const start=()=>{
  if(starting.current||busy||!ready||countdown!==null)return;
  if(!title.trim()){
   setTitleNeeded(true);
   setSetupCollapsed(false);
   setAudience(false);
   setPractice(false);
   setTimeout(()=>titleInputRef.current?.focus(),40);
   return;
  }
  setTitleNeeded(false);
  void executeStart();
 };
 const previewErrorText=preview.error==='Camera or microphone unavailable. Check permission and try again.'?t('s3.preparation.device_unavailable'):preview.error;
 const visibilityLabel=t('s3.preparation.visibility_'+visibility,{defaultValue:visibility});
 const visibilityOptions=[
  {id:'public',ar:'عام',en:'Public',Icon:Globe},
  {id:'unlisted',ar:'غير مدرج',en:'Unlisted',Icon:Link2},
  {id:'private',ar:'خاص',en:'Private',Icon:Lock},
 ];
 const previewSeatCount=presentation.mode!=='podcast'?resolveVisibleSeatCount(layout,maxGuestSeats):0;
 const previewTotalTiles=1+previewSeatCount;
 const previewGuestCount=Math.max(1,previewSeatCount);
 return <section className="invisible-studio preparation-studio" dir={isAr?'rtl':'ltr'} data-audience={audience||undefined} data-filters-open={filtersOpen||undefined} aria-label={t('s3.preparation.aria_label')}>
  <div className="studio-camera-canvas">{presentation.mode==='podcast'&&!studioFailed?<PodcastStudio state={localState} media={{tracks:[{identity:'local-camera',camera:preview.camera,track:localTrack}]}} isHost preLive onConfigureSeats={seats=>setMaxGuestSeats(seats)} onFallback={fallback}/>:<div className={'broadcast-layout live-composed-stage live-composed-'+layout} data-anchor={presentation.anchor||'right'} data-count={previewTotalTiles} style={{'--guest-count':previewGuestCount,'--max-seats':maxGuestSeats,'--rail-rows':Math.max(2,previewGuestCount),'--rt-rows':Math.max(2,Math.ceil(previewGuestCount/2))}}><article className="broadcast-main" data-host="true"><video ref={video} autoPlay muted playsInline style={preview.mirrorCssFallback?{transform:'scaleX(-1)'}:undefined} aria-label={t('s3.preparation.private_preview_aria')}/>{!preview.camera&&<div className="studio-fallback">{avatar&&<img src={avatar} alt=""/>}<CameraOff/><h2>{t('s3.preparation.camera_off')}</h2><p>{preview.mic?t('s3.preparation.mic_on_local'):t('s3.preparation.camera_mic_off')}</p></div>}</article>{Array.from({length:previewSeatCount},(_,idx)=><article key={`pre-slot-${idx+1}`} data-seat-slot={idx+1} className="broadcast-layout-tile live-seat-slot"><div className="live-seat-slot-btn"><span className="live-seat-slot-icon"><Plus size={15} aria-hidden="true"/></span><small>{isAr?`مقعد ${idx+1}`:`Seat ${idx+1}`}</small></div></article>)}</div>}</div>
  <header className="studio-top"><button type="button" onClick={()=>{setCountdown(null);onClose();}} aria-label={t('s3.preparation.close_studio')} disabled={busy}><X/></button><button type="button" className="studio-identity" onClick={()=>setPanel('settings')}><strong>{isAr?'البث والاستوديوهات':'Live & Studios'}</strong><span>{title||t('s3.preparation.name_your_live')} · {visibilityLabel}</span></button><span className={'studio-state '+(practice?'practice':'')}>{practice?(isAr?`بروفة · ${formatLiveDuration(practiceSeconds)}`:`PRACTICE · ${formatLiveDuration(practiceSeconds)}`):t('s3.preparation.not_live')}</span></header>
  {practice&&<div className="studio-practice-hud" role="status"><span className="studio-practice-dot"/><span>{isAr?'وضع البروفة المحلي — لا أحد يراك الآن':'Practice mode — only you can see & test audio'}</span>{preview.mic&&<span className="studio-mic-meter" aria-label={isAr?'مؤشر مستوى الميكروفون':'Microphone level'}>{[15,35,55,75,90].map(th=><i key={th} data-active={micLevel>=th||undefined}/>)}</span>}</div>}
  {!audience&&!practice&&countdown===null&&!filtersOpen&&(setupCollapsed?(
   <button type="button" className="studio-setup-collapsed-pill" data-testid="live-prep-expand-setup" onClick={()=>setSetupCollapsed(false)}>
    <ChevronDown size={14} aria-hidden="true"/>
    <span>{title.trim()||t('s3.preparation.name_your_live')} · {visibilityLabel}</span>
   </button>
  ):<div className="studio-setup-card" data-invalid={titleNeeded||undefined}>
   <div className="studio-setup-title-row">
    <input ref={titleInputRef} type="text" maxLength={100} dir="auto" value={title} disabled={busy} onChange={e=>{onTitleChange?.(e.target.value);if(e.target.value.trim())setTitleNeeded(false);}} placeholder={isAr?'اكتب عنوان البث المباشر هنا...':t('s3.directory.titlePlaceholder')} aria-label={t('s3.directory.titleLabel')}/>
    {preview.mic&&<span className="studio-mic-meter" aria-label={isAr?'مؤشر المايك':'Mic level'}>{[15,35,55,75,90].map(th=><i key={th} data-active={micLevel>=th||undefined}/>)}</span>}
    <button type="button" className="studio-setup-collapse-btn" data-testid="live-prep-collapse-setup" onClick={()=>setSetupCollapsed(true)} aria-label={isAr?'إخفاء إعدادات البث':'Hide live setup'} title={isAr?'إخفاء إعدادات البث':'Hide live setup'}>
     <ChevronUp size={16} aria-hidden="true"/>
    </button>
   </div>
   {titleNeeded&&<small className="studio-title-warning">{isAr?'أدخل عنواناً واضحاً للبث قبل الانطلاق':'Enter a title before going live'}</small>}
   <div className="studio-setup-chips" data-testid="live-prep-studio-tabs" role="tablist" aria-label={isAr?'تبويبات الاستوديو':'Studio tabs'}>
    {PREP_STUDIOS.map(({id,ar,en,Icon})=>{
     const active=activeStudio===id;
     return <button key={id} type="button" role="tab" data-prep-studio={id} aria-pressed={active} aria-selected={active} disabled={busy} onClick={()=>selectStudioTab(id)} className="inline-flex items-center gap-1"><Icon size={12}/><span>{isAr?ar:en}</span></button>;
    })}
   </div>
   {activeStudio==='gaming'&&(
    <div style={{marginTop:6,fontSize:'11px',color:'#bae6fd',background:'rgba(14,165,233,0.16)',border:'1px solid rgba(56,189,248,0.38)',borderRadius:10,padding:'5px 8px',display:'flex',alignItems:'center',gap:6}}>
     <MonitorUp size={13}/>
     <span>{isAr?'وضع الألعاب: زر «مشاركة الشاشة» جاهز فور بدء البث المباشر.':'Gaming mode: Screen Share button is ready right after going live.'}</span>
    </div>
   )}
   <div className="studio-visibility-pills" role="group" aria-label={t('s3.directory.whoCanWatch')}>
    {visibilityOptions.map(({id,ar,en,Icon})=><button key={id} type="button" aria-pressed={visibility===id} disabled={busy} onClick={()=>onVisibilityChange?.(id)}><Icon size={13}/><span>{isAr?ar:en}</span></button>)}
   </div>
   <div className="live-visibility-helper" style={{marginTop:6,fontSize:'11.5px',color:'rgba(226,232,240,0.9)',background:'rgba(15,23,42,0.55)',border:'1px solid rgba(255,255,255,0.12)',borderRadius:10,padding:'6px 9px',lineHeight:1.4}}>
    {visibility==='public'
      ? (isAr?'عام: يظهر في صفحة البث المباشر الرئيسية والجميع يستطيع الدخول والمشاهدة.':'Public: Listed in Live Discovery so anyone can find and join.')
      : visibility==='unlisted'
      ? (isAr?'غير مدرج: لا يظهر في البحث أو القائمة العامة، ولا يدخله إلا من يملك رابط البث أو دعوته.':'Unlisted: Hidden from public feeds; anyone with the direct link can join.')
      : (isAr?'خاص: مغلق ولا يدخله إلا المصرّح لهم أو من تدعوهم شخصيًا داخل البث.':'Private: Invite-only; blocked from discovery and locked to approved guests.')}
   </div>
  </div>)}
  {audience?<button type="button" className="studio-audience-return" onClick={()=>setAudience(false)}>{t('s3.preparation.audience_return')}</button>:<>
   <div className="studio-media-controls"><button type="button" aria-label={preview.camera?t('s3.preparation.turn_camera_off'):t('s3.preparation.turn_camera_on')} disabled={preview.pending||busy||countdown!==null} onClick={()=>device(!preview.camera,preview.mic)}>{preview.camera?<Camera/>:<CameraOff/>}<span>{t('s3.preparation.camera')}</span></button><button type="button" aria-label={preview.mic?t('s3.preparation.mute_mic'):t('s3.preparation.enable_mic')} disabled={preview.pending||busy||countdown!==null} onClick={()=>device(preview.camera,!preview.mic)}>{preview.mic?<Mic/>:<MicOff/>}<span>{t('s3.preparation.mic')}</span></button><button type="button" disabled={!preview.camera||preview.pending||busy||countdown!==null} onClick={()=>device(true,preview.mic,preview.facing==='environment'?'user':'environment')}><RefreshCw/><span>{t('s3.preparation.flip')}</span></button><button type="button" data-testid="live-prep-mirror-btn" aria-pressed={Boolean(preview.videoFilter?.mirror)} disabled={!preview.camera||preview.pending||busy||countdown!==null} onClick={handleTogglePrepMirror}><FlipHorizontal2/><span>{isAr?'مرآة':'Mirror'}</span></button><button type="button" disabled={countdown!==null} onClick={()=>setAudience(true)}><Eye/><span>{t('s3.preparation.audience')}</span></button></div>
   <div className="studio-prelive-bottom"><p>{t('s3.preparation.no_recording_notice')}</p><div className="studio-start-actions"><button type="button" className="studio-practice" disabled={busy||countdown!==null} onClick={()=>setPractice(v=>!v)}>{practice?t('s3.preparation.back_to_setup'):t('s3.preparation.practice')}</button><button type="button" className="studio-start" disabled={busy||!ready||preview.pending||countdown!==null||(!preview.camera&&!preview.mic)} onClick={start}>{busy?t('s3.preparation.preparing_live'):t('s3.preparation.start_live')}</button></div><nav className="studio-dock"><button type="button" onClick={()=>{setFilterStartTab(isProArStudioEnabled()?'ar':'beauty');setFiltersOpen(v=>!v);}}><Sparkles size={16}/><span>{t('s3.preparation.filters')}</span></button><button type="button" data-testid="live-prep-bg-btn" onClick={()=>{setFilterStartTab('bg');setFiltersOpen(true);}}><ImageIcon size={16}/><span>{isProArStudioEnabled()?(isAr?'خلفيات':'Backgrounds'):(isAr?'تمويه الخلفية':'Bg Blur')}</span></button><button type="button" onClick={()=>setPanel('layout')}><LayoutGrid size={16}/><span>{t('s3.preparation.composition')}</span></button>{typeof onSchedule==='function'&&<button type="button" onClick={()=>{setCountdown(null);onSchedule();}}><Calendar size={16}/><span>{isAr?'جدولة':'Schedule'}</span></button>}<button type="button" onClick={()=>setPanel('settings')}><Settings2 size={16}/><span>{t('s3.preparation.settings')}</span></button></nav></div>
  </>}
  {countdown!==null&&<div className="studio-countdown-overlay" role="dialog" aria-modal="true" aria-label={isAr?'العد التنازلي لبدء البث':'Go live countdown'}>
   <div className="studio-countdown-ring"><span>{countdown||1}</span></div>
   <p>{isAr?'جاري تجهيز البث المباشر...':'Going live in moments...'}</p>
   <button type="button" onClick={()=>setCountdown(null)}>{isAr?'إلغاء البدء':'Cancel'}</button>
  </div>}
  {filtersOpen&&<LiveVideoFilters initialTab={filterStartTab} value={preview.videoFilter} error={preview.videoFilterError} onClose={()=>setFiltersOpen(false)} onChange={value=>{const next=preview.videoFilter?.mirror?{...value,mirror:true}:value;saveVideoFilter(userId,next);void controller.current?.setVideoFilter(next);}}/>}
  {studioFailed&&<p className="studio-local-notice">{t('s3.preparation.shared_studio_unavailable')}</p>}{(previewErrorText||error)&&<p className="studio-error" role="alert">{previewErrorText||error}</p>}
  <BroadcastToolsSheet panel={filtersOpen?null:panel} onClose={()=>setPanel(null)}>
   {panel==='settings'?children:panel==='music-lib'?(
    <div className="space-y-3" data-testid="live-prep-music-sheet">
     <h2 className="text-sm font-extrabold text-white m-0">{isAr?'مكتبة الصوت والموسيقى (سياسة 60 ثانية)':'Audio & Music Library'}</h2>
     <MusicLibraryManager surface="live" variant="dark"/>
    </div>
   ):panel==='create-tools'?(
    <div className="space-y-3" data-testid="live-prep-create-sheet">
     <h2 className="text-sm font-extrabold text-white m-0">{isAr?'أدوات صناعة الفيديو والمنشورات':'Create Content Tools'}</h2>
     <div className="grid grid-cols-1 gap-2">
      <Link to="/new-post" className="rounded-xl border border-white/15 bg-white/10 p-3 flex items-center justify-between text-white no-underline">
       <span className="inline-flex items-center gap-2 text-xs font-bold"><Film size={15}/><span>{isAr?'منشور / فيديو جديد':'New Post / Video'}</span></span>
      </Link>
      <Link to="/create-moment" className="rounded-xl border border-white/15 bg-white/10 p-3 flex items-center justify-between text-white no-underline">
       <span className="inline-flex items-center gap-2 text-xs font-bold"><Sparkles size={15}/><span>{isAr?'تصوير لحظة / ستوري':'Create Moment / Story'}</span></span>
      </Link>
      <button type="button" onClick={()=>{setPanel(null);setAiModalOpen(true);}} className="rounded-xl border border-purple-400/40 bg-purple-600/30 p-3 flex items-center justify-between text-white">
       <span className="inline-flex items-center gap-2 text-xs font-bold"><Wand2 size={15}/><span>{isAr?'إنشاء فيديو بالذكاء الاصطناعي':'AI Video Studio'}</span></span>
      </button>
     </div>
    </div>
   ):panel==='earnings'?(
    <div className="space-y-3" data-testid="live-prep-earnings-sheet">
     <h2 className="text-sm font-extrabold text-white m-0">{isAr?'أرباح المبدع والمتجر الرقمي':'Creator Earnings & Store'}</h2>
     <div className="grid grid-cols-2 gap-2">
      <Link to="/business" className="rounded-xl border border-amber-400/45 bg-amber-500/20 p-2.5 text-xs font-bold text-amber-100 inline-flex items-center gap-2 no-underline hover:bg-amber-500/30 transition"><Store size={14}/><span>{isAr?'المتجر الرقمي':'Digital Store'}</span></Link>
      <Link to="/wallet" className="rounded-xl border border-emerald-400/45 bg-emerald-500/20 p-2.5 text-xs font-bold text-emerald-100 inline-flex items-center gap-2 no-underline hover:bg-emerald-500/30 transition"><Wallet size={14}/><span>{isAr?'محفظة الجواهر':'Gems Wallet'}</span></Link>
     </div>
     <Link to="/ads?tab=delegations" data-testid="live-prep-delegate-agency" className="rounded-xl border border-sky-400/45 bg-gradient-to-r from-sky-500/20 to-indigo-500/20 p-3 flex items-center gap-2.5 text-sky-100 no-underline hover:from-sky-500/30 hover:to-indigo-500/30 transition">
      <span className="w-8 h-8 rounded-lg bg-sky-500/25 border border-sky-300/30 text-sky-200 flex items-center justify-center shrink-0"><ShieldCheck size={16}/></span>
      <span className="min-w-0 flex-1">
       <span className="block text-xs font-extrabold text-white truncate">{isAr?'تفويض وكالات الإعلان للمبدعين':t('s4.dualTrack.delegateToAgencyCta',{defaultValue:'Delegate to Ad Agency'})}</span>
       <span className="block text-[11px] text-sky-200/85 truncate">{isAr?'توكيل وكالة إعلان للترويج أو التعاون':'Authorize an Ad Agency for promotions & brand deals'}</span>
      </span>
     </Link>
     <div className="live-prep-celebrity-wrap dark rounded-2xl border border-amber-400/35 bg-slate-900/95 overflow-hidden">
      <button
       type="button"
       onClick={()=>setShowCelebrityProgram(prev=>!prev)}
       aria-expanded={showCelebrityProgram}
       data-testid="live-prep-celebrity-toggle"
       className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-start hover:bg-amber-500/10 transition"
      >
       <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
         <Crown className="w-4 h-4"/>
        </span>
        <div className="min-w-0">
         <div className="text-xs font-extrabold text-slate-100 truncate">
          {isAr?'برنامج ترشيح المشاهير لوكالات الإعلان':'Celebrity Ad Agency Nomination Program'}
         </div>
         <div className="text-[11px] text-slate-400 truncate">
          {isAr?'إحصائيات حسابك الشخصي كمبدع (اضغط للفتح)':'Your personal creator stats (tap to expand)'}
         </div>
        </div>
       </div>
       <ChevronDown className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${showCelebrityProgram?'rotate-180':''}`}/>
      </button>
      {showCelebrityProgram&&(
       <div className="p-3 border-t border-amber-400/20 bg-slate-950/85">
        <CelebrityAdEligibilityPanel compact/>
       </div>
      )}
     </div>
     <CreatorMonetizationPanel/>
    </div>
   ):(
    <><h2>{t('s3.preparation.stage_composer')}</h2><div className="broadcast-controls"><button type="button" aria-pressed={presentation.mode==='classic'} onClick={()=>setPresentation(p=>({...p,mode:'classic'}))}>{t('s3.preparation.mode_classic')}</button><button type="button" aria-pressed={presentation.mode==='podcast'} onClick={()=>{setStudioFailed(false);setPresentation(p=>({...p,mode:'podcast'}));}}>{t('s3.preparation.mode_podcast')}</button></div>{presentation.mode==='podcast'&&<><div className="live-composition-picker">{studioPresets.map(p=><button key={p.id} type="button" aria-pressed={presentation.preset===p.id} onClick={()=>setPresentation(v=>({...v,preset:p.id}))}><img src={p.image} alt="" loading="lazy"/>{t('s3.layoutControls.preset_'+p.id,{defaultValue:p.name})}</button>)}</div><div className="broadcast-controls">{studioShots.map(([key,name])=><button key={key} type="button" aria-pressed={presentation.shot===key} onClick={()=>setPresentation(v=>({...v,shot:key}))}>{t('s3.layoutControls.shot_'+key,{defaultValue:name})}</button>)}</div></>}{presentation.mode!=='podcast'&&<><h3>{isAr?'تخطيط المنصة والمقاعد':t('s3.preparation.classic_composition')}</h3><StageLayoutPicker layout={layout} maxGuestSeats={maxGuestSeats} disabled={busy} onSelectLayout={setLayout} onChangeMaxSeats={setMaxGuestSeats}/>{SIDE_RAIL_LAYOUTS.has(layout)&&<div className="broadcast-controls" aria-label={t('s3.layoutControls.railPositionAria',{defaultValue:isAr?'موضع شريط الضيوف':'Guest rail position'})}><button type="button" aria-pressed={presentation.anchor==='left'} onClick={()=>setPresentation(p=>({...p,anchor:'left'}))}>{t('s3.layoutControls.guestsOnLeft',{defaultValue:isAr?'الضيوف على اليسار':'Guests on Left'})}</button><button type="button" aria-pressed={presentation.anchor!=='left'} onClick={()=>setPresentation(p=>({...p,anchor:'right'}))}>{t('s3.layoutControls.guestsOnRight',{defaultValue:isAr?'الضيوف على اليمين':'Guests on Right'})}</button></div>}</>}<p>{t('s3.preparation.solo_preview_note')}</p></>
   )}
  </BroadcastToolsSheet>
  <AiVideoGeneratorModal open={aiModalOpen} onOpenChange={setAiModalOpen} defaultAspectRatio="9:16"/>
 </section>;
}
