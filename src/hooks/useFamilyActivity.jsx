import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { FamilyActivityContext as ActivityContext } from '@/context/FamilyActivityContext.js';
import { emptyActivity, watchFamilyActivity } from '@/lib/familyActivity';

export { useFamilyActivity } from '@/context/FamilyActivityContext.js';
export function FamilyActivityProvider({ children }) {
  const { user, family, familyLoading } = useAuth();
  const scope = `${user?.id || ''}:${family?.id || ''}`;
  const [state, setState] = useState(emptyActivity);
  const watcher = useRef(null);
  useEffect(() => {
    setState({ ...emptyActivity, loading: !!user?.id });
    if (!user?.id || familyLoading) return;
    const current = watchFamilyActivity({ client: supabase, familyId: family?.id, onState: value => setState({ ...value, scope }) });
    watcher.current = current;
    return () => { current.stop(); watcher.current = null; };
  }, [scope, user?.id, family?.id, familyLoading]);
  const value = { ...(state.scope === scope ? state : { ...emptyActivity, loading: !!user?.id }),
    seen: items => watcher.current?.seen(items), refresh: () => watcher.current?.refresh() };
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}
