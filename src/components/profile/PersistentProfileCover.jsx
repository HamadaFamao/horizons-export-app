import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { profileCoversEnabled } from '@/lib/profileCoverCapability';
import { beginCoverSave, readCover } from '@/lib/profileCover';
import { ProfileCover, ProfileCoverEditor } from './ProfileCoverPresentation';

export default function PersistentProfileCover({ userId, actorId, fallback }) {
  const { t } = useTranslation();
  const [state, setState] = useState({ cover: null, ready: false, error: false });
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const epoch = useRef(0);
  const attempt = useRef(null);
  const opening = useRef(false);

  useEffect(() => {
    const lifecycle = epoch;
    const token = ++epoch.current;
    setState({ cover: null, ready: false, error: false });
    setOpen(false);
    attempt.current = null;
    if (profileCoversEnabled && userId) {
      readCover(supabase, userId)
        .then((cover) => {
          if (token === epoch.current) setState({ cover, ready: true, error: false });
        })
        .catch(() => {
          if (token === epoch.current) setState({ cover: null, ready: false, error: true });
        });
    }
    return () => {
      lifecycle.current++;
    };
  }, [userId, actorId, reload]);

  if (!profileCoversEnabled || !userId) return fallback;
  const owner = userId === actorId;

  const edit = async () => {
    if (opening.current) return;
    opening.current = true;
    const token = epoch.current;
    try {
      const cover = await readCover(supabase, userId);
      if (token !== epoch.current) return;
      attempt.current = null;
      setState({ cover, ready: true, error: false });
      setOpen(true);
    } catch {
      if (token === epoch.current) setState((previous) => ({ ...previous, error: true }));
    } finally {
      opening.current = false;
    }
  };

  const save = async (draft) => {
    const token = epoch.current;
    const key = JSON.stringify(draft.placement);
    if (!attempt.current || attempt.current.file !== draft.file || attempt.current.key !== key) {
      attempt.current = {
        file: draft.file,
        key,
        run: beginCoverSave(supabase, { actorId, current: state.cover, ...draft }),
      };
    }
    const result = await attempt.current.run();
    if (token !== epoch.current) throw Error(t('s1.profile_cover.profile_changed_error'));
    setState({ cover: result.cover, ready: true, error: false });
    attempt.current = null;
  };

  return (
    <div className="profile-cover-block">
      {state.ready ? (
        <ProfileCover
          url={state.cover?.url}
          placement={state.cover?.placement}
          onEdit={owner ? edit : undefined}
        />
      ) : (
        fallback
      )}
      {owner && state.error && (
        <button
          className="profile-cover-retry"
          type="button"
          onClick={() => setReload((n) => n + 1)}
        >
          {t('s1.profile_cover.reload_cover')}
        </button>
      )}
      <ProfileCoverEditor
        key={`${userId}:${actorId}:${reload}`}
        open={open}
        onOpenChange={setOpen}
        current={state.cover}
        onSave={save}
      />
    </div>
  );
}
