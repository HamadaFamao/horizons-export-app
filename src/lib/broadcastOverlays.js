import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

export const TEXT_OVERLAY_TEMPLATES = [
  {
    id: 'chat_bubble',
    labelAr: 'فقاعة شات',
    labelEn: 'Chat Bubble',
    sampleAr: 'اسألني في الشات 💬',
    sampleEn: 'Ask me in chat 💬',
  },
  {
    id: 'royal_gold',
    labelAr: 'ذهبي ملكي',
    labelEn: 'Royal Gold',
    sampleAr: 'تحدي الليلة المباشر 👑',
    sampleEn: 'Tonight Live Show 👑',
  },
  {
    id: 'neon_pulse',
    labelAr: 'نيون ساطع',
    labelEn: 'Neon Pulse',
    sampleAr: 'أهلاً بالجميع في البث ⚡',
    sampleEn: 'Welcome to the Live ⚡',
  },
  {
    id: 'breaking_news',
    labelAr: 'شريط عاجل',
    labelEn: 'Live Banner',
    sampleAr: 'عرض حصري الآن 🔥',
    sampleEn: 'Exclusive Live Drop 🔥',
  },
  {
    id: 'glass_minimal',
    labelAr: 'زجاجي أنيق',
    labelEn: 'Glass Minimal',
    sampleAr: 'توقيت النقاش المفتوح',
    sampleEn: 'Open Topic Discussion',
  },
];

export const TEXT_OVERLAY_FONTS = [
  {
    id: 'cairo',
    labelAr: 'كايرو (عصري)',
    labelEn: 'Cairo Modern',
    fontFamily: "'Cairo', system-ui, sans-serif",
  },
  {
    id: 'tajawal',
    labelAr: 'تجوال (ناعم)',
    labelEn: 'Tajawal Clean',
    fontFamily: "'Tajawal', system-ui, sans-serif",
  },
  {
    id: 'changa',
    labelAr: 'تشانجا (عريض)',
    labelEn: 'Changa Bold',
    fontFamily: "'Changa', system-ui, sans-serif",
  },
  {
    id: 'amiri',
    labelAr: 'أميري (كلاسيكي)',
    labelEn: 'Amiri Classic',
    fontFamily: "'Amiri', Georgia, serif",
  },
  {
    id: 'aref',
    labelAr: 'رقعة (فني)',
    labelEn: 'Aref Ruqaa',
    fontFamily: "'Aref Ruqaa', Georgia, serif",
  },
  {
    id: 'mono',
    labelAr: 'رقمي (Mono)',
    labelEn: 'Digital Mono',
    fontFamily: "ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
];

export const TEXT_OVERLAY_COLORS = [
  '#ffffff',
  '#fef08a',
  '#38bdf8',
  '#f472b6',
  '#4ade80',
  '#fb923c',
  '#c084fc',
  '#0f172a',
];

export function getTextOverlayFontFamily(fontId) {
  return TEXT_OVERLAY_FONTS.find((f) => f.id === fontId)?.fontFamily || TEXT_OVERLAY_FONTS[0].fontFamily;
}

const EMPTY_OVERLAYS = {
  media_layer: null,
  text_layer: null,
  poll_pos: null,
  updated_at: null,
};

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export async function uploadBroadcastOverlayMedia(userId, file) {
  if (!userId || !file) throw new Error('Missing upload file');
  const mime = String(file.type || '').toLowerCase();
  const isVideo = mime.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name || '');
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name || '');
  if (!isVideo && !isImage) {
    throw new Error('يرجى اختيار صورة أو فيديو مدعوم (PNG, JPG, WebP, MP4, WebM)');
  }
  if (isImage && file.size > MAX_IMAGE_BYTES) {
    throw new Error('الحد الأقصى لحجم الصورة 15 ميجابايت');
  }
  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    throw new Error('الحد الأقصى لحجم الفيديو 100 ميجابايت');
  }
  const rawExt = (file.name || '').split('.').pop()?.toLowerCase() || (isVideo ? 'mp4' : 'png');
  const safeExt = rawExt.replace(/[^a-z0-9]/g, '') || (isVideo ? 'mp4' : 'png');
  const path = `${userId}/broadcast-overlays/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

  const { error: uploadError } = await supabase.storage
    .from('business-assets')
    .upload(path, file, {
      contentType: file.type || (isVideo ? 'video/mp4' : 'image/png'),
      upsert: false,
      cacheControl: '3600',
    });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('business-assets').getPublicUrl(path);
  return {
    url: data?.publicUrl || '',
    kind: isVideo ? 'video' : 'image',
    name: (file.name || '').slice(0, 120),
  };
}

export function useBroadcastStudioOverlays(broadcastId, enabled = true) {
  const [overlays, setOverlays] = useState(EMPTY_OVERLAYS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!broadcastId || !enabled) return;
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_broadcast_studio_overlays', {
        p_broadcast_id: broadcastId,
      });
      if (rpcErr) throw rpcErr;
      if (data && typeof data === 'object') {
        setOverlays({
          media_layer: data.media_layer || null,
          text_layer: data.text_layer || null,
          poll_pos: data.poll_pos || null,
          updated_at: data.updated_at || null,
        });
      }
    } catch {
      // Keep current state silently during transient network drops
    }
  }, [broadcastId, enabled]);

  useEffect(() => {
    if (!broadcastId || !enabled) {
      setOverlays(EMPTY_OVERLAYS);
      return undefined;
    }
    let active = true;
    void refresh();

    const channel = supabase
      .channel(`broadcast_studio_overlays_${broadcastId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'broadcast_studio_overlays',
          filter: `broadcast_id=eq.${broadcastId}`,
        },
        (payload) => {
          if (!active) return;
          const row = payload?.new;
          if (row && typeof row === 'object') {
            setOverlays({
              media_layer: row.media_layer || null,
              text_layer: row.text_layer || null,
              poll_pos: row.poll_pos || null,
              updated_at: row.updated_at || null,
            });
          } else if (payload?.eventType === 'DELETE') {
            setOverlays(EMPTY_OVERLAYS);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [broadcastId, enabled, refresh]);

  const saveOverlays = useCallback(
    async (patch) => {
      if (!broadcastId || !patch || typeof patch !== 'object') return null;
      setSaving(true);
      setError('');
      const prev = overlays;
      setOverlays((cur) => ({
        ...cur,
        ...(Object.prototype.hasOwnProperty.call(patch, 'media_layer')
          ? { media_layer: patch.media_layer }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(patch, 'text_layer')
          ? { text_layer: patch.text_layer }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(patch, 'poll_pos')
          ? { poll_pos: patch.poll_pos }
          : {}),
      }));
      try {
        const { data, error: rpcErr } = await supabase.rpc('save_broadcast_studio_overlays', {
          p_broadcast_id: broadcastId,
          p_patch: patch,
        });
        if (rpcErr) throw rpcErr;
        if (data && typeof data === 'object') {
          setOverlays({
            media_layer: data.media_layer || null,
            text_layer: data.text_layer || null,
            poll_pos: data.poll_pos || null,
            updated_at: data.updated_at || null,
          });
        }
        return data;
      } catch (e) {
        setOverlays(prev);
        setError(String(e?.message || 'تعذر حفظ الطبقة'));
        return null;
      } finally {
        setSaving(false);
      }
    },
    [broadcastId, overlays]
  );

  return { overlays, saving, error, saveOverlays, refresh };
}
