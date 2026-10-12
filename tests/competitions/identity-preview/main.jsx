import React,{useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,Routes,Route} from 'react-router-dom';
import {AuthProvider,useAuth} from '@/contexts/AuthContext';
import {supabase} from '../full-auth-preview/client';
import {identityLab} from './identity-lab';
import {CompetitionReadSession} from '@/features/competitions/CompetitionReadSession';
import {CompetitionAdminSessionBridge} from '@/features/competitions/CompetitionAdminSessionBridge';
import ProtectedRoute from '@/components/ProtectedRoute';
import AdminCompetitions from '@/features/competitions/AdminCompetitions';
import ChampionshipsHub from '@/features/competitions/ChampionshipsHub';
import WeeklyChampionship from '@/features/competitions/WeeklyChampionship';
import '../preview/preview.css';
import '../auth-preview/preview.css';
if(!import.meta.env.DEV||location.hostname!=='127.0.0.1')throw Error('Local read integration only');
function Shell(){
 const {session,signOut}=useAuth(),current=useRef(session);current.current=session;
 const identitySource=useMemo(()=>identityLab.source(session?.user?.id),[session?.user?.id]);
 const [arabic,setArabic]=useState(false),[error,setError]=useState('');
 useEffect(()=>{window.__readLab={getSession:()=>supabase.auth.getSession(),getContextSession:()=>current.current,
  setSession:s=>supabase.auth.setSession(s)};
  return()=>{delete window.__readLab;};},[]);
 async function login(e){e.preventDefault();const d=new FormData(e.currentTarget);
  const {error}=await supabase.auth.signInWithPassword({email:d.get('email'),password:d.get('password')});setError(error?.message||'');}
 return <><header className="local-preview-nav"><div className="local-preview-brand">FAMO · LOCAL GIFT ACCEPTANCE V1</div>
  <p>Real local Gift and Auth · synthetic identity decisions for UI tests only · no Security privacy claim</p>
  <output aria-label="Auth identity">{session?.user?.email||'Signed out'}</output>
  {!session?<form onSubmit={login}><label>Email<input name="email" aria-label="Email" type="email" required autoComplete="username"/></label>
   <label>Password<input name="password" aria-label="Password" type="password" required autoComplete="current-password"/></label><button>Sign in</button></form>:
   <nav><button onClick={()=>signOut()}>Sign out</button><button onClick={()=>supabase.auth.refreshSession()}>Refresh token</button></nav>}
  <nav><Link to="/championships">Championships</Link><Link to="/admin/competitions">Admin</Link>
   <button onClick={()=>setArabic(v=>!v)}>العربية / English</button></nav>{error&&<p role="alert">{error}</p>}
 </header><CompetitionReadSession identitySource={identitySource} session={session} endpoint="/__competition_local/api" locale={arabic?'ar':'en'}>
  <Routes><Route path="/championships" element={<ChampionshipsHub/>}/><Route path="/championships/:competitionId" element={<WeeklyChampionship/>}/>
   <Route path="/admin/competitions" element={<CompetitionAdminSessionBridge endpoint="/__competition_local/api"><ProtectedRoute adminOnly><AdminCompetitions/></ProtectedRoute></CompetitionAdminSessionBridge>}/>
   <Route path="*" element={<p>Local Competition preview. Sign in to read.</p>}/></Routes>
 </CompetitionReadSession></>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><AuthProvider><Shell/></AuthProvider></BrowserRouter>);
