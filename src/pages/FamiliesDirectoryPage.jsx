import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import FamiliesDirectoryHub from '@/components/family/FamiliesDirectoryHub';

export default function FamiliesDirectoryPage() {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const dir = isAr ? 'rtl' : 'ltr';

  return (
    <div dir={dir} className="min-h-screen bg-[#f8f6f2] dark:bg-slate-950">
      <Helmet>
        <title>{isAr ? 'العائلات والإدارات الإقليمية — فامو' : 'Families & Regional Divisions — FAMO'}</title>
      </Helmet>

      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto max-w-5xl px-3 sm:px-5 h-13 py-2 flex items-center justify-between gap-2">
          <Link
            to="/profile"
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
            <span>{isAr ? 'العودة للملف الشخصي' : 'Back'}</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 dark:text-slate-400">
            <img
              src="/branding/famo-mark-approved-transparent.png"
              alt="FAMO"
              className="w-5 h-5 object-contain"
            />
            {isAr ? 'دليل العائلات والإدارات' : 'FAMO Directory'}
          </span>
        </div>
      </header>

      <FamiliesDirectoryHub />
    </div>
  );
}
