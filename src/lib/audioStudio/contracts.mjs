export function normalizeMix(value, audioDuration = 8) {
  const { original = .8, added = .2, offset = 0, sound = true } = value;
  if (![original, added, offset].every(Number.isFinite) || original < 0 || original > 1 || added < 0 || added > 1 || offset < 0 || offset >= audioDuration || typeof sound !== 'boolean') throw Error('Invalid mix settings');
  // A conservative sum <= 1 is shared by preview and export (no hidden limiter).
  const divisor = Math.max(1, original + (sound ? added : 0));
  return { original: original / divisor, added: sound ? added / divisor : 0, offset, sound };
}

// Local domain contracts only. These are not database entities or permissions.
export const AUDIO_CONTRACT_VERSION=1;
export function draftScope(accountId,draftId){
 if(typeof accountId!=='string'||!accountId.trim()||typeof draftId!=='string'||!draftId.trim())throw Error('Account and draft identity required');
 return JSON.stringify(['audio-draft-v1',accountId,draftId]);
}
export function audioProvenance(source){
 if(!['device','catalog','synthetic-review'].includes(source))throw Error('Unknown audio source');
 return {source,rightsStatus:'unverified',monetizationStatus:'not-evaluated',addToPublicLibrary:false};
}
const transitions={queued:['processing','cancelled','failed'],processing:['ready','failed','cancelled'],ready:['expired'],failed:[],cancelled:[],expired:[]};
export function assertJobTransition(from,to){
 if(!transitions[from]?.includes(to))throw Error('Invalid export state transition');
 return to;
}
export function assertAudioAdapter(adapter){
 for(const key of ['uploadVideo','uploadSound','startExport','getJob','cancel','fetchOutput'])if(typeof adapter?.[key]!=='function')throw Error('Missing audio adapter: '+key);
 return adapter;
}
