import React from 'react';
import { Helmet } from 'react-helmet';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Heart, Mail, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function DataDeletionPage() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');

  return (
    <>
      <Helmet>
        <title>
          {isAr ? 'حذف بيانات المستخدم — فامو' : 'User Data Deletion Instructions — Famo'}
        </title>
        <meta
          name="description"
          content={
            isAr
              ? 'تعليمات حذف حساب فامو وبيانات تسجيل الدخول عبر فيسبوك بشكل دائم.'
              : 'Instructions for permanently deleting your Famo account and Facebook Login data.'
          }
        />
      </Helmet>

      <div
        dir={i18n.dir()}
        data-testid="data-deletion-page"
        className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950"
      >
        <header className="bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-pink-100 dark:border-slate-800 sticky top-0 z-40">
          <div className="container mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => navigate('/')}>
                <ArrowLeft className="w-5 h-5 me-2 rtl:rotate-180" />
                {t('s4.legal.common.back')}
              </Button>
              <div className="flex items-center gap-2">
                <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
                <span className="text-xl font-bold gradient-text">
                  {t('s4.legal.common.brand')}
                </span>
              </div>
              <div className="w-20" />
            </div>
          </div>
        </header>

        <main className="container mx-auto px-4 py-10 sm:py-12 max-w-4xl">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-10 shadow-lg space-y-8">
            <div className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-6">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                <ShieldCheck className="w-4 h-4" />
                {isAr ? 'الخصوصية وحذف البيانات (GDPR & Meta)' : 'Privacy & Data Deletion (GDPR & Meta)'}
              </div>
              <h1 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white">
                {isAr
                  ? 'تعليمات حذف حساب وبيانات المستخدم'
                  : 'User Data Deletion Instructions'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isAr
                  ? 'تشرح هذه الصفحة كيفية حذف حسابك في منصة فامو (getfamo.com) وكافة البيانات المرتبطة بتسجيل الدخول عبر فيسبوك بشكل دائم.'
                  : 'This page explains how to permanently delete your Famo (getfamo.com) account and all data collected through Facebook Login.'}
              </p>
            </div>

            <section className="space-y-2.5">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                {isAr
                  ? '1. البيانات التي نجمعها عبر تسجيل الدخول بفيسبوك'
                  : '1. Data Collected via Facebook Login'}
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {isAr
                  ? 'عند استخدام خيار تسجيل الدخول بفيسبوك، نصل فقط إلى الاسم وصورة الملف الشخصي (public_profile) والبريد الإلكتروني (email) لغرض إنشاء حسابك وتوثيق دخولك بأمان على منصة فامو.'
                  : 'When you sign in with Facebook on getfamo.com, Famo only requests your public profile name, profile picture (public_profile), and email address (email) solely to create and authenticate your Famo account.'}
              </p>
            </section>

            <section className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-5">
              <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-rose-500" />
                {isAr
                  ? '2. الخيار الأول: حذف الحساب مباشرة من داخل فامو'
                  : '2. Option 1: Delete Your Account Directly Inside Famo'}
              </h2>
              <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <li>
                  {isAr
                    ? 'سجّل الدخول إلى حسابك عبر صفحة الدخول (/auth).'
                    : 'Sign in to your Famo account at getfamo.com/auth.'}
                </li>
                <li>
                  {isAr
                    ? 'انتقل إلى صفحة الإعدادات (/settings) ← قسم الخصوصية وحذف الحساب.'
                    : 'Open Settings (getfamo.com/settings) -> Privacy / Account Deletion.'}
                </li>
                <li>
                  {isAr
                    ? 'اتبع خطوة تأكيد الحذف لإزالة ملفك الشخصي وبيانات المصادقة نهائياً.'
                    : 'Confirm account deletion to permanently remove your profile and authentication data.'}
                </li>
              </ol>
            </section>

            <section className="space-y-2.5 rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/30 p-5">
              <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Mail className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                {isAr
                  ? '3. الخيار الثاني: طلب الحذف عبر البريد الإلكتروني'
                  : '3. Option 2: Request Deletion via Email'}
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {isAr
                  ? 'إذا تعذر عليك الدخول إلى حسابك، أرسل رسالة إلى فريق الخصوصية والدعم على البريد:'
                  : 'If you cannot access your account, send a data deletion request email to:'}
              </p>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 px-4 py-2.5 text-sm font-mono font-bold text-indigo-700 dark:text-indigo-300 w-fit" dir="ltr">
                famo.media.production@gmail.com
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {isAr
                  ? 'اكتب عنوان الرسالة "Data Deletion Request" مع ذكر البريد الإلكتروني المسجل أو معرّف الحساب (#Profile ID). يتم التحقق من الطلب وحذف كافة بيانات الحساب نهائياً خلال مدة أقصاها 30 يوماً (وعادةً خلال 72 ساعة) مع إرسال تأكيد بالبريد الإلكتروني.'
                  : 'Include the subject "Data Deletion Request" along with your registered email address or #Profile ID. Verified requests are permanently processed within a maximum of 30 days (typically within 72 hours), with email confirmation sent upon completion.'}
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                {isAr
                  ? '4. الخيار الثالث: إلغاء ربط تطبيق فامو من إعدادات فيسبوك'
                  : '4. Option 3: Revoke Famo App Access from Facebook'}
              </h2>
              <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <li>
                  {isAr
                    ? 'افتح حسابك على فيسبوك ← الإعدادات والخصوصية (Settings & Privacy) ← الإعدادات (Settings).'
                    : 'Open your Facebook account -> Settings & Privacy -> Settings.'}
                </li>
                <li>
                  {isAr
                    ? 'اختر التطبيقات ومواقع الويب (Apps and Websites).'
                    : 'Select Apps and Websites.'}
                </li>
                <li>
                  {isAr
                    ? 'ابحث عن تطبيق "Famo" واضغط على إزالة (Remove) لإلغاء ربط حساب فيسبوك فوراً.'
                    : 'Find "Famo" in your active apps list and click Remove to revoke access immediately.'}
                </li>
              </ol>
            </section>

            <footer className="pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
              <div>
                <div className="font-bold text-slate-700 dark:text-slate-200">
                  FAMO DIGITAL TALENT / AFIFI (Org.nr 935 337 216)
                </div>
                <div>Klostergata 15C, 1532 Moss, Norway</div>
              </div>
              <div className="flex items-center gap-4 font-bold">
                <Link to="/privacy" className="text-indigo-600 dark:text-indigo-400 hover:underline">
                  {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
                </Link>
                <Link to="/terms" className="text-indigo-600 dark:text-indigo-400 hover:underline">
                  {isAr ? 'الشروط والأحكام' : 'Terms of Service'}
                </Link>
              </div>
            </footer>
          </div>
        </main>
      </div>
    </>
  );
}
