import {createLiveVideoFilter,hasExtraLiveAr,normalizeVideoFilter,originalVideoFilter} from './liveVideoFilter.js';
import {getVideoFilterEligibility,FILTER_UNAVAILABLE_MESSAGE} from './liveVideoFilterEligibility.js';

// Serializes processor mutations without any room/session or microphone access.
export function createVideoFilterBinding({createProcessor=createLiveVideoFilter,getEligibility=getVideoFilterEligibility,current=()=>true,onChange=()=>{},onSample=()=>{}}={}) {
  let epoch=0,tail=Promise.resolve(),active=null;
  const enqueue=task=>{const result=tail.then(task);tail=result.catch(()=>{});return result;};
  const reset=async entry=>{
    if(!entry)return;
    try {await entry.track.stopProcessor();}
    catch(error){entry.track.stop?.();throw Object.assign(Error('filter_raw_restore_failed'),{cause:error});}
    finally {await entry.processor.destroy();if(active===entry)active=null;}
  };
  const apply=(track,value)=>{
    const ticket=epoch,selection=normalizeVideoFilter(value),needsAr=hasExtraLiveAr(selection),needsProcessing=selection.id!=='original'||needsAr||Boolean(selection.mirror);
    if(active&&active.track===track&&active.needsAr===needsAr&&needsProcessing&&current()){
      active.processor.update(selection);
      onChange({videoFilter:selection,videoFilterError:''});
      return Promise.resolve(true);
    }
    return enqueue(async()=>{
      if(ticket!==epoch||!current())return false;
      try {
        if(active&&(active.track!==track||active.needsAr!==needsAr))await reset(active);
        if(!needsProcessing){await reset(active);onChange({videoFilter:selection,videoFilterError:''});return true;}
        const eligibility=await getEligibility();
        if(ticket!==epoch||!current())return false;
        if(!eligibility.eligible){await reset(active);onChange({videoFilter:originalVideoFilter(),videoFilterError:FILTER_UNAVAILABLE_MESSAGE});return false;}
        if(!track)return true; // Save desired state while Camera is off; no capture.
        if(active){active.processor.update(selection);onChange({videoFilter:selection,videoFilterError:''});return true;}
        const processor=createProcessor(selection,{onSample,onFailure:()=>{
          if(active?.processor!==processor||ticket!==epoch)return;
          void enqueue(async()=>{
            if(active?.processor!==processor||ticket!==epoch)return;
            try{await reset(active);onChange({videoFilter:originalVideoFilter(),videoFilterError:'Filter unavailable. Using Original.'});}
            catch{onChange({videoFilter:originalVideoFilter(),videoFilterError:'Camera processing could not recover. Turn Camera off and on to retry.'});}
          });
        }});
        const entry={track,processor,needsAr};active=entry;
        await track.setProcessor(processor,true);
        if(ticket!==epoch||!current()){await reset(entry);return false;}
        onChange({videoFilter:selection,videoFilterError:''});return true;
      } catch(error) {
        let restored=error.message!=='filter_raw_restore_failed';try{await reset(active);}catch{restored=false;}
        if(ticket===epoch&&current())onChange({videoFilter:originalVideoFilter(),videoFilterError:restored?'Filter unavailable. Using Original.':'Camera processing could not recover. Turn Camera off and on to retry.'});
        return false;
      }
    });
  };
  return {apply,stop(){++epoch;const entry=active;active=null;void entry?.processor.destroy();return enqueue(async()=>{if(entry)try{await reset(entry);}catch{/* Capture owner stops raw track during privacy teardown. */}});}};
}
