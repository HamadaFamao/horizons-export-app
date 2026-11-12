import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { loadCurrentFamily, watchCurrentFamily } from '@/lib/currentFamily';

export default function useCurrentFamily(userId) {
  const [state, setState] = useState({ userId: null, family: null, error: null });
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++request.current;
    try {
      const family = await loadCurrentFamily(supabase, userId);
      if (version === request.current) {
        setState(previous => {
          const next = { userId, family, error: null };
          return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
        });
      }
    } catch {
      if (version === request.current) setState({ userId, family: null, error: 'Could not refresh your Family. Please try again.' });
    }
  }, [userId]);
  useEffect(() => {
    refresh();
    return () => { request.current += 1; };
  }, [refresh]);
  const family = state.userId === userId ? state.family : null;
  useEffect(() => {
    if (!userId) return;
    return watchCurrentFamily({ client: supabase, userId, familyId: family?.id, refresh });
  }, [userId, family?.id, refresh]);
  return { family, familyLoading: !!userId && state.userId !== userId,
    familyError: state.userId === userId ? state.error : null, refreshFamily: refresh };
}
