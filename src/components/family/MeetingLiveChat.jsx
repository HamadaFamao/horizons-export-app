import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Crown, Loader2, Send } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { listFamilyMeetingMessages, sendFamilyMeetingMessage } from '@/lib/familyHubService';

export default function MeetingLiveChat({
  familyId,
  meetingId,
  userId,
  open = true,
  onUnreadDelta,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    let active = true;
    setMessages([]);
    setError('');
    if (!familyId || !meetingId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    listFamilyMeetingMessages({ familyId, meetingId, limit: 200 })
      .then((res) => {
        if (!active) return;
        setMessages(Array.isArray(res?.messages) ? res.messages : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || (isAr ? 'تعذر تحميل شات الاجتماع' : 'Could not load meeting chat'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const channel = supabase
      .channel(`meeting_chat_${meetingId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'family_meeting_messages',
          filter: `meeting_id=eq.${meetingId}`,
        },
        (payload) => {
          const row = payload.new;
          if (!row) return;
          setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
          if (!openRef.current && row.sender_user_id !== userId) {
            onUnreadDelta?.(1);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [familyId, meetingId, userId, isAr, onUnreadDelta]);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, open]);

  const handleSend = async (e) => {
    e?.preventDefault?.();
    const clean = text.trim();
    if (!clean || sending || !meetingId) return;
    setSending(true);
    setError('');
    try {
      const res = await sendFamilyMeetingMessage({
        familyId,
        meetingId,
        content: clean,
      });
      const sent = res?.message;
      if (sent) {
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      }
      setText('');
    } catch (err) {
      setError(err?.message || (isAr ? 'فشل إرسال الرسالة' : 'Failed to send message'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-[300px]" dir={i18n.dir()}>
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 bg-[#f9f7f2] dark:bg-slate-950 rounded-xl border border-[#e6ded2] dark:border-slate-800"
      >
        {loading ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs text-stone-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            {isAr ? 'جاري تحميل الرسائل...' : 'Loading chat...'}
          </div>
        ) : messages.length === 0 ? (
          <p className="text-center text-xs text-stone-500 py-8">
            {isAr
              ? 'ابدأ المحادثة الكتابية مع أعضاء الاجتماع هنا.'
              : 'Start chatting with meeting participants here.'}
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.sender_user_id === userId;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 text-[10px] text-stone-500 mb-0.5 px-1">
                  <span className="font-semibold text-stone-700 dark:text-stone-300">
                    {mine ? (isAr ? 'أنت' : 'You') : m.sender_name || 'Member'}
                  </span>
                  {m.sender_role === 'leader' && (
                    <Crown className="w-3 h-3 text-amber-500 shrink-0" />
                  )}
                  <span dir="ltr">
                    {new Date(m.created_at).toLocaleTimeString(locale, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs whitespace-pre-wrap break-words ${
                    mine
                      ? 'bg-[#486348] text-white'
                      : 'bg-white border border-[#e4ded2] text-stone-800 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <p className="text-[11px] text-rose-600 mt-1.5 px-1" role="alert">
          {error}
        </p>
      )}

      <form onSubmit={handleSend} className="mt-2.5 flex items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          placeholder={isAr ? 'اكتب رسالة للاجتماع...' : 'Type a message...'}
          className="flex-1 min-w-0 h-10 rounded-full border border-[#dfd6c4] bg-white px-4 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#486348]/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="h-10 w-10 rounded-full bg-[#486348] text-white flex items-center justify-center shrink-0 disabled:opacity-50"
          aria-label={isAr ? 'إرسال' : 'Send'}
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
}
