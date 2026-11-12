// Only a UI coordinator. The server owns admission, generation and retirement.
let promptHandler=null;
export function registerLiveSwitchPrompt(handler){promptHandler=handler;return()=>{if(promptHandler===handler)promptHandler=null;};}
export async function confirmLiveSwitch(context,destination){
 if(!promptHandler)throw Error('broadcast_context_conflict');
 return promptHandler(context,destination);
}
