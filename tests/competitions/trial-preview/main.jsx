import {useMemo} from 'react';
import {createPublicCompetitionRPC} from '@/features/competitions/public-rpc-api';
import ChampionshipsHub from '@/features/competitions/ChampionshipsHub';
import WeeklyChampionship from '@/features/competitions/WeeklyChampionship';
import CompetitionRoomsCarousel from '@/features/competitions/CompetitionRoomsBanner';
import AdminStaff from '@/pages/admin/AdminStaff';
import AdminLayout from '@/pages/admin/AdminLayout';
import { AdminPermissionsProvider } from '@/contexts/AdminPermissionsContext';
import { UnsavedChangesProvider } from '@/contexts/UnsavedChangesContext';
import React,{useEffect,useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,Routes,Route} from 'react-router-dom';
import {AuthProvider,useAuth} from '@/contexts/AuthContext';
import {supabase} from '../full-auth-preview/client';
import ProtectedRoute from '@/components/ProtectedRoute';
import {CompetitionProvider} from '@/features/competitions/CompetitionContext';
import {CompetitionAdminSessionBridge} from '@/features/competitions/CompetitionAdminSessionBridge';
import {useCompetitionAdminAccess,canShowCompetitionAdmin} from '@/features/competitions/CompetitionAdminSession';
import AdminCompetitions from '@/features/competitions/AdminCompetitions';
import '../preview/preview.css';
import '../auth-preview/preview.css';
if(!import.meta.env.DEV||location.hostname!=='127.0.0.1')throw Error('Local GoTrue test only');
function Navigation(){
 const access=useCompetitionAdminAccess();
 useEffect(()=>{window.__fullAuthAccess=access;return()=>{delete window.__fullAuthAccess;};},[access]);
 return <nav aria-label="Local Admin navigation">{canShowCompetitionAdmin(access)&&<Link to="/admin/competitions">Competitions</Link>}</nav>;
}
function PublicSurface({session,locale,children}){const adapter=useMemo(()=>createPublicCompetitionRPC({accessToken:session?.access_token,userId:session?.user?.id}),[session?.access_token,session?.user?.id]);return <CompetitionProvider adapter={adapter} locale={locale}>{children}</CompetitionProvider>;}
function Shell(){
 const {session,user,signOut}=useAuth();
 const currentSession=useRef(session);currentSession.current=session;
 const [error,setError]=useState(''),[event,setEvent]=useState(''),[refreshes,setRefreshes]=useState(0),[arabic,setArabic]=useState(false);
 useEffect(()=>{
  window.__fullAuthLab={setSession:s=>supabase.auth.setSession(s),getContextSession:()=>currentSession.current,getSession:()=>supabase.auth.getSession(),refresh:()=>supabase.auth.refreshSession(),
   stopAutoRefresh:()=>supabase.auth.stopAutoRefresh(),startAutoRefresh:()=>supabase.auth.startAutoRefresh()};
  const {data:{subscription}}=supabase.auth.onAuthStateChange(e=>{setEvent(e);if(e==='TOKEN_REFRESHED')setRefreshes(n=>n+1);});
  return()=>{subscription.unsubscribe();delete window.__fullAuthLab;};
 },[]);
 async function login(e){
  e.preventDefault();setError('');
  const data=new FormData(e.currentTarget);
  const {error}=await supabase.auth.signInWithPassword({email:data.get('email'),password:data.get('password')});
  if(error)setError(error.message);
 }
 return <>
  <header className="local-preview-nav"><div className="local-preview-brand">FAMO · LOCAL GOTRUE</div>
   <p>{import.meta.env.VITE_COMPETITION_OPERATIONS ? 'Real local Auth · synthetic budget and rewards · LOCAL ONLY' : 'Real local Auth provider · test accounts · no publishing or rewards'}</p>
   <output aria-label="Auth identity">{session?.user?.email||'Signed out'}</output>
   <output aria-label="Auth event" data-refreshes={refreshes}>{event}</output>
   <output aria-label="Profile identity">{user?.name||''}</output>
   {!session?<form aria-label="Local sign in" onSubmit={login}>
    <label>Email<input aria-label="Email" name="email" type="email" required autoComplete="username"/></label>
    <label>Password<input aria-label="Password" name="password" type="password" required autoComplete="current-password"/></label>
    <button type="submit">Sign in</button>
   </form>:<nav><button type="button" onClick={()=>signOut()}>Sign out</button>
    <button type="button" onClick={async()=>{const {error}=await supabase.auth.refreshSession();if(error)setError(error.message);}}>Refresh token</button>
    <Link to="/admin/competitions">Open Admin</Link></nav>}
   <button type="button" onClick={()=>setArabic(v=>!v)}>العربية / English</button>
   {error&&<p role="alert">{error}</p>}
  </header>
  <CompetitionProvider locale={arabic?'ar':'en'}>
   <CompetitionAdminSessionBridge endpoint="supabase-settings">
    <Navigation/>
    <AdminPermissionsProvider key={session?.user?.id || "signed-out"}><UnsavedChangesProvider><Routes><Route path="/admin" element={<ProtectedRoute adminOnly><AdminLayout/></ProtectedRoute>}><Route path="competitions" element={<AdminCompetitions/>}/><Route path="staff" element={<AdminStaff/>}/></Route>
     <Route path="/championships" element={<PublicSurface session={session} locale={arabic?"ar":"en"}><ChampionshipsHub/></PublicSurface>}/><Route path="/championships/:competitionId" element={<PublicSurface session={session} locale={arabic?"ar":"en"}><WeeklyChampionship/></PublicSurface>}/><Route path="/rooms" element={<PublicSurface session={session} locale={arabic?"ar":"en"}><CompetitionRoomsCarousel items={[]} arabic={arabic}/></PublicSurface>}/><Route path="*" element={<p>Local account access. Sign in, then open Admin.</p>}/></Routes></UnsavedChangesProvider></AdminPermissionsProvider>
   </CompetitionAdminSessionBridge>
  </CompetitionProvider>
 </>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><AuthProvider><Shell/></AuthProvider></BrowserRouter>);
