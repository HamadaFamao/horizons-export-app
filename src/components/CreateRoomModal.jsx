import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, X, Image as ImageIcon, Lock } from 'lucide-react';
import BusinessIdentitySelector from '@/components/business/BusinessIdentitySelector';
import { FREE_MIC_COUNT_OPTIONS } from '@/lib/roomMicPlans';

const ROOM_AVATAR_BUCKET = 'room_avatars';
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const ALLOWED_COVER_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const PIN_REGEX = /^\d{4}$/;
const ROOM_CATEGORIES = [
  'general',
  'conversation',
  'music',
  'games',
  'entertainment',
  'education',
  'social',
];
const MIC_COUNT_OPTIONS = FREE_MIC_COUNT_OPTIONS;

function validateCoverFile(file) {
  if (!file) return 'room_cover_required';
  const mime = String(file.type || '').toLowerCase();
  if (!ALLOWED_COVER_MIMES.has(mime)) return 'invalid_cover_file';
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_COVER_BYTES) {
    return 'invalid_cover_file';
  }
  return null;
}

function getExt(file) {
  const mimeExt = MIME_TO_EXT[String(file?.type || '').toLowerCase()];
  if (mimeExt) return mimeExt;
  const parts = String(file?.name || '').split('.');
  const raw = parts.length > 1 ? parts.pop().toLowerCase() : 'jpg';
  return ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(raw) ? raw : 'jpg';
}

