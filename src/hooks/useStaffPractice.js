import {useEffect, useState} from 'react';
import {supabase} from '@/lib/supabaseClient';

// UI routing only. Session/entry triggers independently enforce the mode.
export default function useStaffPractice(userId) {
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    let active = true;
    async function refresh() {
      if (!userId) return;
      const {data, error} = await supabase.rpc('staff_game_practice_mode');
      if (active && !error) setSnapshot({userId, practice: data === true});
    }
    void refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [userId]);
  return Boolean(userId) && snapshot?.userId === userId && snapshot.practice === true;
}
