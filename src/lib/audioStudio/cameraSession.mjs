export function cameraMessage(error){
 if(['NotAllowedError','SecurityError'].includes(error?.name))return 'Camera permission was denied. Allow camera access in browser settings, then try again. Your draft is unchanged.';
 if(error?.name==='NotFoundError')return 'No camera was found. Your draft is unchanged.';
 if(error?.name==='NotReadableError')return 'Camera is busy in another app. Close it and try again. Your draft is unchanged.';
 return 'Camera could not open. Try again. Your draft is unchanged.';
}
// A late permission response cannot reopen a camera after close/background/unmount.
export function createCameraSession(getUserMedia){
 let generation=0,active=null;
 function close(){generation++;active?.getTracks().forEach(t=>t.stop());active=null;}
 async function open(facing,mic){close();const own=generation;const next=await getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:720}},audio:mic?{echoCancellation:true}:false});if(own!==generation){next.getTracks().forEach(t=>t.stop());return null;}active=next;return next;}
 return {open,close};
}
