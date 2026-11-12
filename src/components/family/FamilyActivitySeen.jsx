import React, { useEffect, useRef } from 'react';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';

// Read only cards/messages actually visible, and never acknowledge hidden tabs.
export default function FamilyActivitySeen({ activityKey, version, children, ...props }) {
  const activity = useFamilyActivity();
  const ref = useRef(null);
  const item = activity.items?.find(value => value.key === activityKey && value.unread && (!version || value.version === version));
  useEffect(() => {
    if (!item || !ref.current || typeof IntersectionObserver === 'undefined') return;
    let visible = false;
    const read = () => { if (visible && !document.hidden) activity.seen([item]); };
    const observer = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting; read(); }, { threshold: 0.25 });
    observer.observe(ref.current);
    document.addEventListener('visibilitychange', read);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange',read); };
  }, [activityKey, item?.version, !!item]);
  return <div ref={ref} {...props}>{children}</div>;
}
