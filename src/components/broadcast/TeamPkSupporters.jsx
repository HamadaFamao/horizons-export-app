import React,{useEffect,useMemo,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {supabase} from '@/lib/supabaseClient';
export function topTeamSupporters(score,side){return (score?.team_supporters||[]).filter(s=>s.side===side&&s.sender_id&&Number(s.contribution)>0).slice().sort((a,b)=>Number(b.contribution)-Number(a.contribution)||String(a.sender_id).localeCompare(String(b.sender_id))).slice(0,3);}
export default function TeamPkSupporters({score}){
 const {t,i18n}=useTranslation(),locale=i18n.resolvedLanguage||i18n.language||undefined;
 const [profiles,setProfiles]=useState({});
 const lists=useMemo(()=>['A','B'].map(side=>topTeamSupporters(score,side)),[score]);
 const key=useMemo(()=>[...new Set(lists.flatMap(list=>list.map(p=>p.sender_id)))].sort().join(','),[lists]);
 useEffect(()=>{let alive=true;setProfiles({});const ids=key?key.split(','):[];if(!ids.length)return;void supabase.from('profiles').select('id,name,avatar_url').in('id',ids).then(({data})=>{if(alive)setProfiles(Object.fromEntries((data||[]).map(p=>[p.id,p])));}).catch(()=>{});return()=>{alive=false;};},[key]);
 return <div className="team-pk-supporters" aria-label={t('s3.pk.teamSupporters.supportersAria')}>{lists.map((list,index)=><div key={index} aria-label={t('s3.pk.teamSupporters.teamSupportersAria',{side:['A','B'][index]})}><small>{['A','B'][index]}</small>{list.length?list.map((p,i)=>{const profile=profiles[p.sender_id],supporterName=profile?.name||t('s3.pk.teamSupporters.supporterFallback');return <span key={p.sender_id} title={t('s3.pk.teamSupporters.supporterTitle',{name:supporterName,amount:Number(p.contribution).toLocaleString(locale)})}><img src={profile?.avatar_url||'/default-avatar.svg'} alt={supporterName}/><b aria-label={t('s3.pk.teamSupporters.rankAria',{rank:i+1})}>{i+1}</b></span>;}):<small>{t('s3.pk.teamSupporters.supportersEmpty')}</small>}</div>)}</div>;
}
