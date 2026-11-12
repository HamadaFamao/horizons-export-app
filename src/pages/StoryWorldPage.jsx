import React, {useEffect, useRef} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Helmet} from 'react-helmet';
import {ArrowLeft, ArrowRight, BookOpen, Camera, Film, Mic, Sparkles} from 'lucide-react';
import CreativeWorldArt from '@/components/CreativeWorldArt';
import {creativeWorldById} from '@/lib/creativeWorlds';
import {storyIdeas, storyFormats, storyJourney, storyPath} from '@/lib/storyWorld';
import './story-world.css';

const formatIcons = {video:Film, photos:Camera, voice:Mic, series:BookOpen};
export default function StoryWorldPage() {
  const {i18n} = useTranslation(), ar = i18n.language.startsWith('ar');
  const [params] = useSearchParams(), {idea,format,step} = storyJourney(params);
  const heading = useRef(null);
  useEffect(()=>{window.scrollTo(0,0);heading.current?.focus({preventScroll:true});},[step]);
  const text = (en,arabic) => ar ? arabic : en;
  const back = step === 'space' ? storyPath('way',idea,format) : step === 'way' ? storyPath('idea',idea,format) : '/create';
  return <div className="story-world" dir={ar?'rtl':'ltr'}>
    <Helmet><title>{text('Story World — Famo','عالم الحكايات — Famo')}</title></Helmet>
    <header className="story-top"><Link to={back} className="story-back"><ArrowLeft size={18}/>{step==='idea'?text('Creative Worlds','العوالم الإبداعية'):text('Back','رجوع')}</Link><Link to="/create" aria-label="Famo Creative Worlds"><img src="/branding/famo-mark-approved-transparent.png" alt="Famo" width="64" height="64"/></Link><span><BookOpen size={15}/>{text('Story World','عالم الحكايات')}</span></header>
    <main className="story-main">
      <nav aria-label={text('Your story journey','رحلة حكايتك')} className="story-progress"><ol>{['idea','way','space'].map((s,i)=><li key={s} aria-current={step===s?'step':undefined}><span>{i+1}</span>{[text('A spark','فكرة'),text('Your way','طريقتك'),text('Your story','حكايتك')][i]}</li>)}</ol></nav>
      <section className="story-scene" key={step}>
        <div className="story-intro"><span className="story-kicker"><Sparkles size={14}/>{text('A LITTLE IMAGINATION GOES A LONG WAY','حكاية كبيرة بتبدأ بفكرة صغيرة')}</span>
          <h1 ref={heading} tabIndex={-1}>{step==='idea'?text('What would you like to share today?','نفسك تحكي إيه النهارده؟'):step==='way'?text('How does your story want to be told?','تحب تحكيها إزاي؟'):text('There’s a story only you can tell.','فيه حكاية محدش هيحكيها زيّك.')}</h1>
          <p>{step==='idea'?text('Every unforgettable story starts with one small idea. Make yourself at home.','كل حكاية بتفضل في بالنا بدأت بفكرة صغيرة. خد راحتك، دي مساحتك.'):step==='way'?text('There’s no right way. Just the one that feels like you.','مفيش طريقة صح وطريقة غلط. اختار اللي يشبهك.'):text('No perfect beginning needed. Just a moment that matters to you.','مش محتاج بداية مثالية. مجرد لحظة فارقة معاك.')}</p>
        </div>
        {step==='idea' && <div className="story-idea-layout"><aside className="story-book-art" aria-hidden="true"><CreativeWorldArt world={creativeWorldById('story')}/><span>{text('One small idea.','فكرة صغيرة.')}<br/><em>{text('Endless possibilities.','وحكايات مالهاش آخر.')}</em></span></aside><div className="story-ideas">{storyIdeas.map(item=><Link key={item.id} to={storyPath('way',item,format)} className="story-choice" aria-label={text(item.en,item.ar)}><span className="story-emotion" aria-hidden="true">{item.icon}</span><span><strong>{text(item.en,item.ar)}</strong><small>{text(item.hint,item.arHint)}</small></span><ArrowRight size={17}/></Link>)}</div></div>}
        {step==='way' && <><p className="story-chosen"><span aria-hidden="true">{idea.icon}</span>{text(idea.en,idea.ar)}</p><div className="story-formats">{storyFormats.map(item=>{const Icon=formatIcons[item.id];return <Link key={item.id} to={storyPath('space',idea,item)} className={`story-format story-format--${item.id}`} aria-label={text(item.en,item.ar)}><div className="story-format-art" aria-hidden="true"><span/><Icon size={58} strokeWidth={1.25}/></div><h2>{text(item.en,item.ar)}</h2><p>{text(item.hint,item.arHint)}</p><ArrowRight size={20}/></Link>;})}</div><p className="story-note">{text('You can always take a different path.','تقدر ترجع وتختار طريق تاني في أي وقت.')}</p></>}
        {step==='space' && <div className="story-paper"><span className="story-bookmark" aria-hidden="true"><BookOpen size={23}/></span><span className="story-kicker">{text('THE FIRST PAGE','أول صفحة')}</span><div className="story-chosen"><span aria-hidden="true">{idea.icon}</span>{text(idea.en,idea.ar)}<span aria-hidden="true">·</span>{text(format.en,format.ar)}</div><h2>{text('Imagine the beginning…','تخيّل البداية…')}</h2><p className="story-prompt">{text('Who is there? What do you feel? What’s the one little thing you want someone to remember?','مين معاك؟ حاسس بإيه؟ وإيه التفصيلة الصغيرة اللي نفسك تفضل في بال اللي يسمعك؟')}</p><div className="story-paper-lines" aria-hidden="true"><span/><span/><span/></div><p className="story-honest">{text('Your storytelling space is taking shape. For now, enjoy imagining it. Nothing is created or saved yet.','مساحة الحكي لسه بتتجهّز. دلوقتي خد راحتك في التخيل؛ لسه مفيش محتوى بيتعمل أو بيتحفظ.')}</p><Link className="story-return" to={storyPath('way',idea,format)}>{text('Try another way','جرّب طريقة تانية')}<ArrowLeft size={16}/></Link><Link className="story-other" to="/create">{text('Explore the other worlds','استكشف باقي العوالم')}</Link></div>}
      </section>
    </main>
  </div>;
}
