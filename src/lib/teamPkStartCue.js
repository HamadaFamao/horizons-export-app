// Presentation only: a new server battle identity is the sole start signal.
// Retained per tab so polling, React remounts and recovery cannot replay a cue.
const seen=new Set();
let preparedSound;
const defaultSound=()=>preparedSound??=new Audio(new URL('../assets/team-pk-start.wav',import.meta.url).href);
// Run directly in the Ready gesture, including before the arena mounts.
export function primeTeamPkStartSound(){try{const sound=defaultSound();sound.muted=true;void Promise.resolve(sound.play()).then(()=>{sound.pause();sound.currentTime=0;sound.muted=false;},()=>{});}catch{}}
export function playPkStartSound({vibrate=ms=>globalThis.navigator?.vibrate?.(ms)}={}){try{vibrate([45,30,65]);}catch{}try{const sound=defaultSound();sound.muted=false;sound.currentTime=0;void Promise.resolve(sound.play()).catch(()=>{});}catch{}}
export function createTeamPkStartCue({audio=defaultSound,vibrate=ms=>globalThis.navigator?.vibrate?.(ms),storage,onBlocked=()=>{}}={}){
 try{storage??=globalThis.sessionStorage;}catch{}
 let sound,disposed=false;
 const keyFor=s=>s?.state==='battle'&&s.pkId&&Number.isFinite(Date.parse(s.startsAt))?`${s.pkId}:${s.battleId||s.scores?.battle_id||s.startsAt}`:null;
 return {
  update(s,now){
   const key=keyFor(s),start=Date.parse(s?.startsAt);
   if(disposed||!key||!Number.isFinite(now)||now<start||now-start>8000)return false;
   let saved=[];try{saved=JSON.parse(storage?.getItem('famo.team.start.v1')||'[]');}catch{}
   if(seen.has(key)||saved.includes(key))return false;
   seen.add(key);while(seen.size>64)seen.delete(seen.values().next().value);
   try{storage?.setItem('famo.team.start.v1',JSON.stringify([...saved,key].slice(-64)));}catch{}
   try{vibrate(70);}catch{}
   try{sound??=audio();sound.muted=false;sound.currentTime=0;void Promise.resolve(sound.play()).catch(()=>onBlocked(true));}catch{onBlocked(true);}
   return true;
  },
  prime(){if(disposed)return;try{sound??=audio();sound.muted=true;return Promise.resolve(sound.play()).then(()=>{sound.pause();sound.currentTime=0;sound.muted=false;},()=>onBlocked(true));}catch{onBlocked(true);}},
  dispose(){disposed=true;sound?.pause();}
 };
}
