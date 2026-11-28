import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, ArrowDown, ArrowUpRight, Home, Heart, Megaphone, MessageCircle, Palette, FolderOpen, Pin, CalendarDays, FileText, Sparkles, Users, Trophy } from 'lucide-react';
import { AGENCY_TRACKS, hasAdAgencyTrack, hasCreatorTrack, normalizeAgencyTrack } from '@/lib/dualTrackAgency';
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
  const { t, i18n } = useTranslation();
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
  const familyName = family?.name || t('s4.familyCore.hq.defaultFamilyName');
  const normalizedTrack = normalizeAgencyTrack(family?.agencyType);
  const hasCreator = hasCreatorTrack(family) || hasCreatorTrack(normalizedTrack);
  const hasAdAgency = hasAdAgencyTrack(family) || hasAdAgencyTrack(normalizedTrack);
  const isHybrid = normalizedTrack === AGENCY_TRACKS.HYBRID || (hasCreator && hasAdAgency);
  const isAdAgency = hasAdAgency;

  const getRoomStatusLabel = space => {
    if (space.live) {
      if (space.id === 'events') return t('s4.familyCore.hq.openEvents');
      if (space.id === 'members') return t('s4.familyCore.hq.openMembers');
      return t('s4.familyCore.hq.openChat');
    }
    if (space.href) return t('s4.familyCore.hq.firstLook');
    return t('s4.familyCore.hq.comingSoon');
  };

  return (
    <main className="family-hq" dir={i18n.dir()}>
      <Helmet>
        <title>{t('s4.familyCore.hq.pageTitle')} · Famo</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="family-hq__shell">
        <header className="family-hq__header">
          <Link to="/profile" className="family-hq__back">
            <ArrowLeft size={16} aria-hidden="true" />
            {t('s4.familyCore.hq.backToProfile')}
          </Link>
          <span className="family-hq__brand">
            <img src="/branding/famo-mark-approved-transparent.png" alt="Famo" />
            <span>{t('s4.familyCore.hq.brandBadge')}</span>
          </span>
        </header>

        {!family ? (
          <section className="family-hq__empty">
            <Home size={36} strokeWidth={1.25} aria-hidden="true" />
            <h1 ref={titleRef} tabIndex={-1}>{t('s4.familyCore.hq.emptyTitle')}</h1>
            <p>{t('s4.familyCore.hq.emptyDescription')}</p>
            {children && <div className="family-hq__join">{children}</div>}
          </section>
        ) : (
          <>
            <div className="family-hq__identity">
              <span className="family-hq__crest" aria-hidden="true">{Array.from(familyName)[0]}</span>
              <div>
                <p>{t('s4.familyCore.hq.identityLabel')}</p>
                <div className="family-hq__identity-row">
                  <h2 dir="auto">{familyName}</h2>
                  <span
                    className={`family-hq__track-pill ${
                      isHybrid
                        ? 'border-purple-300/80 bg-gradient-to-r from-purple-500/15 to-amber-500/15 text-purple-900 dark:border-purple-400/40 dark:from-purple-500/25 dark:to-amber-500/20 dark:text-amber-200'
                        : isAdAgency
                        ? 'family-hq__track-pill--ad'
                        : 'family-hq__track-pill--creator'
                    }`}
                  >
                    {isHybrid ? (
                      <Sparkles size={13} aria-hidden="true" />
                    ) : isAdAgency ? (
                      <Megaphone size={13} aria-hidden="true" />
                    ) : (
                      <Users size={13} aria-hidden="true" />
                    )}
                    {isHybrid
                      ? t('phase21.tracks.hybridTitle', { defaultValue: 'Hybrid Agency' })
                      : isAdAgency
                      ? t('s4.dualTrack.tracks.adAgencyTitle', { defaultValue: 'Advertising Agency' })
                      : t('s4.dualTrack.tracks.creatorManagementTitle', { defaultValue: 'Creator Management' })}
                  </span>
                </div>
              </div>
              <div className="family-hq__identity-actions">
                {children && (
                  <a href="#hq-family" className="family-hq__studio-link">
                    <Sparkles size={13} aria-hidden="true" />
                    {isAdAgency
                      ? t('s4.dualTrack.hq.openClientStudio', { defaultValue: 'Growth & Client Studio' })
                      : t('s4.dualTrack.hq.openGrowthHub', { defaultValue: 'Growth Hub' })}
                    <ArrowDown size={13} aria-hidden="true" />
                  </a>
                )}
                <span className="family-hq__belonging">
                  <Heart size={14} aria-hidden="true" />
                  {t('s4.familyCore.hq.belongingTag')}
                </span>
              </div>
            </div>

            <section className="family-hq__welcome" aria-labelledby="hq-welcome">
              <div className="family-hq__welcome-copy">
                <p className="family-hq__eyebrow"><span />{t('s4.familyCore.hq.welcomeEyebrow')}</p>
                <h1 id="hq-welcome" ref={titleRef} tabIndex={-1}>
                  {t('s4.familyCore.hq.welcomeLine1')}
                  <br />
                  <em>{t('s4.familyCore.hq.welcomeHighlight')}</em>
                </h1>
                <p className="family-hq__intro">{t('s4.familyCore.hq.welcomeIntro')}</p>
                <p className="family-hq__description">{t('s4.familyCore.hq.welcomeDescription')}</p>
                <div className="family-hq__welcome-actions">
                  <a href="#hq-spaces" className="family-hq__explore">
                    {t('s4.familyCore.hq.exploreSpaces')}
                    <ArrowDown size={16} aria-hidden="true" />
                  </a>
                  {children && (
                    <a href="#hq-family" className="family-hq__explore">
                      {t('s4.familyCore.hq.yourFamilyAction')}
                      <ArrowDown size={16} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
              <div className="family-hq__illustration">
                <HeadquartersArtwork />
                <p>{t('s4.familyCore.hq.illustrationCaption')}</p>
              </div>
            </section>

            {children && (
              <section id="hq-family" className="family-hq__management" aria-labelledby="hq-family-title" tabIndex={-1}>
                <div className="family-hq__section-heading">
                  <div>
                    <p className="family-hq__eyebrow">{t('s4.familyCore.hq.managementEyebrow')}</p>
                    <h2 id="hq-family-title">{t('s4.familyCore.hq.managementTitle')}</h2>
                  </div>
                  <p>{t('s4.familyCore.hq.managementSubtitle')}</p>
                </div>
                {children}
              </section>
            )}

            <section id="hq-spaces" className="family-hq__spaces" aria-labelledby="hq-spaces-title">
              <div className="family-hq__section-heading">
                <div>
                  <p className="family-hq__eyebrow">{t('s4.familyCore.hq.spacesEyebrow')}</p>
                  <h2 id="hq-spaces-title">{t('s4.familyCore.hq.spacesTitle')}</h2>
                </div>
                <p>{t('s4.familyCore.hq.spacesSubtitle')}</p>
              </div>
              <div className="family-hq__rooms">
                {headquartersSpaces.map(space => {
                  const Icon = icons[space.icon];
                  return (
                    <article
                      key={space.id}
                      className={`family-hq-room family-hq-room--${space.tone}${space.featured ? ' family-hq-room--featured' : ''}`}
                      aria-labelledby={`hq-${space.id}`}
                    >
                      <div className="family-hq-room__top">
                        <span className="family-hq-room__icon">
                          <Icon size={24} strokeWidth={1.4} aria-hidden="true" />
                        </span>
                        <span className="family-hq-room__soon">{getRoomStatusLabel(space)}</span>
                      </div>
                      <div>
                        <h3 id={`hq-${space.id}`}>
                          {space.href ? (
                            <Link className="family-hq-room__destination" to={space.href}>
                              {space.name}{' '}
                              {['chat', 'studio', 'events'].includes(space.id) && (
                                <FamilyActivityBadge kinds={space.id === 'chat' ? ['message', 'meeting'] : ['meeting']} />
                              )}
                              <ArrowUpRight size={18} aria-hidden="true" />
                            </Link>
                          ) : (
                            space.name
                          )}
                        </h3>
                        <p>{space.description}</p>
                      </div>
                      {space.featured && (
                        <span className="family-hq-room__sketch" aria-hidden="true">
                          {space.id === 'chat' ? <><i /><i /><i /></> : <><i /><i /><i /><i /></>}
                        </span>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
            <footer className="family-hq__footer">
              <Home size={19} strokeWidth={1.3} aria-hidden="true" />
              <p>{t('s4.familyCore.hq.footerTitle')}</p>
              <span>{t('s4.familyCore.hq.footerTagline')}</span>
            </footer>
          </>
        )}
      </div>
    </main>
  );
}
