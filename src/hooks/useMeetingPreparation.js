import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { watchMeetingPreparation } from '@/lib/familyMeetingPreparation';

const empty = { data:null, loading:true, pending:'', error:null, now:Date.now() };
export default function useMeetingPreparation(familyId) {
  const { user } = useAuth();
  const [state,setState] = useState(empty);
  const watcher = useRef(null);
  useEffect(() => {
    setState(empty);
    if (!familyId || !user?.id) return;
    const current = watchMeetingPreparation({client:supabase,familyId,onState:value=>setState({...value,familyId,userId:user.id})});
    watcher.current = current;
    return () => { current.stop(); watcher.current = null; };
  }, [familyId,user?.id]);
  return { ...(state.familyId===familyId && state.userId===user?.id ? state : empty),
    save:fields=>watcher.current?.run(fields.p_action || 'create',fields),
    refresh:()=>watcher.current?.refresh() };
}
