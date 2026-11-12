import { useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { submitWithdrawal } from '@/lib/withdrawalSubmission';

export default function useWithdrawalSubmission() {
  const { user, session } = useAuth();
  const actor = user?.id, token = session?.access_token;
  const current = useRef(null);
  if (current.current?.actor !== actor || current.current?.token !== token) current.current = { actor, token };
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const identity = current.current;
  return payload => {
    return submitWithdrawal(supabase, {
      actor, token, payload,
      isCurrent: () => mounted.current && current.current === identity,
    });
  };
}
