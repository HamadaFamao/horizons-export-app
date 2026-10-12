// Explicit local transport; no endpoint discovery or mock fallback.
export function createCompetitionReadAPI({ endpoint, accessToken, userId, onDenied = () => {} }) {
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
 return Object.freeze({
  kind:'local-authenticated-read',
  listCompetitions:({signal}={})=>get('',signal),
  getCompetition:(id,{signal}={})=>get('/'+encodeURIComponent(id),signal),
  getLeaderboard:(id,mode,{signal}={})=>get('/'+encodeURIComponent(id)+'/leaderboards/'+encodeURIComponent(mode),signal),
 });
}
