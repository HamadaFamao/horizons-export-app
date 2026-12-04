import React from 'react';
import { Lock, Unlock, Star, Clock, Users, ArrowUp, ArrowDown, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  resolveSeatSlots,
  resolveStageLayout,
  SIDE_RAIL_LAYOUTS,
} from '@/lib/broadcastStageLayout';
import { studioPresentation, studioPresets, studioShots } from '@/lib/liveStudioPresentation';
import StageLayoutPicker from './StageLayoutPicker';

export default function BroadcastLayoutControls({ state, busy, act, pkActive = false }) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const { all } = resolveStageLayout(state);
  const { maxGuestSeats, lockedSet, slots } = resolveSeatSlots(state);
  const disabled = busy || !state.broadcast.host_connected || state.broadcast.host_away || pkActive;
  const presentation = studioPresentation(state.broadcast.stage_presentation);
  const selectedLayout = state.broadcast.stage_layout || 'solo';
  const guestsList = state.guests || [];
  const joinMode = state.broadcast.guest_join_mode || 'approval';
  const turnSeconds = state.broadcast.guest_turn_seconds ?? null;

  const change = (patch) =>
    act('stage_layout', {
      layout: selectedLayout,
      order: all.map((p) => p.user_id),
      presentation: { ...presentation, ...patch },
    });

  const configureSeats = (patch) => act('stage_seats_configure', patch);

  const toggleSeatLock = (seat) => {
    const next = new Set(lockedSet);
    if (next.has(seat)) next.delete(seat);
    else next.add(seat);
    void configureSeats({ lockedSeats: [...next].sort((a, b) => a - b) });
  };

  const move = (index, direction) => {
    const order = all.map((p) => p.user_id);
    const target = index + direction;
    if (index === 0 || target < 1 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    void act('stage_layout', { layout: selectedLayout, order });
  };

  const joinPolicies = [
    { id: 'approval', ar: 'بموافقة', en: 'Approval' },
    { id: 'open', ar: 'مفتوح', en: 'Open' },
    { id: 'invite_only', ar: 'بالدعوة فقط', en: 'Invite Only' },
  ];

  const turnPresets = [
    { secs: null, ar: 'مفتوح', en: 'Unlimited' },
    { secs: 120, ar: '2 د', en: '2m' },
    { secs: 180, ar: '3 د', en: '3m' },
    { secs: 300, ar: '5 د', en: '5m' },
  ];

  return (
    <section className="live-composer-tool" dir={isAr ? 'rtl' : 'ltr'} aria-label={t('s3.layoutControls.stageComposerAria')}>
      {busy && (
        <p className="live-composer-notice flex items-center gap-2" role="status">
          <Loader2 size={14} className="live-spin shrink-0" />
          <span>{isAr ? 'جارٍ تطبيق التغيير على المنصة…' : 'Applying stage update…'}</span>
        </p>
      )}
      {pkActive && (
        <p className="live-composer-notice" role="status">
          {isAr
            ? 'منسّق المنصة مقفل مؤقتاً أثناء تحدي PK لضمان تساوي الشاشات.'
            : 'Stage Composer is locked during an active PK battle.'}
        </p>
      )}

      <div className="broadcast-controls">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={presentation.mode === 'classic'}
          onClick={() => change({ mode: 'classic' })}
        >
          {t('s3.layoutControls.classic')}
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={presentation.mode === 'podcast'}
          onClick={() => change({ mode: 'podcast' })}
        >
          {t('s3.layoutControls.podcastStudio')}
        </button>
      </div>

      {presentation.mode === 'podcast' && (
        <>
          <div className="live-composition-picker">
            {studioPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                aria-pressed={presentation.preset === p.id}
                onClick={() => change({ preset: p.id })}
              >
                <img src={p.image} alt="" loading="lazy" />
                {t(`s3.layoutControls.preset_${p.id}`, { defaultValue: p.name })}
              </button>
            ))}
          </div>
          <div className="broadcast-controls">
            {studioShots.map(([id, name]) => (
              <button
                key={id}
                type="button"
                disabled={disabled}
                aria-pressed={presentation.shot === id}
                onClick={() => change({ shot: id })}
              >
                {t(`s3.layoutControls.shot_${id}`, { defaultValue: name })}
              </button>
            ))}
          </div>
          {presentation.shot === 'guest' && guestsList.length > 0 && (
            <div className="live-seat-preset-strip">
              <span className="live-seat-preset-label">{isAr ? 'الضيف المركّز عليه:' : 'Focused Guest:'}</span>
              {guestsList.map((g) => (
                <button
                  key={g.user_id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={(presentation.focusUserId || guestsList[0]?.user_id) === g.user_id}
                  onClick={() => change({ focusUserId: g.user_id })}
                >
                  {g.name}
                </button>
              ))}
            </div>
          )}
          <p>{t('s3.layoutControls.sharedSceneHint')}</p>
        </>
      )}

      {presentation.mode !== 'podcast' && (
        <>
          <h3>{isAr ? 'تخطيط المنصة والمقاعد' : t('s3.layoutControls.cameraComposition')}</h3>
          <StageLayoutPicker
            layout={selectedLayout}
            maxGuestSeats={maxGuestSeats}
            disabled={disabled}
            onSelectLayout={(key) => act('stage_layout', { layout: key, order: all.map((p) => p.user_id) })}
            onChangeMaxSeats={(nextMax) => void configureSeats({ maxGuestSeats: nextMax })}
          />

          {SIDE_RAIL_LAYOUTS.has(selectedLayout) && (
            <div className="broadcast-controls" aria-label={t('s3.layoutControls.railPositionAria')}>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={presentation.anchor === 'left'}
                onClick={() => change({ anchor: 'left' })}
              >
                {t('s3.layoutControls.railLeft')}
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={presentation.anchor === 'right'}
                onClick={() => change({ anchor: 'right' })}
              >
                {t('s3.layoutControls.railRight')}
              </button>
            </div>
          )}
        </>
      )}

      <h3>
        <Users size={13} className="inline me-1" aria-hidden="true" />
        {isAr ? 'إدارة المقاعد الذكية (قفل / فتح)' : 'Smart Seat Locks'}
      </h3>
      <div className="live-seat-lock-strip">
        {slots.map(({ seat, guest, locked }) => (
          <button
            key={seat}
            type="button"
            disabled={disabled || Boolean(guest)}
            aria-pressed={locked}
            data-occupied={Boolean(guest) || undefined}
            title={
              guest
                ? `${seat}: ${guest.name}`
                : locked
                  ? isAr
                    ? `مقعد ${seat} مغلق — اضغط للفتح`
                    : `Seat ${seat} locked`
                  : isAr
                    ? `مقعد ${seat} مفتوح — اضغط للقفل`
                    : `Seat ${seat} open`
            }
            onClick={() => !guest && toggleSeatLock(seat)}
          >
            {guest ? (
              <span className="truncate max-w-[68px]">#{seat} {guest.name}</span>
            ) : locked ? (
              <>
                <Lock size={12} aria-hidden="true" />
                <span>#{seat}</span>
              </>
            ) : (
              <>
                <Unlock size={12} aria-hidden="true" />
                <span>#{seat}</span>
              </>
            )}
          </button>
        ))}
      </div>

      <h3>{isAr ? 'سياسة صعود الضيوف' : 'Guest Join Policy'}</h3>
      <div className="broadcast-controls">
        {joinPolicies.map((pol) => (
          <button
            key={pol.id}
            type="button"
            disabled={disabled}
            aria-pressed={joinMode === pol.id}
            onClick={() => void configureSeats({ guestJoinMode: pol.id })}
          >
            {isAr ? pol.ar : pol.en}
          </button>
        ))}
      </div>

      <h3>
        <Clock size={13} className="inline me-1" aria-hidden="true" />
        {isAr ? 'مؤقت دور الضيف' : 'Guest Speaking Turn Timer'}
      </h3>
      <div className="broadcast-controls">
        {turnPresets.map((tp) => (
          <button
            key={String(tp.secs)}
            type="button"
            disabled={disabled}
            aria-pressed={turnSeconds === tp.secs}
            onClick={() => void configureSeats({ guestTurnSeconds: tp.secs })}
          >
            {isAr ? tp.ar : tp.en}
          </button>
        ))}
      </div>

      <h3>{t('s3.layoutControls.seatOrder')}</h3>
      <p>{t('s3.layoutControls.seatOrderHint')}</p>
      {all.map((p, i) => {
        const isMain = state.broadcast.main_stage_user_id === p.user_id || (!state.broadcast.main_stage_user_id && p.host);
        return (
          <div className="broadcast-controls items-center" key={p.user_id}>
            <span className="truncate">
              {p.seat ? `#${p.seat} ` : ''}
              {p.name}
              {p.host ? ` · ${t('s3.layoutControls.hostBadge')}` : ''}
            </span>
            {!p.host && (
              <button
                type="button"
                disabled={disabled || !p.connected}
                aria-pressed={isMain}
                title={isMain ? t('s3.participantCard.reclaimMainStage') : t('s3.participantCard.giveMainStage')}
                onClick={() => act(isMain ? 'stage_reclaim' : 'stage_delegate', isMain ? {} : { userId: p.user_id })}
              >
                <Star size={14} className={isMain ? 'fill-current' : ''} />
              </button>
            )}
            <button
              type="button"
              disabled={disabled || i <= 1}
              onClick={() => move(i, -1)}
              aria-label={t('s3.layoutControls.moveEarlierAria', { name: p.name })}
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              disabled={disabled || i === 0 || i === all.length - 1}
              onClick={() => move(i, 1)}
              aria-label={t('s3.layoutControls.moveLaterAria', { name: p.name })}
            >
              <ArrowDown size={14} />
            </button>
          </div>
        );
      })}
    </section>
  );
}
