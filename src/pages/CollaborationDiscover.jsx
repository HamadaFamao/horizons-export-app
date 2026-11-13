import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import '@/components/collaboration/collaboration.css';
export default function CollaborationDiscover(){
 const {t,i18n}=useTranslation(),[state,setState]=useState({sessions:[],loading:true,error:''});
 useEffect(()=>{let active=true,busy=false;const refresh=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true;try{const result=await collaboration('discover');if(active)setState({sessions:result.sessions,loading:false,error:''});}catch(e){if(active)setState(s=>({...s,loading:false,error:collaborationMessage(e)}));}finally{busy=false;}};void refresh();const timer=setInterval(refresh,10000);document.addEventListener('visibilitychange',refresh);return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[i18n.resolvedLanguage]);
 return <main className="collab-shell" dir={i18n.dir()}><Link to="/">{t('s3.collab.discover.backToFamo')}</Link><span className="collab-eyebrow">{t('s3.collab.discover.eyebrow')}</span><h1>{t('s3.collab.discover.heading')}</h1><p>{t('s3.collab.discover.subtitle')}</p>{state.error&&<p role="alert">{state.error}</p>}{state.loading?<p role="status">{t('s3.collab.discover.loading')}</p>:!state.sessions.length?<p>{t('s3.collab.discover.empty')}</p>:<div className="collab-discover">{state.sessions.map(s=><Link key={s.id} to={`/creator/session/${s.id}`}><img src={s.avatar_url} alt=""/><strong>{s.title}</strong><span>{s.name}</span><small>{t('s3.collab.discover.guestCount',{count:s.guests,max:4})}</small></Link>)}</div>}<Link to="/creator?studio=podcast">{t('s3.collab.discover.openStudio')}</Link></main>;
}
