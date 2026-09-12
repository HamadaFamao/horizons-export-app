import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { watchFamilyMeeting } from '@/lib/familyMeeting';

const empty = { data: null, loading: true, pending: '', error: null };
export default function useFamilyMeeting(familyId, userId) {
  const [state, setState] = useState(empty);
  const controller = useRef(null);
  useEffect(() => {
    setState(empty);
    if (!familyId || !userId) return;
    const current = watchFamilyMeeting({ client: supabase, familyId, onState: value => setState({ ...value, familyId, userId }) });
    controller.current = current;
    return () => { current.stop(); controller.current = null; };
  }, [familyId, userId]);
  const current = state.familyId === familyId && state.userId === userId ? state : empty;
  return { ...current, run: (action, target) => controller.current?.run(action, target), refresh: () => controller.current?.refresh() };
}
