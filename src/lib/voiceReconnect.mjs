// Retry only while the same admitted page is active. Server admission is rechecked
// by the normal startVoice path; this never grants a seat or enables a microphone.
const RETRY_DELAYS = [1500, 4000, 10000, 20000];
export function createVoiceReconnect({retry,isActive,setTimer=setTimeout,clearTimer=clearTimeout}) {
 let timer=null,attempts=0,disposed=false;
 const cancel=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 return {
  schedule(){if(disposed||timer!==null||!isActive())return false;
   const delay=RETRY_DELAYS[Math.min(attempts,RETRY_DELAYS.length-1)];
   attempts++;
   timer=setTimer(()=>{timer=null;if(!disposed&&isActive())retry();},delay);return true;},
  cancel,
  reset(){cancel();attempts=0;},
  dispose(){disposed=true;cancel();},
 };
}
