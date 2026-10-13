import {installLocalApprovedGiftActivity} from '@/lib/approvedGlobalGiftActivity';
import '@/i18n';
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route} from 'react-router-dom';
import {AuthProvider,useAuth} from '@/contexts/AuthContext';
import {MiniRoomProvider} from '@/contexts/MiniRoomContext';
import LiveRoomPage from '@/pages/LiveRoomPage';
import {supabase} from './client';
import {installLocalRoomEvents} from '@/lib/approvedRoomEvents';
import '@/index.css';
installLocalRoomEvents(supabase);
installLocalApprovedGiftActivity({client:supabase,origin:location.origin});
function Shell(){
 const {session,signOut}=useAuth();const [error,setError]=useState('');
 useEffect(()=>{window.__roomLab={channels:()=>supabase.getChannels().map(c=>({topic:c.topic,state:c.state,private:c.params?.config?.private})),session:()=>supabase.auth.getSession(),setSession:s=>supabase.auth.setSession(s)};return()=>delete window.__roomLab;},[]);
 const login=async e=>{e.preventDefault();const d=new FormData(e.currentTarget);const r=await supabase.auth.signInWithPassword({email:d.get('email'),password:d.get('password')});setError(r.error?.message||'');};
 return <><header data-local-toolbar style={{position:"fixed",zIndex:99999,top:0,right:0,maxWidth:"100%"}} className="p-2 flex flex-wrap gap-2 bg-white text-black text-xs"><strong>LOCAL ROOM / actual server / auxiliary public Realtime unavailable</strong><span>{session?.user?.email||'Signed out'}</span>
 {session?<><button onClick={signOut}>Sign out</button><button onClick={()=>supabase.auth.refreshSession()}>Refresh token</button></>:<form onSubmit={login}><label>Email<input name="email" aria-label="Email"/></label><label>Password<input type="password" name="password" aria-label="Password"/></label><button>Sign in</button></form>}
 {error&&<p role="alert">{error}</p>}</header>
 {session&&<MiniRoomProvider><Routes><Route path="/rooms/:roomId" element={<LiveRoomPage/>}/><Route path="*" element={<p>Rooms Lobby — local test route</p>}/></Routes></MiniRoomProvider>}</>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><AuthProvider><Shell/></AuthProvider></BrowserRouter>);
