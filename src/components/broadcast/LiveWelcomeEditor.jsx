import React,{useEffect,useRef,useState} from 'react';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
export default function LiveWelcomeEditor({id}){
 const [text,setText]=useState(''),[busy,setBusy]=useState(true),[status,setStatus]=useState('');const lock=useRef(false);
 useEffect(()=>{let active=true;broadcast('chat_read',{broadcastId:id}).then(r=>{if(active)setText(r.welcome||'');}).catch(e=>{if(active)setStatus(broadcastMessage(e));}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[id]);
 const save=async e=>{e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);try{await broadcast('welcome_save',{broadcastId:id,text});setStatus('Welcome saved for this Channel.');}catch(e){setStatus(broadcastMessage(e));}finally{lock.current=false;setBusy(false);}};
 return <form className="live-welcome-editor" onSubmit={save}><label>Channel welcome<textarea dir="auto" maxLength={500} value={text} disabled={busy} onChange={e=>setText(e.target.value)}/></label><button disabled={busy}>Save welcome</button><p role="status">{status}</p></form>;
}
