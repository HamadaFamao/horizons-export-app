// Opt-in LOCAL transport. The server alone decides profile and media visibility.
export function createLocalIdentitySource({endpoint,accessToken,viewerId}){
 const url=new URL(endpoint,location.origin);
 if(location.hostname!=='127.0.0.1'||url.origin!==location.origin||url.pathname!=='/__competition_local/api')
  throw Error('Local Competition endpoint required.');
 async function request(path,signal){
  const r=await fetch(path,{headers:{Authorization:'Bearer '+accessToken},credentials:'omit',cache:'no-store',signal});
  if(!r.ok)throw Object.assign(Error('Identity unavailable.'),{status:r.status});
  return r;
 }
 return Object.freeze({viewerId,
  async read(ids,{signal,competitionId,mode}){
   if(ids.length>51||!['sender','receiver'].includes(mode))throw Error('Invalid identity context.');
   const r=await request(url.href+'/competitions/'+encodeURIComponent(competitionId)+'/leaderboards/'+mode+'/identities',signal);
   return r.json();
  },
  async getAvatar(src,{signal}={}){
   if(!/^\/competition-identity-media\/[0-9a-f-]{36}\/(sender|receiver)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/i.test(src))
    throw Error('Invalid protected avatar.');
   const r=await request(src,signal);
   if(r.headers.get('content-type')!=='image/png'||Number(r.headers.get('content-length'))>65536)throw Error('Invalid protected image.');
   const bytes=new Uint8Array(await r.arrayBuffer());
   if(bytes.length>65536||bytes.length<8||[137,80,78,71,13,10,26,10].some((b,i)=>bytes[i]!==b))throw Error('Invalid protected image.');
   return new Blob([bytes],{type:'image/png'});
  },
 });
}
