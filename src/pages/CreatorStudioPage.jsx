import React, {useEffect, useRef, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Helmet} from 'react-helmet';
import {ArrowLeft, ArrowUpRight, Compass, Plus, Check, ChevronLeft, ChevronRight, Mic, BookOpen, Gamepad2, Music, Radio, Utensils, Plane, Sun, Smile, Trophy} from 'lucide-react';
import PostUploader from '@/components/PostUploader';
import CreatorEnrollment from '@/components/collaboration/CreatorEnrollment';
import {useAuth} from '@/contexts/AuthContext';
import {creatorStudios, studioById} from '@/lib/creatorStudios';
import './creator-studio.css';

const studioIcons={podcast:Mic,story:BookOpen,gaming:Gamepad2,music:Music,live:Radio,cooking:Utensils,travel:Plane,daily:Sun,funny:Smile,competitions:Trophy};
const studioActions={podcast:['Start your podcast post','ابدأ بوست البودكاست'],story:['Create your story','ابدأ حكايتك'],gaming:['Share your gameplay','شارك لعبك'],music:['Share your music','شارك موسيقاك'],live:['Share a live highlight','شارك لقطة من اللايف'],cooking:['Create your recipe','شارك وصفتك'],travel:['Share your journey','شارك رحلتك'],daily:["Tell today’s story",'احكي حكاية النهارده'],funny:['Share a smile','شارك ضحكة'],competitions:['Share your challenge','شارك تحديك']};
const suggestedFormats={text:['Text or photo','كلام أو صورة'],photo:['Photo · switch anytime','صورة · غيّر النوع وقت ما تحب'],video:['Video · switch anytime','فيديو · غيّر النوع وقت ما تحب']};

