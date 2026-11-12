// Browser observations request actor-local repair; they never grant media authority.
export function createPkLiveness({thresholdMs=12000,maxGapMs=6000}={}){
 const windows=new Map(),states=new Map();
 const reset=()=>{windows.clear();states.clear();};
 const finite=n=>Number.isFinite(n)&&n>=0;
 return {reset,states:()=>[...states.values()],sample({at,connected,visible,eligible=false,epoch,expected=[],received=[],sourceProgress=[]}){
  if(!connected||!visible||!eligible||!epoch){reset();return [];}
  const active=new Set(),candidates=[];
  for(const t of expected){
   active.add(t.sid);
   const r=received.find(p=>p.sid===t.sid),p=sourceProgress.find(p=>p.sid===t.sid&&p.mid===t.mid);
   const state={sid:t.sid,transport:'unknown',decode:'unknown',presentation:'unknown'};states.set(t.sid,state);
   const corroborated=p?.advanced===true&&p.fresh===true&&!!p.senderEpoch;
   if(t.muted!==false||!['camera','microphone','music'].includes(t.source)||!r||!r.epoch||r.transportHealthy!==true||!finite(r.timestamp)){
    windows.delete(t.sid);continue;
   }
   const key=JSON.stringify([epoch,t.sid,t.mid,r.epoch,p?.senderEpoch||null]);
   const counters=t.source==='camera'?[r.bytesReceived,r.packetsReceived,r.framesDecoded]:[r.bytesReceived,r.packetsReceived];
   if(counters.some(n=>!finite(n))){windows.delete(t.sid);continue;}
   const old=windows.get(t.sid);
   const baseline={at,key,timestamp:r.timestamp,counters,since:at,presented:r.presentedFrames};
   if(!old||old.key!==key||at-old.at>maxGapMs||at<=old.at||r.timestamp<=old.timestamp||counters.some((n,i)=>n<old.counters[i])){
    windows.set(t.sid,baseline);continue;
   }
   const transport=counters[0]>old.counters[0]||counters[1]>old.counters[1];
   state.transport=transport?'progress':'no-progress';
   if(finite(r.presentedFrames)&&finite(old.presented))state.presentation=r.presentedFrames>old.presented?'progress':'no-progress';
   let suspect=false;
   if(t.source==='camera'){
    const decode=counters[2]>old.counters[2];state.decode=decode?'progress':'no-progress';
    // Transport without decode is not healthy video. No-RTP needs fresh source corroboration.
    suspect=!decode&&(transport||corroborated);
    if(state.presentation==='progress'&&!decode)suspect=false; // conflicting evidence
   }else{
    // Silence, DTX, audio level, concealment and playout clocks are not stall evidence.
    suspect=!transport&&corroborated;
   }
   baseline.since=suspect&&old.suspect?old.since:at;baseline.suspect=suspect;
   windows.set(t.sid,baseline);
   if(suspect&&at-baseline.since>=thresholdMs)candidates.push({sid:t.sid,mid:t.mid,source:t.source,stalledMs:at-baseline.since,senderEpoch:p?.senderEpoch||null,receiverEpoch:r.epoch});
  }
  for(const sid of windows.keys())if(!active.has(sid)){windows.delete(sid);states.delete(sid);}
  return candidates;
 }};
}
