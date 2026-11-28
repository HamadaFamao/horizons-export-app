import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Crown, Mic, Radio, Film, Award, Image as ImageIcon, ArrowUpRight, Clock3 } from 'lucide-react';
import { useCompetition } from './CompetitionContext';
import './competitions.css';
import './competition-admin-details.css';

export function championshipAdminLink(search, selected) {
  const params = new URLSearchParams(search);
  if (selected) params.set('competition', selected);
  else params.delete('competition');
  const s = String(selected || '');
  const preservesHorizon =
    s === 'broadcasters' ||
    s.startsWith('broadcaster') ||
    s === 'creators' ||
    s.startsWith('video_creator') ||
    s.startsWith('video-creator') ||
    s.startsWith('creator');
  if (!selected || !preservesHorizon) {
    params.delete('horizon');
  }
  if (selected !== 'honor-badges') {
    params.delete('track');
  }
  return '/admin/competitions' + (params.size ? '?' + params.toString() : '');
}

export default function AdminChampionshipsHub() {
  const { arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = ar ? 'rtl' : i18n.dir();
  const { search } = useLocation();

  return (
    <main className="champ-page champ-admin-hub" dir={dir}>
      <header className="champ-admin-heading">
        <div>
          <small className="champ-eyebrow">FAMO / {t('s3.competitions.admin.eyebrow', langOpts)}</small>
          <h1>{t('s3.competitions.admin.hubTitle', langOpts)}</h1>
          <p>{t('s3.competitions.admin.hubSubtitle', langOpts)}</p>
        </div>
      </header>
      <p className="champ-muted">{t('s3.competitions.admin.hubStaffNote', langOpts)}</p>
      <div className="champ-admin-hub-grid">
        <Link className="champ-admin-hub-card" to={championshipAdminLink(search, 'weekly-gift')}>
          <Trophy size={34} />
          <h2>{t('s3.competitions.admin.weeklyTitle', langOpts)}</h2>
          <p>{t('s3.competitions.admin.weeklyCardDesc', langOpts)}</p>
          <span>
            <Clock3 size={16} />
            {t('s3.competitions.admin.weeklyCardAction', langOpts)} <ArrowUpRight size={18} />
          </span>
        </Link>

        <Link className="champ-admin-hub-card champ-admin-hub-card--royal" to={championshipAdminLink(search, 'grand-gifts')}>
          <Crown size={34} />
          <h2>{t('s3.competitions.grand.adminTitle', langOpts)}</h2>
          <p>{t('s3.competitions.grand.adminCardDesc', langOpts)}</p>
          <span>
            <Clock3 size={16} />
            {t('s3.competitions.grand.adminCardAction', langOpts)} <ArrowUpRight size={18} />
          </span>
        </Link>

        <Link className="champ-admin-hub-card champ-admin-hub-card--voice" to={championshipAdminLink(search, 'voice-rooms')}>
          <Mic size={34} />
          <h2>{t('s3.competitions.voiceRooms.adminTitle', langOpts)}</h2>
          <p>{t('s3.competitions.voiceRooms.adminCardDesc', langOpts)}</p>
          <span>
            <Clock3 size={16} />
            {t('s3.competitions.voiceRooms.adminCardAction', langOpts)} <ArrowUpRight size={18} />
          </span>
        </Link>

        <Link className="champ-admin-hub-card champ-admin-hub-card--broadcaster" to={championshipAdminLink(search, 'broadcasters')}>
          <Radio size={34} />
          <h2>{t('s3.competitions.broadcasters.adminTitle', langOpts)}</h2>
          <p>{t('s3.competitions.broadcasters.adminCardDesc', langOpts)}</p>
          <span>
            <Clock3 size={16} />
            {t('s3.competitions.broadcasters.adminCardAction', langOpts)} <ArrowUpRight size={18} />
          </span>
        </Link>

        <Link className="champ-admin-hub-card champ-admin-hub-card--creator" to={championshipAdminLink(search, 'creators')}>
          <Film size={34} />
          <h2>{t('s3.competitions.creators.adminTitle', langOpts)}</h2>
          <p>{t('s3.competitions.creators.adminCardDesc', langOpts)}</p>
          <span>
            <Clock3 size={16} />
            {t('s3.competitions.creators.adminCardAction', langOpts)} <ArrowUpRight size={18} />
          </span>
        </Link>

        <Link className="champ-admin-hub-card champ-admin-hub-card--badges" to={championshipAdminLink(search, 'honor-badges')}>
          <Award size={34} />
          <h2>{t('s3.competitions.honorBadges.hubTitle', langOpts)}</h2>
          <p>{t('s3.competitions.honorBadges.hubDesc', langOpts)}</p>
          <span>
            <Award size={16} />
            {t('s3.competitions.honorBadges.hubAction', langOpts)} <ArrowUpRight size={18} />
          </span>
        </Link>

        <Link className="champ-admin-hub-card champ-admin-hub-card--badges" to={championshipAdminLink(search, 'banners')}>
          <ImageIcon size={34} />
          <h2>{t('s3.competitions.banners.hubTitle', langOpts)}</h2>
          <p>{t('s3.competitions.banners.hubDesc', langOpts)}</p>
          <span>
            <ImageIcon size={16} />
            {t('s3.competitions.banners.hubAction', langOpts)} <ArrowUpRight size={18} />
          </span>
        </Link>
      </div>
    </main>
  );
}