export default function CreateRoomModal({ open, onClose, onCreated }) {
  const { user: authUser } = useAuth();
  const { requireQuality } = useQualityGate();
  const { t, i18n } = useTranslation();

  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const [visibility, setVisibility] = useState('public');
  const [micMode, setMicMode] = useState('requests');
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [isLocked, setIsLocked] = useState(false);
  const [pin, setPin] = useState('');
  const [maxMics, setMaxMics] = useState(6);
  const [businessPageId, setBusinessPageId] = useState(null);

  const [loading, setLoading] = useState(false);
  const [errorCode, setErrorCode] = useState('');
  const creation = useRef({ id: crypto.randomUUID(), uploaded: null, busy: false });

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview('');
      return;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  const canSubmit = useMemo(() => {
    if (!authUser?.id) return false;
    if (!title.trim()) return false;
    if (validateCoverFile(avatarFile) !== null) return false;
    if (isLocked && !PIN_REGEX.test(pin)) return false;
    const mm = Number(maxMics);
    if (!FREE_MIC_COUNT_OPTIONS.includes(mm)) return false;
    if (!['open', 'requests'].includes(micMode)) return false;
    if (!['public', 'hidden'].includes(visibility)) return false;
    return true;
  }, [authUser?.id, title, avatarFile, isLocked, pin, maxMics, micMode, visibility]);

  const reset = () => {
    creation.current = { id: crypto.randomUUID(), uploaded: null, busy: false };
    setTitle('');
    setTopic('');
    setDescription('');
    setCategory('general');
    setVisibility('public');
    setMicMode('requests');
    setAvatarFile(null);
    setAvatarPreview('');
    setIsLocked(false);
    setPin('');
    setMaxMics(6);
    setBusinessPageId(null);
    setErrorCode('');
    setLoading(false);
  };

  const close = () => {
    if (loading) return;
    reset();
    onClose?.();
  };

  const uploadRoomAvatar = async (folderId, file) => {
    if (!file) return null;
    const ext = getExt(file);
    const path = `${folderId}/${crypto.randomUUID()}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from(ROOM_AVATAR_BUCKET)
      .upload(path, file, { upsert: false, contentType: file.type, cacheControl: '31536000' });

    if (upErr) throw upErr;

    const { data } = supabase.storage.from(ROOM_AVATAR_BUCKET).getPublicUrl(path);
    return {
      path,
      url: data?.publicUrl || null,
    };
  };

  const cleanupUploadedCover = async () => {
    const uploadedPath = creation.current.uploaded?.path;
    creation.current.uploaded = null;
    if (!uploadedPath) return;
    try {
      await supabase.storage.from(ROOM_AVATAR_BUCKET).remove([uploadedPath]);
    } catch {
      // Non-fatal storage cleanup
    }
  };

  const handleCoverChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setAvatarFile(null);
      return;
    }
    const validationErr = validateCoverFile(file);
    if (validationErr) {
      e.target.value = '';
      setAvatarFile(null);
      setErrorCode(validationErr);
      return;
    }
    if (errorCode === 'invalid_cover_file' || errorCode === 'room_cover_required') {
      setErrorCode('');
    }
    setAvatarFile(file);
  };

  const mapErrorToCode = (rawMsg) => {
    const msg = String(rawMsg || '').toLowerCase();
    if (msg.includes('profile_quality_required')) return 'profile_quality_required';
    if (msg.includes('room_cover_required')) return 'room_cover_required';
    if (msg.includes('invalid_cover_file')) return 'invalid_cover_file';
    if (msg.includes('not_authenticated')) return 'not_authenticated';
    if (msg.includes('title_required') || msg.includes('invalid_title')) return 'title_required';
    if (
      msg === 'active_room_exists' ||
      msg.includes('active_room_exists') ||
      msg.includes('active room') ||
      msg.includes('live_rooms_one_active_owner')
    ) {
      return 'active_room_exists';
    }
    if (msg.includes('invalid_pin') || msg.includes('invalid_lock_pin')) return 'invalid_pin';
    if (msg.includes('invalid_business_page')) return 'invalid_business_page';
    return 'save_failed';
  };

  const createRoom = async () => {
    if (!requireQuality()) return;
    if (creation.current.busy) return;
    creation.current.busy = true;

    let uploadedInThisRun = false;
    try {
      setErrorCode('');
      if (!authUser?.id) throw new Error('not_authenticated');

      const trimmedTitle = title.trim();
      if (!trimmedTitle) throw new Error('title_required');

      const coverValidation = validateCoverFile(avatarFile);
      if (coverValidation) throw new Error(coverValidation);

      const mm = Number(maxMics);
      if (!FREE_MIC_COUNT_OPTIONS.includes(mm)) {
        throw new Error('save_failed');
      }

      if (isLocked && !PIN_REGEX.test(pin)) {
        throw new Error('invalid_pin');
      }

      setLoading(true);

      const { data: existingRooms, error: checkErr } = await supabase
        .from('live_rooms')
        .select('id')
        .eq('owner_user_id', authUser.id)
        .eq('is_active', true)
        .limit(1);

      if (checkErr) throw checkErr;
      if (existingRooms && existingRooms.length > 0) {
        throw new Error('active_room_exists');
      }

      if (creation.current.uploaded?.file !== avatarFile) {
        const uploadRes = await uploadRoomAvatar(creation.current.id, avatarFile);
        if (!uploadRes?.url) throw new Error('room_cover_required');
        creation.current.uploaded = {
          file: avatarFile,
          path: uploadRes.path,
          url: uploadRes.url,
        };
        uploadedInThisRun = true;
      }

      const avatarUrl = creation.current.uploaded?.url;
      if (!avatarUrl) throw new Error('room_cover_required');

      const normalizedCategory = ROOM_CATEGORIES.includes(category) ? category : 'general';
      const normalizedVisibility = visibility === 'hidden' ? 'hidden' : 'public';
      const normalizedMicMode = micMode === 'open' ? 'open' : 'requests';

      const { data, error: rpcErr } = await supabase.rpc('create_live_room_secure', {
        p_title: trimmedTitle,
        p_topic: topic.trim() || null,
        p_description: description.trim() || null,
        p_category: normalizedCategory,
        p_visibility: normalizedVisibility,
        p_max_mics: mm,
        p_mic_mode: normalizedMicMode,
        p_avatar_url: avatarUrl,
        p_is_locked: Boolean(isLocked),
        p_pin: isLocked ? pin : null,
        p_business_page_id: businessPageId || null,
      });

      if (rpcErr) {
        if (uploadedInThisRun) await cleanupUploadedCover();
        throw rpcErr;
      }
      if (data?.success === false) {
        if (uploadedInThisRun) await cleanupUploadedCover();
        throw new Error(data?.error || 'save_failed');
      }

      const createdRoom = data?.room || null;
      const createdRoomId = data?.room_id || createdRoom?.id || null;
      if (!createdRoomId) {
        if (uploadedInThisRun) await cleanupUploadedCover();
        throw new Error('save_failed');
      }

      onCreated?.(createdRoom || createdRoomId);
      reset();
    } catch (e) {
      if (uploadedInThisRun) {
        await cleanupUploadedCover();
      }
      setErrorCode(mapErrorToCode(e?.message || e?.code));
    } finally {
      creation.current.busy = false;
      setLoading(false);
    }
  };

  if (!open) return null;

  const resolvedError =
    errorCode === 'profile_quality_required'
      ? t('s2.roomsLobby.profileQualityRequiredMsg')
      : errorCode === 'room_cover_required'
      ? t('s2.roomsLobby.roomCoverRequiredMsg')
      : errorCode === 'invalid_cover_file'
      ? t('s2.roomsLobby.invalidCoverFileMsg')
      : errorCode === 'not_authenticated'
      ? t('s2.roomsLobby.notAuthenticatedMsg')
      : errorCode === 'title_required'
      ? t('s2.roomsLobby.titleRequiredMsg')
      : errorCode === 'active_room_exists'
      ? t('s2.roomsLobby.activeRoomExistsMsg')
      : errorCode === 'invalid_pin'
      ? t('s2.roomsLobby.pin4DigitsInvalidMsg')
      : errorCode === 'invalid_business_page'
      ? t('s2.roomsLobby.invalidBusinessPageMsg')
      : errorCode
      ? t('s2.roomsLobby.roomSaveFailedMsg')
      : '';

  return (
    <div dir={i18n.dir()} className="fixed inset-0 z-[90]">
      <div className="absolute inset-0 bg-black/40" onClick={close} aria-hidden="true" />

      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <div>
              <div className="font-semibold text-lg text-slate-900">
                {t('s2.roomsLobby.createRoomModalTitle')}
              </div>
              <div className="text-xs text-gray-500">
                {t('s2.roomsLobby.createRoomModalSubtitle')}
              </div>
            </div>

            <button
              type="button"
              onClick={close}
              className="p-2 rounded-lg hover:bg-gray-100 text-slate-600"
              aria-label={t('s2.roomsLobby.closeModalAria')}
              disabled={loading}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-5 space-y-4 max-h-[75dvh] overflow-y-auto">
            {resolvedError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 whitespace-pre-line"
              >
                {resolvedError}
              </div>
            ) : null}

            <BusinessIdentitySelector
              light
              value={businessPageId}
              onChange={(id) => setBusinessPageId(id)}
              showCommercialNotice={false}
              compact
            />

            <div className="space-y-1.5">
              <div className="text-sm font-medium text-slate-800">
                {t('s2.roomsLobby.roomTitleLabel')}
              </div>
              <Input
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('s2.roomsLobby.roomTitlePlaceholder')}
                disabled={loading}
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-sm font-medium text-slate-800">
                {t('s2.roomsLobby.roomTopicLabel')}
              </div>
              <Input
                value={topic}
                maxLength={120}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={t('s2.roomsLobby.roomTopicPlaceholder')}
                disabled={loading}
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-sm font-medium text-slate-800">
                {t('s2.roomsLobby.roomDescriptionLabel')}
              </div>
              <textarea
                rows={2}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('s2.roomsLobby.roomDescriptionPlaceholder')}
                disabled={loading}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:opacity-50"
              />
            </div>

            {/* Cover Upload */}
            <div className="space-y-2">
              <div className="text-sm font-medium text-slate-800">
                {t('s2.roomsLobby.roomCoverRequiredLabel')}
              </div>
              <p className="text-xs text-gray-500">{t('s2.roomsLobby.roomCoverHelp')}</p>

              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full border bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                  {avatarPreview ? (
                    <img
                      src={avatarPreview}
                      alt={t('s2.roomsLobby.coverPreviewAlt')}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-500" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    disabled={loading}
                    onChange={handleCoverChange}
                    className="block w-full text-xs text-slate-600 file:me-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
                  />
                  <div className="text-xs text-slate-500 mt-1">
                    {t('s2.roomsLobby.coverFormatHint')}
                  </div>
                </div>

                {avatarFile ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loading}
                    onClick={() => setAvatarFile(null)}
                  >
                    {t('s2.roomsLobby.removeCoverBtn')}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Category, Visibility, Mic Mode, Max Mics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-800 block">
                  {t('s2.roomsLobby.roomCategoryLabel')}
                </span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={loading}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
                >
                  {ROOM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`s2.roomsLobby.category_${cat}`)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-800 block">
                  {t('s2.roomsLobby.roomVisibilityLabel')}
                </span>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  disabled={loading}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
                >
                  <option value="public">{t('s2.roomsLobby.visibilityPublic')}</option>
                  <option value="hidden">{t('s2.roomsLobby.visibilityHidden')}</option>
                </select>
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-800 block">
                  {t('s2.roomsLobby.micModeLabel')}
                </span>
                <select
                  value={micMode}
                  onChange={(e) => setMicMode(e.target.value)}
                  disabled={loading}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
                >
                  <option value="requests">{t('s2.roomsLobby.micModeRequests')}</option>
                  <option value="open">{t('s2.roomsLobby.micModeOpen')}</option>
                </select>
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-800 block">
                  {t('s2.roomsLobby.maxMicsLabel')}
                </span>
                <select
                  value={Number(maxMics)}
                  onChange={(e) => setMaxMics(Number(e.target.value))}
                  disabled={loading}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
                >
                  {MIC_COUNT_OPTIONS.map((count) => (
                    <option key={count} value={count}>
                      {t('s2.roomsLobby.micsCountOption', { count })}
                    </option>
                  ))}
                </select>
                <span className="block text-[11px] leading-snug text-slate-500">
                  {t('s2.roomsLobby.micPlansHint')}
                </span>
              </label>
            </div>

            {/* Lock & Strict 4-Digit PIN */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isLocked}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setIsLocked(next);
                    if (!next) {
                      setPin('');
                      if (errorCode === 'invalid_pin') setErrorCode('');
                    }
                  }}
                  disabled={loading}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <Lock className="w-4 h-4 text-amber-600" />
                <span>{t('s2.roomsLobby.lockedPinLabel')}</span>
              </label>

              {isLocked ? (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700">
                    {t('s2.roomsLobby.pin4DigitsLabel')}
                  </div>
                  <Input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{4}"
                    maxLength={4}
                    autoComplete="off"
                    value={pin}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setPin(digits);
                      if (errorCode === 'invalid_pin' && PIN_REGEX.test(digits)) {
                        setErrorCode('');
                      }
                    }}
                    placeholder={t('s2.roomsLobby.enter4DigitPinPlaceholder')}
                    disabled={loading}
                    dir="ltr"
                    className="font-mono tracking-[0.35em] text-center"
                  />
                  <div className="text-xs text-gray-500">{t('s2.roomsLobby.pinHashNote')}</div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="px-5 py-4 border-t flex items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={close} disabled={loading}>
              {t('s2.roomsLobby.cancelBtn')}
            </Button>

            <Button type="button" onClick={createRoom} disabled={loading || !canSubmit}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                t('s2.roomsLobby.createBtn')
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
