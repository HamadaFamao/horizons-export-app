import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { FAMO_SYSTEM_LOGO, loadFamoMessages, markFamoMessagesRead } from '@/lib/adminMessages';
import { localizeAdminSystemMessage } from '@/lib/localizeSystemNotification';
import SharedMessageText from '@/components/SharedMessageText';
import InlineDelegationActionCard from '@/components/business/InlineDelegationActionCard';
import { ArrowLeft, Loader2 } from 'lucide-react';

const PAGE_SIZE = 50;
const DEFAULT_ERROR_TOKEN = '__DEFAULT_SYSTEM_CHAT_ERROR__';

export default function SystemChatPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const [params] = useSearchParams();
  const recipientId = params.get('recipient');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [olderCursor, setOlderCursor] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [targetMessage, setTargetMessage] = useState(null);
  const scrolledTo = useRef(null);
  const bottomAnchorRef = useRef(null);
  const didInitialBottomScrollRef = useRef(false);
  const loadingOlderRef = useRef(false);
  const latestMsgIdRef = useRef(null);
  const activeUser = useRef(user?.id);
  activeUser.current = user?.id;

  const load = useCallback(
    async (before = null) => {
      const viewer = user?.id;
      if (!viewer) return;
      try {
        const page = await loadFamoMessages(supabase, viewer, { before });
        let rows = page;
        if (recipientId && !before && !rows.some((row) => row.id === recipientId)) {
          rows = [...rows, ...(await loadFamoMessages(supabase, viewer, { recipientId }))];
        }
        if (activeUser.current !== viewer) return;
        if (before || !olderCursor) {
          setHasOlder(page.length === PAGE_SIZE);
          const last = page.at(-1);
          setOlderCursor(last ? { sent_at: last.sent_at, message_id: last.message_id } : before);
        }
        setTargetMessage(recipientId);
        if (activeUser.current !== viewer) return;
        setMessages((previous) =>
          [...new Map([...previous, ...rows].map((row) => [row.id, row])).values()].sort(
            (a, b) =>
              new Date(a.created_at) - new Date(b.created_at) || a.id.localeCompare(b.id)
          )
        );
        setError(null);
        if (document.visibilityState === 'visible' && rows.some((row) => !row.is_read)) {
          await markFamoMessagesRead(
            supabase,
            viewer,
            rows.filter((row) => !row.is_read).map((row) => row.id)
          );
        }
      } catch (err) {
        if (activeUser.current === viewer) {
          setError(err?.message || DEFAULT_ERROR_TOKEN);
        }
      } finally {
        if (activeUser.current === viewer) {
          setLoading(false);
          setLoadingOlder(false);
          loadingOlderRef.current = false;
        }
      }
    },
    [user?.id, recipientId, olderCursor]
  );

  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    setMessages([]);
    setLoading(true);
    setOlderCursor(null);
    setTargetMessage(null);
    scrolledTo.current = null;
    didInitialBottomScrollRef.current = false;
    loadingOlderRef.current = false;
    latestMsgIdRef.current = null;
    loadRef.current();
    const timer = setInterval(() => {
      if (!document.hidden) loadRef.current();
    }, 30000);
    const onVisible = () => {
      if (!document.hidden) loadRef.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user?.id, recipientId]);

  // Open on the latest message and gently follow newly arrived messages
  useEffect(() => {
    if (loading || messages.length === 0 || targetMessage) return;
    const latestId = messages[messages.length - 1]?.id || null;
    if (!didInitialBottomScrollRef.current) {
      didInitialBottomScrollRef.current = true;
      latestMsgIdRef.current = latestId;
      requestAnimationFrame(() => {
        bottomAnchorRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
      });
      return;
    }
    if (latestId && latestId !== latestMsgIdRef.current && !loadingOlderRef.current) {
      latestMsgIdRef.current = latestId;
      bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      return;
    }
    latestMsgIdRef.current = latestId;
  }, [loading, messages, targetMessage]);

  const errorMessage = error === DEFAULT_ERROR_TOKEN ? t('s2.systemChat.loadError') : error;

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b px-4 py-3 flex items-center gap-3">
        <button
          onClick={() => navigate('/messages')}
          aria-label={t('s2.systemChat.backToMessages')}
        >
          <ArrowLeft className={`w-6 h-6 ${isRtl ? 'rotate-180' : ''}`} />
        </button>
        <img
          src={FAMO_SYSTEM_LOGO}
          alt={t('s2.systemChat.famoLogoAlt')}
          className="w-12 h-12 rounded-full object-contain"
        />
        <h1 className="font-semibold text-gray-900">{t('s2.systemChat.heading')}</h1>
      </header>
      <main className="flex-1 p-4 max-w-3xl w-full mx-auto">
        {loading && <Loader2 className="w-8 h-8 animate-spin mx-auto" />}
        {errorMessage && (
          <p role="alert">
            {errorMessage}{' '}
            <button onClick={() => load()}>{t('s2.systemChat.retry')}</button>
          </p>
        )}
        {hasOlder && (
          <button
            disabled={loadingOlder}
            onClick={() => {
              loadingOlderRef.current = true;
              setLoadingOlder(true);
              load(olderCursor);
            }}
          >
            {t('s2.systemChat.loadOlder')}
          </button>
        )}
        {!loading && !error && messages.length === 0 && (
          <p>{t('s2.systemChat.emptyState')}</p>
        )}
        {messages.map((message) => {
          const localized = localizeAdminSystemMessage(message, t);
          const delegateMatch = String(message.content || '').match(/[?&]delegate=([a-zA-Z0-9_-]+)/);
          const delegateToken = delegateMatch ? delegateMatch[1] : null;
          return (
            <article
              key={message.id}
              id={`system-${message.id}`}
              ref={(element) => {
                if (
                  element &&
                  targetMessage === message.id &&
                  scrolledTo.current !== targetMessage
                ) {
                  scrolledTo.current = targetMessage;
                  element.scrollIntoView({ block: 'center' });
                }
              }}
              className="flex items-start gap-3 mb-3"
            >
              <img
                src={FAMO_SYSTEM_LOGO}
                alt={t('s2.systemChat.famoLogoAlt')}
                className="w-10 h-10 rounded-full object-contain"
              />
              <div className="max-w-[85%] px-4 py-2.5 rounded-2xl bg-white text-gray-900 border border-gray-100 shadow-sm">
                <p className="text-sm break-words whitespace-pre-wrap leading-relaxed">
                  <SharedMessageText text={[localized.title, localized.content].filter(Boolean).join('\n')} />
                </p>
                {delegateToken && (
                  <InlineDelegationActionCard inviteToken={delegateToken} />
                )}
                {message.mediaUrl &&
                  (/\.(mp4|webm|mov)$/i.test(message.media_path) ? (
                    <video
                      src={message.mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-w-full"
                    />
                  ) : (
                    <img
                      src={message.mediaUrl}
                      alt={localized.title || t('s2.systemChat.attachmentAlt')}
                      className="max-w-full"
                    />
                  ))}
                {message.media_path && !message.mediaUrl && (
                  <button onClick={() => load()}>
                    {t('s2.systemChat.attachmentLoadFailedRetry')}
                  </button>
                )}
                <time className="text-[10px] text-gray-400">
                  {new Date(message.created_at).toLocaleString(i18n.resolvedLanguage || i18n.language)}
                </time>
              </div>
            </article>
          );
        })}
        <div ref={bottomAnchorRef} aria-hidden="true" />
      </main>
      <p className="text-center text-sm text-gray-500 p-3">{t('s2.systemChat.readOnlyFooter')}</p>
    </div>
  );
}
