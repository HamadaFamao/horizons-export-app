import React,{useEffect,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
export function topTeamSupporters(score,side){return (score?.team_supporters||[]).filter(s=>s.side===side&&s.sender_id&&Number(s.contribution)>0).slice().sort((a,b)=>Number(b.contribution)-Number(a.contribution)||String(a.sender_id).localeCompare(String(b.sender_id))).slice(0,3);}
export default function TeamPkSupporters({score}){
 const [profiles,setProfiles]=useState({});const lists=['A','B'].map(side=>topTeamSupporters(score,side));const ids=[...new Set(lists.flatMap(list=>list.map(p=>p.sender_id)))].sort(),key=ids.join(',');
 useEffect(()=>{let alive=true;setProfiles({});if(!ids.length)return;void supabase.from('profiles').select('id,name,avatar_url').in('id',ids).then(({data})=>{if(alive)setProfiles(Object.fromEntries((data||[]).map(p=>[p.id,p])));}).catch(()=>{});return()=>{alive=false;};},[key]);
 return <div className="team-pk-supporters" aria-label="Team supporters">{lists.map((list,index)=><div key={index} aria-label={'Team '+['A','B'][index]+' supporters'}><small>{['A','B'][index]}</small>{list.length?list.map((p,i)=>{const profile=profiles[p.sender_id];return <span key={p.sender_id} title={(profile?.name||'Supporter')+' · '+Number(p.contribution).toLocaleString()}><img src={profile?.avatar_url||'/default-avatar.svg'} alt={profile?.name||'Supporter'}/><b aria-label={'Rank '+(i+1)}>{i+1}</b></span>;}):<small>Supporters</small>}</div>)}</div>;
}
