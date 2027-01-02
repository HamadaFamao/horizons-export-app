import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowLeft,ArrowUpRight,Calendar,Mic,Radio,RefreshCw,Search,Trophy,Video,X} from 'lucide-react';
import {useAuth} from '@/contexts/AuthContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import CollaborationUserSearch from '@/components/collaboration/CollaborationUserSearch';
import './broadcast.css';
import ChannelCollections from '@/components/broadcast/ChannelCollections';
import LivePreparation from '@/components/broadcast/LivePreparation';
import LiveAppearance from '@/components/broadcast/LiveAppearance';
import LivePreviewCard from '@/components/broadcast/LivePreviewCard';
import LiveSchedulesSection from '@/components/broadcast/LiveSchedulesSection';
import BusinessIdentitySelector from '@/components/business/BusinessIdentitySelector';
import { getBroadcastsBusinessMeta, setBroadcastBusinessPage } from '@/lib/phase6Service';
import { fetchBroadcasterHonorsMap, honorPriorityScore } from '@/features/competitions/useBroadcasterHonors';

export default function BroadcastDirectory(){
 const {t}=useTranslation();
 const {loading,classicEligible,retirementBroadcastId,error,retry}=useClassicLiveEligibility();
 if(loading)return <main className="broadcast-page" role="status">{t('s3.directory.checkingAccess')}</main>;
 if(error)return <main className="broadcast-page"><p>{t('s3.directory.accessError')}</p><button onClick={retry}>{t('s3.directory.retry')}</button><Link to="/">{t('s3.directory.backToHome')}</Link></main>;
 if(!classicEligible)return <main className="broadcast-page"><p>{t('s3.directory.unavailableForAccount')}</p>{retirementBroadcastId&&<Link to={'/live/'+retirementBroadcastId}>{t('s3.directory.finishCurrentLive')}</Link>}<Link to="/">{t('s3.directory.backToHome')}</Link></main>;
 return <ClassicBroadcastDirectory/>;
}
function ClassicBroadcastDirectory(){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const {user}=useAuth(),navigate=useNavigate(),[params,setParams]=useSearchParams();
 const creating=params.get('create')==='1';
 const nextGame=params.get('nextGame');
 const triviaSuffix=nextGame==='trivia'?'?game=trivia&create=1':'';
 const broadcastPathFor=(item)=>item?.channel_id?'/live/channel/'+item.channel_id:'/live/'+item?.id;
 const [mine,setMine]=useState([]),[publicLive,setPublic]=useState([]),[title,setTitle]=useState(''),[visibility,setVisibility]=useState('public');
 const [viewTab,setViewTab]=useState('live'),[searchQuery,setSearchQuery]=useState(''),[selectedCategory,setSelectedCategory]=useState('all'),[sortBy,setSortBy]=useState('popular');
 const [scheduleModalOpen,setScheduleModalOpen]=useState(()=>params.get('schedule')==='1');
 const schedulePrefillRef=useRef(false);
 const [channelId,setChannelId]=useState(null),[cover,setCover]=useState(null),[background,setBackground]=useState('none');
 const [category,setCategory]=useState(''),[facing,setFacing]=useState('user'),[moderators,setModerators]=useState([]),[setupReady,setSetupReady]=useState(false),[setupAttempt,setSetupAttempt]=useState(0);
 const [businessPageId,setBusinessPageId]=useState(null);
 const [error,setError]=useState(''),[createError,setCreateError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const directoryCategories=useMemo(()=>[
  {id:'all',ar:'الكل',en:'All',match:[]},
  {id:'pk',ar:'⚔ تحديات PK',en:'⚔ PK Battles',match:['تحديات','تحدي','pk','challenge','challenges']},
  {id:'podcast',ar:'🎙 بودكاست',en:'🎙 Podcast',match:['بودكاست','podcast','حوار']},
  {id:'chat',ar:'دردشة',en:'Chat',match:['دردشة','chat','talk','سوالف']},
  {id:'music',ar:'موسيقى',en:'Music',match:['موسيقى','music','غناء','أغاني']},
  {id:'games',ar:'🎮 ألعاب',en:'🎮 Games',match:['ألعاب','العاب','games','gaming','trivia']},
  {id:'talent',ar:'مواهب',en:'Talent',match:['مواهب','موهبة','talent']},
  {id:'edu',ar:'تعليمي',en:'Education',match:['تعليمي','تعليم','education','learn']},
 ],[]);
 const filteredPublic=useMemo(()=>{
  const q=searchQuery.trim().toLowerCase();
  const catObj=directoryCategories.find(c=>c.id===selectedCategory);
  const filtered=publicLive.filter(item=>{
   if(catObj&&catObj.id!=='all'){
    if(catObj.id==='pk'){
     if(!item.pk_mode){
      const rawCat=String(item.category||item.business_page?.category||'').trim().toLowerCase();
      const rawTitle=String(item.title||'').toLowerCase();
      if(!catObj.match.some(m=>rawCat.includes(m)||rawTitle.includes(m)))return false;
     }
    }else if(catObj.id==='podcast'){
     if(item.studio_mode!=='podcast'){
      const rawCat=String(item.category||item.business_page?.category||'').trim().toLowerCase();
      const rawTitle=String(item.title||'').toLowerCase();
      if(!catObj.match.some(m=>rawCat.includes(m)||rawTitle.includes(m)))return false;
     }
    }else if(catObj.id==='games'){
     if(item.studio_mode!=='gaming'){
      const rawCat=String(item.category||item.business_page?.category||'').trim().toLowerCase();
      const rawTitle=String(item.title||'').toLowerCase();
      if(!catObj.match.some(m=>rawCat.includes(m)||rawTitle.includes(m)))return false;
     }
    }else{
     const rawCat=String(item.category||item.business_page?.category||'').trim().toLowerCase();
     const rawTitle=String(item.title||'').toLowerCase();
     const matched=catObj.match.some(m=>rawCat.includes(m)||rawTitle.includes(m));
     if(!matched)return false;
    }
   }
   if(q){
    const hay=[item.title,item.name,item.category,item.business_page?.name,item.business_page?.category].filter(Boolean).join(' ').toLowerCase();
    if(!hay.includes(q))return false;
   }
   return true;
  });
  return [...filtered].sort((x,y)=>{
   if(sortBy==='newest'){
    return (Date.parse(y.started_at||0)||0)-(Date.parse(x.started_at||0)||0);
   }
   if(sortBy==='pk'){
    const pkDiff=Number(Boolean(y.pk_mode))-Number(Boolean(x.pk_mode));
    if(pkDiff!==0)return pkDiff;
    return Number(y.viewer_count||0)-Number(x.viewer_count||0);
   }
   const promoDiff=Number(y.is_promoted)-Number(x.is_promoted);
   if(promoDiff!==0)return promoDiff;
   const honorDiff=honorPriorityScore(y.broadcaster_honor)-honorPriorityScore(x.broadcaster_honor);
   if(honorDiff!==0)return honorDiff;
   const engDiff=Number(y.daily_engagement_points||0)-Number(x.daily_engagement_points||0);
   if(engDiff!==0)return engDiff;
   return Number(y.viewer_count||0)-Number(x.viewer_count||0);
  });
 },[publicLive,searchQuery,selectedCategory,sortBy,directoryCategories]);
 const lock=useRef(false),requestId=useRef(crypto.randomUUID()),generation=useRef(0),fetching=useRef(false),loadPending=useRef(false),loadMounted=useRef(false);
 const invalidate=useCallback(()=>{generation.current++;},[]);
 const load=useCallback(async()=>{
  if(fetching.current){loadPending.current=true;return;}fetching.current=true;const ticket=generation.current;
  try{
   const [a,b]=await Promise.all([broadcast('mine'),broadcast('discover')]);
   const rawPublic=b.broadcasts||[];
   const [metaMap,honorsMap]=await Promise.all([
    getBroadcastsBusinessMeta(rawPublic.map(x=>x.id)),
    fetchBroadcasterHonorsMap(rawPublic.map(x=>x.host_id)),
   ]);
   const enrichedPublic=rawPublic
    .map(item=>({
     ...item,
     business_page:metaMap[item.id]?.business_page||null,
     is_promoted:Boolean(metaMap[item.id]?.is_promoted),
     broadcaster_honor:(item.host_id&&honorsMap[String(item.host_id)])||null,
    }))
    .sort((x,y)=>{
     const promoDiff=Number(y.is_promoted)-Number(x.is_promoted);
     if(promoDiff!==0)return promoDiff;
     const honorDiff=honorPriorityScore(y.broadcaster_honor)-honorPriorityScore(x.broadcaster_honor);
     if(honorDiff!==0)return honorDiff;
     return Number(y.daily_engagement_points||0)-Number(x.daily_engagement_points||0);
    });
   if(ticket===generation.current){setMine(a.broadcasts||[]);setPublic(enrichedPublic);setError('');}
  }
  catch(e){if(ticket===generation.current){setPublic([]);setError(broadcastMessage(e));}}
  finally{fetching.current=false;if(ticket===generation.current)setLoading(false);if(loadPending.current&&loadMounted.current){loadPending.current=false;void load();}}
 },[]);
 useEffect(()=>{
  loadMounted.current=true;invalidate();setLoading(true);setMine([]);setPublic([]);void load();
  const wake=()=>{if(!creating&&!document.hidden)void load();},timer=creating?null:setInterval(wake,20000);
  window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);
  return()=>{loadMounted.current=false;loadPending.current=false;invalidate();clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake);};
 },[load,user.id,invalidate,creating]);
 useEffect(()=>{if(!creating){setSetupReady(false);return;}let active=true;setSetupReady(false);broadcast('setup_read').then(r=>{if(!active)return;if(r.setup){setChannelId(r.setup.id);setCover(r.setup.cover_url);setBackground(r.setup.background||'none');setTitle(r.setup.title);setVisibility(r.setup.visibility);setCategory(r.setup.category);setFacing(r.setup.camera_facing);setModerators(r.setup.moderators||[]);}const schedTitle=params.get('scheduleTitle');const schedCat=params.get('scheduleCat');if(creating&&!schedulePrefillRef.current&&schedTitle){schedulePrefillRef.current=true;setTitle(schedTitle);if(schedCat)setCategory(schedCat);}setSetupReady(true);}).catch(e=>{if(active)setCreateError(broadcastMessage(e));});return()=>{active=false;};},[creating,user.id,setupAttempt,params]);
 const current=mine.find(b=>b.state!=='ended');
 const create=async devices=>{
  if(lock.current)return;lock.current=true;setBusy(true);setCreateError('');
  try{
   // Same idempotent Creator Profile enrollment as Creator Studio (run in parallel with setup_save).
   const [collabRes,saved]=await Promise.all([
    collaboration('creator').catch(e=>({__collabError:e})),
    broadcast('setup_save',{title:title.trim(),category,visibility,cameraFacing:devices.facing||facing,moderatorIds:moderators.map(p=>p.id)}),
   ]);
   if(collabRes?.__collabError){setCreateError(collaborationMessage(collabRes.__collabError));return;}
   await broadcast('presentation_save',{channelId:saved.setup.id,coverUrl:cover,background,mode:devices.presentation?.mode,preset:devices.presentation?.preset,shot:devices.presentation?.shot,anchor:devices.presentation?.anchor});
   const s=await broadcast('create',{title:title.trim(),visibility,category,requestId:requestId.current});
   const scheduleId=params.get('scheduleId');
   if(s?.broadcast?.id){
    const postTasks=[];
    if(scheduleId)postTasks.push(broadcast('schedule_mark_started',{scheduleId,broadcastId:s.broadcast.id}));
    if(businessPageId)postTasks.push(setBroadcastBusinessPage(s.broadcast.id,businessPageId));
    if(postTasks.length)await Promise.allSettled(postTasks);
    try{sessionStorage.setItem('famo_last_live_studio',JSON.stringify({id:s.broadcast.id,studio:devices.studio||'',category:category||devices.category||''}));}catch{}
   }
   navigate(
    broadcastPathFor(s.broadcast)+triviaSuffix,
    {
     state:{
      studioStart:{broadcastId:s.broadcast.id,category:category||devices.category||'',...devices},
      ...(nextGame==='trivia'?{autoOpenTrivia:true,autoOpenTriviaSetup:true}:{}),
     },
    }
   );
  }catch(e){setCreateError(broadcastMessage(e));}finally{lock.current=false;setBusy(false);}
 };
 return <main className="broadcast-page live-directory">
  <header className="live-directory-top"><Link to="/" aria-label={t('s3.directory.backToHome')}><ArrowLeft size={20}/></Link><span>{isAr?'البث والاستوديوهات':'Live & Studios'}</span><div className="live-directory-top-actions">{!creating&&<Link className="live-leaderboard-top-btn" to="/live-leaderboard"><Trophy size={15}/><span>{t('liveLeaderboard.shortBtn',{defaultValue:isAr?'المتصدرون':'Leaders'})}</span></Link>}{!creating&&<button type="button" className="live-schedule-top-btn" onClick={()=>setScheduleModalOpen(true)}><Calendar size={16}/><span>{isAr?'جدولة':'Schedule'}</span></button>}<Link className="live-create-link" to={current?broadcastPathFor(current)+triviaSuffix:'/live?create=1'+(nextGame==='trivia'?'&nextGame=trivia':'')}><Video size={18}/>{current?t('s3.directory.yourLive'):t('s3.directory.goLive')}</Link></div></header>
  {creating?<>
   <div className="live-directory-intro"><span className="live-eyebrow">{t('s3.directory.yourMoment')}</span><h1>{t('s3.directory.makeItALive')}</h1><p>{t('s3.directory.createSubtitle')}</p></div>
   {current?<section className="live-resume"><h2>{t('s3.directory.yourLiveIsWaiting')}</h2><p>{current.title}</p><Link to={broadcastPathFor(current)+triviaSuffix}>{t('s3.directory.returnToYourLive')} <ArrowUpRight size={18}/></Link></section>:<LivePreparation userId={user.id} initialStudio={params.get('studio')||''} title={title} onTitleChange={setTitle} category={category} onCategoryChange={setCategory} visibility={visibility} onVisibilityChange={setVisibility} facing={facing} ready={setupReady&&!loading} busy={busy} error={createError} avatar={user.avatar_url} onStart={create} onClose={()=>setParams({})} onSchedule={()=>{setParams({});setScheduleModalOpen(true);}}><div className="live-prepare-form" aria-busy={busy}>
    <BusinessIdentitySelector value={businessPageId} onChange={(id)=>setBusinessPageId(id)} showCommercialNotice={false} compact className="mb-2"/>
    {!setupReady&&<p role="status">{t('s3.directory.loadingSetup')} {createError&&<button type="button" onClick={()=>setSetupAttempt(n=>n+1)}>{t('s3.directory.retrySetup')}</button>}</p>}<label>{t('s3.directory.titleLabel')}<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)} placeholder={t('s3.directory.titlePlaceholder')} disabled={busy||!setupReady}/></label>
    <label>{t('s3.directory.categoryLabel')}<input maxLength={60} value={category} onChange={e=>setCategory(e.target.value)} disabled={busy} placeholder={t('s3.directory.categoryPlaceholder')}/></label>
    <p>{t('s3.directory.flipCameraHint')}</p>
    <label>{t('s3.directory.whoCanWatch')}<select value={visibility} onChange={e=>setVisibility(e.target.value)} disabled={busy}><option value="public">{t('s3.directory.visibilityPublic')}</option><option value="unlisted">{t('s3.directory.visibilityUnlisted')}</option><option value="private">{t('s3.directory.visibilityPrivate')}</option></select></label>
    <details><summary>{t('s3.directory.savedModerators',{count:moderators.length})}</summary><p>{t('s3.directory.moderatorsHint')}</p>{moderators.map(p=><div key={p.id}>{p.name} <button type="button" disabled={busy} onClick={()=>setModerators(list=>list.filter(x=>x.id!==p.id))}>{t('s3.directory.removeDefault')}</button></div>)}<CollaborationUserSearch selectOnly disabled={busy||moderators.length>=20} onSelect={p=>{if(p.id!==user.id)setModerators(list=>list.some(x=>x.id===p.id)?list:[...list,p]);}}/></details>
    <details><summary>{t('s3.directory.coverAndBackground')}</summary><LiveAppearance userId={user.id} cover={cover||user.avatar_url} background={background} busy={busy} onChange={value=>{if(Object.hasOwn(value,'coverUrl'))setCover(value.coverUrl);if(value.background)setBackground(value.background);}}/></details>
    <p className="live-hint">{t('s3.directory.startApplyHint')}</p>
    {createError&&<p role="alert">{createError}</p>}
   </div></LivePreparation>}
  </>:<>
   <nav className="live-dir-view-tabs" role="tablist" aria-label={isAr?'عرض البثوث والقنوات':'Live directory sections'} dir={isAr?'rtl':'ltr'}>
    <button type="button" role="tab" aria-selected={viewTab==='live'} data-active={viewTab==='live'||undefined} onClick={()=>setViewTab('live')}>
     <Radio size={14} aria-hidden="true"/>
     <span>{t('s3.directory.liveNow')}</span>
     <em className="home-live-count-pill">{filteredPublic.length}</em>
    </button>
    <button type="button" role="tab" aria-selected={viewTab==='following'} data-active={viewTab==='following'||undefined} onClick={()=>setViewTab('following')}>
     <span>{t('s3.collections.following')}</span>
    </button>
    <button type="button" role="tab" aria-selected={viewTab==='saved'} data-active={viewTab==='saved'||undefined} onClick={()=>setViewTab('saved')}>
     <span>{t('s3.collections.saved')}</span>
    </button>
   </nav>
   {current&&<Link className="live-resume" to={broadcastPathFor(current)}><Video size={20}/><span><strong>{t('s3.directory.returnToYourLive')}</strong><small>{current.title}</small></span><ArrowUpRight size={18}/></Link>}
   {viewTab==='live'?<>
    <div className="live-discovery-heading">
     <div className="live-discovery-heading-actions">
      <div className="live-sort-pills" role="group" aria-label={isAr?'ترتيب البثوث':'Sort broadcasts'}>
       <button type="button" aria-pressed={sortBy==='popular'} onClick={()=>setSortBy('popular')}>{isAr?'الأكثر مشاهدة':'Top'}</button>
       <button type="button" aria-pressed={sortBy==='newest'} onClick={()=>setSortBy('newest')}>{isAr?'الأحدث':'Newest'}</button>
       <button type="button" aria-pressed={sortBy==='pk'} onClick={()=>setSortBy('pk')}>PK</button>
      </div>
      <button type="button" className="live-compact-refresh-btn" onClick={load} disabled={loading}>
       <RefreshCw size={13} className={loading?'animate-spin':''} aria-hidden="true"/>
       <span>{t('s3.directory.refresh')}</span>
      </button>
     </div>
    </div>
    <div className="live-discovery-filters" dir={isAr?'rtl':'ltr'}>
     <div className="live-discovery-search">
      <Search size={15} aria-hidden="true"/>
      <input type="search" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} placeholder={isAr?'ابحث عن بث، مذيع أو تصنيف...':'Search lives, hosts or topics...'} aria-label={isAr?'بحث في البثوث المباشرة':'Search live broadcasts'}/>
      {searchQuery&&<button type="button" onClick={()=>setSearchQuery('')} aria-label={isAr?'مسح البحث':'Clear search'}><X size={14}/></button>}
     </div>
     <div className="live-discovery-chips" role="tablist" aria-label={isAr?'تصنيفات البث':'Live categories'}>
      {directoryCategories.map(cat=><button key={cat.id} type="button" role="tab" aria-selected={selectedCategory===cat.id} data-active={selectedCategory===cat.id||undefined} onClick={()=>setSelectedCategory(cat.id)}>{isAr?cat.ar:cat.en}</button>)}
     </div>
    </div>
    {selectedCategory==='podcast'&&<Link to="/discover/podcasts" className="live-podcast-discover-bar"><Mic size={14} aria-hidden="true"/><span>{isAr?'استكشف جلسات البودكاست المباشرة والمسجلة':'Explore live & interactive podcast sessions'}</span><ArrowUpRight size={14} aria-hidden="true"/></Link>}
    {loading?<p role="status">{t('s3.directory.findingMoments')}</p>:filteredPublic.length?<div className="live-discovery-grid">{filteredPublic.map(b=><LivePreviewCard key={b.id} item={b} isOwn={b.host_id===user?.id}/>)}</div>:publicLive.length?<section className="live-directory-empty"><Search size={30}/><h2>{isAr?'لا توجد نتائج مطابقة':'No matching live streams'}</h2><p>{isAr?'جرّب كلمة بحث أخرى أو استعرض جميع التصنيفات.':'Try another keyword or clear category filters.'}</p><button type="button" onClick={()=>{setSearchQuery('');setSelectedCategory('all');}}>{isAr?'عرض الكل':'Show All'}</button></section>:!error&&<section className="live-directory-empty"><Radio size={34}/><h2>{t('s3.directory.emptyTitle')}</h2><p>{t('s3.directory.emptyDescription')}</p><Link to="/live?create=1">{t('s3.directory.goLive')} <ArrowUpRight size={16}/></Link></section>}
   </>:<ChannelCollections mode={viewTab} embedded/>}
   {channelId&&!current&&<Link className="live-resume mt-4" to={'/live/channel/'+channelId}>{t('s3.directory.yourChannelOffline')}</Link>}
   <LiveSchedulesSection user={user} scheduleModalOpen={scheduleModalOpen} onScheduleModalOpenChange={open=>{setScheduleModalOpen(open);if(!open&&params.get('schedule')==='1'){const next=new URLSearchParams(params);next.delete('schedule');setParams(next,{replace:true});}}}/>
   {mine.some(b=>b.state==='ended')&&<details className="live-history"><summary>{t('s3.directory.recentLives')}</summary>{mine.filter(b=>b.state==='ended').slice(0,5).map(b=><Link className="broadcast-list-item" key={b.id} to={'/live/'+b.id}>{b.title}<small>{t('s3.directory.viewSummary')}</small></Link>)}</details>}
  </>}
  {error&&<p role="alert">{t('s3.directory.updatesUnavailable')} {error} <button onClick={load}>{t('s3.directory.tryAgain')}</button></p>}
  <footer className="live-directory-footer"><Link to="/creator?studio=live">{t('s3.directory.creatorStudio')} <ArrowUpRight size={15}/></Link><Link to="/discover/podcasts"><Mic size={14}/> {isAr?'جلسات البودكاست':'Podcast Sessions'} <ArrowUpRight size={15}/></Link></footer>
 </main>;
}
