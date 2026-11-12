import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getSharedIdentities, socialApiEnabled } from '@/lib/socialIdentity';

export default function useSharedIdentities(profiles) {
  const { user } = useAuth();
  const key = JSON.stringify([...new Set(profiles.map(profile => profile?.id || profile?.profile_id).filter(Boolean).map(String))].sort());
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (!socialApiEnabled || !user?.id) return;
    const ids = JSON.parse(key);
    if (!ids.length) return;
    getSharedIdentities(ids).then(rows => {
      if (!cancelled) setSnapshot({key,viewer:user.id,rows:new Map(rows.filter(Boolean).flatMap(profile => [[String(profile.id),profile],[String(profile.profile_id),profile]]))});
    }).catch(error => { if (!cancelled) console.error('[Social identity] Unable to load identity badges:',error); });
    return () => { cancelled = true; };
  }, [key, user?.id]);
  return profile => {
    if (!socialApiEnabled || !profile) return profile;
    const loaded = snapshot?.key === key && snapshot.viewer === user?.id ? snapshot.rows.get(String(profile.id || profile.profile_id)) : null;
    if (loaded) return loaded;
    // Do not reuse raw VIP/presence/XP fields while a protected read is pending.
    return {id:profile.id,profile_id:profile.profile_id,name:profile.name,avatar_url:profile.avatar_url,age:profile.age,verified:profile.verified,presence:{online:null}};
  };
}
