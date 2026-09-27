import React,{useEffect,useRef,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import ProfileIdentity from '@/components/ProfileIdentity';
import CountryDisplay from '@/components/CountryDisplay';
import {profileLocations} from '@/lib/profileLocation';
import {connectionError,setConnectionFollow} from '@/lib/connections';
export default function ConnectionUserCard({profile,children,showFollow=true,identity}){
 const {user}=useAuth(),[following,setFollowing]=useState(!!profile.is_following),[pending,setPending]=useState(false),[error,setError]=useState(''),lock=useRef(false);
 useEffect(()=>{setFollowing(!!profile.is_following);setError('');},[profile.id,profile.is_following]);
 const follow=async()=>{if(lock.current)return;lock.current=true;setPending(true);setError('');try{const data=await setConnectionFollow(profile.id,!following);setFollowing(data.following);}catch(e){setError(connectionError(e));}finally{lock.current=false;setPending(false);}};
 const actions=<div className="flex flex-wrap gap-2">{showFollow&&user?.id!==profile.id&&<button className="social-action" disabled={pending} aria-pressed={following} onClick={follow}>{pending?'Updating…':following?'Following':'Follow'}</button>}{children}</div>;
 return <article className="rounded-2xl border border-slate-100 bg-white p-4 min-w-0">{identity?<>{identity}{actions}</>:<ProfileIdentity profile={profile} compact>{actions}</ProfileIdentity>}<div className="mt-2 flex flex-wrap gap-3 items-center"><CountryDisplay code={profileLocations(profile).living}/>{profile.creator&&<span className="text-xs rounded-full bg-violet-50 text-violet-700 px-2 py-1">Creator</span>}{profile.is_friend&&<span className="text-xs text-emerald-700">Friends</span>}</div>{error&&<p role="alert" className="text-sm text-rose-600 mt-2">{error}</p>}</article>;
}
