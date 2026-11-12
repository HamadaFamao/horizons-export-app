import React, { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { getOrCreateThread, sendMessage } from '@/lib/messagingUtils';

export default function InviteToRoomDialog({ recipient, open, onOpenChange }) {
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
    setRoomId(null); setSent(false); setError(''); setLoading(true);
    (async () => {
      try {
        const { data: profile, error: profileError } = await supabase.from('v_user_profile_with_wallet').select('profile_id').eq('id', user.id).single();
        if (profileError) throw profileError;
        const { data, error } = await supabase.rpc('get_user_active_room', { p_profile_id: profile.profile_id });
        if (error) throw error;
        if (!cancelled) setRoomId(data?.own_room_id || null);
      } catch (error) { if (!cancelled) setError(error.message); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [open, user?.id]);
  const send = async () => {
    if (busy.current || !roomId || !recipient?.id || !user?.id) return;
    busy.current = true; setSending(true); setError('');
    try {
      const threadId = await getOrCreateThread(user.id, recipient.id);
      await sendMessage(threadId, user.id, `Join me in my Famo room: ${window.location.origin}/rooms/${encodeURIComponent(roomId)}`);
      setSent(true);
    } catch (error) { setError(error.message); }
    finally { busy.current = false; setSending(false); }
  };
  return <Dialog open={open} onOpenChange={value => { if (!sending) onOpenChange(value); }}><DialogContent className="w-[calc(100%-24px)] rounded-2xl">
    <DialogHeader><DialogTitle>Invite to room</DialogTitle><DialogDescription>Send {recipient?.name || 'this member'} a link to your room in your private conversation.</DialogDescription></DialogHeader>
    {loading ? <p role="status">Finding your room…</p> : sent ? <p role="status">Invitation sent in Chat.</p> : roomId ? <><p className="text-sm text-slate-600">Your room · {roomId}</p><button className="social-action" disabled={sending} onClick={send}>{sending ? 'Sending…' : 'Send invitation'}</button></> : !error && <p className="text-sm text-slate-600">You don’t have a room to invite people to yet.</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </DialogContent></Dialog>;
}
