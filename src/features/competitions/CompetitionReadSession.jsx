import React,{useMemo,useRef,useState} from 'react';
import {CompetitionProvider} from './CompetitionContext';
import {unavailableCompetitionAdapter} from './adapter';
import {createCompetitionReadAPI} from './read-api';
// Token/account changes synchronously detach old queries. No personal rank survives denial.
export function CompetitionReadSession({session,endpoint=null,locale='en',identitySource=null,children}){
 const token=session?.access_token,userId=session?.user?.id;
 const owner=useMemo(()=>({token,userId,endpoint,identitySource}),[token,userId,endpoint,identitySource]);
 const active=useRef(owner);active.current=owner;
 const [denied,setDenied]=useState(null);
 const adapter=useMemo(()=>!endpoint||!token||!userId||denied===owner?unavailableCompetitionAdapter:
  createCompetitionReadAPI({endpoint,accessToken:token,userId,identitySource,onDenied:()=>{if(active.current===owner)setDenied(owner);}}),
 [endpoint,token,userId,owner,denied,identitySource]);
 return <CompetitionProvider adapter={adapter} locale={locale}>
  {denied===owner&&<aside className="champ-warning" role="alert">{locale.startsWith('ar')
   ? 'الجلسة أو صلاحية الحساب لم تعد صالحة. سجّل الدخول مجددًا.'
   : 'Your session or account access is no longer valid. Sign in again.'}</aside>}
  {children}</CompetitionProvider>;
}
