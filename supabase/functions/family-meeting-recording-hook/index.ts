import {WebhookReceiver} from 'npm:livekit-server-sdk@2.19.0';
import {createClient} from 'npm:@supabase/supabase-js@2.30.0';
import {recordingEvent} from '../family-meeting-assets/recording.mjs';
// This endpoint uses LiveKit's JWT + SHA256 body verification, not a user JWT.
Deno.serve(async req=>{
  if(req.method!=='POST')return new Response(null,{status:405});
  let event;
  try{
    const key=Deno.env.get('LIVEKIT_API_KEY'),secret=Deno.env.get('LIVEKIT_API_SECRET');
    if(!key||!secret)return new Response(null,{status:503});
    const receiver=new WebhookReceiver(key,secret);
    event=await receiver.receive(await req.text(),req.headers.get('authorization')||'');
  }catch{return new Response(null,{status:401});}
  if(!['egress_started','egress_updated','egress_ended'].includes(event.event)||!event.egressInfo)return new Response('ok');
  const args=recordingEvent(event.egressInfo);
  if(!args)return new Response('ok');
  const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {error}=await admin.rpc('family_meeting_recording_update',args);
  return new Response(error?'retry':'ok',{status:error?503:200});
});
