import { createClient } from 'npm:@supabase/supabase-js@2.30.0';
import { AccessToken } from 'npm:livekit-server-sdk@2.19.0';
import { sources } from './core.mjs';
import { screenMeetingRequest } from './screen.mjs';

const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const response = (body: unknown,status=200) => new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok',{headers});
  if (req.method !== 'POST') return response({error:'meeting_action_invalid'},405);
  try {
    const authorization = req.headers.get('Authorization') || '';
    if (!authorization.startsWith('Bearer ')) return response({error:'authentication_required'},401);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error} = await admin.auth.getUser(authorization.slice(7));
    if (error || !data.user) return response({error:'authentication_required'},401);
    const key = Deno.env.get('LIVEKIT_API_KEY'), secret = Deno.env.get('LIVEKIT_API_SECRET');
    const url = Deno.env.get('LIVEKIT_URL') || 'wss://famoapp-5d96xq43.livekit.cloud';
    if (!key || !secret || !/^wss:\/\/[^/]+\.livekit\.cloud\/?$/.test(url)) return response({error:'meeting_media_unavailable'},503);
    const db = async (args: Record<string,unknown>) => {
      const prepared = args.p_action === 'start' && args.p_plan_id;
      const {data,error} = await admin.rpc(prepared ? 'family_meeting_prepared_start' : 'family_meeting_gateway', prepared ? {p_actor:args.p_actor,p_family_id:args.p_family_id,p_plan_id:args.p_plan_id} : args);
      if (error) throw new Error(error.message);
      return data;
    };
    const live = async (method: string,body: Record<string,unknown>,missingOK=false) => {
      const access = new AccessToken(key,secret,{ttl:60});
      access.addGrant({roomAdmin:true,room:body.room as string,roomCreate:true,roomList:true});
      const res = await fetch(`${url.replace('wss:','https:').replace(/\/$/,'')}/twirp/livekit.RoomService/${method}`,{
        method:'POST',headers:{Authorization:`Bearer ${await access.toJwt()}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000),
      });
      const result = await res.json();
      if (!res.ok) { if (missingOK && result.code === 'not_found') return null; throw new Error('meeting_media_unavailable'); }
      return result;
    };
    const screenDb = async (args: Record<string,unknown>) => {
      const {data,error}=await admin.rpc('family_meeting_screen',args);
      if(error)throw new Error(error.message);
      return data;
    };
    const sign = async ({room,identity,person,screen=false}) => {
      const access = new AccessToken(key,secret,{identity,ttl:120,name:person.name || 'Family member',metadata:JSON.stringify({role:person.role,avatar_url:person.avatar_url})});
      access.addGrant({roomJoin:true,room,canPublish:true,canSubscribe:!screen,canPublishData:false,canPublishSources:screen?[3]:sources(person.muted_by_leader),canUpdateOwnMetadata:false});
      return await access.toJwt();
    };
    const result = await screenMeetingRequest({body:await req.json(),actor:data.user.id,db,screenDb,live,sign});
    return response({...result,...(result.token?{url}:{})});
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const known = /^(meeting_audience_denied|family_membership_required|authentication_required|family_leader_required|meeting_changed|meeting_removed|meeting_target_invalid|meeting_action_invalid|meeting_plan_changed|meeting_already_active|screen_invitation_changed|screen_invitation_required|screen_already_sharing)$/;
    return response({error:known.test(message)?message:'meeting_media_unavailable'},known.test(message)?403:503);
  }
});
