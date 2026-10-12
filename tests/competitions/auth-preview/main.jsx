import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link } from 'react-router-dom';
import { CompetitionAdminSessionProvider, useCompetitionAdminAccess, canShowCompetitionAdmin } from '@/features/competitions/CompetitionAdminSession';
import AdminCompetitions from '@/features/competitions/AdminCompetitions';
import '../preview/preview.css';
import './preview.css';
if (!import.meta.env.DEV || location.hostname !== '127.0.0.1') throw Error('Local session fixture only');
function Navigation() {
 const access=useCompetitionAdminAccess();
 return <nav aria-label="Local Admin navigation">{canShowCompetitionAdmin(access)&&<Link to="/admin/competitions">Competitions</Link>}</nav>;
}
function App(){
 const [sessions,setSessions]=useState({}),[session,setSession]=useState(null),[arabic,setArabic]=useState(false);
 useEffect(()=>{fetch('/__fixture/sessions').then(r=>r.json()).then(setSessions);},[]);
 useEffect(()=>{window.__competitionSessionLab={setSession, setActor:n=>setSession(sessions[n]||null)};return()=>{delete window.__competitionSessionLab;};},[sessions]);
 return <BrowserRouter>
  <header className="local-preview-nav"><div className="local-preview-brand">FAMO · LOCAL SESSION LAB</div>
   <p>Signed synthetic sessions · local database · no publishing or rewards</p>
   <nav aria-label="Synthetic session selection">{[[4,'Editor'],[3,'Viewer'],[2,'Ordinary user'],[5,'Reviewer']].map(([id,name])=><button type="button" key={id} disabled={!sessions[id]} onClick={()=>setSession(sessions[id])}>{name}</button>)}
    <button type="button" onClick={()=>setSession(null)}>Sign out</button><button type="button" onClick={()=>setArabic(v=>!v)}>العربية / English</button></nav>
  </header>
  <CompetitionAdminSessionProvider session={session} endpoint="/__competition_local/api" locale={arabic?'ar':'en'}>
   <Navigation/><AdminCompetitions/>
  </CompetitionAdminSessionProvider>
 </BrowserRouter>;
}
createRoot(document.getElementById('root')).render(<App/>);
