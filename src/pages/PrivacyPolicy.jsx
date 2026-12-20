import React from 'react';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { ArrowLeft, Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link, useNavigate } from 'react-router-dom';

const SECTION_NUMBERS = [1, 2, 3, 4, 5, 6];

const PrivacyPolicy = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();

  return (
    <>
      <Helmet>
        <title>{t('s4.legal.privacy.metaTitle')}</title>
        <meta name="description" content={t('s4.legal.privacy.metaDesc')} />
      </Helmet>

      <div
        dir={i18n.dir()}
        className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50"
      >
        <header className="bg-white/80 backdrop-blur-md border-b border-pink-100 sticky top-0 z-40">
          <div className="container mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => navigate('/')}>
                <ArrowLeft className="w-5 h-5 me-2" />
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

        <div className="container mx-auto px-4 py-12 max-w-4xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="card-gradient p-8 rounded-3xl shadow-lg"
          >
            <h1 className="text-4xl font-bold mb-6 gradient-text">
              {t('s4.legal.privacy.title')}
            </h1>
            <p className="text-gray-600 mb-8">{t('s4.legal.privacy.lastUpdated')}</p>

            <div className="space-y-6 text-gray-700">
              {SECTION_NUMBERS.map((num) => (
                <section key={num}>
                  <h2 className="text-2xl font-bold mb-3">
                    {t(`s4.legal.privacy.s${num}Title`)}
                  </h2>
                  <p>{t(`s4.legal.privacy.s${num}Body`)}</p>
                </section>
              ))}
            </div>

            <div className="mt-8 pt-6 border-t border-pink-100 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-gray-600">
                {String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar')
                  ? 'هل ترغب في حذف حسابك أو بيانات تسجيل الدخول بفيسبوك؟'
                  : 'Need to delete your Famo account or Facebook Login data?'}
              </span>
              <Link
                to="/data-deletion"
                className="font-bold text-sky-600 dark:text-cyan-400 hover:underline"
              >
                {String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar')
                  ? 'تعليمات حذف البيانات ←'
                  : 'User Data Deletion Instructions ->'}
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </>
  );
};

export default PrivacyPolicy;
