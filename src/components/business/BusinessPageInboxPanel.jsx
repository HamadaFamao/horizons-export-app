import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Building2, Inbox, Loader2, Lock, MessageCircle, Send, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import useVisualViewportKeyboard from '@/hooks/useVisualViewportKeyboard';
import {
  listBusinessPageMessages,
  listBusinessPageThreads,
  sendBusinessPageMessage,
} from '@/lib/phase6Service';
import { formatTimeAgo } from '@/lib/postsService';
import { toast } from '@/components/ui/use-toast';

/**
 * Team inbox inside a Business Page for owner and authorized moderators.
 * Supports multi-thread customer conversations with replies sent under the Page identity.
 */
export default function BusinessPageInboxPanel({ page, onUnreadUpdated }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');

  const [threads, setThreads] = useState([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const { viewportHeight, offsetTop, isKeyboardOpen, isMobileViewport } = useVisualViewportKeyboard();

  const loadThreads = useCallback(async () => {
    if (!page?.id) return;
    setLoadingThreads(true);
    try {
      const rows = await listBusinessPageThreads(page.id, 60);
      setThreads(rows);
      const totalUnread = rows.reduce((sum, item) => sum + Number(item.unread_by_page || 0), 0);
      onUnreadUpdated?.(totalUnread);
    } catch (err) {
      toast({
        title: t('phase6.inbox.load_failed', { defaultValue: isAr ? 'تعذر تحميل صندوق الرسائل' : 'Failed to load inbox' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoadingThreads(false);
    }
  }, [page?.id, onUnreadUpdated, t, isAr]);

  const loadThreadMessages = useCallback(
    async (tid) => {
      if (!tid) return;
      setLoadingMsgs(true);
      try {
        const res = await listBusinessPageMessages(tid, 120);
        setMessages(res.messages || []);
        setThreads((prev) => {
          const next = prev.map((th) =>
            String(th.id) === String(tid) ? { ...th, unread_by_page: 0 } : th
          );
          const totalUnread = next.reduce((sum, item) => sum + Number(item.unread_by_page || 0), 0);
          onUnreadUpdated?.(totalUnread);
          return next;
        });
      } catch (err) {
        toast({
          title: t('phase6.chat.load_failed', { defaultValue: isAr ? 'تعذر تحميل المحادثة' : 'Failed to load messages' }),
          description: err?.message,
          variant: 'destructive',
        });
      } finally {
        setLoadingMsgs(false);
      }
    },
    [onUnreadUpdated, t, isAr]
  );

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (activeThreadId) {
      void loadThreadMessages(activeThreadId);
    } else {
      setMessages([]);
    }
  }, [activeThreadId, loadThreadMessages]);

  useEffect(() => {
    if (!page?.id) return undefined;
    const channel = supabase
      .channel(`bp-inbox-${page.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'business_page_messages',
          filter: `page_id=eq.${page.id}`,
        },
        (payload) => {
          const insertedThreadId = payload?.new?.thread_id;
          void listBusinessPageThreads(page.id, 60)
            .then((rows) => {
              setThreads(rows);
              const totalUnread = rows.reduce((sum, item) => sum + Number(item.unread_by_page || 0), 0);
              onUnreadUpdated?.(totalUnread);
            })
            .catch(() => {});
          if (activeThreadId && String(insertedThreadId) === String(activeThreadId)) {
            void loadThreadMessages(activeThreadId);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [page?.id, activeThreadId, loadThreadMessages, onUnreadUpdated]);

  useEffect(() => {
    if (activeThreadId && messages.length > 0) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeThreadId, messages.length]);

  useEffect(() => {
    if (!activeThreadId || !isMobileViewport) return;
    endRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [activeThreadId, isMobileViewport, isKeyboardOpen, viewportHeight]);

  const activeThread = threads.find((th) => String(th.id) === String(activeThreadId)) || null;
  const mobileThreadOpen = Boolean(isMobileViewport && activeThread);

  useEffect(() => {
    if (!mobileThreadOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape' && !sending) setActiveThreadId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileThreadOpen, sending]);

  const handleReplyFocus = () => {
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 120);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' }), 320);
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    const text = replyText.trim();
    if (!text || !activeThread?.id || sending) return;
    setSending(true);
    try {
      const res = await sendBusinessPageMessage({
        pageId: page.id,
        body: text,
        threadId: activeThread.id,
        asPage: true,
      });
      if (res?.message) {
        setMessages((prev) =>
          prev.some((m) => String(m.id) === String(res.message.id))
            ? prev
            : [...prev, res.message]
        );
      }
      setThreads((prev) =>
        prev.map((th) =>
          String(th.id) === String(activeThread.id)
            ? {
                ...th,
                last_message_preview: text.slice(0, 140),
                last_message_at: new Date().toISOString(),
                last_sender_type: 'page',
                unread_by_page: 0,
              }
            : th
        )
      );
      setReplyText('');
    } catch (err) {
      toast({
        title: t('phase6.chat.send_failed', { defaultValue: isAr ? 'تعذر إرسال الرد' : 'Failed to send reply' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  const conversationContent = activeThread ? (
    <>
      <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setActiveThreadId(null)}
          className="md:hidden rounded-full p-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white"
          aria-label={t('s1.common.back', { defaultValue: 'Back' })}
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <img
          src={activeThread.visitor?.avatar_url || '/default-avatar.svg'}
          alt={activeThread.visitor?.name || ''}
          className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
            {activeThread.visitor?.name || t('feed_moments.common.famo_member')}
          </div>
          <div className="text-[11px] text-amber-700 dark:text-amber-300 truncate">
            {t('phase6.inbox.replying_as_page', {
              name: page.name,
              defaultValue: isAr ? `الرد سيظهر باسم صفحة: ${page.name}` : `Replying as: ${page.name}`,
            })}
          </div>
        </div>
      </div>

      {mobileThreadOpen && (
        <div className="shrink-0 flex items-center gap-2 border-b border-emerald-200/80 bg-emerald-50/90 px-4 py-1.5 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
          <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-300" />
          <span className="truncate">
            {t('phase6.chat.privacy_banner', {
              defaultValue: isAr
                ? 'محادثة خاصة وسرية 1-على-1 بينك وبين هذا العميل فقط.'
                : 'Private 1-on-1 conversation with this customer.',
            })}
          </span>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5 bg-slate-50/60 dark:bg-[#0b0d14]">
        {loadingMsgs ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
          </div>
        ) : (
          messages.map((msg) => {
            const isPageReply = msg.sender_type === 'page';
            return (
              <div key={msg.id} className={`flex flex-col ${isPageReply ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed shadow-xs ${
                    isPageReply
                      ? 'rounded-ee-md bg-gradient-to-r from-amber-500 to-orange-500 text-white'
                      : 'rounded-es-md border border-slate-200 bg-white text-slate-900 dark:border-white/10 dark:bg-[#171a26] dark:text-white'
                  }`}
                >
                  {isPageReply && msg.staff_name && (
                    <div className="mb-0.5 text-[10px] font-semibold text-white/85">
                      {page.name} • {msg.staff_name}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words" dir="auto">
                    {msg.body}
                  </p>
                </div>
                <span className="mt-1 px-1 text-[10px] text-slate-400 dark:text-white/45">
                  {formatTimeAgo(msg.created_at, locale)}
                </span>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={handleSendReply}
        className={`shrink-0 flex items-center gap-2 border-t border-slate-200 bg-white px-3 pt-2.5 dark:border-white/10 dark:bg-[#10131e] ${
          mobileThreadOpen && !isKeyboardOpen
            ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
            : 'pb-2.5'
        }`}
      >
        <input
          type="text"
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          onFocus={handleReplyFocus}
          enterKeyHint="send"
          maxLength={2000}
          placeholder={t('phase6.inbox.reply_placeholder', {
            name: page.name,
            defaultValue: isAr ? `اكتب ردك باسم ${page.name}...` : `Reply as ${page.name}...`,
          })}
          className="flex-1 h-10 rounded-full border border-slate-200 bg-slate-50 px-4 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-white/40"
        />
        <button
          type="submit"
          disabled={sending || !replyText.trim()}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm transition hover:opacity-95 disabled:opacity-45"
          aria-label={t('phase6.chat.send_btn', { defaultValue: isAr ? 'إرسال' : 'Send' })}
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </>
  ) : null;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="rounded-3xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-white/10 dark:bg-[#10131e]"
    >
      <div className="flex items-center gap-2 border-b border-emerald-200/80 bg-emerald-50/90 px-4 py-2.5 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
        <span>
          {t('phase6.inbox.privacy_banner', {
            defaultValue: isAr
              ? 'صندوق رسائل خاص بالإدارة فقط — هذا التبويب لا يظهر للزوار، وكل عميل يرى محادثته الخاصة معك فقط.'
              : 'Private team inbox — visitors never see this tab; each customer only sees their own 1-on-1 chat with your page.',
          })}
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-12 min-h-[460px] max-h-[640px]">
        {/* Threads List */}
        <div
          className={`md:col-span-5 border-b md:border-b-0 md:border-e border-slate-200 dark:border-white/10 flex flex-col overflow-hidden ${
            activeThread && !mobileThreadOpen ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Inbox className="h-4 w-4 text-amber-500" />
              <span>{t('phase6.inbox.title', { defaultValue: isAr ? 'رسائل الصفحة' : 'Page Inbox' })}</span>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-white/10 dark:text-white/75">
              {threads.length}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
            {loadingThreads ? (
              <div className="py-16 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
              </div>
            ) : threads.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-slate-500 dark:text-white/55">
                <MessageCircle className="h-9 w-9 mx-auto text-amber-500/60" />
                <p className="text-xs font-semibold text-slate-700 dark:text-white/80">
                  {t('phase6.inbox.empty_title', { defaultValue: isAr ? 'لا توجد رسائل واردة بعد' : 'No incoming messages yet' })}
                </p>
                <p className="text-[11px]">
                  {t('phase6.inbox.empty_hint', {
                    defaultValue: isAr
                      ? 'عندما يضغط الزوار على «مراسلة الصفحة»، ستظهر محادثاتهم هنا لترد عليهم باسم الصفحة.'
                      : 'Visitor inquiries will appear here so you and your moderators can reply as the Page.',
                  })}
                </p>
              </div>
            ) : (
              threads.map((th) => {
                const isSelected = String(th.id) === String(activeThreadId);
                const unread = Number(th.unread_by_page || 0);
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setActiveThreadId(th.id)}
                    className={`w-full p-3.5 flex items-center gap-3 text-start transition ${
                      isSelected
                        ? 'bg-amber-50/90 dark:bg-amber-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <img
                      src={th.visitor?.avatar_url || '/default-avatar.svg'}
                      alt={th.visitor?.name || ''}
                      className="h-10 w-10 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          {th.visitor?.name || t('feed_moments.common.famo_member')}
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-400 dark:text-white/45">
                          {formatTimeAgo(th.last_message_at, locale)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] text-slate-500 dark:text-white/60">
                          {th.last_message_preview || '…'}
                        </p>
                        {unread > 0 && (
                          <span className="shrink-0 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Conversation (Desktop Split View) */}
        <div className="hidden md:flex md:col-span-7 flex-col overflow-hidden">
          {!activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 dark:text-white/50 space-y-2">
              <Building2 className="h-10 w-10 text-amber-500/60" />
              <p className="text-sm font-semibold text-slate-800 dark:text-white">
                {t('phase6.inbox.select_thread', { defaultValue: isAr ? 'اختر محادثة للرد باسم الصفحة' : 'Select a conversation to reply' })}
              </p>
            </div>
          ) : (
            conversationContent
          )}
        </div>
      </div>

      {/* Full Visual-Viewport Overlay on Mobile so soft keyboard never hides composer */}
      {mobileThreadOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            dir={isRtl ? 'rtl' : 'ltr'}
            style={{ top: `${offsetTop}px`, height: `${viewportHeight}px` }}
            className="fixed inset-x-0 z-[130] flex flex-col overflow-hidden bg-white text-slate-900 dark:bg-[#0f111a] dark:text-white"
          >
            {conversationContent}
          </div>,
          document.body
        )}
    </div>
  );
}
