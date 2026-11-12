import useConnectionStats from '@/hooks/useConnectionStats';
import {setConnectionFollow} from '@/lib/connections';
import React, { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import CountryDisplay from '@/components/CountryDisplay';
import { profileLocations } from '@/lib/profileLocation';
import { Link, useNavigate } from 'react-router-dom';

export default function MediaCreator({ profile, onOpenProfile }) {
  const {user}=useAuth(), navigate=useNavigate();
  const [following,setFollowing]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const connection=useConnectionStats(profile.profile_id);
  useEffect(()=>{setFollowing(connection.stats?Boolean(connection.stats.is_following):null);setError(connection.error);},[connection.stats,connection.error]);
  const follow=async()=>{
    if(!user) { navigate('/auth'); return; }
    setBusy(true); setError('');
    try {
      const data=await setConnectionFollow(profile.id,!following);
      if(!data?.success) throw new Error('Unable to update follow status. Try again.');
      setFollowing(Boolean(data.following));
    } catch(e){setError(e.message);} finally {setBusy(false);}
  };
  return <div className="famo-media-creator">
    <Link className="famo-media-creator-link" to={`/user/${profile.profile_id || profile.id}`} replace onClick={onOpenProfile} aria-label={`Open ${profile.name || 'creator'} profile`}>
      <img src={profile.avatar_url || '/default-avatar.svg'} alt="" />
      <div><strong>{profile.name || 'Famo member'}</strong><CountryDisplay code={profileLocations(profile).living}/></div>
    </Link>
    {profile.id && profile.id!==user?.id && <button disabled={busy || (Boolean(user) && following===null)} onClick={follow}>{busy?'…':following?'Following':user && following===null?(error?'Unavailable':'Checking…'):'Follow'}</button>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
