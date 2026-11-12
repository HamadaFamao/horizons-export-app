import {loadAvatarOriginal} from './profileAvatar.js';

// Integration contract only. No endpoint or production adapter is installed.
// transport must enforce actor/preference/revision again on the server when
// delivering bytes; these client checks are not an authorization boundary.
export function createProfileAvatarService({actorId,getActorId,transport}) {
  if(!actorId || typeof getActorId!=='function' || !transport) throw Error('Avatar service unavailable.');
  const assertActor=async()=>{
    if(await getActorId()!==actorId) throw Error('Your account changed. Reopen the profile.');
  };
  const validate=(record,userId)=>{
    if(record?.userId!==userId || record.actorId!==actorId || typeof record.revision!=='string' || !record.revision ||
      record.enforced!==true || typeof record.canEnlarge!=='boolean' ||
      typeof record.canEdit!=='boolean' || record.delivery!=='authorized-stream' ||
      (record.canEdit && userId!==actorId)) throw Error('Profile photo service is not ready.');
    return record;
  };
  const read=async userId=>{
    await assertActor();
    const record=validate(await transport.readManifest({userId}),userId);
    await assertActor();return record;
  };
  let profiles={};
  const listeners=new Set(),generations=new Map();
  const advance=userId=>{const next=(generations.get(userId)||0)+1;generations.set(userId,next);return next;};
  const install=record=>{
    const {userId,revision}=record;
    const media={canEdit:record.canEdit,manifest:{enforced:true,avatar:{canEnlarge:record.canEnlarge,delivery:record.delivery}}};
    media.loadOriginal=async()=>{
      // Fresh metadata before every open; an outdated revision requires reload.
      const fresh=await read(userId);
      if(!fresh.canEnlarge || fresh.revision!==revision) throw Error('Profile photo changed or opening is disabled. Reopen the profile.');
      const blob=await transport.readOriginal({userId,expectedRevision:revision,cache:'no-store'});
      await assertActor();
      // Re-check after delivery so a denied preference cannot display new bytes.
      const after=await read(userId);
      if(!after.canEnlarge || after.revision!==revision) throw Error('Profile photo changed or opening is disabled.');
      return loadAvatarOriginal({...media,loadOriginal:async()=>blob});
    };
    profiles={...profiles,[userId]:media};
    for(const listener of listeners)listener();
    return media;
  };
  return {
    actorId,
    get profiles(){return profiles;},
    getSnapshot:()=>profiles,
    subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);},
    refresh:async userId=>{
      const ticket=advance(userId),record=await read(userId);
      if(generations.get(userId)!==ticket)throw Error('Profile request superseded.');
      return install(record);
    },
    savePreference:async(userId,enabled)=>{
      if(userId!==actorId || typeof enabled!=='boolean') throw Error('Only the owner can change this setting.');
      const ticket=advance(userId);
      const current=await read(userId);
      if(!current.canEdit) throw Error('Profile photo setting unavailable.');
      const next=validate(await transport.savePreference({userId,enabled,expectedRevision:current.revision}),userId);
      await assertActor();
      if(next.canEnlarge!==enabled || next.revision===current.revision) throw Error('Setting save could not be confirmed. Reload the profile.');
      if(generations.get(userId)!==ticket)throw Error('Setting response superseded. Reload the profile.');
      install(next);return next;
    },
  };
}
