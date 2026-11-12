import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, ArrowDown, Palette, Video, Monitor, FolderOpen, FileText, Pin, Users, CalendarDays, Archive, Heart } from 'lucide-react';
import { FAMILY_HQ_PATH } from '@/lib/familyHeadquarters';
import { studioSpaces } from '@/lib/familyStudio';
import { FAMILY_MEETING_PATH } from '@/lib/familyMeeting';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import FamilyHeadquarters from './FamilyHeadquarters';
import StudioArtwork from './StudioArtwork';
import MeetingPreparation from './MeetingPreparation.jsx';
import './family-studio.css';

const icons = { Video, Monitor, FolderOpen, FileText, Pin, Users, CalendarDays, Archive };

export default function FamilyStudio({ family }) {
  const { i18n } = useTranslation();
  const ar = i18n.language?.startsWith('ar');
  const heading = useRef(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#studio-meetings') { document.getElementById('studio-meetings')?.scrollIntoView({block:'start'}); return; }
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [hash]);
  if (!family) return <FamilyHeadquarters family={null} />;

  return (
    <main className="family-studio" dir={ar ? 'rtl' : 'ltr'}>
      <Helmet><title>{ar ? 'استوديو العيلة' : 'Family Studio'} · Famo</title><meta name="robots" content="noindex" /></Helmet>
      <div className="family-studio__shell">
        <header className="family-studio__header">
          <Link to={FAMILY_HQ_PATH} className="family-studio__back"><ArrowLeft size={16} aria-hidden="true" />{ar ? 'الرجوع لمقر العيلة' : 'Back to Headquarters'}</Link>
          <span className="family-studio__brand"><img src="/branding/famo-mark-approved-transparent.png" alt="Famo" /><span>FAMILY HQ</span></span>
        </header>

        <div className="family-studio__identity">
          <span className="family-studio__mark"><Palette size={23} strokeWidth={1.3} aria-hidden="true" /></span>
          <div><p>{ar ? 'استوديو العيلة' : 'FAMILY STUDIO'}</p><span dir="auto">{family.name || (ar ? 'عيلتكم' : 'Your Family')}</span></div>
          <span className="family-studio__note">{ar ? 'مكان للأفكار اللي بتجمعكم' : 'A little space for your big ideas'}</span>
        </div>

        <section className="family-studio__welcome" aria-labelledby="studio-welcome">
          <div className="family-studio__welcome-copy">
            <p className="family-studio__eyebrow">{ar ? 'قلب مقر عيلتكم' : 'THE HEART OF YOUR HEADQUARTERS'}</p>
            <h1 id="studio-welcome" ref={heading} tabIndex={-1}>{ar ? <>نوّرتوا<br /><em>من تاني.</em></> : <>Welcome<br /><em>back.</em></>}</h1>
            <p className="family-studio__intro">{ar ? 'هنا عيلتكم بتبني حاجات حلوة سوا.' : 'This is where your Family builds together.'}</p>
            <p className="family-studio__description">{ar ? 'فكرة على ورقة. كلام يفتح طريق جديد. أو لحظة تستاهل تحتفلوا بيها. خُدوا راحتكم، ده مكانكم.' : 'An idea on a page. A conversation that opens a door. A little win worth celebrating. Settle in. This space is yours.'}</p>
            <a href="#studio-spaces" className="family-studio__explore">{ar ? 'اكتشفوا الاستوديو' : 'Discover your studio'}<ArrowDown size={16} aria-hidden="true" /></a>
          </div>
          <div className="family-studio__scene"><StudioArtwork /><p>{ar ? 'افسحوا مكان لفكرتكم الجاية.' : 'Make room for your next great idea.'}</p></div>
        </section>

        <MeetingPreparation family={family} />
        <div className="family-studio__thought"><span className="family-studio__thought-line" /><p>{ar ? <>مساحة نخطّط فيها. حرية نجرّب. <em>وفرحة نعمل حاجة سوا.</em></> : <>Room to think. Freedom to try. <em>Something to make together.</em></>}</p><span className="family-studio__thought-line" /></div>

        <section className="family-studio__spaces" id="studio-spaces" aria-labelledby="studio-spaces-title">
          <div className="family-studio__section-heading">
            <div><p className="family-studio__eyebrow">{ar ? 'فكرتكم الجاية ليها مكان هنا' : 'YOUR NEXT CHAPTER HAS A PLACE HERE'}</p><h2 id="studio-spaces-title">{ar ? 'مكان لكل اللي ممكن نعمله سوا.' : 'Imagine what we could make.'}</h2></div>
            <p>{ar ? 'غرفة اللقاء جاهزة تجمعكم. ومساحات تانية لسه جاية.' : 'Your meeting room is ready. More spaces will follow.'}</p>
          </div>
          <div className="family-studio__destinations">
            {studioSpaces.map(space => {
              const Icon = icons[space.icon];
              return <article key={space.id} className={`studio-destination studio-destination--${space.tone}${space.featured ? ' studio-destination--featured' : ''}`} aria-labelledby={`studio-${space.id}`}>
                <div className="studio-destination__top"><span className="studio-destination__icon"><Icon size={23} strokeWidth={1.4} aria-hidden="true" /></span><span className="studio-destination__status">{['screen','files','notes'].includes(space.id) ? (ar ? 'داخل اللقاء' : 'Inside meeting') : space.id === 'archive' ? (ar ? 'شوف الأرشيف' : 'Open archive') : space.id === 'meeting' ? (ar ? 'ادخل الغرفة' : 'Open room') : space.id === 'sessions' ? (ar ? 'شوف الدعوات' : 'View invitations') : (ar ? 'قريبًا' : 'Coming soon')}</span></div>
                <div className="studio-destination__copy"><h3 id={`studio-${space.id}`}>{['screen','files','notes'].includes(space.id) ? <Link to={FAMILY_MEETING_PATH+'&panel='+space.id}>{ar ? space.ar : space.title}</Link> : space.id === 'archive' ? <Link to={FAMILY_ARCHIVE_PATH}>{ar ? space.ar : space.title}</Link> : space.id === 'meeting' ? <Link to={FAMILY_MEETING_PATH}>{ar ? space.ar : space.title}</Link> : space.id === 'sessions' ? <a href="#studio-meetings">{ar ? space.ar : space.title}</a> : (ar ? space.ar : space.title)}</h3><p>{ar ? space.arDescription : space.description}</p></div>
                {space.featured && <svg className="studio-destination__drawing" viewBox="0 0 110 95" fill="none" aria-hidden="true" focusable="false">{space.id === 'meeting' ? <><ellipse cx="53" cy="57" rx="34" ry="14"/><path d="M28 64L24 85M78 64L82 85M40 44V26Q53 8 67 26V44"/><path d="M20 43Q5 26 4 45V61M91 43Q108 28 107 46V62"/></> : <><rect x="14" y="14" width="82" height="54" rx="8"/><path d="M42 80H69M55 68V80M28 51L45 36L57 44L72 27M65 27H72V35"/></>}</svg>}
              </article>;
            })}
          </div>
        </section>

        <footer className="family-studio__footer"><Heart size={17} strokeWidth={1.4} aria-hidden="true" /><p>{ar ? 'أحلى حاجة هنا، اللي هنعملها سوا.' : 'The best part of this place is what we’ll make together.'}</p><span>{ar ? 'استوديو العيلة · بيتكم الإبداعي' : 'Family Studio · Our creative home'}</span></footer>
      </div>
    </main>
  );
}
