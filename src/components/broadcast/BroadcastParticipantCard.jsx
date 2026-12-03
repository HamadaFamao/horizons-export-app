import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ChannelBans from './ChannelBans';
import { Link } from 'react-router-dom';
import ParticipantIdentity from '@/components/room/ParticipantIdentity';
import ConnectionUserCard from '@/components/ConnectionUserCard';
import useSharedIdentities from '@/hooks/useParticipantIdentities';

export default function BroadcastParticipantCard({ person, state, isHost, canModerate, busy, act, selfId, onMention }) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [banning, setBanning] = useState(false);
  const profile = person ? { ...person, id: person.user_id || person.id } : null;
  const identityFor = useSharedIdentities(profile ? [profile] : []);
  if (!person) return <p>{t('s3.participantCard.noLongerInAudience')}</p>;

  const id = person.user_id || person.id;
  const host = id === state.broadcast.host_id;
  const guest = state.guests?.find((g) => g.user_id === id);
  const joined = !!person.joined_at || !!guest;
  const manageable = canModerate && !host && id !== selfId && (isHost || !person.moderator);
  const request = state.requests?.find((r) => r.user_id === id && r.status === 'pending');
  const maxGuestSeats = Math.max(1, Math.min(8, Number(state.broadcast.max_guest_seats || 4)));
  const stageFull = (state.guests || []).length >= maxGuestSeats || Boolean(state.broadcast.host_away);

  return (
    <section aria-label={t('s3.participantCard.cardAria')} className="live-participant-card" dir={isAr ? 'rtl' : 'ltr'}>
      <ConnectionUserCard
        profile={identityFor(profile)}
        identity={
          <ParticipantIdentity
            profile={identityFor(profile)}
            selectedUserId={id}
            hostUserId={state.broadcast.host_id}
            selectedUserIsMod={person.moderator}
          />
        }
      >
        <span className="live-participant-role">
          {host
            ? t('s3.participantCard.roleHost')
            : guest
              ? `${t('s3.participantCard.roleGuest')} #${guest.seat || ''}`
              : joined
                ? t('s3.participantCard.roleJoinedViewer')
                : t('s3.participantCard.roleOutsidePreview')}
        </span>

        {onMention && (
          <button type="button" onClick={() => onMention({ ...person, user_id: id })}>
            {t('s3.participantCard.mention')}
          </button>
        )}

        <Link className="social-action" to={'/user/' + (identityFor(profile)?.profile_id || person.profile_id || id)}>
          {t('s3.participantCard.viewProfile')}
        </Link>

        {id === selfId && guest && (
          <button type="button" disabled={busy} onClick={() => act('guest_leave')}>
            {t('s3.participantCard.leaveSeatKeepWatching')}
          </button>
        )}

        {manageable && (
          <div className="broadcast-controls">
            {!state.guestManagementRestricted && !guest && (
              request ? (
                <span role="status">
                  {request.kind === 'invite' ? t('s3.participantCard.invitePending') : t('s3.participantCard.requestPending')}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy || !state.broadcast.host_connected || stageFull}
                  onClick={() => act('guest_invite', { userId: id })}
                >
                  {t('s3.participantCard.inviteAsGuest')}
                </button>
              )
            )}

            {isHost && joined && state.broadcast.channel_id && (
              person.moderator ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act('moderator_set', { userId: id, enabled: false, permanent: true })}
                >
                  {t('s3.participantCard.removeModeratorPermanent')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act('moderator_set', { userId: id, enabled: true, permanent: false })}
                  >
                    {isAr ? 'مشرف لهذه الجلسة' : 'Session Moderator'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act('moderator_set', { userId: id, enabled: true, permanent: true })}
                  >
                    {t('s3.participantCard.makeChannelModerator')}
                  </button>
                </>
              )
            )}

            {guest && (
              <>
                <button type="button" disabled={busy} onClick={() => act('guest_remove', { userId: id })}>
                  {t('s3.participantCard.removeFromSeat')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act(guest.mic_blocked ? 'guest_allow_mic' : 'guest_mute', { userId: id })}
                >
                  {guest.mic_blocked ? t('s3.participantCard.allowMicUse') : t('s3.participantCard.muteMic')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act(guest.camera_blocked ? 'guest_camera_allow' : 'guest_camera_block', { userId: id })}
                >
                  {guest.camera_blocked ? (isAr ? 'السماح بالكاميرا' : 'Allow Camera') : (isAr ? 'إيقاف الكاميرا' : 'Block Camera')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act('guest_audio_mode', { userId: id, enabled: !guest.audio_only })}
                >
                  {guest.audio_only ? (isAr ? 'تحويل لصوت وفيديو' : 'Enable Video Seat') : (isAr ? 'وضع صوتي فقط' : 'Audio-Only Seat')}
                </button>
              </>
            )}

            {isHost && !state.guestManagementRestricted && guest && (
              state.broadcast.main_stage_user_id === id ? (
                <span role="status">{t('s3.participantCard.onMainStage')}</span>
              ) : (
                <button
                  type="button"
                  disabled={busy || !guest.connected || !state.broadcast.host_connected || state.broadcast.host_away}
                  onClick={() => act('stage_delegate', { userId: id })}
                >
                  {t('s3.participantCard.giveMainStage')}
                </button>
              )
            )}

            <button type="button" disabled={busy} onClick={() => act('chat_mute', { userId: id, enabled: !person.chat_muted })}>
              {person.chat_muted ? t('s3.participantCard.allowChat') : t('s3.participantCard.muteChat')}
            </button>
            <button type="button" disabled={busy} onClick={() => act('audience_kick', { userId: id })}>
              {t('s3.participantCard.removeFromLive')}
            </button>
            <button type="button" disabled={busy} onClick={() => setBanning((v) => !v)}>
              {t('s3.participantCard.banOptions')}
            </button>
          </div>
        )}

        {isHost && state.broadcast.main_stage_user_id && (
          <button type="button" disabled={busy} onClick={() => act('stage_reclaim')}>
            {t('s3.participantCard.reclaimMainStage')}
          </button>
        )}

        {banning && manageable && (
          <ChannelBans
            channelId={state.broadcast.channel_id}
            broadcastId={state.broadcast.id}
            target={person}
            onDone={() => setBanning(false)}
          />
        )}
      </ConnectionUserCard>
    </section>
  );
}
