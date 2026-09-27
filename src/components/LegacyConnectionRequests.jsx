import React,{useEffect,useState} from 'react';
import {connectionCommand,connectionError} from '@/lib/connections';
import ConnectionUserCard from './ConnectionUserCard';
export default function LegacyConnectionRequests(){
 const [items,setItems]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;connectionCommand('requests').then(data=>{if(active){setItems(data.items);setError('');}}).catch(e=>{if(active)setError(connectionError(e));});return()=>{active=false;};},[revision]);
 async function respond(target,action){if(busy)return;setBusy(true);try{await connectionCommand('legacy',{target,action});setRevision(x=>x+1);}catch(e){setError(connectionError(e));}finally{setBusy(false);}}
 if(!items.length&&!error)return null;
 return <section className="mt-6"><h2 className="font-bold mb-2">Your existing requests</h2><p className="text-sm text-slate-500 mb-3">Accepting connects you both with a mutual follow. New friendships form automatically when you follow each other.</p>{items.map(p=><ConnectionUserCard key={p.id} profile={{...p,id:p.requester_id}} showFollow={false}><button className="social-action" disabled={busy} onClick={()=>respond(p.requester_id,'accept')}>Accept</button><button className="social-action" disabled={busy} onClick={()=>respond(p.requester_id,'reject')}>Decline</button></ConnectionUserCard>)}{error&&<p role="alert">{error} <button onClick={()=>setRevision(x=>x+1)}>Retry</button></p>}</section>;
}
