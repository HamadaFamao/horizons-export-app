import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, ArrowDown, ArrowUpRight, Home, Heart, MessageCircle, Palette, FolderOpen, Pin, CalendarDays, FileText, Users, Trophy } from 'lucide-react';
import { headquartersSpaces } from '@/lib/familyHeadquarters';
import HeadquartersArtwork from './HeadquartersArtwork';
import FamilyActivityBadge from './FamilyActivityBadge';
import FamilyBadge from './FamilyBadge';
import './family-headquarters.css';

const icons = { MessageCircle, Palette, FolderOpen, Pin, CalendarDays, FileText, Users, Trophy };

export function FamilyHeadquartersEntry({ family }) {
  return family ? <FamilyBadge name={family.name} headquarters /> : null;
}

export default function FamilyHeadquarters({ family, children }) {
  const { i18n } = useTranslation();
  const ar = i18n.language?.startsWith('ar');
  const titleRef = useRef(null);
  const { hash } = useLocation();
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) {
      target.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, 0);
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [hash, family?.id]);
  const familyName = family?.name || (ar ? 'عيلتك' : 'Your Family');

  return (
    <main className="family-hq" dir={ar ? 'rtl' : 'ltr'}>
      <Helmet><title>{ar ? 'مقر العيلة' : 'Family Headquarters'} · Famo</title><meta name="robots" content="noindex" /></Helmet>
      <div className="family-hq__shell">
        <header className="family-hq__header">
          <Link to="/profile" className="family-hq__back"><ArrowLeft size={16} aria-hidden="true" />{ar ? 'الرجوع لملفك' : 'Back to your profile'}</Link>
          <span className="family-hq__brand"><img src="/branding/famo-mark-approved-transparent.png" alt="Famo" /><span>FAMILY HQ</span></span>
        </header>

        {!family ? <section className="family-hq__empty">
          <Home size={36} strokeWidth={1.25} aria-hidden="true" />
          <h1 ref={titleRef} tabIndex={-1}>{ar ? 'لكل عيلة مكان يجمعها.' : 'Every Family deserves a home.'}</h1>
          <p>{ar ? 'مقر العيلة بيظهر هنا لما تكون جزء من عيلة على Famo.' : 'Your Headquarters will be here when you belong to a Family on Famo.'}</p>
          {children && <div className="family-hq__join">{children}</div>}
        </section> : <>
          <div className="family-hq__identity">
            <span className="family-hq__crest" aria-hidden="true">{Array.from(familyName)[0]}</span>
            <div><p>{ar ? 'مقر العيلة' : 'FAMILY HEADQUARTERS'}</p><h2 dir="auto">{familyName}</h2></div>
            <span className="family-hq__belonging"><Heart size={14} aria-hidden="true" />{ar ? 'مكان يجمعنا' : 'Our place, together'}</span>
          </div>

          <section className="family-hq__welcome" aria-labelledby="hq-welcome">
            <div className="family-hq__welcome-copy">
              <p className="family-hq__eyebrow"><span />{ar ? 'هنا مكانكم' : 'YOU BELONG HERE'}</p>
              <h1 id="hq-welcome" ref={titleRef} tabIndex={-1}>{ar ? <>نوّرتوا<br /><em>بيتكم.</em></> : <>Welcome<br /><em>home.</em></>}</h1>
              <p className="family-hq__intro">{ar ? 'ده مقر عيلتكم.' : 'This is your Family Headquarters.'}</p>
              <p className="family-hq__description">{ar ? 'مكان تتجمعوا فيه، تفكّروا سوا، وتعملوا حاجات تفتخروا بيها. مكان تحسّوا إنه بتاعكم.' : 'A little closer. A little more inspired. A place to come together and make something of your own.'}</p>
              <div className="family-hq__welcome-actions">
                <a href="#hq-spaces" className="family-hq__explore">{ar ? 'اتعرّفوا على مساحاتكم' : 'Explore your spaces'}<ArrowDown size={16} aria-hidden="true" /></a>
                {children && <a href="#hq-family" className="family-hq__explore">{ar ? 'شؤون العيلة' : 'Your Family'}<ArrowDown size={16} aria-hidden="true" /></a>}
              </div>
            </div>
            <div className="family-hq__illustration"><HeadquartersArtwork /><p>{ar ? 'هنا، الحاجات الحلوة بتبدأ سوا.' : 'Good things begin with being together.'}</p></div>
          </section>

          {children && <section id="hq-family" className="family-hq__management" aria-labelledby="hq-family-title" tabIndex={-1}>
            <div className="family-hq__section-heading"><div><p className="family-hq__eyebrow">{ar ? 'مع بعض، في مكان واحد' : 'TOGETHER, IN ONE PLACE'}</p><h2 id="hq-family-title">{ar ? 'شؤون العيلة' : 'Your Family'}</h2></div><p>{ar ? 'أفراد عيلتك وكل التفاصيل اللي بتجمعكم.' : 'Your people and the everyday things that keep you together.'}</p></div>
            {children}
          </section>}

          <section id="hq-spaces" className="family-hq__spaces" aria-labelledby="hq-spaces-title">
            <div className="family-hq__section-heading"><div><p className="family-hq__eyebrow">{ar ? 'مساحة لكل حاجة بتجمعكم' : 'ROOM FOR EVERYTHING YOU SHARE'}</p><h2 id="hq-spaces-title">{ar ? 'بيتكم بيكبر معاكم.' : 'Your home is taking shape.'}</h2></div><p>{ar ? 'اتعرّفوا على استوديو العيلة. وباقي المساحات لسه جاية.' : 'Take a first look inside Family Studio. More spaces will follow.'}</p></div>
            <div className="family-hq__rooms">
              {headquartersSpaces.map(space => {
                const Icon = icons[space.icon];
                return <article key={space.id} className={`family-hq-room family-hq-room--${space.tone}${space.featured ? ' family-hq-room--featured' : ''}`} aria-labelledby={`hq-${space.id}`}>
                  <div className="family-hq-room__top"><span className="family-hq-room__icon"><Icon size={24} strokeWidth={1.4} aria-hidden="true" /></span><span className="family-hq-room__soon">{space.live ? (space.id === 'events' ? (ar ? 'افتح المناسبات' : 'Open Events') : space.id === 'members' ? (ar ? 'شوف الأفراد' : 'Open members') : (ar ? 'ادخل الدردشة' : 'Open chat')) : space.href ? (ar ? 'نظرة أولى' : 'First look') : (ar ? 'قريبًا' : 'Coming soon')}</span></div>
                  <div><h3 id={`hq-${space.id}`}>{space.href ? <Link className="family-hq-room__destination" to={space.href}>{ar ? space.ar : space.name} {['chat','studio','events'].includes(space.id) && <FamilyActivityBadge kinds={space.id==='chat'?['message','meeting']:['meeting']}/>}<ArrowUpRight size={18} aria-hidden="true" /></Link> : (ar ? space.ar : space.name)}</h3><p>{ar ? space.arDescription : space.description}</p></div>
                  {space.featured && <span className="family-hq-room__sketch" aria-hidden="true">{space.id === 'chat' ? <><i /><i /><i /></> : <><i /><i /><i /><i /></>}</span>}
                </article>;
              })}
            </div>
          </section>
          <footer className="family-hq__footer"><Home size={19} strokeWidth={1.3} aria-hidden="true" /><p>{ar ? 'عيلة واحدة. ومكان تحسّوا إنه بيتكم.' : 'One Family. One place to call home.'}</p><span>{ar ? 'مع بعض، على Famo' : 'Together on Famo'}</span></footer>
        </>}
      </div>
    </main>
  );
}
