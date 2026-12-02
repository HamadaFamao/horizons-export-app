import LiveSharedCard from './LiveSharedCard';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Play, Lock, Radio, User, Mic, Loader2, Building2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { sharePath } from '@/lib/sharedContent';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';

export default function SharedContentCard(props) {
  return props.content.kind === 'live' ? (
    <LiveSharedCard
      id={props.content.id}
      senderId={props.senderId}
      senderName={props.senderName}
    />
  ) : (
    <OrdinarySharedContentCard {...props} />
  );
}

function OrdinarySharedContentCard({ content, compact = false }) {
  const { kind, id } = content;
  const { t, i18n } = useTranslation();
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);
  const identityOnly = kind === 'studio' || kind === 'profile' || kind === 'live';

  const getLocalizedKindLabel = (k) => {
    if (k === 'post') return t('s2.chatPage.sharedKindPost');
    if (k === 'room') return t('s2.chatPage.sharedKindRoom');
    if (k === 'studio') return t('s2.chatPage.sharedKindPodcast');
    if (k === 'profile') return t('s2.chatPage.sharedKindProfile');
    if (k === 'live') return t('s2.chatPage.sharedKindLive');
    if (k === 'business') return t('phase7.business_share.kind_label', { defaultValue: 'Business Page' });
    return t('s2.chatPage.sharedKindContent');
  };

  const kindLabel = getLocalizedKindLabel(kind);

  useEffect(() => {
    let active = true;
    let revision = 0;
    const refresh = async () => {
      const version = ++revision;
      setResult(null);
      setFailed(false);
      setMediaFailed(false);
      if (identityOnly) return;
      try {
        const { data, error } = await supabase.rpc('get_shared_content', {
          p_kind: kind,
          p_id: id,
        });
        if (active && version === revision) {
          setResult(data);
          setFailed(Boolean(error));
        }
      } catch {
        if (active && version === revision) setFailed(true);
      }
    };
    const visible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    void refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [kind, id, identityOnly]);

  const available = identityOnly || result?.available;
  const waiting = !identityOnly && !result && !failed;
  const Icon =
    kind === 'studio'
      ? Mic
      : kind === 'profile'
        ? User
        : kind === 'business'
          ? Building2
          : Radio;
  const poster =
    result?.thumbnail_url || (result?.type === 'photo' ? result.media_url : null);

  const inner = (
    <>
      {!compact && available && (
        <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 text-indigo-500">
          {!mediaFailed && poster ? (
            <img
              src={poster}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
              onError={() => setMediaFailed(true)}
            />
          ) : !mediaFailed && result?.type === 'video' && result.media_url ? (
            <video
              src={`${result.media_url}#t=1`}
              muted
              playsInline
              preload="metadata"
              aria-hidden="true"
              className="h-full w-full object-cover"
              onLoadedMetadata={(event) => {
                const video = event.currentTarget;
                if (Number.isFinite(video.duration) && video.duration > 0) {
                  video.currentTime = Math.min(1, video.duration / 4);
                }
              }}
              onError={() => setMediaFailed(true)}
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Icon size={32} />
            </div>
          )}
          {result?.type === 'video' && (
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="rounded-full bg-black/50 p-3 text-white">
                <Play size={24} fill="currentColor" />
              </span>
            </span>
          )}
          <span className="absolute bottom-2 start-2 rounded-full bg-black/60 px-2 py-1 text-[10px] text-white">
            {result?.type === 'video' ? t('s2.chatPage.videoBadge') : kindLabel}
          </span>
        </div>
      )}
      <div className="p-3 text-slate-800">
        {waiting ? (
          <span className="flex items-center gap-2 text-sm">
            <Loader2 size={16} className="animate-spin" />
            {t('s2.chatPage.loadingPreview')}
          </span>
        ) : !available ? (
          <span className="flex items-center gap-2 text-sm">
            <Lock size={16} />
            {failed
              ? t('s2.chatPage.previewUnavailableRetry')
              : t('s2.chatPage.contentUnavailable')}
          </span>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-2">
              {result?.user_avatar && (
                <img
                  src={result.user_avatar}
                  alt=""
                  className="h-6 w-6 shrink-0 rounded-full object-cover"
                />
              )}
              <span className="truncate text-sm font-semibold">
                {result?.user_name ||
                  result?.title ||
                  t('s2.chatPage.famoSharedTitle', { kind: kindLabel })}
              </span>
              <VerifiedCheckBadge
                verified={Boolean(result?.business_page_verified || result?.is_verified)}
                size="sm"
                tone="light"
              />
            </div>
            {result?.caption && (
              <p className="mt-1 line-clamp-2 break-words text-xs text-slate-600">
                {result.caption}
              </p>
            )}
            {identityOnly && (
              <p className="mt-1 text-xs text-slate-500">
                {t('s2.chatPage.openInFamoAccessRules')}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );

  const className =
    'block w-full min-w-0 max-w-[280px] overflow-hidden rounded-xl border border-slate-200 bg-white text-start';

  const targetPath =
    kind === 'business' && result?.slug ? `/business/${result.slug}` : sharePath(content);

  return available ? (
    <Link
      dir={i18n.dir()}
      to={targetPath}
      className={`${className} focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500`}
      aria-label={t('s2.chatPage.openSharedKindAria', { kind: kindLabel })}
    >
      {inner}
    </Link>
  ) : (
    <div dir={i18n.dir()} className={className} role="status">
      {inner}
    </div>
  );
}
