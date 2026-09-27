import React from 'react';
import {Link} from 'react-router-dom';
import useConnectionStats from '@/hooks/useConnectionStats';
export default function ProfileSocialSummary({profileId}){
 const {stats,error,refresh}=useConnectionStats(profileId);
 return <section aria-label="Social connections" className="rounded-2xl border border-slate-100 bg-white p-4"><div className="grid grid-cols-3 gap-2 text-center">{['friends','followers','following'].map(kind=><Link className="min-h-[44px] rounded-xl focus-visible:ring-2 focus-visible:ring-violet-500" key={kind} to={`/user/${profileId}/connections/${kind}`}><strong className="block text-xl text-slate-800">{stats?Number(stats[kind]||0).toLocaleString():'—'}</strong><span className="text-[11px] capitalize text-slate-500">{kind}</span></Link>)}</div>{error&&<p role="alert" className="text-xs mt-3">{error} <button onClick={refresh}>Retry</button></p>}</section>;
}
