import {createVoiceFilterEngine,VOICE_FILTERS} from './voiceFilters.js';

// Adapter for LiveKit's installed TrackProcessor contract. Effects themselves are
// the existing Voice Room implementation. Audio remains on the microphone grant.
export function createStageAudioProcessor(filter='none') {
 const engine=createVoiceFilterEngine();let source,musicSource,destination,raw,context;
 const processor={name:'famo-stage-audio',processedTrack:undefined,
  async init(options){raw=options.track;context=options.audioContext;await processor.configure(filter);},
  async restart(options){await processor.destroy();await processor.init(options);},
  async configure(value){
   if(!VOICE_FILTERS.some(f=>f.id===value))throw Error('audio_effect_invalid');
   source?.disconnect();musicSource?.disconnect();destination?.stream.getTracks().forEach(t=>t.stop());
   filter=value;
   const stream=await engine.applyVoiceFilter(value,new MediaStream([raw]));
   destination=context.createMediaStreamDestination();source=context.createMediaStreamSource(stream);source.connect(destination);
   processor.processedTrack=destination.stream.getAudioTracks()[0];
  },
  attachMusic(stream){musicSource?.disconnect();musicSource=stream?context.createMediaStreamSource(stream):null;musicSource?.connect(destination);},
  async destroy(){source?.disconnect();musicSource?.disconnect();destination?.stream.getTracks().forEach(t=>t.stop());source=musicSource=destination=null;processor.processedTrack=undefined;await engine.dispose();},
 };
 return processor;
}
