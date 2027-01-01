import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Copy,
  Home,
  Megaphone,
  MessageCircle,
  Sparkles,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import {
  AGENCY_TRACKS,
  hasAdAgencyTrack,
  hasCreatorTrack,
  normalizeAgencyTrack,
} from '@/lib/dualTrackAgency';
import { FAMILY_EVENTS_PATH } from '@/lib/familyActivity';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { useAuth } from '@/contexts/AuthContext';
import FamilyActivityBadge from './FamilyActivityBadge';
import FamilyBadge from './FamilyBadge';
import './family-headquarters.css';

export function FamilyHeadquartersEntry({ family }) {
  return family ? <FamilyBadge name={family.name} headquarters /> : null;
}

export default function FamilyHeadquarters({ family, profile, children }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { userProfile } = useAuth();
  const titleRef = useRef(null);
  const { hash } = useLocation();
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) {
      target.scrollIntoView({ block: 'start' });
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
  const isAdAgency = hasAdAgency && !hasCreator;
  const familyCode =
    profile?.family_code ||
    profile?.agency_code ||
    userProfile?.family_code ||
    userProfile?.agency_code ||
    '';

  const handleCopyCode = async () => {
    if (!familyCode) return;
    try {
      await navigator.clipboard.writeText(familyCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <main className="min-h-screen bg-[#f8f6f2] dark:bg-slate-950 pb-16" dir={i18n.dir()}>
      <Helmet>
        <title>{familyName} · Famo</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      <div className="mx-auto max-w-5xl px-3 sm:px-5 pt-4 space-y-4">
        {/* Compact Top Bar */}
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to="/profile"
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 shrink-0"
            >
              <ArrowLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
              {t('s4.familyCore.hq.backToProfile')}
            </Link>
            <Link
              to="/families"
              data-testid="family-hq-leaderboard-link"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 shrink-0"
            >
              <Trophy size={13} aria-hidden="true" />
              <span className="truncate">{isAr ? 'العائلات والإدارات' : 'Families & Divisions'}</span>
            </Link>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 dark:text-slate-400">
            <img
              src="/branding/famo-mark-approved-transparent.png"
              alt="Famo"
              className="w-5 h-5 object-contain"
            />
            {isAdAgency
              ? isAr
                ? 'مقر وكالة الإعلانات'
                : 'Ad Agency Hub'
              : isHybrid
              ? isAr
                ? 'مقر الوكالة الشاملة'
                : 'Full-Service Agency Hub'
              : isAr
              ? 'مقر العائلة'
              : 'Family Hub'}
          </span>
        </header>

        {!family ? (
          <section className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 text-center space-y-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <Home size={34} strokeWidth={1.4} className="mx-auto text-stone-400" aria-hidden="true" />
            <h1 ref={titleRef} tabIndex={-1} className="text-xl font-bold text-stone-900 dark:text-slate-100">
              {t('s4.familyCore.hq.emptyTitle')}
            </h1>
            <p className="text-sm text-stone-500 dark:text-slate-400 max-w-md mx-auto">
              {t('s4.familyCore.hq.emptyDescription')}
            </p>
            {children && <div className="pt-2 text-start">{children}</div>}
          </section>
        ) : (
          <>
            {/* Sleek Compact Family Identity Header */}
            <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-sm space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-amber-500 text-white text-xl font-extrabold flex items-center justify-center shrink-0 shadow-sm">
                    {Array.from(familyName)[0] || 'F'}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1
                        ref={titleRef}
                        tabIndex={-1}
                        dir="auto"
                        className="text-lg sm:text-xl font-extrabold text-stone-900 dark:text-slate-100 truncate"
                      >
                        {familyName}
                      </h1>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          isHybrid
                            ? 'border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-200'
                            : isAdAgency
                            ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                            : 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200'
                        }`}
                      >
                        {isHybrid ? (
                          <Sparkles size={11} />
                        ) : isAdAgency ? (
                          <Megaphone size={11} />
                        ) : (
                          <Users size={11} />
                        )}
                        {isHybrid
                          ? t('phase21.tracks.hybridTitle', {
                              defaultValue: isAr ? 'وكالة شاملة' : 'Full-Service Agency',
                            })
                          : isAdAgency
                          ? t('s4.dualTrack.tracks.adAgencyTitle', {
                              defaultValue: isAr ? 'وكالة إعلانات' : 'Advertising Agency',
                            })
                          : t('s4.dualTrack.tracks.creatorManagementTitle', {
                              defaultValue: isAr ? 'إدارة مبدعين' : 'Creator Management',
                            })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                        {family.isLeader
                          ? isAdAgency
                            ? isAr
                              ? 'وكيل إعلاني'
                              : 'Ads Agent'
                            : isHybrid
                            ? isAr
                              ? 'مدير وكالة شاملة'
                              : 'Full-Service Agency Director'
                            : isAr
                            ? 'مدير العائلة'
                            : 'Family Leader'
                          : isAdAgency
                          ? isAr
                            ? 'عضو فريق الإعلانات'
                            : 'Ad Team Member'
                          : isAr
                          ? 'عضو العائلة'
                          : 'Family Member'}
                      </span>
                      {familyCode && (
                        <>
                          <span>•</span>
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 font-mono text-[11px] text-stone-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            title={isAr ? 'نسخ كود العائلة' : 'Copy family code'}
                          >
                            <span dir="ltr">{familyCode}</span>
                            {copiedCode ? (
                              <Check size={12} className="text-emerald-600" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 3 Real Working Spaces — Direct Quick Access */}
              <nav
                className="grid grid-cols-3 gap-2 sm:gap-3"
                aria-label={isAr ? 'مساحات العائلة' : 'Family Spaces'}
              >
                <Link
                  to="/profile?space=family-chat"
                  className="group flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2.5 sm:px-3.5 sm:py-3 text-emerald-900 hover:bg-emerald-100/80 transition dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-100"
                >
                  <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <MessageCircle size={16} />
                  </span>
                  <div className="text-center sm:text-start min-w-0">
                    <div className="text-xs font-bold flex items-center justify-center sm:justify-start gap-1 truncate">
                      <span>{isAr ? 'شات الوكالة' : 'Agency Chat'}</span>
                      <FamilyActivityBadge kinds={['message', 'meeting']} />
                    </div>
                    <div className="hidden sm:block text-[10px] text-emerald-700/80 dark:text-emerald-300/80 truncate">
                      {isAr ? 'محادثة مباشرة' : 'Live team chat'}
                    </div>
                  </div>
                </Link>

                <Link
                  to={FAMILY_STUDIO_PATH}
                  className="group flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2.5 sm:px-3.5 sm:py-3 text-amber-900 hover:bg-amber-100/80 transition dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100"
                >
                  <span className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
                    <Video size={16} />
                  </span>
                  <div className="text-center sm:text-start min-w-0">
                    <div className="text-xs font-bold flex items-center justify-center sm:justify-start gap-1 truncate">
                      <span>{isAr ? 'الاستوديو' : 'Studio'}</span>
                      <FamilyActivityBadge kinds={['meeting']} />
                    </div>
                    <div className="hidden sm:block text-[10px] text-amber-700/80 dark:text-amber-300/80 truncate">
                      {isAr ? 'الاجتماعات والأرشيف' : 'Meetings & archive'}
                    </div>
                  </div>
                </Link>

                <Link
                  to={FAMILY_EVENTS_PATH}
                  className="group flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-2.5 py-2.5 sm:px-3.5 sm:py-3 text-indigo-900 hover:bg-indigo-100/80 transition dark:border-indigo-800/70 dark:bg-indigo-950/35 dark:text-indigo-100"
                >
                  <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <CalendarDays size={16} />
                  </span>
                  <div className="text-center sm:text-start min-w-0">
                    <div className="text-xs font-bold flex items-center justify-center sm:justify-start gap-1 truncate">
                      <span>{isAr ? 'الفعاليات' : 'Events'}</span>
                      <FamilyActivityBadge kinds={['meeting']} />
                    </div>
                    <div className="hidden sm:block text-[10px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                      {isAr ? 'المواعيد والدعوات' : 'Schedules & invites'}
                    </div>
                  </div>
                </Link>
              </nav>
            </section>

            {/* Management Tabs Content */}
            <section id="hq-family" tabIndex={-1}>
              {children}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
