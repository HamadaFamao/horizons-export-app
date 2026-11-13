import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, ArrowUpRight, Film, Sparkles, X } from 'lucide-react';
import CreativeWorldArt from '@/components/CreativeWorldArt';
import { creativeWorlds, creativeWorldById } from '@/lib/creativeWorlds';
import './creative-worlds.css';
import StoryWorldPage from './StoryWorldPage';

export default function CreativeWorldsPage() {
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const world = creativeWorldById(params.get('world'));

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const closePreview = () =>
    location.state?.creativePreview
      ? navigate(-1)
      : navigate('/create', { replace: true, state: { fromHome: location.state?.fromHome } });

  const backHome = () => (location.state?.fromHome ? navigate(-1) : navigate('/'));

  if (world?.id === 'story') return <StoryWorldPage />;

  return (
    <div className="creative-worlds" dir={isRtl ? 'rtl' : 'ltr'}>
      <Helmet>
        <title>{t('studio_ai.creative_worlds.page_title')}</title>
      </Helmet>

      <header className="creative-topbar">
        <button className="creative-back" onClick={backHome}>
          <ArrowLeft size={18} />
          <span>{t('studio_ai.creative_worlds.back_home')}</span>
        </button>
        <Link to="/" aria-label={t('studio_ai.creative_worlds.home_aria')}>
          <img src="/branding/famo-mark-approved-transparent.png" alt="Famo" width="70" height="70" />
        </Link>
        <Link className="creative-back" to="/creator">
          {t('studio_ai.creative_worlds.creator_studio_link')} <ArrowUpRight size={17} />
        </Link>
      </header>

      <main className="creative-main">
        <section className="creative-welcome" aria-labelledby="creative-title">
          <span className="creative-eyebrow">
            <Sparkles size={15} aria-hidden="true" /> {t('studio_ai.creative_worlds.eyebrow')}
          </span>
          <h1 id="creative-title">
            {t('studio_ai.creative_worlds.hero_line_1')}
            <br />
            <em>{t('studio_ai.creative_worlds.hero_line_2')}</em>
          </h1>
          <p>{t('studio_ai.creative_worlds.hero_desc')}</p>
          <span className="creative-invitation">
            {t('studio_ai.creative_worlds.hero_invitation')} <span aria-hidden="true">✧</span>
          </span>
        </section>

        <section
          className="creative-gateways"
          aria-label={t('studio_ai.creative_worlds.explore_section_aria')}
        >
          {creativeWorlds.map((item, index) => (
            <Link
              key={item.id}
              className={`creative-gateway creative-gateway--${item.id}`}
              style={{ '--world-color': item.color, '--world-wash': item.wash }}
              to={`/create?world=${item.id}`}
              state={{ creativePreview: true, fromHome: location.state?.fromHome }}
              aria-label={t('studio_ai.creative_worlds.explore_world_aria', { world: item.title })}
            >
              <div className="creative-gateway-top">
                <span>{String(index + 1).padStart(2, '0')}</span>
                <span>{item.emotion}</span>
              </div>
              <CreativeWorldArt world={item} />
              <div className="creative-gateway-label">
                <div>
                  <h2>{item.title}</h2>
                  <p>{item.mood}</p>
                </div>
                <span className="creative-gateway-arrow">
                  <ArrowUpRight size={19} />
                </span>
              </div>
            </Link>
          ))}
        </section>

        <footer className="creative-footer">
          <span aria-hidden="true">✦</span>
          <p>{t('studio_ai.creative_worlds.footer_note')}</p>
        </footer>
      </main>

      <Dialog.Root
        open={Boolean(world)}
        onOpenChange={(open) => {
          if (!open) closePreview();
        }}
      >
        {world && (
          <Dialog.Portal>
            <Dialog.Overlay className="creative-preview-overlay" />
            <Dialog.Content
              className="creative-preview"
              dir={isRtl ? 'rtl' : 'ltr'}
              style={{ '--world-color': world.color, '--world-wash': world.wash }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                document.querySelector(`.creative-gateway--${world.id}`)?.focus({ preventScroll: true });
              }}
            >
              <Dialog.Close
                className="creative-preview-close"
                aria-label={t('studio_ai.creative_worlds.close_preview_aria')}
              >
                <X size={20} />
              </Dialog.Close>
              <CreativeWorldArt world={world} />
              <span className="creative-eyebrow">
                {t('studio_ai.creative_worlds.preview_eyebrow')}
              </span>
              <Dialog.Title>{world.title}</Dialog.Title>
              <p className="creative-preview-mood">{world.mood}</p>
              <Dialog.Description>
                {t('studio_ai.creative_worlds.preview_description')}
              </Dialog.Description>

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link
                  to={`/creator?studio=${world.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:opacity-90"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  {t('studio_ai.creative_worlds.open_in_studio_btn')}
                </Link>
                <Link
                  to="/create-moment"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  <Film size={14} aria-hidden="true" />
                  {t('studio_ai.creative_worlds.create_moment_btn')}
                </Link>
              </div>

              <Dialog.Close className="creative-preview-return mt-3">
                {t('studio_ai.creative_worlds.keep_exploring_btn')}
              </Dialog.Close>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </Dialog.Root>
    </div>
  );
}
