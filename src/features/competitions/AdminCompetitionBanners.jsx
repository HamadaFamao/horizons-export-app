import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Film,
  Gift,
  Image as ImageIcon,
  Info,
  Mic,
  Radio,
  RotateCcw,
  Save,
  Sparkles,
  Trophy,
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
import { safeArtwork } from './model';
import {
  COMPETITION_BANNER_BUCKET,
  COMPETITION_BANNER_SPECS,
  buildCompetitionBannerStoragePath,
  validateCompetitionBannerFile,
} from './competitionBannerAssets';
import {
  applyCompetitionBannerAssetUpdate,
  useCompetitionBannerAssets,
} from './useCompetitionBannerAssets';

const BANNER_SERIES_SLOTS = [
  {
    seriesKey: 'weekly_gift',
    icon: Trophy,
    tone: 'gold',
    titleKey: 's3.competitions.common.weeklyGiftChampionship',
    descKey: 's3.competitions.banners.slots.weeklyGiftDesc',
    badgeKey: 's3.competitions.hero.giftOfTheWeek',
    hasDynamicGift: true,
  },
  {
    seriesKey: 'weekly_all_gifts',
    icon: Crown,
    tone: 'royal',
    titleKey: 's3.competitions.common.grandAllGiftsChampionship',
    descKey: 's3.competitions.banners.slots.grandGiftsDesc',
    badgeKey: 's3.competitions.grand.top3Badge',
    hasDynamicGift: false,
  },
  {
    seriesKey: 'daily_voice_rooms',
    icon: Mic,
    tone: 'voice',
    titleKey: 's3.competitions.common.dailyVoiceRoomsChampionship',
    descKey: 's3.competitions.banners.slots.voiceRoomsDesc',
    badgeKey: 's3.competitions.voiceRooms.top3Badge',
    hasDynamicGift: false,
  },
  {
    seriesKey: 'broadcasters',
    icon: Radio,
    tone: 'broadcaster',
    titleKey: 's3.competitions.common.liveBroadcastersChampionship',
    descKey: 's3.competitions.banners.slots.broadcastersDesc',
    badgeKey: 's3.competitions.carousel.fourHorizonsTag',
    hasDynamicGift: false,
  },
  {
    seriesKey: 'video_creators',
    icon: Film,
    tone: 'creator',
    titleKey: 's3.competitions.common.videoCreatorsChampionship',
    descKey: 's3.competitions.banners.slots.videoCreatorsDesc',
    badgeKey: 's3.competitions.carousel.fourHorizonsTag',
    hasDynamicGift: false,
  },
];

