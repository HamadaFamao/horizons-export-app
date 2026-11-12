// Music goes to both the recording destination and speakers. Microphone is never monitored.
export async function createRecordingMix({cameraStream,musicFile,offset,level,microphone=false,AudioContextClass=globalThis.AudioContext,StreamClass=globalThis.MediaStream}){
 if(!AudioContextClass||!StreamClass)throw Error('On-device audio mixing is unavailable in this browser.');
 const context=new AudioContextClass();let source,micSource;const nodes=[];let closed=false,startedAt=null;
 async function close(){if(closed)return;closed=true;try{source?.stop();}catch{}for(const node of nodes)try{node.disconnect();}catch{}destination?.stream.getTracks().forEach(t=>t.stop());if(context.state!=='closed')await context.close();}
 let destination;
 try{
 await context.resume();if(context.state!=='running')throw Error('Audio is blocked. Tap Start again.');
 const decoded=await context.decodeAudioData(await musicFile.arrayBuffer());
 if(!Number.isFinite(offset)||offset<0||offset>=decoded.duration||!Number.isFinite(level)||level<0||level>1)throw Error('Invalid sound settings.');
 destination=context.createMediaStreamDestination();source=context.createBufferSource();source.buffer=decoded;
 const gain=context.createGain(),divisor=Math.max(1,(microphone?1:0)+level);gain.gain.value=level/divisor;source.connect(gain);gain.connect(destination);gain.connect(context.destination);nodes.push(source,gain);
 if(microphone&&cameraStream.getAudioTracks().length){micSource=context.createMediaStreamSource(cameraStream);const micGain=context.createGain();micGain.gain.value=1/divisor;micSource.connect(micGain);micGain.connect(destination);nodes.push(micSource,micGain);}
 const stream=new StreamClass([...cameraStream.getVideoTracks(),...destination.stream.getAudioTracks()]);
 return {stream,start(){if(closed)throw Error('Mix closed');startedAt=context.currentTime;source.start(startedAt,offset);},position(){return Math.min(decoded.duration,offset+(startedAt===null?0:context.currentTime-startedAt));},close};
 }catch(error){await close();throw error;}
}
