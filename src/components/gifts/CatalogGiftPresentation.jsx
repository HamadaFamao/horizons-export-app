import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import GiftPresentation from './GiftPresentation';

// Confirmed broadcast events omit reviewed media timing. Read only the existing
// public catalog presentation fields; never infer animation from coins spent.
export default function CatalogGiftPresentation({ gift, onComplete, ...props }) {
  const [resolved, setResolved] = useState(null);
  useEffect(() => {
    let stopped = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    (async () => {
      let row;
      try {
        if (gift.gift_id) {
          const result = await supabase
            .from('gift_catalog')
            .select(
              'code,name_en,name_ar,effect_level,animation_type,metadata,icon_url,animation_asset_url,animation_asset_type,animation_duration_ms,sound_key,show_in_room_overlay'
            )
            .eq('id', gift.gift_id)
            .abortSignal(controller.signal)
            .maybeSingle();
          row = result.data;
        }
      } finally {
        clearTimeout(timer);
        if (!stopped) setResolved({ ...gift, ...row });
      }
    })().catch(() => {});
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [gift.gift_id]);

  useEffect(() => {
    if (resolved?.show_in_room_overlay === false) onComplete?.();
  }, [resolved, onComplete]);

  return resolved && resolved.show_in_room_overlay !== false ? (
    <GiftPresentation gift={resolved} onComplete={onComplete} {...props} />
  ) : null;
}
