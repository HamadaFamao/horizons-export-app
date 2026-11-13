import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { broadcast } from '@/lib/broadcast';

export default function LiveSharedCard({ id, senderId, senderName }) {
  const { t } = useTranslation();
  const [item, setItem] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setItem(null);
    setFailed(false);
    broadcast('live_summary', { broadcastId: id })
      .then((r) => {
        if (active) setItem(r);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (!item) {
    return (
      <div className="rounded-xl border p-3" role="status">
        {failed ? t('s1.live_card.unavailable') : t('s1.live_card.loading')}
      </div>
    );
  }

  const c = item.channel;
  const host = c?.host || item.host;
  const live = c
    ? ['live', 'reconnecting'].includes(c.session?.state)
    : ['live', 'reconnecting'].includes(item.state);
  const coverUrl = c?.session?.cover_url || c?.cover_url || item.cover_url;

  return (
    <Link
      className="block max-w-[280px] rounded-xl border bg-white p-3 text-slate-800"
      to={c ? '/live/channel/' + c.id : '/live/' + id}
    >
      {coverUrl && (
        <img
          className="w-full rounded-lg object-cover aspect-video"
          src={coverUrl}
          alt={t('s1.live_card.cover_alt')}
        />
      )}
      <strong>{live ? t('s1.live_card.live_badge') : t('s1.live_card.offline_badge')}</strong>
      <h3>{c?.title || item.title}</h3>
      <div className="flex items-center gap-2">
        <img
          className="h-9 w-9 rounded-full object-cover"
          src={host.avatar_url || '/default-avatar.svg'}
          alt=""
        />
        <span>{t('s1.live_card.host_label', { name: host.name })}</span>
      </div>
      <p className="text-sm">
        {senderId === host.id
          ? t('s1.live_card.invited_own_live', { sender: senderName || host.name })
          : t('s1.live_card.invited_host_live', {
              sender: senderName || t('s1.common.someone'),
              host: host.name,
            })}
      </p>
      <span>{live ? t('s1.live_card.watch_live') : t('s1.live_card.open_channel')}</span>
    </Link>
  );
}