function BannerSlotCard({
  slot,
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

  useEffect(() => () => revokeObjectUrl(), []);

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

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const check = validateCompetitionBannerFile(file);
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
      setError(t('s3.competitions.banners.errors.invalidUrl', langOpts));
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
          nextStoragePath = `local-preview/${slot.seriesKey}/banner.${stagedFile.check.ext}`;
        } else {
          const storagePath = buildCompetitionBannerStoragePath(
            slot.seriesKey,
            stagedFile.check.ext
          );
          const { error: uploadError } = await supabase.storage
            .from(COMPETITION_BANNER_BUCKET)
            .upload(storagePath, stagedFile.file, {
              contentType: stagedFile.check.contentType,
              cacheControl: '31536000',
              upsert: false,
            });
          if (uploadError) {
            throw new Error(uploadError.message);
          }
          const { data: pub } = supabase.storage
            .from(COMPETITION_BANNER_BUCKET)
            .getPublicUrl(storagePath);
          nextUrl = pub?.publicUrl || null;
          nextStoragePath = storagePath;
        }
      }

      if (!isLocalPreview) {
        const { data: rpcData, error: rpcError } = await supabase.rpc(
          'admin_set_championship_banner_asset',
          {
            p_series_key: slot.seriesKey,
            p_image_url: nextUrl,
            p_storage_path: nextStoragePath,
          }
        );
        if (rpcError) {
          throw new Error(rpcError.message);
        }
        applyCompetitionBannerAssetUpdate({
          series_key: slot.seriesKey,
          image_url: rpcData?.image_url ?? nextUrl,
          storage_path: rpcData?.storage_path ?? nextStoragePath,
          updated_at: rpcData?.updated_at,
        });
      } else {
        applyCompetitionBannerAssetUpdate({
          series_key: slot.seriesKey,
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
      setSuccess(t('s3.competitions.banners.savedToast', langOpts));
    } catch (err) {
      setError(err?.message || t('s3.competitions.banners.errors.saveFailed', langOpts));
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
          'admin_set_championship_banner_asset',
          {
            p_series_key: slot.seriesKey,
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
      applyCompetitionBannerAssetUpdate({
        series_key: slot.seriesKey,
        image_url: null,
        storage_path: null,
      });
      setSuccess(t('s3.competitions.banners.resetToast', langOpts));
    } catch (err) {
      setError(err?.message || t('s3.competitions.banners.errors.saveFailed', langOpts));
    } finally {
      setSaving(false);
    }
  };

  const SlotIcon = slot.icon;
  const seriesTitle = t(slot.titleKey, langOpts);

  return (
    <article
      className={`champ-honor-badge-card champ-banner-slot-card champ-honor-badge-card--${slot.tone}`}
      data-banner-series={slot.seriesKey}
    >
      <header className="champ-honor-badge-card-head">
        <div>
          <div className="champ-honor-badge-card-kicker">
            <span className={`champ-honor-badge-pill champ-honor-badge-pill--${slot.tone}`}>
              <SlotIcon size={13} aria-hidden="true" />
              <span>{t(slot.badgeKey, langOpts)}</span>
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
                ? t('s3.competitions.banners.statusUnsaved', langOpts)
                : savedUrl
                  ? t('s3.competitions.banners.statusLinked', langOpts)
                  : t('s3.competitions.banners.statusDefault', langOpts)}
            </span>
          </div>
          <h3>{seriesTitle}</h3>
          <p className="champ-banner-slot-desc">{t(slot.descKey, langOpts)}</p>
        </div>
      </header>

      {/* Live non-destructive interactive hero mockup preview */}
      <div className={`champ-banner-mock champ-banner-mock--${slot.tone}`}>
        {effectivePreviewSrc && !previewFailed && (
          <div className="champ-banner-layer" aria-hidden="true">
            <img
              src={effectivePreviewSrc}
              alt=""
              className="champ-banner-layer__img"
              onError={() => setPreviewFailed(true)}
            />
            <span className="champ-banner-layer__scrim" />
          </div>
        )}

        <div className="champ-banner-mock__copy">
          <span className="champ-banner-mock__live">
            <Sparkles size={11} aria-hidden="true" />
            {t('s3.competitions.banners.previewLiveLabel', langOpts)}
          </span>
          <strong>{seriesTitle}</strong>
          <div className="champ-banner-mock__meta">
            <span>{t('s3.competitions.hero.prizesTriggerLabel', langOpts)}</span>
            <span>04d : 12h</span>
          </div>
        </div>

        <div className="champ-banner-mock__emblem" aria-hidden="true">
          {slot.hasDynamicGift ? (
            <div className="champ-banner-mock__gift-halo">
              <Gift size={26} />
              <small>{t('s3.competitions.banners.dynamicGiftTag', langOpts)}</small>
            </div>
          ) : (
            <div className="champ-banner-mock__gift-halo">
              <SlotIcon size={26} />
            </div>
          )}
        </div>
      </div>

      {previewFailed && effectivePreviewSrc && (
        <p className="champ-honor-badge-inline-warn" role="alert">
          <AlertCircle size={14} aria-hidden="true" />
          <span>{t('s3.competitions.banners.previewLoadFallback', langOpts)}</span>
        </p>
      )}

      <div className="champ-honor-badge-controls">
        <label className="champ-honor-badge-url-label">
          <span>{t('s3.competitions.banners.imageUrlLabel', langOpts)}</span>
          <input
            type="url"
            dir="ltr"
            value={urlInput}
            disabled={!editable || saving || Boolean(stagedFile)}
            placeholder={
              stagedFile
                ? stagedFile.file.name
                : 'https://.../competition-banners/...'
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
          accept="image/png,.png,image/webp,.webp,image/jpeg,.jpg,.jpeg"
          className="sr-only"
          aria-label={t('s3.competitions.banners.uploadBtn', langOpts)}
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
            <span>{t('s3.competitions.banners.uploadBtn', langOpts)}</span>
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
                : t('s3.competitions.banners.saveBtn', langOpts)}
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
              <span>{t('s3.competitions.banners.resetBtn', langOpts)}</span>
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

export default function AdminCompetitionBanners() {
  const { search } = useLocation();
  const { adapter, arabic: ar } = useCompetition();
  const access = useCompetitionAdminAccess();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = ar ? 'rtl' : i18n.dir();

  const { map, loaded, refresh } = useCompetitionBannerAssets();
  const isLocalPreview = adapter.kind === 'local-preview';
  const editable = isLocalPreview || access.permissions.can_manage_competitions === true;

  if (!isLocalPreview && !canShowCompetitionAdmin(access)) {
    return (
      <main className="champ-page" dir={dir}>
        <CompetitionAdminAccessStatus />
      </main>
    );
  }

  const linkedCount = Object.values(map || {}).filter(Boolean).length;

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
          <h1>{t('s3.competitions.banners.adminTitle', langOpts)}</h1>
          <p>{t('s3.competitions.banners.adminSubtitle', langOpts)}</p>
        </div>
        <button
          type="button"
          className="champ-button champ-button--quiet"
          onClick={() => void refresh()}
          disabled={!loaded}
        >
          {t('s3.competitions.banners.refreshBtn', langOpts)}
        </button>
      </header>

      <div className="champ-voice-info-box champ-honor-badges-scope-note">
        <Info size={19} aria-hidden="true" />
        <div>
          <strong>{t('s3.competitions.banners.scopeNoticeTitle', langOpts)}</strong>
          <p>{t('s3.competitions.banners.scopeNoticeBody', langOpts)}</p>
          <p className="champ-banner-specs-line">
            <ImageIcon size={14} aria-hidden="true" />
            <span>
              {t('s3.competitions.banners.specsNotice', {
                width: COMPETITION_BANNER_SPECS.width,
                height: COMPETITION_BANNER_SPECS.height,
                ratio: COMPETITION_BANNER_SPECS.ratio,
                maxMb: COMPETITION_BANNER_SPECS.maxMb,
                linkedCount,
                total: BANNER_SERIES_SLOTS.length,
                ...langOpts,
              })}
            </span>
          </p>
        </div>
      </div>

      <section
        className="champ-honor-badges-grid champ-banner-slots-grid"
        aria-label={t('s3.competitions.banners.adminTitle', langOpts)}
      >
        {BANNER_SERIES_SLOTS.map((slot) => (
          <BannerSlotCard
            key={slot.seriesKey}
            slot={slot}
            savedUrl={map?.[slot.seriesKey] || null}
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
