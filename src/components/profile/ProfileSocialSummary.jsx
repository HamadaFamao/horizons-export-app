import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { getSocialProfile, socialApiEnabled } from '@/lib/socialIdentity';

export default function ProfileSocialSummary({ profileId }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setStats(null); setError(false);
    if (!profileId) return;
    (async () => {
      try {
        let data;
        if (socialApiEnabled) data = (await getSocialProfile(profileId)).social;
        else { const result = await supabase.rpc('get_profile_social_stats', {p_profile_id:profileId}); if (result.error) throw result.error; data = result.data; }
        if (!data?.success) throw new Error('Unable to load social totals');
        if (!cancelled) setStats(data);
      } catch { if (!cancelled) setError(true); }
    })();
    return () => { cancelled = true; };
  }, [profileId, retry]);
  return <section aria-label="Social connections" className="rounded-2xl border border-slate-100 bg-white p-4">
    <div className="grid grid-cols-3 gap-2 text-center">{['friends','followers','following'].map(kind => <Link className="min-h-[44px] rounded-xl focus-visible:ring-2 focus-visible:ring-violet-500" key={kind} to={`/user/${profileId}/connections/${kind}`}><strong className="block text-xl text-slate-800">{stats ? Number(stats[kind] || 0).toLocaleString() : '—'}</strong><span className="text-[11px] capitalize text-slate-500">{kind}</span></Link>)}</div>
    {error && <button className="text-xs text-indigo-600 mt-3" onClick={() => setRetry(value => value + 1)}>Retry social totals</button>}
  </section>;
}
