import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Crown,
  Film,
  Info,
  Radio,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useCompetition } from './CompetitionContext';
import { PreviewNotice } from './CompetitionViews';
import {
  CompetitionAdminAccessStatus,
  canShowCompetitionAdmin,
  useCompetitionAdminAccess,
} from './CompetitionAdminSession';
import { championshipAdminLink } from './AdminChampionshipsHub';
import { CAREER_HONOR_TIERS, CREATOR_HONOR_TIERS, safeArtwork } from './model';
import {
  HONOR_BADGE_BUCKET,
  HONOR_TIER_LABEL_KEYS,
  buildHonorBadgeStoragePath,
  validateHonorBadgeFile,
} from './honorBadgeAssets';
import { applyHonorBadgeAssetUpdate, useHonorBadgeAssets } from './useHonorBadgeAssets';
import HonorTierBadgeIcon from './HonorTierBadgeIcon';

function HonorBadgeSlotCard({
  track,
  tierObj,
  savedUrl = null,
  editable = false,
  isLocalPreview = false,
  langOpts,
  t,
}) {
  const inputRef = useRef(null);
  const objectUrlRef = useRef(null);

  const [urlInput, setUrlInput] = useState(savedUrl || '');
  const [stagedFile, setStagedFile] = useState(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);

  const revokeObjectUrl = () => {
    if (objectUrlRef.current) {
      try {
        URL.revokeObjectURL(objectUrlRef.current);
      } catch {
        /* ignore */
      }
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeObjectUrl();
    };
  }, []);

  useEffect(() => {
    if (!stagedFile) {
      setUrlInput(savedUrl || '');
    }
  }, [savedUrl, stagedFile]);

  const effectivePreviewSrc = stagedPreviewUrl || urlInput.trim();
  const isDirty = Boolean(stagedFile) || (urlInput.trim() || '') !== (savedUrl || '');
  const hasSavedOrInput = Boolean(stagedFile || urlInput.trim() || savedUrl);

  useEffect(() => {
    setPreviewFailed(false);
  }, [effectivePreviewSrc]);

  const fallbackEmblem =
    tierObj.tier === 6 ? (
      <Crown size={22} aria-hidden="true" />
    ) : track === 'video_creator' ? (
      <Film size={22} aria-hidden="true" />
    ) : (
      <Radio size={22} aria-hidden="true" />
    );

  const fallbackSmall =
    tierObj.tier === 6 ? (
      <Crown size={12} aria-hidden="true" />
    ) : (
      <Award size={12} aria-hidden="true" />
    );

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const check = validateHonorBadgeFile(file);
    if (!check.ok) {
      setError(t(check.errorKey, langOpts));
      setSuccess('');
      return;
    }

    revokeObjectUrl();
    const blobUrl = URL.createObjectURL(file);
    objectUrlRef.current = blobUrl;
    setStagedFile({ file, check });
    setStagedPreviewUrl(blobUrl);
    setError('');
    setSuccess('');
    setPreviewFailed(false);
  };

  const handleSave = async () => {
    if (!editable || saving) return;

    const trimmedUrl = urlInput.trim();
    if (!stagedFile && trimmedUrl && !safeArtwork(trimmedUrl)) {
      setError(t('s3.competitions.honorBadges.errors.invalidUrl', langOpts));
      setSuccess('');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      let nextUrl = trimmedUrl || null;
      let nextStoragePath = null;

      if (stagedFile) {
        if (isLocalPreview) {
          nextUrl = stagedPreviewUrl;
          nextStoragePath = `local-preview/${track}/tier-${tierObj.tier}.${stagedFile.check.ext}`;
        } else {
          const storagePath = buildHonorBadgeStoragePath(
            track,
            tierObj.tier,
            stagedFile.check.ext
          );
          const { error: uploadError } = await supabase.storage
            .from(HONOR_BADGE_BUCKET)
            .upload(storagePath, stagedFile.file, {
              contentType: stagedFile.check.contentType,
              cacheControl: '31536000',
              upsert: false,
            });
          if (uploadError) {
            throw new Error(uploadError.message);
          }
          const { data: pub } = supabase.storage
            .from(HONOR_BADGE_BUCKET)
            .getPublicUrl(storagePath);
          nextUrl = pub?.publicUrl || null;
          nextStoragePath = storagePath;
        }
      }

      if (!isLocalPreview) {
        const { data: rpcData, error: rpcError } = await supabase.rpc(
          'admin_set_championship_honor_badge_asset',
          {
            p_track: track,
            p_tier: tierObj.tier,
            p_image_url: nextUrl,
            p_storage_path: nextStoragePath,
          }
        );
        if (rpcError) {
          throw new Error(rpcError.message);
        }
        applyHonorBadgeAssetUpdate({
          track,
          tier: tierObj.tier,
          image_url: rpcData?.image_url ?? nextUrl,
          storage_path: rpcData?.storage_path ?? nextStoragePath,
          updated_at: rpcData?.updated_at,
        });
      } else {
        applyHonorBadgeAssetUpdate({
          track,
          tier: tierObj.tier,
          image_url: nextUrl,
          storage_path: nextStoragePath,
        });
      }

      if (stagedFile && !isLocalPreview) {
        revokeObjectUrl();
      }
      setStagedFile(null);
      setStagedPreviewUrl(null);
      setUrlInput(nextUrl || '');
      setSuccess(t('s3.competitions.honorBadges.savedToast', langOpts));
    } catch (err) {
      setError(err?.message || t('s3.competitions.honorBadges.errors.saveFailed', langOpts));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!editable || saving) return;

    if (stagedFile && !savedUrl) {
      revokeObjectUrl();
      setStagedFile(null);
      setStagedPreviewUrl(null);
      setUrlInput('');
      setError('');
      setSuccess('');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      if (!isLocalPreview) {
        const { error: rpcError } = await supabase.rpc(
          'admin_set_championship_honor_badge_asset',
          {
            p_track: track,
            p_tier: tierObj.tier,
            p_image_url: null,
            p_storage_path: null,
          }
        );
        if (rpcError) {
          throw new Error(rpcError.message);
        }
      }

      revokeObjectUrl();
      setStagedFile(null);
      setStagedPreviewUrl(null);
      setUrlInput('');
      applyHonorBadgeAssetUpdate({
        track,
        tier: tierObj.tier,
        image_url: null,
        storage_path: null,
      });
      setSuccess(t('s3.competitions.honorBadges.resetToast', langOpts));
    } catch (err) {
      setError(err?.message || t('s3.competitions.honorBadges.errors.saveFailed', langOpts));
    } finally {
      setSaving(false);
    }
  };

  const tierShortLabel = t(HONOR_TIER_LABEL_KEYS[tierObj.tier], langOpts);
  const officialTitle = t(tierObj.titleKey, langOpts);

  return (
    <article
      className={`champ-honor-badge-card champ-honor-badge-card--${tierObj.tone}`}
      data-badge-track={track}
      data-badge-tier={tierObj.tier}
    >
      <header className="champ-honor-badge-card-head">
        <div>
          <div className="champ-honor-badge-card-kicker">
            <span className={`champ-honor-badge-pill champ-honor-badge-pill--${tierObj.tone}`}>
              #{tierObj.tier} · {tierShortLabel}
            </span>
            <span
              className={`champ-honor-badge-status${
                isDirty
                  ? ' is-dirty'
                  : savedUrl
                    ? ' is-linked'
                    : ' is-default'
              }`}
            >
              {isDirty
                ? t('s3.competitions.honorBadges.statusUnsaved', langOpts)
                : savedUrl
                  ? t('s3.competitions.honorBadges.statusLinked', langOpts)
                  : t('s3.competitions.honorBadges.statusDefault', langOpts)}
            </span>
          </div>
          <h3>{officialTitle}</h3>
        </div>
      </header>

      <div className="champ-honor-badge-preview-grid">
        <div className="champ-honor-badge-preview-box champ-checkerboard-light">
          <small>{t('s3.competitions.honorBadges.previewLightLabel', langOpts)}</small>
          <div className="champ-honor-badge-preview-samples">
            <span className="champ-honor-badge-preview-emblem">
              <HonorTierBadgeIcon
                track={track}
                tier={tierObj.tier}
                size={44}
                srcOverride={effectivePreviewSrc}
                fallback={fallbackEmblem}
                onImageError={() => setPreviewFailed(true)}
              />
            </span>
            <span className="champ-honor-badge-preview-chip champ-honor-badge-preview-chip--light">
              <HonorTierBadgeIcon
                track={track}
                tier={tierObj.tier}
                size={16}
                srcOverride={effectivePreviewSrc}
                fallback={fallbackSmall}
              />
              <span>{officialTitle}</span>
            </span>
          </div>
        </div>

        <div className="champ-honor-badge-preview-box champ-checkerboard-dark">
          <small>{t('s3.competitions.honorBadges.previewDarkLabel', langOpts)}</small>
          <div className="champ-honor-badge-preview-samples">
            <span className="champ-honor-badge-preview-emblem">
              <HonorTierBadgeIcon
                track={track}
                tier={tierObj.tier}
                size={44}
                srcOverride={effectivePreviewSrc}
                fallback={fallbackEmblem}
              />
            </span>
            <span className="champ-honor-badge-preview-chip champ-honor-badge-preview-chip--dark">
              <HonorTierBadgeIcon
                track={track}
                tier={tierObj.tier}
                size={16}
                srcOverride={effectivePreviewSrc}
                fallback={fallbackSmall}
              />
              <span>{officialTitle}</span>
            </span>
          </div>
        </div>
      </div>

      {previewFailed && effectivePreviewSrc && (
        <p className="champ-honor-badge-inline-warn" role="alert">
          <AlertCircle size={14} aria-hidden="true" />
          <span>{t('s3.competitions.honorBadges.previewLoadFallback', langOpts)}</span>
        </p>
      )}

      <div className="champ-honor-badge-controls">
        <label className="champ-honor-badge-url-label">
          <span>{t('s3.competitions.honorBadges.imageUrlLabel', langOpts)}</span>
          <input
            type="url"
            dir="ltr"
            value={urlInput}
            disabled={!editable || saving || Boolean(stagedFile)}
            placeholder={
              stagedFile
                ? stagedFile.file.name
                : 'https://.../competition-honor-badges/...'
            }
            onChange={(e) => {
              setUrlInput(e.target.value);
              setError('');
              setSuccess('');
            }}
          />
        </label>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,.png,image/webp,.webp"
          className="sr-only"
          aria-label={t('s3.competitions.honorBadges.uploadBtn', langOpts)}
          onChange={handleFileChange}
        />

        <div className="champ-honor-badge-actions">
          <button
            type="button"
            className="champ-button champ-button--quiet"
            disabled={!editable || saving}
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={15} />
            <span>{t('s3.competitions.honorBadges.uploadBtn', langOpts)}</span>
          </button>

          <button
            type="button"
            className="champ-button"
            disabled={!editable || saving || !isDirty}
            onClick={handleSave}
          >
            <Save size={15} />
            <span>
              {saving
                ? t('s3.competitions.admin.saving', langOpts)
                : t('s3.competitions.honorBadges.saveBtn', langOpts)}
            </span>
          </button>

          {hasSavedOrInput && (
            <button
              type="button"
              className="champ-button champ-button--quiet"
              disabled={!editable || saving}
              onClick={handleReset}
            >
              <RotateCcw size={15} />
              <span>{t('s3.competitions.honorBadges.resetBtn', langOpts)}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="champ-error champ-honor-badge-msg" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="champ-success champ-honor-badge-msg" role="status">
          <CheckCircle2 size={14} style={{ display: 'inline', marginInlineEnd: 6 }} />
          {success}
        </p>
      )}
    </article>
  );
}

