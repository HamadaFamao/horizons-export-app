import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import FriendsPicker from './FriendsPicker';
import PostCaption from './PostCaption';
import { repostCaption } from '@/lib/postText';
import { supabase } from '@/lib/supabaseClient';
import './famo-share-sheet.css';

export default function RepostDialog({
  post,
  userId,
  onClose,
  requireQuality,
  onSuccess,
}) {
  const { t, i18n } = useTranslation();
  const [people, setPeople] = useState([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const active = useRef(true);

  React.useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  let caption = post.caption;
  let captionError = '';
  try {
    caption = repostCaption(post.caption, people);
  } catch (e) {
    captionError = e.message;
  }

  const submit = async () => {
    if (lock.current || captionError || !userId || !requireQuality()) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await supabase.from('posts').insert({
        user_id: userId,
        type: post.type,
        caption,
        media_url: post.media_url,
        thumbnail_url: post.thumbnail_url,
        duration_seconds: post.duration_seconds,
        visibility: 'public',
        repost_of: post.id,
        repost_user_id: post.user_id,
      });
      if (error) throw error;
      if (active.current) {
        onSuccess();
        onClose();
      }
    } catch {
      if (active.current) setFailed(true);
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  };

  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          dir={dir}
          className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl border bg-background text-foreground p-5 shadow-xl"
        >
          <Dialog.Title className="text-xl font-bold">{t('s1.repost.title')}</Dialog.Title>
          <Dialog.Description className="text-sm my-3">
            {t('s1.repost.description')}
          </Dialog.Description>
          <FriendsPicker
            variant="share"
            ar={dir === 'rtl'}
            actionLabel={t('s1.repost.mention_action')}
            disabled={busy || people.length >= 5}
            hint={t('s1.repost.mention_hint')}
            onSelect={(p) =>
              setPeople((old) =>
                old.some((x) => x.profile_id === p.profile_id) ? old : [...old, p]
              )
            }
          />
          <div className="flex flex-wrap gap-2 my-3">
            {people.map((p) => (
              <button
                type="button"
                key={p.profile_id}
                disabled={busy}
                className="border rounded-full px-3 py-1"
                aria-label={t('s1.repost.remove_mention_aria', { name: p.name })}
                onClick={() =>
                  setPeople((v) => v.filter((x) => x.profile_id !== p.profile_id))
                }
              >
                @{p.name} ×
              </button>
            ))}
          </div>
          <div
            className="border rounded-xl p-3 text-sm"
            aria-label={t('s1.repost.preview_aria')}
          >
            <PostCaption text={caption || ''} />
          </div>
          {(failed || captionError) && (
            <p role="alert" className="my-3">
              {failed ? t('s1.repost.error_failed') : captionError}
            </p>
          )}
          <div className="flex gap-3 mt-4">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="border rounded-xl px-4 py-3"
            >
              {t('s1.common.cancel')}
            </button>
            <button
              type="button"
              disabled={busy || !!captionError}
              onClick={submit}
              className="rounded-xl px-4 py-3 bg-primary text-primary-foreground"
            >
              {busy ? t('s1.repost.reposting') : t('s1.repost.submit')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
