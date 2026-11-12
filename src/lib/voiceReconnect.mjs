// Retry only while the same admitted page is active. Server admission is rechecked
// by the normal startVoice path; this never grants a seat or enables a microphone.
export function createVoiceReconnect({retry,isActive,setTimer=setTimeout,clearTimer=clearTimeout}) {
 let timer=null,attempts=0,disposed=false;
 const cancel=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 return {
  schedule(){if(disposed||timer!==null||attempts>=3||!isActive())return false;
   const delay=[1500,4000,10000][attempts++];
   timer=setTimer(()=>{timer=null;if(!disposed&&isActive())retry();},delay);return true;},
  cancel,
  reset(){cancel();attempts=0;},
  dispose(){disposed=true;cancel();},
 };
}
