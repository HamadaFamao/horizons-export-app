import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { getOrCreateThread, sendMessage } from '@/lib/messagingUtils';

export default function InviteToRoomDialog({ recipient, open, onOpenChange }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [roomId, setRoomId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (!open || !user?.id) return;
    setRoomId(null);
    setSent(false);
    setError('');
    setLoading(true);
    (async () => {
      try {
        const { data: profile, error: profileError } = await supabase
          .from('v_user_profile_with_wallet')
          .select('profile_id')
          .eq('id', user.id)
          .single();
        if (profileError) throw profileError;
        const { data, error: rpcErr } = await supabase.rpc('get_user_active_room', {
          p_profile_id: profile.profile_id,
        });
        if (rpcErr) throw rpcErr;
        if (!cancelled) setRoomId(data?.own_room_id || null);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, user?.id]);

  const send = async () => {
    if (busy.current || !roomId || !recipient?.id || !user?.id) return;
    busy.current = true;
    setSending(true);
    setError('');
    try {
      const threadId = await getOrCreateThread(user.id, recipient.id);
      const roomUrl = `${window.location.origin}/rooms/${encodeURIComponent(roomId)}`;
      await sendMessage(
        threadId,
        user.id,
        t('s1.invite_room.chat_message', { url: roomUrl })
      );
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!sending) onOpenChange(value);
      }}
    >
      <DialogContent className="w-[calc(100%-24px)] rounded-2xl">
        <DialogHeader>
          <DialogTitle>{t('s1.invite_room.title')}</DialogTitle>
          <DialogDescription>
            {t('s1.invite_room.description', {
              name: recipient?.name || t('s1.invite_room.member_fallback'),
            })}
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p role="status">{t('s1.invite_room.finding_room')}</p>
        ) : sent ? (
          <p role="status">{t('s1.invite_room.sent_notice')}</p>
        ) : roomId ? (
          <>
            <p className="text-sm text-slate-600">
              {t('s1.invite_room.your_room', { roomId })}
            </p>
            <button className="social-action" disabled={sending} onClick={send}>
              {sending ? t('s1.invite_room.sending') : t('s1.invite_room.send_btn')}
            </button>
          </>
        ) : (
          !error && <p className="text-sm text-slate-600">{t('s1.invite_room.no_room')}</p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
