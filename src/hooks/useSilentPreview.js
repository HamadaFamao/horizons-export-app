import {videoMutedPreference} from '@/lib/videoSoundPreference';
import { useEffect } from 'react';
import { manualMediaPause } from '@/lib/mediaIntent';

export default function useSilentPreview(ref, enabled, blocked, mutedPreference) {
  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node) return;
    let visible = false;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      node.muted = videoMutedPreference(mutedPreference?.current ?? true);
      if (visible && !blocked && !document.hidden && !reduced.matches && !navigator.connection?.saveData && !manualMediaPause() && !document.querySelector('[role="dialog"]')) node.play().catch(() => {});
      else node.pause();
    };
    const observer = new IntersectionObserver(entries => { visible = entries[0].intersectionRatio >= .65; sync(); }, {threshold:[0,.65]});
    observer.observe(node);
    const dialogs = new MutationObserver(sync);
    dialogs.observe(document.body,{childList:true,subtree:true});
    document.addEventListener('visibilitychange',sync);
    reduced.addEventListener('change',sync);
    return () => { observer.disconnect(); dialogs.disconnect(); document.removeEventListener('visibilitychange',sync); reduced.removeEventListener('change',sync); node.pause(); };
  }, [ref,enabled,blocked,mutedPreference]);
}
