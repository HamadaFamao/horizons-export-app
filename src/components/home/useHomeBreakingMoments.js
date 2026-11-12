import React, { useEffect, useRef, useState } from "react";
import { eligibleBreakingMoment } from "@/lib/homeExperience";
// Receives only provider-supplied events. Does not poll or mutate a backend.
export default function useHomeBreakingMoments(moments, blocked) {
  const seen = useRef(new Set()),
    last = useRef(null),
    [active, setActive] = useState(null);
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      if (active) {
        if (now >= active.until || Date.parse(active.expiresAt) <= now)
          setActive(null);
        return;
      }
      if (
        blocked ||
        document.hidden ||
        document.querySelector('[role="dialog"]') ||
        document.activeElement?.matches("input,textarea")
      )
        return;
      const next = eligibleBreakingMoment(
        moments,
        seen.current,
        last.current,
        now,
      );
      if (next) {
        seen.current.add(next.id);
        last.current = now;
        setActive({ ...next, until: now + 10000 });
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [moments, blocked, active]);
  return active;
}
