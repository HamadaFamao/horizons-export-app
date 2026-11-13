import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { createPhotoViewerApi, hasRealProfilePhoto } from '@/lib/profilePhotoViewer';
import PublicProfilePhotoViewer from './PublicProfilePhotoViewer';
import './public-profile-photo.css';

export const PublicPhotoApiContext = createContext(null);
const liveApi = createPhotoViewerApi(supabase);
const enabled = import.meta.env.VITE_PROFILE_PHOTO_VIEWER_ENABLED === 'true';

function usePreference(userId, actorId) {
  const injected = useContext(PublicPhotoApiContext);
  const api = injected || (enabled ? liveApi : null);
  const [record, setRecord] = useState(null);
  const [errorKey, setErrorKey] = useState('');
  const [busy, setBusy] = useState(false);
  const scope = useRef(null);
  const request = useRef(0);
  const identity = `${userId}:${actorId}`;

  if (scope.current?.identity !== identity) scope.current = { identity, active: true };

  useEffect(() => {
    const current = scope.current;
    current.active = true;
    const refresh = async () => {
      const ticket = ++request.current;
      setRecord(null);
      setErrorKey('');
      if (!api || !userId || !actorId) return;
      try {
        const value = await api.read(userId, actorId);
        if (scope.current === current && current.active && ticket === request.current) {
          setRecord({ identity, value });
        }
      } catch {
        if (scope.current === current && current.active && ticket === request.current) {
          setErrorKey('s1.public_photo.setting_unavailable');
        }
      }
    };
    refresh();
    const visible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      current.active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [api, userId, actorId, identity]);

  const current = () => scope.current;
  return {
    api,
    record: record?.identity === identity ? record.value : null,
    errorKey,
    busy,
    setBusy,
    setErrorKey,
    setRecord,
    identity,
    current,
    request,
  };
}

export function PublicProfilePhoto({ userId, actorId, name, children }) {
  const { t } = useTranslation();
  const state = usePreference(userId, actorId);
  const [opened, setOpened] = useState(null);
  const trigger = useRef(null);
  const opening = useRef(false);
  const [failedImage, setFailedImage] = useState(null);

  const image = React.isValidElement(children) && children.type === 'img' ? children : null;
  const source = image?.props.src;
  const imageIdentity = JSON.stringify([userId, actorId, source]);
  const failed = failedImage === imageIdentity;
  const realImage = hasRealProfilePhoto(source) && !failed;
  const allowed =
    state.record?.canOpen === true && realImage && hasRealProfilePhoto(state.record.avatarUrl);

  const avatar = image
    ? React.cloneElement(image, {
        src: failed ? '/default-avatar.svg' : source,
        onError: (event) => {
          if (failed) return;
          setFailedImage(imageIdentity);
          image.props.onError?.(event);
        },
      })
    : children;

  useEffect(() => {
    setOpened(null);
  }, [userId, actorId, allowed]);

  const open = async () => {
    if (!allowed || opening.current) return;
    opening.current = true;
    const scope = state.current();
    state.setErrorKey('');
    try {
      const fresh = await state.api.read(userId, actorId);
      if (state.current() !== scope || !scope.active) return;
      if (fresh.unavailable === true) {
        state.setRecord({ identity: state.identity, value: fresh });
        setOpened(null);
        return;
      }
      if (!fresh.canOpen || !hasRealProfilePhoto(fresh.avatarUrl)) {
        state.setRecord({ identity: state.identity, value: fresh });
        state.setErrorKey('s1.public_photo.open_unavailable');
        return;
      }
      setOpened({ identity: state.identity, url: fresh.avatarUrl });
    } catch {
      if (state.current() === scope && scope.active) {
        state.setErrorKey('s1.public_photo.open_failed');
      }
    } finally {
      opening.current = false;
    }
  };

  if (!state.api) return children;
  if (!realImage || (state.record && !hasRealProfilePhoto(state.record.avatarUrl))) return avatar;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="public-photo-open"
        aria-label={t('s1.public_photo.view_photo_aria', {
          name: name || t('s1.common.user'),
        })}
        disabled={!allowed}
        onClick={open}
      >
        {avatar}
      </button>
      {state.errorKey && (
        <span role="status" className="public-photo-notice">
          {t(state.errorKey)}
        </span>
      )}
      {allowed && opened?.identity === state.identity && (
        <PublicProfilePhotoViewer
          key={opened.url}
          url={opened.url}
          name={name}
          returnFocus={trigger}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  );
}

export function PublicPhotoPreference({ userId, actorId }) {
  const { t } = useTranslation();
  const state = usePreference(userId, actorId);
  const [savedNotice, setSavedNotice] = useState(false);
  const saving = useRef(false);

  const save = async (value) => {
    if (saving.current || !state.record) return;
    saving.current = true;
    state.setBusy(true);
    state.setErrorKey('');
    setSavedNotice(false);
    const scope = state.current();
    const ticket = ++state.request.current;
    try {
      const next = await state.api.save(userId, actorId, value);
      if (state.current() === scope && scope.active && ticket === state.request.current) {
        state.setRecord({ identity: state.identity, value: next });
        setSavedNotice(true);
      }
    } catch {
      if (state.current() === scope && scope.active) {
        state.setErrorKey('s1.public_photo.save_unconfirmed');
      }
    } finally {
      saving.current = false;
      if (state.current() === scope && scope.active) state.setBusy(false);
    }
  };

  if (!state.api || !actorId || userId !== actorId) return null;

  return (
    <section
      className="public-photo-preference"
      aria-label={t('s1.public_photo.pref_title')}
    >
      <h3>{t('s1.public_photo.pref_title')}</h3>
      <p>{t('s1.public_photo.pref_desc')}</p>
      <label>
        <input
          type="checkbox"
          checked={state.record?.allowVisitors === true}
          disabled={!state.record || state.busy || !!state.errorKey}
          onChange={(e) => save(e.target.checked)}
        />
        {t('s1.public_photo.allow_visitors')}
      </label>
      {!state.record && !state.errorKey && (
        <p role="status">{t('s1.public_photo.loading_pref')}</p>
      )}
      {state.errorKey && <p role="alert">{t(state.errorKey)}</p>}
      {savedNotice && <p role="status">{t('s1.public_photo.pref_saved')}</p>}
    </section>
  );
}
