const authority=['broadcastId','actorId','identity','hostSid','slot','side'];
export function validateTeamPkRoster(hosts,primaryId,previous=null){
 const invalid=()=>{throw Error('pk_team_media_unverified');};
 if(!Array.isArray(hosts)||hosts.length<1||hosts.length>4)invalid();
 for(const field of authority.filter(f=>f!=='side'))if(new Set(hosts.map(h=>h[field])).size!==hosts.length)invalid();
 if(hosts.some(h=>!h.broadcastId||!h.actorId||!h.identity||!/^PA_[A-Za-z0-9_-]+$/.test(h.hostSid)||!['A1','A2','B1','B2'].includes(h.slot)||!['A','B'].includes(h.side)))invalid();
 if(hosts.filter(h=>h.side==='A').length>2||hosts.filter(h=>h.side==='B').length>2||!hosts.some(h=>h.broadcastId===primaryId))invalid();
 // The same lease can lose sources after an individual withdrawal. It cannot
 // add or replace an authority tuple. Presentation-only metadata may refresh.
 if(previous&&hosts.some(h=>!previous.some(p=>authority.every(k=>p[k]===h[k]))))invalid();
 return hosts;
}
