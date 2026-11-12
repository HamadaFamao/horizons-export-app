export async function callMeeting(client, body) {
  const result = await client.functions.invoke('family-meeting',{body,timeout:25000});
  if(result.error){
    let message='meeting_media_unavailable';
    try { message=(await result.error.context?.json())?.error || message; } catch { /* Network errors have no JSON body. */ }
    throw new Error(message);
  }
  if(result.data?.error)throw new Error(result.data.error);
  return result.data;
}
export const meetingClient = client => ({rpc:async (_name,args)=>{
  try {const result=await callMeeting(client,{familyId:args.p_family_id,action:args.p_action,meetingId:args.p_meeting_id,target:args.p_target_user_id,...(args.p_plan_id?{planId:args.p_plan_id}:{})});return {data:result.state,error:null};}
  catch(error){return {data:null,error};}
}});
