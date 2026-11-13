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
  const { t, i18n } = useTranslation();
  const heading = useRef(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#studio-meetings') {
      document.getElementById('studio-meetings')?.scrollIntoView({ block: 'start' });
      return;
    }
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [hash]);
  if (!family) return <FamilyHeadquarters family={null} />;

  const getSpaceStatus = id => {
    if (['screen', 'files', 'notes'].includes(id)) return t('s4.familyCore.studio.statusInsideMeeting');
    if (id === 'archive') return t('s4.familyCore.studio.statusOpenArchive');
    if (id === 'meeting') return t('s4.familyCore.studio.statusOpenRoom');
    if (id === 'sessions') return t('s4.familyCore.studio.statusViewInvitations');
    return t('s4.familyCore.studio.statusComingSoon');
  };

  const renderSpaceHeading = space => {
    if (['screen', 'files', 'notes'].includes(space.id)) {
      return <Link to={`${FAMILY_MEETING_PATH}&panel=${space.id}`}>{space.title}</Link>;
    }
    if (space.id === 'archive') return <Link to={FAMILY_ARCHIVE_PATH}>{space.title}</Link>;
    if (space.id === 'meeting') return <Link to={FAMILY_MEETING_PATH}>{space.title}</Link>;
    if (space.id === 'sessions') return <a href="#studio-meetings">{space.title}</a>;
    return space.title;
  };

  return (
    <main className="family-studio" dir={i18n.dir()}>
      <Helmet>
        <title>{t('s4.familyCore.studio.pageTitle')} · Famo</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="family-studio__shell">
        <header className="family-studio__header">
          <Link to={FAMILY_HQ_PATH} className="family-studio__back">
            <ArrowLeft size={16} aria-hidden="true" />
            {t('s4.familyCore.studio.backToHeadquarters')}
          </Link>
          <span className="family-studio__brand">
            <img src="/branding/famo-mark-approved-transparent.png" alt="Famo" />
            <span>{t('s4.familyCore.studio.brandBadge')}</span>
          </span>
        </header>

        <div className="family-studio__identity">
          <span className="family-studio__mark">
            <Palette size={23} strokeWidth={1.3} aria-hidden="true" />
          </span>
          <div>
            <p>{t('s4.familyCore.studio.identityLabel')}</p>
            <span dir="auto">{family.name || t('s4.familyCore.studio.defaultFamilyName')}</span>
          </div>
          <span className="family-studio__note">{t('s4.familyCore.studio.identityNote')}</span>
        </div>

        <section className="family-studio__welcome" aria-labelledby="studio-welcome">
          <div className="family-studio__welcome-copy">
            <p className="family-studio__eyebrow">{t('s4.familyCore.studio.welcomeEyebrow')}</p>
            <h1 id="studio-welcome" ref={heading} tabIndex={-1}>
              {t('s4.familyCore.studio.welcomeLine1')}
              <br />
              <em>{t('s4.familyCore.studio.welcomeHighlight')}</em>
            </h1>
            <p className="family-studio__intro">{t('s4.familyCore.studio.welcomeIntro')}</p>
            <p className="family-studio__description">{t('s4.familyCore.studio.welcomeDescription')}</p>
            <a href="#studio-spaces" className="family-studio__explore">
              {t('s4.familyCore.studio.discoverStudio')}
              <ArrowDown size={16} aria-hidden="true" />
            </a>
          </div>
          <div className="family-studio__scene">
            <StudioArtwork />
            <p>{t('s4.familyCore.studio.artworkCaption')}</p>
          </div>
        </section>

        <MeetingPreparation family={family} />
        <div className="family-studio__thought">
          <span className="family-studio__thought-line" />
          <p>
            {t('s4.familyCore.studio.thoughtLead')}{' '}
            <em>{t('s4.familyCore.studio.thoughtHighlight')}</em>
          </p>
          <span className="family-studio__thought-line" />
        </div>

        <section className="family-studio__spaces" id="studio-spaces" aria-labelledby="studio-spaces-title">
          <div className="family-studio__section-heading">
            <div>
              <p className="family-studio__eyebrow">{t('s4.familyCore.studio.spacesEyebrow')}</p>
              <h2 id="studio-spaces-title">{t('s4.familyCore.studio.spacesTitle')}</h2>
            </div>
            <p>{t('s4.familyCore.studio.spacesSubtitle')}</p>
          </div>
          <div className="family-studio__destinations">
            {studioSpaces.map(space => {
              const Icon = icons[space.icon];
              return (
                <article
                  key={space.id}
                  className={`studio-destination studio-destination--${space.tone}${space.featured ? ' studio-destination--featured' : ''}`}
                  aria-labelledby={`studio-${space.id}`}
                >
                  <div className="studio-destination__top">
                    <span className="studio-destination__icon">
                      <Icon size={23} strokeWidth={1.4} aria-hidden="true" />
                    </span>
                    <span className="studio-destination__status">{getSpaceStatus(space.id)}</span>
                  </div>
                  <div className="studio-destination__copy">
                    <h3 id={`studio-${space.id}`}>{renderSpaceHeading(space)}</h3>
                    <p>{space.description}</p>
                  </div>
                  {space.featured && (
                    <svg className="studio-destination__drawing" viewBox="0 0 110 95" fill="none" aria-hidden="true" focusable="false">
                      {space.id === 'meeting' ? (
                        <>
                          <ellipse cx="53" cy="57" rx="34" ry="14" />
                          <path d="M28 64L24 85M78 64L82 85M40 44V26Q53 8 67 26V44" />
                          <path d="M20 43Q5 26 4 45V61M91 43Q108 28 107 46V62" />
                        </>
                      ) : (
                        <>
                          <rect x="14" y="14" width="82" height="54" rx="8" />
                          <path d="M42 80H69M55 68V80M28 51L45 36L57 44L72 27M65 27H72V35" />
                        </>
                      )}
                    </svg>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <footer className="family-studio__footer">
          <Heart size={17} strokeWidth={1.4} aria-hidden="true" />
          <p>{t('s4.familyCore.studio.footerTitle')}</p>
          <span>{t('s4.familyCore.studio.footerTagline')}</span>
        </footer>
      </div>
    </main>
  );
}
