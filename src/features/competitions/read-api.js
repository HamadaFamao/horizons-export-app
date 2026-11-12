import {readCompetitorIdentities} from './identities';
// Explicit local transport; no endpoint discovery or mock fallback.
export function createCompetitionReadAPI({ endpoint, accessToken, userId, onDenied = () => {}, identitySource = null }) {
 const url=new URL(endpoint,location.origin);
 if(location.hostname!=='127.0.0.1'||url.origin!==location.origin||url.pathname!=='/__competition_local/api')
  throw Error('Local Competition endpoint required.');
 async function get(path,signal) {
  const response=await fetch(url.href+'/competitions'+path,{headers:{Authorization:'Bearer '+accessToken},
   signal,credentials:'omit',cache:'no-store'});
  if(!response.ok){
   if([401,403].includes(response.status))onDenied(response.status);
   throw Object.assign(new Error('Competition read unavailable.'),{status:response.status});
  }
  const value=await response.json();
  if(value.user_id!==userId){onDenied(401);throw Error('Competition session identity changed.');}
  return value;
 }
 const getLeaderboardScores=(id,mode,{signal}={})=>get('/'+encodeURIComponent(id)+'/leaderboards/'+encodeURIComponent(mode),signal);
 return Object.freeze({
  kind:'local-authenticated-read',
  liveIdentities:Boolean(identitySource),
  listCompetitions:({signal}={})=>get('',signal),
  getCompetition:(id,{signal}={})=>get('/'+encodeURIComponent(id),signal),
  getLeaderboardScores,
  getLeaderboard:async(id,mode,{signal}={})=>readCompetitorIdentities(
   await getLeaderboardScores(id,mode,{signal}),
   {source:identitySource,viewerId:userId,signal,onDenied,competitionId:id,mode}),
  getCompetitorAvatar:identitySource?.getAvatar?async(src,options)=>{
   try{return await identitySource.getAvatar(src,options);}catch(e){if([401,403].includes(e.status))onDenied(e.status);throw e;}
  }:null,
 });
}
