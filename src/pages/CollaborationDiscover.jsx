import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import '@/components/collaboration/collaboration.css';
export default function CollaborationDiscover(){
 const {i18n}=useTranslation(),ar=i18n.language.startsWith('ar'),[state,setState]=useState({sessions:[],loading:true,error:''});
 useEffect(()=>{let active=true,busy=false;const refresh=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true;try{const result=await collaboration('discover');if(active)setState({sessions:result.sessions,loading:false,error:''});}catch(e){if(active)setState(s=>({...s,loading:false,error:collaborationMessage(e,ar)}));}finally{busy=false;}};void refresh();const timer=setInterval(refresh,10000);document.addEventListener('visibilitychange',refresh);return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[ar]);
 return <main className="collab-shell" dir={ar?'rtl':'ltr'}><Link to="/">← Famo</Link><span className="collab-eyebrow">DISCOVER / PODCASTS</span><h1>{ar?'فيه حكاية بتبدأ دلوقتي.':'A conversation is starting.'}</h1><p>{ar?'جلسات عامة بدأت بالفعل. انضم لو فيه مقعد متاح.':'Public sessions that have started. Join when a guest seat is available.'}</p>{state.error&&<p role="alert">{state.error}</p>}{state.loading?<p role="status">{ar?'بنحمّل…':'Loading…'}</p>:!state.sessions.length?<p>{ar?'مفيش جلسات عامة دلوقتي. ابدأ حكاية من استوديوك.':'No public sessions right now. Start a conversation in your Studio.'}</p>:<div className="collab-discover">{state.sessions.map(s=><Link key={s.id} to={`/creator/session/${s.id}`}><img src={s.avatar_url} alt=""/><strong>{s.title}</strong><span>{s.name}</span><small>{s.guests}/4 {ar?'ضيوف':'guests'}</small></Link>)}</div>}<Link to="/creator?studio=podcast">{ar?'افتح Podcast Studio':'Open Podcast Studio'} →</Link></main>;
}
