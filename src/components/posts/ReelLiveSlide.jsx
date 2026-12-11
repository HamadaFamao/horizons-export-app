import React, { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Eye, Loader2, Radio, Users, Volume2, VolumeX } from 'lucide-react';
import BroadcastVideo from '@/components/broadcast/BroadcastVideo';
import { broadcast } from '@/lib/broadcast';
import { liveArtwork } from '@/lib/broadcastEntry';
import { livePreviewIdentity } from '@/lib/livePreviewParticipant';
import { livePreviewLease } from '@/lib/livePreviewLease';

export default function ReelLiveSlide({ item, index, active, onEnterLive, onEnded }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [track, setTrack] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(true);
  const [silent, setSilent] = useState(false);
  const [ended, setEnded] = useState(false);
  const roomRef = useRef(null);
  const audioElsRef = useRef(new Map());
  const mutedRef = useRef(true);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  useEffect(() => {
    if (!active || ended || !item?.id) {
      setTrack(null);
      setConnecting(false);
      return undefined;
    }

    let cancelled = false;
    let identity = null;
    let previewGeneration = null;
    let room = null;
    let renewTimer = null;

    const cleanup = async () => {
      clearTimeout(renewTimer);
      setTrack(null);
      setConnecting(false);
      for (const [trk, el] of audioElsRef.current) {
        trk.detach(el);
        el.remove();
      }
      audioElsRef.current.clear();
      room?.removeAllListeners();
      await room?.disconnect().catch(() => {});
      if (roomRef.current === room) roomRef.current = null;
      if (identity) {
        try {
          await broadcast('preview_leave', {
            broadcastId: item.id,
            identity,
            previewGeneration,
          });
        } catch {
          // Safe cleanup on leave
        }
      }
    };

    const startPreview = async () => {
      setConnecting(true);
      try {
        await livePreviewLease.stop().catch(() => {});
        const c = await broadcast('preview_join', {
          broadcastId: item.id,
          requestId: crypto.randomUUID(),
          skipContextCheck: true,
        });
        if (cancelled) {
          await broadcast('preview_leave', {
            broadcastId: item.id,
            identity: c.preview?.identity,
            previewGeneration: c.preview?.generation,
          }).catch(() => {});
          return;
        }
        identity = c.preview.identity;
        previewGeneration = c.preview.generation;
        const videoOnly = c.preview.silent === true;
        setSilent(videoOnly);
        mutedRef.current = true;
        setMuted(true);

        room = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = room;

        const updateTrack = () => {
          if (cancelled) return;
          const target = livePreviewIdentity(c);
          const p = room.remoteParticipants.get(target);
          const pub = p?.getTrackPublication(Track.Source.Camera);
          pub?.setVideoQuality?.(0);
          if (videoOnly) {
            for (const person of room.remoteParticipants.values()) {
              for (const publication of person.trackPublications.values()) {
                const wanted =
                  person.identity === target && publication.source === Track.Source.Camera;
                if (publication.isSubscribed !== wanted) publication.setSubscribed(wanted);
                if (wanted) publication.setVideoQuality?.(0);
              }
            }
          }
          setTrack(
            !pub?.isMuted && pub?.track?.mediaStreamTrack?.readyState !== 'ended'
              ? pub?.track || null
              : null
          );
        };

        room.on(RoomEvent.TrackSubscribed, (trk) => {
          if (trk.kind === Track.Kind.Audio && !videoOnly) {
            const el = trk.attach();
            el.muted = mutedRef.current;
            el.autoplay = true;
            document.body.appendChild(el);
            audioElsRef.current.set(trk, el);
          }
          updateTrack();
        });
        room.on(RoomEvent.TrackUnsubscribed, (trk) => {
          const el = audioElsRef.current.get(trk);
          if (el) {
            trk.detach(el);
            el.remove();
            audioElsRef.current.delete(trk);
          }
          updateTrack();
        });
        for (const ev of [
          RoomEvent.TrackPublished,
          RoomEvent.TrackMuted,
          RoomEvent.TrackUnmuted,
          RoomEvent.ParticipantConnected,
          RoomEvent.ParticipantDisconnected,
        ]) {
          room.on(ev, updateTrack);
        }
        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) setTrack(null);
        });

        await room.connect(c.url, c.token, { autoSubscribe: !videoOnly });
        if (!cancelled) {
          setConnecting(false);
          updateTrack();
          const renew = async () => {
            if (cancelled || document.hidden) return;
            try {
              await broadcast('preview_read', {
                broadcastId: item.id,
                identity,
                previewGeneration,
              });
              if (!cancelled) renewTimer = setTimeout(renew, 5000);
            } catch (err) {
              const code = String(err?.message || '');
              if (
                [
                  'broadcast_ended',
                  'broadcast_unavailable',
                  'broadcast_preview_unavailable',
                ].includes(code)
              ) {
                setEnded(true);
                onEndedRef.current?.(item.id);
              }
            }
          };
          renewTimer = setTimeout(renew, 5000);
        }
      } catch (err) {
        if (!cancelled) {
          setConnecting(false);
          const code = String(err?.message || '');
          if (
            [
              'broadcast_ended',
              'broadcast_unavailable',
              'broadcast_preview_unavailable',
            ].includes(code)
          ) {
            setEnded(true);
            onEndedRef.current?.(item.id);
          }
        }
      }
    };

    void startPreview();
    return () => {
      cancelled = true;
      void cleanup();
    };
  }, [active, ended, item?.id]);

  const toggleSound = async (e) => {
    e.stopPropagation();
    if (silent) return;
    const next = !muted;
    try {
      if (!next) await roomRef.current?.startAudio();
      mutedRef.current = next;
      for (const el of audioElsRef.current.values()) el.muted = next;
      setMuted(next);
    } catch {
      mutedRef.current = true;
      for (const el of audioElsRef.current.values()) el.muted = true;
      setMuted(true);
    }
  };

  const pkMode = item?.pk_mode || null;
  const studioMode = item?.studio_mode || 'classic';
  const guestCount = Number(item?.guest_count || 0);
  const modeLabel =
    pkMode === 'team2v2'
      ? '⚔ PK 2v2'
      : pkMode === '1v1'
        ? '⚔ PK 1v1'
        : studioMode === 'podcast'
          ? isAr
            ? '🎙 بودكاست'
            : '🎙 Podcast'
          : studioMode === 'gaming'
            ? isAr
              ? '🎮 ألعاب'
              : '🎮 Gaming'
            : null;
  const hostAvatar = item?.business_page?.logo_url || item?.avatar_url || '/default-avatar.svg';
  const hostName = item?.business_page?.name || item?.name || 'Famo';

  return (
    <section
      data-reel-index={index}
      data-reel-live-id={item?.id}
      className="relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden bg-black"
      aria-roledescription="slide"
      aria-label={item?.title || (isAr ? 'بث مباشر' : 'Live broadcast')}
    >
      <div className="relative mx-auto h-full w-full max-w-2xl overflow-hidden bg-slate-950 shadow-2xl">
        {track ? (
          <div className="h-full w-full [&>video]:h-full [&>video]:w-full [&>video]:object-cover">
            <BroadcastVideo track={track} />
          </div>
        ) : (
          <img
            src={liveArtwork(item)}
            alt={item?.title || hostName}
            className="h-full w-full object-cover opacity-80"
          />
        )}

        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center gap-2 px-4 pt-16"
          aria-hidden="true"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-xs font-extrabold text-white shadow-lg">
            <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
            <Radio className="h-3.5 w-3.5" />
            <span>{isAr ? 'مباشر الآن' : 'LIVE NOW'}</span>
          </span>

          {modeLabel && (
            <span className="rounded-full border border-white/25 bg-slate-900/80 px-2.5 py-1 text-xs font-bold text-white">
              {modeLabel}
            </span>
          )}

          {guestCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-slate-900/80 px-2.5 py-1 text-xs font-bold text-white">
              <Users className="h-3.5 w-3.5" />
              <span>+{guestCount}</span>
            </span>
          )}

          <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-xs font-bold text-white">
            <Eye className="h-3.5 w-3.5" />
            <span>{Number(item?.viewer_count || 0)}</span>
          </span>
        </div>

        {connecting && !track && !ended && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-xs font-bold text-white">
              <Loader2 className="h-4 w-4 animate-spin text-rose-400" />
              <span>{isAr ? 'جارٍ تشغيل معاينة البث...' : 'Connecting live preview...'}</span>
            </span>
          </div>
        )}

        {track && !silent && (
          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? (isAr ? 'تشغيل الصوت' : 'Unmute preview') : isAr ? 'كتم الصوت' : 'Mute preview'}
            className="absolute bottom-[calc(6.5rem+env(safe-area-inset-bottom))] end-3 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white shadow-lg transition hover:bg-black/80"
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 space-y-3 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-4 pb-[max(2.75rem,calc(2rem+env(safe-area-inset-bottom)))] pt-24">
          <div className="flex items-center gap-3">
            <img
              src={hostAvatar}
              alt={hostName}
              className="h-11 w-11 shrink-0 rounded-full border-2 border-rose-500 object-cover"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                  e.currentTarget.src = '/default-avatar.svg';
                }
              }}
            />
            <div className="min-w-0 flex-1 text-white">
              <strong className="block truncate text-base font-extrabold drop-shadow">
                {item?.title || hostName}
              </strong>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-white/80">
                <span className="truncate font-semibold">{hostName}</span>
                {item?.category && (
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-bold text-white">
                    {item.category}
                  </span>
                )}
              </div>
            </div>
          </div>

          {ended ? (
            <p className="pointer-events-auto rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-center text-xs font-bold text-white/90">
              {isAr ? 'انتهى هذا البث — اسحب للأعلى لمتابعة الفيديوهات' : 'This Live ended — swipe up for more videos'}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => onEnterLive?.(item)}
              className="pointer-events-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 via-pink-500 to-fuchsia-600 px-5 py-3 text-sm font-extrabold text-white shadow-xl transition hover:opacity-95 active:scale-[0.99]"
            >
              <Radio className="h-4 w-4" aria-hidden="true" />
              <span>{isAr ? 'ادخل البث المباشر الآن' : 'Join Live Broadcast'}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
