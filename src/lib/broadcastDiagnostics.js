// Bounded local diagnostics. Never retain URLs, identities, payloads, tokens or text.
const samples=[];
export function recordBroadcastDiagnostic(kind,status,durationMs=0,flags={}){
 const safe=/^[a-z_]{1,40}$/;
 if(!safe.test(kind)||!safe.test(status))return;
 const state={};
 for(const key of ['hidden','sleeping','camera','mic','intendedCamera','intendedMic','cameraEnded','micEnded','owner','background','navigationAllowed','standalone'])if(typeof flags[key]==='boolean')state[key]=flags[key];
 for(const key of ['visibleTop','visibleHeight','layoutHeight','viewportScale','keyboardHeight'])if(Number.isFinite(flags[key]))state[key]=Math.round(flags[key]*100)/100;
 samples.push({at:Date.now(),kind,status,durationMs:Math.max(0,Math.round(durationMs)),...state});
 if(samples.length>100)samples.shift();
}
export function readBroadcastDiagnostics(){return samples.map(x=>({...x}));}
