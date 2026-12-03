import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  Clock,
  Coins,
  Eye,
  Heart,
  MessageCircle,
  Radio,
  Share2,
  Users,
} from 'lucide-react';
import './live-ended.css';

function formatClockDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function LiveEndedScreen({
  host,
  broadcast,
  state,
  duration,
  cleanupPending,
  hasAlternative,
  switching,
  onNext,
  handlers = {},
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const locale = i18n?.resolvedLanguage || i18n?.language || (isAr ? 'ar' : 'en');
  const [copied, setCopied] = useState(false);

  const reasonKey = ['host_ended', 'host_timeout', 'away_timeout'].includes(broadcast?.end_reason)
    ? 'reason_' + broadcast.end_reason
    : 'reason_default';
  const explanation = t('s3.endedScreen.' + reasonKey);
  const summary = state?.endedSummary || null;
  const hostProfile = state?.host || null;

  const peakViewers = Number(broadcast?.peak_viewers ?? 0);
  const uniqueViewers = Number(broadcast?.unique_viewers ?? 0);
  const likesCount = Number(summary?.likeCount ?? broadcast?.like_count ?? 0);
  const messagesCount = Number(summary?.totalMessages ?? 0);
  const giftsCount = Number(summary?.totalGifts ?? 0);
  const coinsTotal = Number(summary?.totalCoins ?? 0);
  const topSupporters = Array.isArray(summary?.topSupporters) ? summary.topSupporters : [];

  const handleShare = async () => {
    const shareText = isAr
      ? `ملخص بث "${broadcast?.title || 'فامو لايف'}": ${formatClockDuration(duration)} • ${peakViewers.toLocaleString(locale)} أعلى مشاهدة • ${likesCount.toLocaleString(locale)} إعجاب • ${coinsTotal.toLocaleString(locale)} عملة على فامو!`
      : `Live summary for "${broadcast?.title || 'Famo Live'}": ${formatClockDuration(duration)} • ${peakViewers.toLocaleString(locale)} peak viewers • ${likesCount.toLocaleString(locale)} likes • ${coinsTotal.toLocaleString(locale)} coins on Famo!`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: broadcast?.title || 'Famo Live',
          text: shareText,
          url: window.location.origin + '/live',
        });
        return;
      }
      await navigator.clipboard?.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      try {
        await navigator.clipboard?.writeText(shareText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2400);
      } catch {
        // ignore clipboard denial
      }
    }
  };

  return (
    <main
      {...handlers}
      className="live-ended-screen"
      dir={isAr ? 'rtl' : 'ltr'}
      aria-labelledby="live-ended-title"
    >
      <section className="live-ended-card">
        <header className="live-ended-header">
          {hostProfile?.avatar_url && (
            <img
              className="live-ended-avatar"
              src={hostProfile.avatar_url || '/default-avatar.svg'}
              alt={hostProfile?.name || ''}
            />
          )}
          <span className="live-ended-pill">{t('s3.endedScreen.title')}</span>
          <h1 id="live-ended-title">{broadcast?.title || t('s3.endedScreen.title')}</h1>
          <p>{explanation}</p>
        </header>

        <div className="live-ended-kpis" aria-label={isAr ? 'إحصائيات البث' : 'Broadcast analytics'}>
          <article className="live-ended-kpi">
            <Clock size={16} />
            <strong>{formatClockDuration(duration)}</strong>
            <small>{t('s3.endedScreen.duration')}</small>
          </article>
          <article className="live-ended-kpi">
            <Eye size={16} />
            <strong>{peakViewers.toLocaleString(locale)}</strong>
            <small>{t('s3.endedScreen.peak_viewers')}</small>
          </article>
          {host && (
            <article className="live-ended-kpi">
              <Users size={16} />
              <strong>{uniqueViewers.toLocaleString(locale)}</strong>
              <small>{t('s3.endedScreen.unique_viewers')}</small>
            </article>
          )}
          <article className="live-ended-kpi">
            <Heart size={16} />
            <strong>{likesCount.toLocaleString(locale)}</strong>
            <small>{isAr ? 'الإعجابات' : 'Likes'}</small>
          </article>
          <article className="live-ended-kpi">
            <MessageCircle size={16} />
            <strong>{messagesCount.toLocaleString(locale)}</strong>
            <small>{isAr ? 'الرسائل' : 'Messages'}</small>
          </article>
          <article className="live-ended-kpi">
            <Coins size={16} />
            <strong>{coinsTotal.toLocaleString(locale)}</strong>
            <small>
              {isAr
                ? `العملات (${giftsCount.toLocaleString(locale)} هدية)`
                : `Coins (${giftsCount.toLocaleString(locale)} gifts)`}
            </small>
          </article>
        </div>

        {topSupporters.length > 0 && (
          <div className="live-ended-supporters">
            <h2>
              <Award size={15} />
              <span>{isAr ? 'أفضل الداعمين في هذا البث' : 'Top Supporters'}</span>
            </h2>
            <div className="live-ended-podium">
              {topSupporters.map((sup, idx) => (
                <div key={sup.user_id || idx} className="live-ended-supporter">
                  <span className="live-ended-medal">{['🥇', '🥈', '🥉'][idx] || '★'}</span>
                  <img src={sup.avatar_url || '/default-avatar.svg'} alt={sup.name || ''} />
                  <div>
                    <strong>{sup.name || (isAr ? 'داعم فامو' : 'Supporter')}</strong>
                    <small>
                      {Number(sup.coins || 0).toLocaleString(locale)} {isAr ? 'عملة' : 'coins'}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {(Number(summary?.pollTotalVotes || 0) > 0 || Number(summary?.qaCount || 0) > 0) && (
          <div className="live-ended-extras">
            {Number(summary?.pollTotalVotes || 0) > 0 && (
              <span>
                📊 {Number(summary.pollTotalVotes).toLocaleString(locale)}{' '}
                {isAr ? 'تصويت بالاستطلاعات' : 'poll votes'}
              </span>
            )}
            {Number(summary?.qaCount || 0) > 0 && (
              <span>
                💬 {Number(summary.qaAnsweredCount || 0)}/{Number(summary.qaCount)}{' '}
                {isAr ? 'أسئلة مُجاب عنها' : 'Q&A answered'}
              </span>
            )}
          </div>
        )}

        {cleanupPending && <p role="status">{t('s3.endedScreen.cleanup_pending')}</p>}

        <div className="live-ended-actions">
          {host && (
            <>
              <Link className="live-ended-primary" to="/live?create=1">
                <Radio size={16} />
                <span>{isAr ? 'بدء بث جديد' : 'Go Live Again'}</span>
              </Link>
              <button type="button" className="live-ended-secondary" onClick={() => void handleShare()}>
                <Share2 size={16} />
                <span>
                  {copied
                    ? isAr
                      ? 'تم نسخ الملخص ✓'
                      : 'Summary Copied ✓'
                    : isAr
                      ? 'مشاركة ملخص البث'
                      : 'Share Summary'}
                </span>
              </button>
            </>
          )}
          {hasAlternative && (
            <button type="button" className="live-ended-primary" disabled={switching} onClick={onNext}>
              {switching ? t('s3.endedScreen.opening_another') : t('s3.endedScreen.watch_another')}
            </button>
          )}
          <Link className="live-ended-ghost" to="/live">
            {t('s3.endedScreen.back_to_discovery')}
          </Link>
        </div>
      </section>
    </main>
  );
}
