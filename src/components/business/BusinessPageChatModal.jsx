import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Loader2, Lock, MessageCircle, Send, X } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import useVisualViewportKeyboard from '@/hooks/useVisualViewportKeyboard';
import {
  getOrCreateBusinessPageThread,
  listBusinessPageMessages,
  sendBusinessPageMessage,
} from '@/lib/phase6Service';
import { formatTimeAgo } from '@/lib/postsService';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { toast } from '@/components/ui/use-toast';

/**
 * Dedicated direct chat modal between an authenticated visitor and a Business Page.
 */
export default function BusinessPageChatModal({ open, onOpenChange, page }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [threadId, setThreadId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const { viewportHeight, offsetTop, isKeyboardOpen, isMobileViewport } = useVisualViewportKeyboard();

  const loadChat = useCallback(async () => {
    if (!open || !page?.id || !user?.id) return;
    setLoading(true);
    try {
      const thread = await getOrCreateBusinessPageThread(page.id);
      if (thread?.id) {
        setThreadId(thread.id);
        const res = await listBusinessPageMessages(thread.id, 100);
        setMessages(res.messages || []);
      }
    } catch (err) {
      toast({
        title: t('phase6.chat.load_failed', { defaultValue: isAr ? 'تعذر فتح المحادثة' : 'Could not open chat' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [open, page?.id, user?.id, t, isAr]);

  useEffect(() => {
    if (!open) return undefined;
    if (!user?.id) {
      onOpenChange?.(false);
      navigate('/auth');
      return undefined;
    }
    void loadChat();
    return undefined;
  }, [open, user?.id, loadChat, navigate, onOpenChange]);

  useEffect(() => {
    if (!open || !threadId) return undefined;
    const channel = supabase
      .channel(`bp-chat-${threadId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'business_page_messages',
          filter: `thread_id=eq.${threadId}`,
        },
        () => {
          void listBusinessPageMessages(threadId, 100)
            .then((res) => setMessages(res.messages || []))
            .catch(() => {});
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [open, threadId]);

  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, open]);

  useEffect(() => {
    if (!open || !isMobileViewport) return;
    endRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [open, isMobileViewport, isKeyboardOpen, viewportHeight]);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape' && !sending) onOpenChange?.(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, sending, onOpenChange]);

  const handleInputFocus = () => {
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 120);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' }), 320);
  };

  if (!open || !page) return null;

  const mobileSheetHeight = isKeyboardOpen
    ? viewportHeight
    : Math.min(Math.round(viewportHeight * 0.88), Math.max(260, viewportHeight - 16));

  const handleSend = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const res = await sendBusinessPageMessage({
        pageId: page.id,
        body: text,
        threadId,
        asPage: false,
      });
      if (res?.thread_id) setThreadId(res.thread_id);
      if (res?.message) {
        setMessages((prev) =>
          prev.some((m) => String(m.id) === String(res.message.id))
            ? prev
            : [...prev, res.message]
        );
      }
      setDraft('');
    } catch (err) {
      toast({
        title: t('phase6.chat.send_failed', { defaultValue: isAr ? 'تعذر إرسال الرسالة' : 'Send failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      style={
        isMobileViewport
          ? { top: `${offsetTop}px`, height: `${viewportHeight}px`, bottom: 'auto' }
          : undefined
      }
      className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) onOpenChange?.(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        dir={isRtl ? 'rtl' : 'ltr'}
        style={
          isMobileViewport
            ? { height: `${mobileSheetHeight}px`, maxHeight: `${viewportHeight}px` }
            : undefined
        }
        className={`w-full sm:max-w-lg sm:h-[600px] sm:max-h-[90dvh] flex flex-col overflow-hidden border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-white/15 dark:bg-[#0f111a] dark:text-white ${
          isMobileViewport && isKeyboardOpen ? 'rounded-none' : 'rounded-t-3xl sm:rounded-3xl'
        }`}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center dark:border-white/15 dark:bg-[#171a26]">
              {page.logo_url ? (
                <img src={page.logo_url} alt={page.name} className="h-full w-full object-cover" />
              ) : (
                <Building2 className="h-5 w-5 text-amber-500" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">{page.name}</h3>
                <VerifiedCheckBadge verified={Boolean(page.is_verified)} size="sm" />
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <BusinessCategoryChip category={page.category} compact />
                <span className="text-[11px] text-slate-500 dark:text-white/55 truncate">
                  {t('phase6.chat.direct_page_chat', { defaultValue: isAr ? 'محادثة الصفحة الرسمية' : 'Official Page Chat' })}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenChange?.(false)}
            aria-label={t('s1.share.close')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white dark:hover:bg-white/20 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Private 1-on-1 Privacy Assurance */}
        <div className="shrink-0 flex items-center gap-2 border-b border-emerald-200/80 bg-emerald-50/90 px-4 py-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
          <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-300" />
          <span>
            {t('phase6.chat.privacy_banner', {
              defaultValue: isAr
                ? 'محادثة خاصة وسرية 1-على-1 — رسائلك وردود الصفحة تظهر لك ولإدارة الصفحة فقط ولا يراها أي مستخدم آخر.'
                : 'Private 1-on-1 chat — your messages and replies are strictly visible only to you and the page team.',
            })}
          </span>
        </div>

        {/* Messages */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-2.5 bg-slate-50/70 dark:bg-[#0b0d14]">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2 text-slate-500 dark:text-white/55">
              <MessageCircle className="h-10 w-10 text-amber-500/70" />
              <p className="text-sm font-semibold text-slate-800 dark:text-white">
                {t('phase6.chat.empty_title', { defaultValue: isAr ? `تواصل مباشرة مع ${page.name}` : `Message ${page.name}` })}
              </p>
              <p className="text-xs">
                {t('phase6.chat.empty_hint', {
                  defaultValue: isAr
                    ? 'اكتب استفسارك في محادثة خاصة وسرية، وسيرد عليك فريق إدارة الصفحة باسمها الرسمي.'
                    : 'Send your private inquiry and the page team will reply under the Business Page identity.',
                })}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isVisitorMine = msg.sender_type === 'visitor';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isVisitorMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed shadow-xs ${
                      isVisitorMine
                        ? 'rounded-ee-md bg-gradient-to-r from-amber-500 to-orange-500 text-white'
                        : 'rounded-es-md border border-slate-200 bg-white text-slate-900 dark:border-white/10 dark:bg-[#171a26] dark:text-white'
                    }`}
                  >
                    {!isVisitorMine && (
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        <span>{msg.sender_name || page.name}</span>
                        <VerifiedCheckBadge verified={Boolean(page.is_verified)} size="sm" />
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

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className={`shrink-0 flex items-center gap-2 border-t border-slate-200 bg-white px-3 pt-2.5 dark:border-white/10 dark:bg-[#0f111a] ${
            isKeyboardOpen ? 'pb-2.5' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
          }`}
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={handleInputFocus}
            enterKeyHint="send"
            maxLength={2000}
            placeholder={t('phase6.chat.input_placeholder', {
              defaultValue: isAr ? 'اكتب رسالتك للصفحة...' : 'Write a message to the page...',
            })}
            className="flex-1 h-10 rounded-full border border-slate-200 bg-slate-50 px-4 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-white/40"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm transition hover:opacity-95 disabled:opacity-45"
            aria-label={t('phase6.chat.send_btn', { defaultValue: isAr ? 'إرسال' : 'Send' })}
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