export default function CreatorStudioPage(){
  const {i18n}=useTranslation(), ar=i18n.language.startsWith('ar');
  const {user,loading}=useAuth();
  const [params]=useSearchParams(), selected=studioById(params.get('studio'));
  const [visited,setVisited]=useState(()=>[selected.id]);
  const [shared,setShared]=useState(null);
  const workspaceRoot=useRef(null);
  const tabsRef=useRef(null);
  useEffect(()=>{setVisited(previous=>previous.includes(selected.id)?previous:[...previous,selected.id]);},[selected.id]);
  useEffect(()=>{workspaceRoot.current?.querySelectorAll('[hidden] video').forEach(video=>video.pause());},[selected.id]);
  useEffect(()=>{
    const tabs=tabsRef.current, active=tabs?.querySelector('[aria-current="page"]');
    if(!active)return;
    const row=tabs.getBoundingClientRect(), item=active.getBoundingClientRect();
    tabs.scrollBy({left:item.left-row.left-(row.width-item.width)/2,behavior:'instant'});
  },[selected.id]);
  const activeStudios=creatorStudios.filter(s=>visited.includes(s.id)||s.id===selected.id);
  const scrollStudios=direction=>tabsRef.current?.scrollBy({left:direction*(ar?-1:1)*tabsRef.current.clientWidth*.7,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  const startWriting=id=>{
    const desk=workspaceRoot.current?.querySelector(`#workspace-${id}`);
    desk?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    (desk?.querySelector('textarea, a')||desk)?.focus({preventScroll:true});
  };
  return <main ref={workspaceRoot} className="creator-entry creator-entry--studio" dir={ar?'rtl':'ltr'}>
    <Helmet><title>{ar?'استوديو الإبداع — Famo':'Creator Studio — Famo'}</title></Helmet>
    <header className="creator-top">
      <Link to="/" className="creator-back"><ArrowLeft size={18}/>{ar?'رجوع لـFamo':'Back to Famo'}</Link>
      <Link to="/" aria-label="Famo home"><img src="/branding/logo-primary.png" alt="Famo" width="64" height="64"/></Link>
      <Link className="creator-quick" to="/new-post"><Plus size={17}/>{ar?'بوست جديد':'New Post'}</Link>
    </header>
    <div className="creator-heading"><span>FAMO / CREATOR STUDIO</span><h1>{ar?'مساحتك. صوتك. حكايتك.':'Make something that feels like you.'}</h1><p>{ar?'اختار مساحتك وابدأ من هنا.':'Choose your space. Start right here.'}</p></div>
    <div className="creator-switcher-label"><span>{ar?'اختار الاستوديو':'CHOOSE YOUR STUDIO'}</span><div><button type="button" onClick={()=>scrollStudios(-1)} aria-label={ar?'الاستوديوهات السابقة':'Previous studios'}><ChevronLeft size={18}/></button><button type="button" onClick={()=>scrollStudios(1)} aria-label={ar?'الاستوديوهات التالية':'Next studios'}><ChevronRight size={18}/></button></div></div>
    <nav ref={tabsRef} className="creator-tabs" aria-label={ar?'الاستوديوهات':'Studios'}>
      {creatorStudios.map(s=>{const Icon=studioIcons[s.id];return <Link key={s.id} to={`/creator?studio=${s.id}`} aria-current={s.id===selected.id?'page':undefined} style={{'--studio-accent':s.color}}><Icon size={17} aria-hidden="true"/>{ar?s.ar:s.en}</Link>;})}
    </nav>
    {user&&<CreatorEnrollment userId={user.id} showPodcast={selected.id==='podcast'} ar={ar}/>}
    {activeStudios.map(s=>{const Icon=studioIcons[s.id];return <section key={s.id} hidden={s.id!==selected.id} className="creator-workspace" aria-label={ar?s.ar:s.en} style={{'--studio-accent':s.color}}>
      <div className="creator-photo">
        <img src={`/creator-photos/${s.id}.webp`} alt={s.alt} width="960" height="720" decoding="async"/>
        <div className="creator-photo-copy"><span><Icon size={18} aria-hidden="true"/>{ar?s.ar:s.en}</span><h2>{ar?s.arabicHeadline:s.headline}</h2><p>{ar?s.arabicHint:s.hint}</p><button type="button" className="creator-start" aria-controls={`workspace-${s.id}`} onClick={()=>startWriting(s.id)}>{studioActions[s.id][ar?1:0]}<ArrowUpRight size={17}/></button></div>
      </div>
      <div className="creator-desk" id={`workspace-${s.id}`} tabIndex={-1}>
        <header><span className="creator-desk-label">{ar?'مساحتك الإبداعية':'YOUR WORKSPACE'}</span><h2>{ar?s.ar:s.en}</h2><p>{ar?'ابدأ بفكرة بسيطة. خلّي الباقي على إحساسك.':'Start with a small idea. Make it your own.'}</p><div className="creator-format-hint"><Icon size={15} aria-hidden="true"/><span>{ar?'مقترح: ':'Suggested: '}{suggestedFormats[s.type][ar?1:0]}</span>{s.id==='podcast'&&<span className="creator-coming-soon">{ar?'الصوت · قريبًا':'Voice · Coming Soon'}</span>}</div></header>
        {loading?<p role="status">{ar?'بنجهّز حسابك…':'Getting your account ready…'}</p>:user?<PostUploader initialType={s.type} onPostCreated={()=>setShared(s.id)}/>:<div className="creator-signin"><h3>{ar?'حكايتك ليها مكان هنا':'Your story belongs here'}</h3><p>{ar?'سجّل دخولك عشان تبدأ النشر.':'Sign in to start sharing.'}</p><Link to="/auth">{ar?'تسجيل الدخول':'Sign in'}<ArrowUpRight size={17}/></Link></div>}
        {shared===s.id&&<p className="creator-success" role="status"><Check size={17}/>{ar?'بوستك اتنشر.':'Your post is shared.'} <Link to="/">{ar?'شوف Home':'View Home'}</Link></p>}
        <p className="creator-draft-note">{ar?'مسودتك بتفضل هنا أثناء تبديل الاستوديوهات، طول ما الصفحة مفتوحة.':'Your draft stays here as you switch studios while this page is open.'}</p>
      </div>
    </section>;})}
    <footer className="creator-inspiration"><Compass size={22}/><div><strong>{ar?'محتاج شرارة إلهام؟':'Looking for a little inspiration?'}</strong><p>{ar?'Creative Worlds مساحة للاستكشاف والخيال، وقت ما تحب.':'Creative Worlds is a place to explore and imagine, whenever you like.'}</p></div><Link to="/create">{ar?'استكشف العوالم':'Explore the worlds'}<ArrowUpRight size={17}/></Link></footer>
  </main>;
}
