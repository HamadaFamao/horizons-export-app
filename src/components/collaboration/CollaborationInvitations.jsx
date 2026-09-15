import React,{useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
export default function CollaborationInvitations({items,refresh,onNavigate=()=>{},ar=false}){
 const navigate=useNavigate(),[pending,setPending]=useState(''),[error,setError]=useState('');
 async function respond(item,action){if(pending)return;setPending(item.id);setError('');try{await collaboration(action,{sessionId:item.session_id,invitationId:item.id});refresh();if(action==='accept'){onNavigate();navigate(`/creator/session/${item.session_id}?join=1`);}}catch(e){setError(collaborationMessage(e,ar));}finally{setPending('');}}
 return <div className="collab-invitations">{error&&<p role="alert">{error}</p>}{items.map(item=><article key={item.id} className="p-4 border-b"><strong>{ar?'دعوة Podcast':'Podcast Invitation'}</strong><p>{item.name} · {item.title}</p><div className="flex gap-3 mt-2"><button disabled={!!pending} onClick={()=>respond(item,'accept')}>{ar?'قبول':'Accept'}</button><button disabled={!!pending} onClick={()=>respond(item,'decline')}>{ar?'رفض':'Decline'}</button></div></article>)}</div>;
}
