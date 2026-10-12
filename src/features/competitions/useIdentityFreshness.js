import {useEffect,useState} from 'react';
export function useIdentityFreshness(query){
 const [,tick]=useState(0),until=query.data?.identity_valid_until;
 useEffect(()=>{
  const update=()=>tick(n=>n+1);
  const timer=Number.isFinite(until)?setTimeout(update,Math.max(0,until-performance.now())):null;
  document.addEventListener('visibilitychange',update);
  return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',update);};
 },[until]);
 // Scores may remain available after a failed refresh; personal details may not.
 return query.data?.identity_state==='available'&&!query.error&&!query.loading&&!query.refreshing
  &&document.visibilityState==='visible'&&performance.now()<until;
}
