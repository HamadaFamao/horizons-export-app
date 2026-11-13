import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { validateCover, coverPlacement } from '@/lib/profileCover';
import './profile-cover.css';

export function ProfileCover({ url, placement, onEdit }) {
  const { t } = useTranslation();
  const position = coverPlacement(placement);

  return (
    <div className="profile-media-cover">
      {url ? (
        <img
          src={url}
          alt={t('s1.profile_cover.cover_alt')}
          style={{ objectFit: position.fit, objectPosition: `${position.x}% ${position.y}%` }}
        />
      ) : (
        <span className="profile-media-cover__wordmark" aria-hidden="true">
          FAMO
        </span>
      )}
      {onEdit && (
        <button
          type="button"
          className="profile-media-cover__edit"
          onClick={onEdit}
          aria-label={t('s1.profile_cover.change_cover')}
          title={t('s1.profile_cover.change_cover')}
        >
          <Camera size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function ProfileCoverEditor({
  open,
  onOpenChange,
  current,
  onSave,
  localPreview = false,
}) {
  const { t } = useTranslation();
  const input = useRef(null);
  const [draft, setDraft] = useState(null);
  const [placement, setPlacement] = useState(coverPlacement());
  const [errorState, setErrorState] = useState(null);
  const [saving, setSaving] = useState(false);
  const ownedUrl = useRef(null);

  const releaseUrl = () => {
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    ownedUrl.current = null;
  };

  useEffect(() => {
    if (open) {
      setDraft(null);
      setPlacement(coverPlacement(current?.placement));
      setErrorState(null);
    } else {
      releaseUrl();
    }
  }, [open, current]);

  useEffect(() => () => releaseUrl(), []);

  const choose = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      validateCover(file);
      releaseUrl();
      const url = URL.createObjectURL(file);
      ownedUrl.current = url;
      setDraft({ file, url });
      setErrorState(null);
    } catch (e) {
      setErrorState({ raw: e.message });
    }
  };

  const save = async () => {
    if (saving || !(draft?.url || current?.url)) return;
    setSaving(true);
    setErrorState(null);
    try {
      await onSave({ file: draft?.file || null, placement });
      onOpenChange(false);
    } catch (e) {
      setErrorState(e.message ? { raw: e.message } : { key: 's1.profile_cover.save_error' });
    } finally {
      setSaving(false);
    }
  };

  const errorText = errorState?.key ? t(errorState.key) : errorState?.raw || '';

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!saving) onOpenChange(value);
      }}
    >
      <DialogContent className="profile-media-editor">
        <DialogTitle>{t('s1.profile_cover.editor_title')}</DialogTitle>
        <DialogDescription>{t('s1.profile_cover.editor_desc')}</DialogDescription>
        {localPreview && (
          <p className="profile-media-preview-notice">
            {t('s1.profile_cover.local_preview_notice')}
          </p>
        )}
        <ProfileCover url={draft?.url || current?.url} placement={placement} />
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={choose}
          className="sr-only"
          tabIndex={-1}
        />
        <button
          type="button"
          className="profile-media-action"
          disabled={saving}
          onClick={() => input.current?.click()}
        >
          {t('s1.profile_cover.choose_image')}
        </button>
        <div className="profile-media-options">
          <label>
            {t('s1.profile_cover.image_fit')}
            <select
              value={placement.fit}
              disabled={saving}
              onChange={(e) => setPlacement((p) => ({ ...p, fit: e.target.value }))}
            >
              <option value="cover">{t('s1.profile_cover.fit_cover')}</option>
              <option value="contain">{t('s1.profile_cover.fit_contain')}</option>
            </select>
          </label>
          {placement.fit === 'cover' && (
            <>
              <label>
                {t('s1.profile_cover.horizontal_pos')}
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={placement.x}
                  disabled={saving}
                  onChange={(e) =>
                    setPlacement((p) => ({ ...p, x: Number(e.target.value) }))
                  }
                />
              </label>
              <label>
                {t('s1.profile_cover.vertical_pos')}
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={placement.y}
                  disabled={saving}
                  onChange={(e) =>
                    setPlacement((p) => ({ ...p, y: Number(e.target.value) }))
                  }
                />
              </label>
            </>
          )}
        </div>
        {errorText && <p role="alert">{errorText}</p>}
        <div className="profile-media-editor__footer">
          <button type="button" disabled={saving} onClick={() => onOpenChange(false)}>
            {t('s1.common.cancel')}
          </button>
          <button
            type="button"
            className="profile-media-action"
            disabled={saving || !(draft?.url || current?.url)}
            onClick={save}
          >
            {saving
              ? t('s1.profile_cover.saving')
              : localPreview
                ? t('s1.profile_cover.apply_local_preview')
                : t('s1.profile_cover.save_cover')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
