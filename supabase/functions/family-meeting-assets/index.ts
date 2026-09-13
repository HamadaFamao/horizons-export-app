import {createClient} from 'npm:@supabase/supabase-js@2.30.0';
import {meetingFilesRequest} from './core.mjs';
import {completionRequest} from './completion.mjs';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers});
  if(req.method!=='POST')return response({error:'meeting_action_invalid'},405);
  try{
    const auth=req.headers.get('authorization')||'';
    if(!auth.startsWith('Bearer '))return response({error:'authentication_required'},401);
    const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await admin.auth.getUser(auth.slice(7));
    if(error||!data.user)return response({error:'authentication_required'},401);
    const body=await req.json();
    const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Error(error.message);return data;};
    if(body.action==='archive_delete'||String(body.action).startsWith('temporary_'))return response(await completionRequest({body,actor:data.user.id,rpc,remove:async(paths:string[])=>{const {error}=await admin.storage.from('family-meeting-files').remove(paths);if(error)throw Error('meeting_delete_incomplete');}}));
    if(String(body.action).startsWith('recording_')){
      // Storage approval is pending. This deployment cannot start Egress or send
      // credentials to a provider. Only the authorized availability read is exposed.
      if(body.action!=='recording_read')throw Error('recording_not_configured');
      const {data:status,error}=await admin.rpc('family_meeting_recordings_api',{p_actor:data.user.id,p_family_id:body.familyId,p_meeting_id:body.meetingId});
      if(error)throw Error(error.message);
      await rpc('family_meeting_collaboration_api',{p_actor:data.user.id,p_family_id:body.familyId,p_meeting_id:body.meetingId,p_action:'card'});
      return response({available:false,ended:status.ended,recordings:status.recordings.map(r=>({id:r.id,created_at:r.created_at,status:r.status,downloadable:false}))});
    }
    const db=async(args:Record<string,unknown>)=>{const {data,error}=await admin.rpc('family_meeting_files_api',args);if(error)throw Error(error.message);return data;};
    const bucket=admin.storage.from('family-meeting-files');
    const storage={download:async(path:string,name:string)=>{const {data,error}=await bucket.createSignedUrl(path,60,{download:name});if(error)throw Error('meeting_file_unavailable');return data.signedURL||data.signedUrl;},remove:async(path:string)=>{const {error}=await bucket.remove([path]);if(error)throw Error('meeting_file_unavailable');}};
    const collaboration=async(args:Record<string,unknown>)=>{const {data,error}=await admin.rpc('family_meeting_collaboration_api',args);if(error)throw Error(error.message);return data;};
    return response(await meetingFilesRequest({body,actor:data.user.id,db,storage,collaboration}));
  }catch(error){const message=error instanceof Error?error.message:'';const known=/^(meeting_audience_denied|meeting_archive_only|meeting_delete_incomplete|recording_premium_required|meeting_editor_required|meeting_notes_invalid|authentication_required|family_membership_required|family_leader_required|meeting_changed|meeting_removed|meeting_join_required|meeting_file_invalid|meeting_files_full|meeting_file_changed|meeting_file_incomplete|meeting_action_invalid|recording_not_configured|recording_changed|recording_not_ready|recording_start_pending|recording_unavailable)$/;return response({error:known.test(message)?message:'meeting_file_unavailable'},known.test(message)?403:503);}
});
