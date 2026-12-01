import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Gift, Volume2, VolumeX } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';

export function resolveEffectiveMuted(hostMuted, personalOverride) {
  if (personalOverride === 'unmuted') return false;
  if (personalOverride === 'muted') return true;
  return Boolean(hostMuted);
}

const DEFAULT_GIFT_AUDIO_CONTEXT = Object.freeze({
  surface: null,
  contextId: null,
  isHost: false,
  hostMuted: false,
  personalOverride: null,
  effectiveMuted: false,
  busy: false,
  toggleHostMute: async () => false,
  togglePersonalMute: () => {},
});

const GiftAudioContext = createContext(DEFAULT_GIFT_AUDIO_CONTEXT);

export function GiftAudioProvider({
  surface,
  contextId,
  isHost = false,
  userId = null,
  children,
}) {
  const normalizedSurface =
    surface === 'room' || surface === 'broadcast' ? surface : null;
  const normalizedContextId = contextId ? String(contextId) : null;
  const isHostBool = Boolean(isHost);

  const [hostMuted, setHostMuted] = useState(false);
  const [personalOverride, setPersonalOverride] = useState(null);
  const [busy, setBusy] = useState(false);

  const hostMutedRef = useRef(false);
  const busyRef = useRef(false);
  const channelRef = useRef(null);
  const hasLiveUpdateRef = useRef(false);
  const lastUnlockDispatchRef = useRef(0);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.addEventListener !== 'function'
    ) {
      return undefined;
    }
    const handleUnlock = () => {
      const now = Date.now();
      if (now - lastUnlockDispatchRef.current < 400) return;
      lastUnlockDispatchRef.current = now;
      if (typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
        window.dispatchEvent(new Event('famo-audio-unlocked'));
      }
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('touchend', handleUnlock, { passive: true });
    window.addEventListener('click', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('pointerdown', handleUnlock);
        window.removeEventListener('touchend', handleUnlock);
        window.removeEventListener('click', handleUnlock);
        window.removeEventListener('keydown', handleUnlock);
      }
    };
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !normalizedSurface ||
      !normalizedContextId
    ) {
      hostMutedRef.current = false;
      busyRef.current = false;
      hasLiveUpdateRef.current = false;
      setHostMuted(false);
      setPersonalOverride(null);
      setBusy(false);
      return undefined;
    }

    let active = true;
    hostMutedRef.current = false;
    busyRef.current = false;
    hasLiveUpdateRef.current = false;
    setHostMuted(false);
    setPersonalOverride(null);
    setBusy(false);

    const applyHostMuted = (nextMutedRaw, { fromLive = true } = {}) => {
      if (fromLive) {
        hasLiveUpdateRef.current = true;
      }
      const nextMuted = Boolean(nextMutedRaw);
      const prevMuted = hostMutedRef.current;
      hostMutedRef.current = nextMuted;
      setHostMuted(nextMuted);

      if (!prevMuted && nextMuted) {
        setPersonalOverride(null);
      } else if (prevMuted && !nextMuted) {
        setPersonalOverride((prev) => (prev === 'unmuted' ? null : prev));
      }
    };

    const fetchInitial = async () => {
      try {
        const { data, error } = await supabase.rpc(
          'get_surface_gift_audio_muted',
          {
            p_surface: normalizedSurface,
            p_context_id: normalizedContextId,
          }
        );
        if (!active || error || hasLiveUpdateRef.current) return;
        if (data && typeof data.host_muted === 'boolean') {
          applyHostMuted(data.host_muted, { fromLive: false });
        }
      } catch {
        // Non-fatal: retain default unmuted state if initial fetch fails
      }
    };

    void fetchInitial();

    const channelName = `gift-audio:${normalizedSurface}:${normalizedContextId}`;
    const channel = supabase
      .channel(channelName)
      .on('broadcast', { event: 'gift_audio_state' }, ({ payload }) => {
        if (!active || !payload) return;
        if (payload.surface && payload.surface !== normalizedSurface) return;
        if (
          payload.context_id &&
          String(payload.context_id) !== normalizedContextId
        ) {
          return;
        }
        if (typeof payload.host_muted === 'boolean') {
          applyHostMuted(payload.host_muted);
        }
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'surface_gift_audio_settings',
          filter: `context_id=eq.${normalizedContextId}`,
        },
        (payload) => {
          if (!active) return;
          const row = payload?.new;
          if (!row) return;
          if (row.surface && row.surface !== normalizedSurface) return;
          if (typeof row.host_muted === 'boolean') {
            applyHostMuted(row.host_muted);
          }
        }
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      active = false;
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
      try {
        if (channel && typeof supabase?.removeChannel === 'function') {
          void supabase.removeChannel(channel);
        }
      } catch {
        // Ignore teardown failures
      }
    };
  }, [normalizedSurface, normalizedContextId]);

  const toggleHostMute = useCallback(async () => {
    if (
      !isHostBool ||
      !normalizedSurface ||
      !normalizedContextId ||
      busyRef.current
    ) {
      return false;
    }

    const nextMuted = !hostMutedRef.current;
    busyRef.current = true;
    setBusy(true);

    try {
      const { data, error } = await supabase.rpc(
        'set_surface_gift_audio_muted',
        {
          p_surface: normalizedSurface,
          p_context_id: normalizedContextId,
          p_muted: nextMuted,
        }
      );

      if (error || data?.success === false) {
        return false;
      }

      const confirmedMuted =
        typeof data?.host_muted === 'boolean' ? data.host_muted : nextMuted;

      hasLiveUpdateRef.current = true;
      hostMutedRef.current = confirmedMuted;
      setHostMuted(confirmedMuted);
      setPersonalOverride(null);

      const channel = channelRef.current;
      if (channel && typeof channel.send === 'function') {
        void channel
          .send({
            type: 'broadcast',
            event: 'gift_audio_state',
            payload: {
              surface: normalizedSurface,
              context_id: normalizedContextId,
              host_muted: confirmedMuted,
              updated_by: userId || null,
            },
          })
          .catch(() => {});
      }

      return true;
    } catch {
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [isHostBool, normalizedSurface, normalizedContextId, userId]);

  const togglePersonalMute = useCallback(() => {
    setPersonalOverride((prev) => {
      if (hostMutedRef.current) {
        return prev === 'unmuted' ? null : 'unmuted';
      }
      return prev === 'muted' ? null : 'muted';
    });
  }, []);

  const effectiveMuted = resolveEffectiveMuted(hostMuted, personalOverride);

  const value = useMemo(
    () => ({
      surface: normalizedSurface,
      contextId: normalizedContextId,
      isHost: isHostBool,
      hostMuted,
      personalOverride,
      effectiveMuted,
      busy,
      toggleHostMute,
      togglePersonalMute,
    }),
    [
      normalizedSurface,
      normalizedContextId,
      isHostBool,
      hostMuted,
      personalOverride,
      effectiveMuted,
      busy,
      toggleHostMute,
      togglePersonalMute,
    ]
  );

  return (
    <GiftAudioContext.Provider value={value}>
      {children}
    </GiftAudioContext.Provider>
  );
}

export function useGiftAudio() {
  return useContext(GiftAudioContext) || DEFAULT_GIFT_AUDIO_CONTEXT;
}

export function GiftAudioControlPill({ className = '', compact = true, pauseBackdropBlur = false }) {
  const {
    surface,
    contextId,
    isHost,
    hostMuted,
    personalOverride,
    effectiveMuted,
    busy,
    toggleHostMute,
    togglePersonalMute,
  } = useGiftAudio();

  const { t, i18n } = useTranslation();
  const dir = typeof i18n?.dir === 'function' ? i18n.dir() : 'ltr';
  const lang = String(
    i18n?.resolvedLanguage || i18n?.language || 'en'
  ).toLowerCase();
  const isAr = lang.startsWith('ar');

  let label;
  let tooltip;
  let stateBadge;

  if (isHost) {
    if (hostMuted) {
      label = t('phase8.gift_audio.host_muted_badge', {
        defaultValue: isAr ? 'صوت الهدايا مكتوم' : 'Gifts muted',
      });
      tooltip = t('phase8.gift_audio.tooltip_host_muted', {
        defaultValue: isAr
          ? 'إلغاء كتم مؤثرات صوت الهدايا والمركبات للجميع'
          : 'Unmute gift & vehicle sound effects for everyone',
      });
      stateBadge = 'host-muted';
    } else {
      label = t('phase8.gift_audio.host_active_badge', {
        defaultValue: isAr ? 'صوت الهدايا مفعّل' : 'Gift audio on',
      });
      tooltip = t('phase8.gift_audio.tooltip_host_active', {
        defaultValue: isAr
          ? 'كتم مؤثرات صوت الهدايا والمركبات للجميع في هذه الجلسة'
          : 'Mute gift & vehicle sound effects for everyone in this session',
      });
      stateBadge = 'active';
    }
  } else if (hostMuted) {
    if (personalOverride === 'unmuted') {
      label = t('phase8.gift_audio.personal_unmuted_badge', {
        defaultValue: isAr ? 'مفعّل (لك فقط)' : 'On (only you)',
      });
      tooltip = t('phase8.gift_audio.tooltip_viewer_personal_unmuted', {
        defaultValue: isAr
          ? 'صوت الهدايا يعمل على جهازك فقط. اضغط للعودة لوضع المضيف.'
          : 'Playing gift audio on your device only. Tap to follow host mute.',
      });
      stateBadge = 'personal-unmuted';
    } else {
      label = t('phase8.gift_audio.host_muted_by_host', {
        defaultValue: isAr ? 'مكتوم من المضيف' : 'Muted by host',
      });
      tooltip = t('phase8.gift_audio.tooltip_viewer_host_muted', {
        defaultValue: isAr
          ? 'قام المضيف بكتم صوت الهدايا. اضغط لتشغيله لديك فقط.'
          : 'Host muted gift audio. Tap to unmute for yourself only.',
      });
      stateBadge = 'host-muted';
    }
  } else if (personalOverride === 'muted') {
    label = t('phase8.gift_audio.personal_muted_badge', {
      defaultValue: isAr ? 'مكتوم (لك فقط)' : 'Muted (only you)',
    });
    tooltip = t('phase8.gift_audio.tooltip_viewer_personal_muted', {
      defaultValue: isAr
        ? 'صوت الهدايا مكتوم على جهازك فقط. اضغط لتشغيله.'
        : 'Gift audio muted on your device only. Tap to unmute.',
    });
    stateBadge = 'personal-muted';
  } else {
    label = t('phase8.gift_audio.host_active_badge', {
      defaultValue: isAr ? 'صوت الهدايا مفعّل' : 'Gift audio on',
    });
    tooltip = t('phase8.gift_audio.tooltip_viewer_active', {
      defaultValue: isAr
        ? 'صوت الهدايا مفعّل. اضغط لكتمه لديك فقط.'
        : 'Gift audio is on. Tap to mute for yourself only.',
    });
    stateBadge = 'active';
  }

  const toneClass = effectiveMuted
    ? 'bg-rose-950/85 text-rose-100 border-rose-400/50 hover:bg-rose-900/90'
    : hostMuted && personalOverride === 'unmuted'
      ? 'bg-amber-950/85 text-amber-100 border-amber-400/60 hover:bg-amber-900/90'
      : 'bg-slate-900/80 text-white border-white/25 hover:bg-slate-900';

  const handleClick = () => {
    if (isHost) {
      void toggleHostMute();
    } else {
      togglePersonalMute();
    }
  };

  return (
    <button
      type="button"
      dir={dir}
      onClick={handleClick}
      disabled={busy || !contextId}
      aria-pressed={effectiveMuted}
      aria-label={tooltip}
      title={tooltip}
      data-surface={surface || 'none'}
      data-gift-audio-state={stateBadge}
      data-muted={String(effectiveMuted)}
      data-host-muted={String(hostMuted)}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full border ${
        pauseBackdropBlur ? '' : 'backdrop-blur-md '
      }shadow-sm transition-all duration-200 whitespace-nowrap shrink-0 disabled:opacity-50 ${
        compact ? 'h-9 px-2.5 text-xs' : 'h-10 px-3.5 text-xs sm:text-sm'
      } ${toneClass} ${className}`.trim()}
    >
      <Gift className="w-3.5 h-3.5 shrink-0 opacity-90" aria-hidden="true" />
      {effectiveMuted ? (
        <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span
        className={
          compact
            ? 'hidden sm:inline font-semibold truncate max-w-[9.5rem]'
            : 'font-semibold truncate'
        }
      >
        {label}
      </span>
      {compact && hostMuted && (
        <span
          className={`sm:hidden w-1.5 h-1.5 rounded-full shrink-0 ${
            personalOverride === 'unmuted' ? 'bg-amber-400' : 'bg-rose-400'
          }`}
          aria-hidden="true"
        />
      )}
    </button>
  );
}
