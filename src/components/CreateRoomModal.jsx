import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, X, Image as ImageIcon } from 'lucide-react';
import BusinessIdentitySelector from '@/components/business/BusinessIdentitySelector';

const ROOM_AVATAR_BUCKET = 'room_avatars';

async function sha256Hex(str) {
  try {
    const enc = new TextEncoder();
    const buf = enc.encode(str);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    const arr = Array.from(new Uint8Array(hash));
    return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return btoa(unescape(encodeURIComponent(str)));
  }
}

function getExt(file) {
  const name = file?.name || '';
  const parts = name.split('.');
  return parts.length > 1 ? parts.pop().toLowerCase() : 'jpg';
}

export default function CreateRoomModal({ open, onClose, onCreated }) {
  const { user: authUser } = useAuth();
  const { requireQuality } = useQualityGate();
  const { t, i18n } = useTranslation();

  const [title, setTitle] = useState('');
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
    if (isLocked && pin.trim().length < 3) return false;
    const mm = Number(maxMics);
    if (!Number.isFinite(mm) || mm < 1 || mm > 12) return false;
    return true;
  }, [authUser?.id, title, isLocked, pin, maxMics]);

  const reset = () => {
    creation.current = { id: crypto.randomUUID(), uploaded: null, busy: false };
    setTitle('');
    setAvatarFile(null);
    setAvatarPreview('');
    setIsLocked(false);
    setPin('');
    setMaxMics(6);
    setErrorCode('');
    setLoading(false);
  };

  const close = () => {
    if (loading) return;
    reset();
    onClose?.();
  };

  const uploadRoomAvatar = async (roomId, file) => {
    if (!file) return null;

    const ext = getExt(file);
    const path = `${roomId}/avatar.${ext}`;

    const { error: upErr } = await supabase.storage
      .from(ROOM_AVATAR_BUCKET)
      .upload(path, file, { upsert: true, contentType: file.type });

    if (upErr) throw upErr;

    const { data } = supabase.storage.from(ROOM_AVATAR_BUCKET).getPublicUrl(path);
    return data?.publicUrl || null;
  };

  const createRoom = async () => {
    if (!requireQuality()) return;
    if (creation.current.busy) return;
    creation.current.busy = true;
    try {
      setErrorCode('');
      if (!avatarFile) {
        setErrorCode('room_cover_required');
        return;
      }
      if (!authUser?.id) throw new Error('not_authenticated');

      const trimmedTitle = title.trim();
      if (!trimmedTitle) throw new Error('title_required');

      const mm = Number(maxMics) || 6;
      const pinHash = isLocked ? await sha256Hex(pin.trim()) : null;

      setLoading(true);

      const { data: existingRooms, error: checkErr } = await supabase
        .from('live_rooms')
        .select('id')
        .eq('owner_user_id', authUser.id)
        .eq('is_active', true)
        .limit(1);

      if (checkErr) throw checkErr;
      if (existingRooms && existingRooms.length > 0) {
        if (existingRooms.some((r) => r.id === creation.current.id)) {
          onCreated?.(creation.current.id);
          reset();
          return;
        }
        throw new Error('active_room_exists');
      }

      const roomId = creation.current.id;
      if (creation.current.uploaded?.file !== avatarFile) {
        creation.current.uploaded = {
          file: avatarFile,
          url: await uploadRoomAvatar(roomId, avatarFile),
        };
      }
      const avatarUrl = creation.current.uploaded.url;
      if (!avatarUrl) throw new Error('room_cover_required');

      const { data: room, error: rErr } = await supabase
        .from('live_rooms')
        .insert({
          id: roomId,
          owner_user_id: authUser.id,
          title: trimmedTitle,
          avatar_url: avatarUrl,
          is_locked: !!isLocked,
          pin_hash: isLocked ? pinHash : null,
          max_mics: mm,
          is_active: true,
          ...(businessPageId ? { business_page_id: businessPageId } : {}),
        })
        .select('id, max_mics')
        .single();

      if (rErr) throw rErr;
      if (!room?.id) throw new Error('room_not_created');

      const seats = Array.from({ length: room.max_mics || mm }, (_, i) => ({
        room_id: room.id,
        seat_no: i + 1,
        user_id: null,
        locked: false,
      }));

      const { error: sErr } = await supabase.from('live_room_mic_seats').insert(seats);
      if (sErr && !String(sErr.message || '').toLowerCase().includes('duplicate')) {
        console.warn('[CreateRoomModal] seats insert error:', sErr.message);
      }

      onCreated?.(room.id);
      reset();
    } catch (e) {
      const msg = String(e?.message || '');
      if (msg.includes('profile_quality_required')) {
        setErrorCode('profile_quality_required');
      } else if (msg.includes('room_cover_required')) {
        setErrorCode('room_cover_required');
      } else if (msg === 'not_authenticated') {
        setErrorCode('not_authenticated');
      } else if (msg === 'title_required') {
        setErrorCode('title_required');
      } else if (
        msg === 'active_room_exists' ||
        msg.includes('active room') ||
        msg.includes('live_rooms_one_active_owner')
      ) {
        setErrorCode('active_room_exists');
      } else {
        setErrorCode('save_failed');
      }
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
      : errorCode === 'not_authenticated'
      ? t('s2.roomsLobby.notAuthenticatedMsg')
      : errorCode === 'title_required'
      ? t('s2.roomsLobby.titleRequiredMsg')
      : errorCode === 'active_room_exists'
      ? t('s2.roomsLobby.activeRoomExistsMsg')
      : errorCode
      ? t('s2.roomsLobby.roomSaveFailedMsg')
      : '';

  return (
    <div dir={i18n.dir()} className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={close} aria-hidden="true" />

      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <div>
              <div className="font-semibold text-lg">
                {t('s2.roomsLobby.createRoomModalTitle')}
              </div>
              <div className="text-xs text-gray-500">
                {t('s2.roomsLobby.createRoomModalSubtitle')}
              </div>
            </div>

            <button
              type="button"
              onClick={close}
              className="p-2 rounded-lg hover:bg-gray-100"
              aria-label={t('s2.roomsLobby.closeModalAria')}
              disabled={loading}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-5 space-y-4 max-h-[75dvh] overflow-y-auto">
            {resolvedError ? (
              <div className="text-sm text-red-600 whitespace-pre-line">{resolvedError}</div>
            ) : null}

            <BusinessIdentitySelector
              value={businessPageId}
              onChange={(id) => setBusinessPageId(id)}
              showCommercialNotice={false}
              compact
            />

            <div className="space-y-2">
              <div className="text-sm font-medium">{t('s2.roomsLobby.roomTitleLabel')}</div>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('s2.roomsLobby.roomTitlePlaceholder')}
                disabled={loading}
              />
            </div>

            {/* Upload Avatar */}
            <div className="space-y-2">
              <div className="text-sm font-medium">
                {t('s2.roomsLobby.roomCoverRequiredLabel')}
              </div>
              <p className="text-xs text-gray-500">{t('s2.roomsLobby.roomCoverHelp')}</p>

              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full border bg-slate-50 overflow-hidden flex items-center justify-center">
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

                <div className="flex-1">
                  <input
                    type="file"
                    accept="image/*"
                    disabled={loading}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setAvatarFile(f);
                    }}
                  />
                  <div className="text-xs text-slate-500 mt-1">
                    {t('s2.roomsLobby.coverFormatHint')}
                  </div>
                </div>

                {avatarFile ? (
                  <Button
                    variant="outline"
                    disabled={loading}
                    onClick={() => setAvatarFile(null)}
                  >
                    {t('s2.roomsLobby.removeCoverBtn')}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isLocked}
                  onChange={(e) => setIsLocked(e.target.checked)}
                  disabled={loading}
                />
                {t('s2.roomsLobby.lockedPinLabel')}
              </label>

              <div className="flex items-center gap-2">
                <div className="text-sm text-gray-600">{t('s2.roomsLobby.maxMicsLabel')}</div>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={maxMics}
                  onChange={(e) => setMaxMics(e.target.value)}
                  disabled={loading}
                  className="w-24"
                />
              </div>
            </div>

            {isLocked ? (
              <div className="space-y-2">
                <div className="text-sm font-medium">
                  {t('s2.roomsLobby.pinMinCharsLabel')}
                </div>
                <Input
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder={t('s2.roomsLobby.enterPinPlaceholder')}
                  disabled={loading}
                />
                <div className="text-xs text-gray-500">{t('s2.roomsLobby.pinHashNote')}</div>
              </div>
            ) : null}
          </div>

          <div className="px-5 py-4 border-t flex items-center justify-end gap-2">
            <Button variant="outline" onClick={close} disabled={loading}>
              {t('s2.roomsLobby.cancelBtn')}
            </Button>

            <Button onClick={createRoom} disabled={loading || !canSubmit}>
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
