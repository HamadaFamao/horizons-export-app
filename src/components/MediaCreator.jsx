import React, { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import CountryDisplay from '@/components/CountryDisplay';
import { profileLocations } from '@/lib/profileLocation';
import { Link, useNavigate } from 'react-router-dom';

export default function MediaCreator({ profile, onOpenProfile }) {
  const {user}=useAuth(), navigate=useNavigate();
  const [following,setFollowing]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    if (user?.id && profile.profile_id && user.id!==profile.id)
      supabase.rpc('get_profile_social_stats',{p_profile_id:profile.profile_id}).then(({data,error})=>{
        if(active) { if (!error && data?.success) setFollowing(Boolean(data.is_following)); else setError('Follow status unavailable. Reopen this video to retry.'); }
      }).catch(()=>{if(active)setError('Follow status unavailable. Reopen this video to retry.');});
    return()=>{active=false;};
  },[profile.id,profile.profile_id,user?.id]);
  const follow=async()=>{
    if(!user) { navigate('/auth'); return; }
    setBusy(true); setError('');
    try {
      const {data,error}=await supabase.rpc('toggle_follow',{p_target_id:profile.id});
      if(error || !data?.success) throw new Error('Unable to update follow status. Try again.');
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
