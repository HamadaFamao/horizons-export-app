import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  Archive,
  ArrowLeft,
  Disc,
  MessageSquare,
  Monitor,
  Video,
} from 'lucide-react';
import { FAMILY_HQ_PATH } from '@/lib/familyHeadquarters';
import { FAMILY_MEETING_PATH } from '@/lib/familyMeeting';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import FamilyHeadquarters from './FamilyHeadquarters';
import MeetingPreparation from './MeetingPreparation.jsx';
import './family-studio.css';

export default function FamilyStudio({ family }) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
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

  return (
    <main className="min-h-screen bg-[#f8f6f2] dark:bg-slate-950 pb-16" dir={i18n.dir()}>
      <Helmet>
        <title>{isAr ? 'استوديو العائلة' : 'Family Studio'} · Famo</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      <div className="mx-auto max-w-5xl px-3 sm:px-5 pt-4 space-y-4">
        {/* Compact Header */}
        <header className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={FAMILY_HQ_PATH}
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
            {isAr ? 'العودة لمقر العائلة' : 'Back to Family Hub'}
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 dark:text-slate-400">
            <img
              src="/branding/famo-mark-approved-transparent.png"
              alt="Famo"
              className="w-5 h-5 object-contain"
            />
            {isAr ? 'استوديو الاجتماعات' : 'Meeting Studio'}
          </span>
        </header>

        {/* Action-first Studio Card */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <Video size={20} />
            </div>
            <div className="min-w-0">
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-lg sm:text-xl font-extrabold text-stone-900 dark:text-slate-100 truncate"
              >
                {isAr ? 'استوديو العائلة' : 'Family Studio'}
              </h1>
              <p className="text-xs text-stone-500 dark:text-slate-400 truncate" dir="auto">
                {family.name} ·{' '}
                {isAr
                  ? 'صوت وفيديو، شات كتابي، مشاركة شاشة، وملفات'
                  : 'Audio/video, live chat, screen share & files'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={FAMILY_MEETING_PATH}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#486348] hover:bg-[#3c543c] px-4 py-2.5 text-xs font-bold text-white transition"
            >
              <Video size={15} />
              {isAr ? 'دخول غرفة الاجتماع' : 'Open Meeting Room'}
            </Link>
            <Link
              to={FAMILY_ARCHIVE_PATH}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 px-3.5 py-2.5 text-xs font-semibold text-stone-700 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Archive size={15} />
              {isAr ? 'الأرشيف' : 'Archive'}
            </Link>
          </div>
        </section>

        {/* Active Meeting & Scheduling Directly at Top */}
        <MeetingPreparation family={family} />

        {/* 3 Real Working Capabilities Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            to={FAMILY_MEETING_PATH}
            className="rounded-xl border border-stone-200 bg-white p-3.5 flex items-start gap-3 hover:border-emerald-300 transition dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 shrink-0">
              <MessageSquare size={16} />
            </div>
            <div>
              <h2 className="text-xs font-bold text-stone-900 dark:text-slate-100">
                {isAr ? 'شات كتابي وصوت وفيديو' : 'Live Chat, Audio & Video'}
              </h2>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {isAr
                  ? 'شات فوري مدمج، رفع اليد، وكتم/إلغاء كتم الأعضاء.'
                  : 'Built-in live chat, raise hand, mute/unmute controls.'}
              </p>
            </div>
          </Link>

          <Link
            to={`${FAMILY_MEETING_PATH}&panel=files`}
            className="rounded-xl border border-stone-200 bg-white p-3.5 flex items-start gap-3 hover:border-amber-300 transition dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="p-2 rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 shrink-0">
              <Monitor size={16} />
            </div>
            <div>
              <h2 className="text-xs font-bold text-stone-900 dark:text-slate-100">
                {isAr ? 'مشاركة الشاشة والملفات والملاحظات' : 'Screen Share, Files & Notes'}
              </h2>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {isAr
                  ? 'اعرض شاشتك وتعاون على نفس الملفات والملاحظات.'
                  : 'Present your screen and collaborate on shared docs.'}
              </p>
            </div>
          </Link>

          <Link
            to={FAMILY_ARCHIVE_PATH}
            className="rounded-xl border border-stone-200 bg-white p-3.5 flex items-start gap-3 hover:border-indigo-300 transition dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 shrink-0">
              <Disc size={16} />
            </div>
            <div>
              <h2 className="text-xs font-bold text-stone-900 dark:text-slate-100">
                {isAr ? 'الأرشيف والتسجيلات' : 'Archive & Recordings'}
              </h2>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {isAr
                  ? 'راجع جميع الاجتماعات السابقة ومرفقاتها وملاحظاتها.'
                  : 'Review past meetings, attached files, and notes.'}
              </p>
            </div>
          </Link>
        </div>
      </div>
    </main>
  );
}
