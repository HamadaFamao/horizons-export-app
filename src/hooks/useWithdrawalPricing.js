import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { createPricingReader } from '@/lib/withdrawalPricing';

export default function useWithdrawalPricing(enabled = true) {
  const { user, session } = useAuth();
  const [state, setState] = useState({ status: 'idle', quote: null });
  const actor = user?.id, token = session?.access_token;
  const reader = useMemo(() => createPricingReader(supabase, value => setState({ ...value, actor, token })), [actor, token]);
  useEffect(() => {
    if (enabled) void reader.read(actor);
    else reader.clear();
    return () => reader.clear();
  }, [reader, enabled, actor]);
  // Clear synchronously at render when the session changes, before effects run.
  const current = enabled && state.actor === actor && state.token === token ? state : { status: 'idle', quote: null };
  return { ...current, refresh: () => reader.read(actor) };
}