export default function AdminHonorBadges() {
  const { search } = useLocation();
  const { adapter, arabic: ar } = useCompetition();
  const access = useCompetitionAdminAccess();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = ar ? 'rtl' : i18n.dir();

  const initialTrack = useMemo(() => {
    const raw = new URLSearchParams(search).get('track');
    return raw === 'video_creator' ? 'video_creator' : 'broadcaster';
  }, [search]);

  const [activeTrack, setActiveTrack] = useState(initialTrack);
  useEffect(() => {
    setActiveTrack(initialTrack);
  }, [initialTrack]);

  const { map, loaded, refresh } = useHonorBadgeAssets();
  const isLocalPreview = adapter.kind === 'local-preview';
  const editable = isLocalPreview || access.permissions.can_manage_competitions === true;

  if (!isLocalPreview && !canShowCompetitionAdmin(access)) {
    return (
      <main className="champ-page" dir={dir}>
        <CompetitionAdminAccessStatus />
      </main>
    );
  }

  const tiers = activeTrack === 'video_creator' ? CREATOR_HONOR_TIERS : CAREER_HONOR_TIERS;
  const broadcasterCount = Object.values(map.broadcaster || {}).filter(Boolean).length;
  const creatorCount = Object.values(map.video_creator || {}).filter(Boolean).length;

  return (
    <main className="champ-page champ-admin" dir={dir}>
      <Link className="champ-back" to={championshipAdminLink(search, null)}>
        {t('s3.competitions.admin.backToHub', langOpts)}
      </Link>
      <PreviewNotice />
      {!isLocalPreview && <CompetitionAdminAccessStatus />}

      <header className="champ-admin-heading">
        <div>
          <small className="champ-eyebrow">
            FAMO / {t('s3.competitions.admin.eyebrow', langOpts)}
          </small>
          <h1>{t('s3.competitions.honorBadges.adminTitle', langOpts)}</h1>
          <p>{t('s3.competitions.honorBadges.adminSubtitle', langOpts)}</p>
        </div>
        <button
          type="button"
          className="champ-button champ-button--quiet"
          onClick={() => void refresh()}
          disabled={!loaded}
        >
          {t('s3.competitions.honorBadges.refreshBtn', langOpts)}
        </button>
      </header>

      <div className="champ-voice-info-box champ-honor-badges-scope-note">
        <Info size={19} aria-hidden="true" />
        <div>
          <strong>{t('s3.competitions.honorBadges.scopeNoticeTitle', langOpts)}</strong>
          <p>{t('s3.competitions.honorBadges.scopeNoticeBody', langOpts)}</p>
        </div>
      </div>

      <div
        className="champ-honor-badges-track-tabs"
        role="tablist"
        aria-label={t('s3.competitions.honorBadges.trackTabsLabel', langOpts)}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTrack === 'broadcaster'}
          className={`champ-button ${activeTrack === 'broadcaster' ? '' : 'champ-button--quiet'}`}
          onClick={() => setActiveTrack('broadcaster')}
        >
          <Radio size={16} aria-hidden="true" />
          <span>{t('s3.competitions.honorBadges.trackBroadcasters', langOpts)}</span>
          <small dir="ltr">({broadcasterCount}/6)</small>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTrack === 'video_creator'}
          className={`champ-button ${activeTrack === 'video_creator' ? '' : 'champ-button--quiet'}`}
          onClick={() => setActiveTrack('video_creator')}
        >
          <Film size={16} aria-hidden="true" />
          <span>{t('s3.competitions.honorBadges.trackCreators', langOpts)}</span>
          <small dir="ltr">({creatorCount}/6)</small>
        </button>
      </div>

      <section
        className="champ-honor-badges-grid"
        aria-label={
          activeTrack === 'video_creator'
            ? t('s3.competitions.honorBadges.trackCreators', langOpts)
            : t('s3.competitions.honorBadges.trackBroadcasters', langOpts)
        }
      >
        {tiers.map((tierObj) => (
          <HonorBadgeSlotCard
            key={`${activeTrack}:${tierObj.tier}`}
            track={activeTrack}
            tierObj={tierObj}
            savedUrl={map[activeTrack]?.[tierObj.tier] || null}
            editable={editable}
            isLocalPreview={isLocalPreview}
            langOpts={langOpts}
            t={t}
          />
        ))}
      </section>
    </main>
  );
}
