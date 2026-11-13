import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';

export default function LiveWelcomeEditor({id}){
 const {t}=useTranslation();
 const [text,setText]=useState(''),[busy,setBusy]=useState(true),[statusState,setStatusState]=useState(null);const lock=useRef(false);
 useEffect(()=>{let active=true;broadcast('chat_read',{broadcastId:id}).then(r=>{if(active)setText(r.welcome||'');}).catch(e=>{if(active)setStatusState({type:'error',text:broadcastMessage(e)});}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[id]);
 const save=async e=>{e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);try{await broadcast('welcome_save',{broadcastId:id,text});setStatusState({type:'saved'});}catch(e){setStatusState({type:'error',text:broadcastMessage(e)});}finally{lock.current=false;setBusy(false);}};
 const statusText=statusState?.type==='saved'?t('s3.welcomeEditor.saved'):statusState?.text||'';
 return <form className="live-welcome-editor" onSubmit={save}><label>{t('s3.welcomeEditor.label')}<textarea dir="auto" maxLength={500} value={text} disabled={busy} onChange={e=>setText(e.target.value)}/></label><button disabled={busy}>{t('s3.welcomeEditor.save')}</button><p role="status">{statusText}</p></form>;
}
