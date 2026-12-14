import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import { X, Link as LinkIcon, Share2, MessageCircle, LockKeyhole } from 'lucide-react';
import FriendsPicker from './FriendsPicker';
import { externalSharePayload, shareText } from '@/lib/contentShare';
import './famo-share-sheet.css';
import useShareViewport from '@/hooks/useShareViewport';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { getOrCreateThread } from '@/lib/messageUtils';
import { sendLiveIndividualShare } from '@/lib/liveIndividualShare';
import { recordShare } from '@/lib/postsService';

export default function ContentShareDialog({
  open,
  onOpenChange,
  content,
  onShared,
  actions = [],
  children,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [noticeState, setNoticeState] = useState(null);
  const searchRef = useRef(null);
  const { user } = useAuth();
  const [recipient, setRecipient] = useState(null);
  const [sending, setSending] = useState(false);
  const [sentRecipient, setSentRecipient] = useState(null);
  const sendLock = useRef(false);

  const inPlace = content?.kind === 'live' || content?.kind === 'crush';
  const viewport = useShareViewport(open, searchRef);
  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';
  const isRtl = dir === 'rtl';

  const payload = externalSharePayload(content, window.location.origin);
  const url = payload?.url;

  const close = (value) => {
    if (sendLock.current) return;
    if (!value) {
      setNoticeState(null);
      setRecipient(null);
      setSentRecipient(null);
    }
    onOpenChange(value);
  };

  async function send() {
    if (sendLock.current || !recipient || sentRecipient === recipient.id) return;
    sendLock.current = true;
    setSending(true);
    setNoticeState(null);
    try {
      if (content?.kind === 'crush') {
        const result = await getOrCreateThread(user?.id, recipient.id);
        if (result?.status !== 'ok' || !result?.thread?.id) {
          throw new Error('This chat is unavailable.');
        }
        const messageText = shareText(content, window.location.origin);
        const { error: msgErr } = await supabase.from('messages').insert({
          thread_id: result.thread.id,
          sender_id: user?.id,
          body: messageText,
          created_at: new Date().toISOString(),
        });
        if (msgErr) throw msgErr;
      } else {
        await sendLiveIndividualShare({
          client: supabase,
          getThread: getOrCreateThread,
          actor: user?.id,
          recipient: recipient.id,
          content,
        });
      }
      setSentRecipient(recipient.id);
      setNoticeState({ key: 's1.share.live_shared_success' });
      onShared?.();
    } catch (e) {
      setNoticeState({ raw: e.message });
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  }

  async function finalizePostShare() {
    if ((content?.kind !== 'post' && content?.kind !== 'moment') || !content?.id) {
      onShared?.();
      return;
    }
    const res = await recordShare(content.id);
    if (
      res?.success &&
      res.count != null &&
      Number.isFinite(Number(res.count)) &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(
        new CustomEvent('famo-post-shared', {
          detail: { postId: Number(content.id), count: Number(res.count) },
        })
      );
    }
    onShared?.(res);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNoticeState({ key: 's1.share.link_copied' });
      await finalizePostShare();
    } catch {
      setNoticeState({ key: 's1.share.copy_failed' });
    }
  }

  async function external() {
    if (!navigator.share) return copy();
    try {
      await navigator.share(payload);
      await finalizePostShare();
    } catch (e) {
      if (e.name !== 'AbortError') {
        setNoticeState({ key: 's1.share.share_incomplete' });
      }
    }
  }

  const shareActions = [
    {
      id: 'friends',
      label: t('s1.share.share_inside_famo'),
      icon: MessageCircle,
      onClick: () => searchRef.current?.focus(),
    },
    {
      id: 'copy',
      label: t('s1.share.copy_link'),
      icon: LinkIcon,
      onClick: copy,
    },
    {
      id: 'external',
      label: t('s1.share.share_externally'),
      icon: Share2,
      onClick: external,
    },
    ...actions,
  ];

  const noticeText = noticeState?.key ? t(noticeState.key) : noticeState?.raw || '';

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="famo-share-backdrop" />
        <Dialog.Content
          className="famo-share-sheet"
          data-keyboard={viewport.typing || undefined}
          style={viewport.style}
          dir={dir}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            e.currentTarget?.focus?.();
          }}
        >
          <div className="famo-share-handle" aria-hidden="true" />
          <header className="famo-share-header">
            <Dialog.Title>{t('s1.share.title')}</Dialog.Title>
            <Dialog.Close className="famo-share-close" aria-label={t('s1.share.close')}>
              <X size={20} />
            </Dialog.Close>
          </header>

          {!payload ? (
            <p role="alert">{t('s1.share.unavailable')}</p>
          ) : (
            <>
              <FriendsPicker
                selectedId={recipient?.id}
                variant="share"
                disabled={sending}
                hint={inPlace ? t('s1.share.live_hint') : undefined}
                searchRef={searchRef}
                ar={isRtl}
                actionLabel={t('s1.share.share_with')}
                onSelect={(person) => {
                  if (inPlace) {
                    setRecipient(person);
                    setNoticeState(null);
                    return;
                  }
                  close(false);
                  navigate(`/messages/${person.id}`, {
                    state: {
                      contentShare: {
                        kind: content.kind,
                        id: String(content.id),
                        recipient: person.id,
                      },
                    },
                  });
                }}
              />
              {inPlace && recipient && (
                <button
                  className="famo-share-send"
                  type="button"
                  disabled={sending || sentRecipient === recipient.id}
                  aria-busy={sending}
                  onClick={send}
                >
                  {sending
                    ? t('s1.share.sending')
                    : sentRecipient === recipient.id
                      ? t('s1.share.sent')
                      : t('s1.share.send_to', { name: recipient.name })}
                </button>
              )}
              <div className="famo-share-actions" aria-label={t('s1.share.actions_aria')}>
                {shareActions.map(({ id, label, icon: Icon = Share2, onClick, disabled }) => (
                  <button type="button" key={id} disabled={disabled} onClick={onClick}>
                    <span className={`famo-share-action-icon famo-share-action-${id}`}>
                      <Icon size={23} aria-hidden="true" />
                    </span>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {children}
          <Dialog.Description className="famo-share-privacy">
            <LockKeyhole size={14} aria-hidden="true" />
            <span>
              {inPlace ? t('s1.share.privacy_live') : t('s1.share.privacy_default')}
            </span>
          </Dialog.Description>
          <div className="famo-share-status" role="status" aria-live="polite">
            {noticeText}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
