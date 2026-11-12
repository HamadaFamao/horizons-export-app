import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, ArrowUpRight, Sparkles, X } from 'lucide-react';
import CreativeWorldArt from '@/components/CreativeWorldArt';
import { creativeWorlds, creativeWorldById } from '@/lib/creativeWorlds';
import './creative-worlds.css';
import StoryWorldPage from './StoryWorldPage';

export default function CreativeWorldsPage() {
  const { i18n } = useTranslation();
  const arabic = i18n.language.startsWith('ar');
  const location = useLocation(), navigate = useNavigate(), [params] = useSearchParams();
  const world = creativeWorldById(params.get('world'));
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const closePreview = () => location.state?.creativePreview
    ? navigate(-1)
    : navigate('/create', { replace:true, state:{ fromHome:location.state?.fromHome } });
  const backHome = () => location.state?.fromHome ? navigate(-1) : navigate('/');
  if (world?.id === 'story') return <StoryWorldPage />;
  return <div className="creative-worlds" dir={arabic ? 'rtl' : 'ltr'}>
    <Helmet><title>{arabic ? 'عوالم Famo الإبداعية' : 'Creative Worlds — Famo'}</title></Helmet>
    <header className="creative-topbar">
      <button className="creative-back" onClick={backHome}><ArrowLeft size={18}/><span>{arabic ? 'رجوع لـFamo' : 'Back to Famo'}</span></button>
      <Link to="/" aria-label="Famo home"><img src="/branding/famo-mark-approved-transparent.png" alt="Famo" width="70" height="70"/></Link>
      <Link className="creative-back" to="/creator">{arabic ? 'Creator Studio' : 'Creator Studio'} <ArrowUpRight size={17}/></Link>
    </header>
    <main className="creative-main">
      <section className="creative-welcome" aria-labelledby="creative-title">
        <span className="creative-eyebrow"><Sparkles size={15} aria-hidden="true"/> FAMO CREATIVE WORLDS</span>
        <h1 id="creative-title">{arabic ? <>كل فكرة،<br/><em>وراها عالم.</em></> : <>Every spark.<br/><em>A whole new world.</em></>}</h1>
        <p>{arabic ? 'حكاية، صوت، ضحكة أو مغامرة. اختار العالم اللي يشبه خيالك.' : 'A story, a sound, a laugh, an adventure. Find the world that feels like you.'}</p>
        <span className="creative-invitation">{arabic ? 'مساحة للإلهام. جاهز تنشر؟ ادخل Creator Studio.' : 'A space for inspiration. Ready to share? Head to Creator Studio.'} <span aria-hidden="true">✧</span></span>
      </section>
      <section className="creative-gateways" aria-label={arabic ? 'استكشف العوالم الإبداعية' : 'Explore creative worlds'}>
        {creativeWorlds.map((item, index) => <Link key={item.id} className={`creative-gateway creative-gateway--${item.id}`}
          style={{'--world-color':item.color,'--world-wash':item.wash}}
          to={`/create?world=${item.id}`} state={{creativePreview:true,fromHome:location.state?.fromHome}}
          aria-label={`${arabic ? 'استكشف' : 'Explore'} ${arabic ? item.ar : item.title}`}>
          <div className="creative-gateway-top"><span>{String(index+1).padStart(2,'0')}</span><span>{arabic ? item.arEmotion : item.emotion}</span></div>
          <CreativeWorldArt world={item}/>
          <div className="creative-gateway-label"><div><h2>{arabic ? item.ar : item.title}</h2><p>{arabic ? item.arMood : item.mood}</p></div><span className="creative-gateway-arrow"><ArrowUpRight size={19}/></span></div>
        </Link>)}
      </section>
      <footer className="creative-footer"><span aria-hidden="true">✦</span><p>{arabic ? 'دي البداية. العوالم بتاخد شكلها، والخيال مالوش آخر.' : 'This is just the beginning. The worlds are taking shape. Your imagination is limitless.'}</p></footer>
    </main>
    <Dialog.Root open={Boolean(world)} onOpenChange={open=>{if(!open) closePreview();}}>
      {world && <Dialog.Portal><Dialog.Overlay className="creative-preview-overlay"/>
        <Dialog.Content className="creative-preview" dir={arabic?'rtl':'ltr'} style={{'--world-color':world.color,'--world-wash':world.wash}}
          onCloseAutoFocus={event=>{event.preventDefault();document.querySelector(`.creative-gateway--${world.id}`)?.focus({preventScroll:true});}}>
          <Dialog.Close className="creative-preview-close" aria-label={arabic?'اقفل معاينة العالم':'Close world preview'}><X size={20}/></Dialog.Close>
          <CreativeWorldArt world={world}/>
          <span className="creative-eyebrow">{arabic?'لمحة من العالم':'A glimpse of this world'}</span>
          <Dialog.Title>{arabic?world.ar:world.title}</Dialog.Title>
          <p className="creative-preview-mood">{arabic?world.arMood:world.mood}</p>
          <Dialog.Description>{arabic?'العالم ده لسه بيتجهّز. دي بوابة للتخيل والاستكشاف؛ مفيش أدوات إنشاء أو نشر هنا دلوقتي.':'This world is taking shape. For now, this is a place to imagine and explore. Creation and publishing are not available here yet.'}</Dialog.Description>
          <Dialog.Close className="creative-preview-return">{arabic?'استكشف باقي العوالم':'Keep exploring'}</Dialog.Close>
        </Dialog.Content></Dialog.Portal>}
    </Dialog.Root>
  </div>;
}
