import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import i18n from 'i18next';
import {initReactI18next} from 'react-i18next';
import {AuthProvider,useAuth} from '@/contexts/AuthContext';
import {QualityGateProvider,useQualityGate} from '@/contexts/QualityGateContext';
import QualityWizard from '@/components/QualityWizard';
import {PrivateQualitySession} from '@/features/profile/PrivateQualitySession';
import {supabase} from '../full-auth-preview/client';
import './style.css';
i18n.use(initReactI18next).init({lng:'en',fallbackLng:'en',resources:{en:{translation:{}},ar:{translation:{}}},interpolation:{escapeValue:false}});
if(!import.meta.env.DEV||location.hostname!=='127.0.0.1')throw Error('Local only');
function Ready({adapter}){
 const {session}=useAuth(),{status,refresh}=useQualityGate(),[editing,setEditing]=useState(false);
 return editing?<QualityWizard profileAdapter={adapter} status={status} userId={session.user.id} onComplete={async()=>{await refresh();setEditing(false);}}/>:
 <section className="p-6 text-center"><h1>Profile ready</h1><p>Your name and accepted image are ready.</p><button className="p-4 underline" onClick={()=>setEditing(true)}>Edit profile</button></section>;
}
// Test-only readiness probe: wait for the newly verified adapter to mount, not just
// the Auth SDK token to change. No bearer is written into the DOM or evidence.
function BoundProfile({adapter,token,bound}){
 useEffect(()=>{bound.current=token;return()=>{if(bound.current===token)bound.current=null;};},[token,bound]);
 return <QualityGateProvider profileAdapter={adapter}><Ready adapter={adapter}/></QualityGateProvider>;
}
function Shell(){
 const {session,signOut}=useAuth(),[error,setError]=useState(''),bound=useRef(null);
 useEffect(()=>{window.__wizardLab={isBoundToCurrentSession:async()=>!!bound.current&&bound.current===(await supabase.auth.getSession()).data.session?.access_token,getSession:()=>supabase.auth.getSession(),setSession:s=>supabase.auth.setSession(s),language:l=>i18n.changeLanguage(l)};
 return()=>{delete window.__wizardLab;};},[]);
 async function login(e){e.preventDefault();const d=new FormData(e.currentTarget);const {error}=await supabase.auth.signInWithPassword({email:d.get('email'),password:d.get('password')});setError(error?.message||'');}
 return <><header className="p-4 border-b bg-white flex flex-wrap gap-3 items-center">
 <b>FAMO · LOCAL QUALITY WIZARD</b><small>Synthetic accounts · no Production</small>
 <output aria-label="Auth identity" className="break-all">{session?.user?.email||'Signed out'}</output>
 {session?<><button className="border rounded p-2" onClick={signOut}>Sign out session</button><button className="border rounded p-2" onClick={()=>supabase.auth.refreshSession()}>Refresh token</button></>:
 <form onSubmit={login} className="flex flex-wrap gap-2"><label>Email<input className="border max-w-full" name="email" aria-label="Email" type="email" required autoComplete="username"/></label>
 <label>Password<input className="border max-w-full" name="password" aria-label="Password" type="password" required autoComplete="current-password"/></label><button className="p-2 border">Sign in</button></form>}
 {error&&<p role="alert">{error}</p>}</header>
 <PrivateQualitySession endpoint="/__competition_local/api">{adapter=><BoundProfile key={session.access_token} adapter={adapter} token={session.access_token} bound={bound}/>}</PrivateQualitySession>
 </>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><AuthProvider><Shell/></AuthProvider></BrowserRouter>);
