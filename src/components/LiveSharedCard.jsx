import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {broadcast} from '@/lib/broadcast';
export default function LiveSharedCard({id,senderId,senderName}){
 const [item,setItem]=useState(null),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true;setItem(null);setFailed(false);broadcast('live_summary',{broadcastId:id}).then(r=>{if(active)setItem(r);}).catch(()=>{if(active)setFailed(true);});return()=>{active=false;};},[id]);
 if(!item)return <div className="rounded-xl border p-3" role="status">{failed?'Live unavailable or access is restricted.':'Loading Live…'}</div>;
 const c=item.channel,host=c?.host||item.host,live=c?['live','reconnecting'].includes(c.session?.state):['live','reconnecting'].includes(item.state);
 return <Link className="block max-w-[280px] rounded-xl border bg-white p-3 text-slate-800" to={c?'/live/channel/'+c.id:'/live/'+id}>
 {(c?.session?.cover_url||c?.cover_url||item.cover_url)&&<img className="w-full rounded-lg object-cover aspect-video" src={c?.session?.cover_url||c?.cover_url||item.cover_url} alt="Live cover"/>}<strong>{live?'LIVE':'OFFLINE'}</strong><h3>{c?.title||item.title}</h3><div className="flex items-center gap-2"><img className="h-9 w-9 rounded-full object-cover" src={host.avatar_url||'/default-avatar.svg'} alt=""/><span>Host · {host.name}</span></div>
 <p className="text-sm">{senderId===host.id?(senderName||host.name)+' invited you to their Live':(senderName||'Someone')+' invited you to watch '+host.name+"’s Live"}</p><span>{live?'Watch Live':'Open Channel'}</span></Link>;
}
