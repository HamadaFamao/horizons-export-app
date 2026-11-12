// Wait for both server acknowledgement and LiveKit permissions, never either alone.
export async function waitForVoicePublish({check, cancelled, now=()=>performance.now(), sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)), timeout=12000}) {
 const deadline=now()+timeout;
 while(true){
  if(cancelled())throw Error('voice_microphone_cancelled');
  if(check())return;
  if(now()>=deadline)throw Error('voice_publish_pending');
  await sleep(100);
 }
}
