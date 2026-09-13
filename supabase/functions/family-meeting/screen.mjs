import { meetingRequest, roomName } from './core.mjs';

export const SCREEN_PREFIX = 'family-screen:';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const actions = new Set(['screen_invite','screen_accept','screen_decline','screen_stop','screen_request','screen_withdraw','screen_approve','screen_start_self']);

// A screen-only connection can be revoked without interrupting the presenter's audio.
export async function screenMeetingRequest({body,actor,db,screenDb,live,sign}) {
  const isScreen = actions.has(body.action);
  if ((String(body.action).startsWith('screen_') && !isScreen)
    || (isScreen && (!uuid(body.meetingId) || (body.action==='screen_invite' ? !uuid(body.target) : body.action!=='screen_request' && !uuid(body.grantId))))) throw new Error('meeting_action_invalid');
  let connected = [], screens = [];
  const query = (action='read',extra={}) => screenDb({p_actor:actor,p_family_id:body.familyId,p_action:action,p_meeting_id:body.meetingId || null,p_target:body.target || null,p_grant_id:body.grantId || null,p_connected:connected,p_screens:screens,...extra});
  async function flush(result) {
    // Never issue another presenter token while a previous revocation is outstanding.
    for(let attempt=0; result.jobs.length && attempt<5; attempt++) {
      const ack=[];
      for(const job of result.jobs) {
        await live('RemoveParticipant',{room:roomName(job.meeting_id),identity:job.identity,revokeTokenTs:Math.floor(Date.now()/1000)+30},true);
        ack.push(job.id);
      }
      result=await query('read',{p_ack:ack});
    }
    if(result.jobs.length)throw new Error('meeting_media_unavailable');
    const {jobs:_,...view}=result;
    return view;
  }
  const syncScreens=async(state,roster)=>{
    const permitted=new Set(state.participants.map(p=>p.user_id));
    connected=roster.map(p=>p.identity).filter(id=>uuid(id)&&permitted.has(id));
    screens=roster.filter(p=>p.identity.startsWith(SCREEN_PREFIX) && p.tracks?.some(t=>t.source===3||t.source==='SCREEN_SHARE')).map(p=>p.identity.slice(SCREEN_PREFIX.length)).filter(uuid);
    return flush(await query());
  };
  const result=await meetingRequest({body:isScreen?{familyId:body.familyId,action:'read',meetingId:body.meetingId}:body,actor,db,live,sign,syncScreens});
  if(!isScreen)return result;
  if(result.state.meeting?.id!==body.meetingId)throw new Error('meeting_changed');
  if(['screen_invite','screen_approve','screen_start_self'].includes(body.action) && result.state.role==='moderator' && !connected.includes(actor))throw new Error('family_leader_required');
  const screen=await flush(await query(body.action.slice(7)));
  const state={...result.state,screen};
  if(!['screen_accept','screen_start_self'].includes(body.action))return {state};
  const grant=screen.active;
  if(grant?.id!==body.grantId || grant.user_id!==actor)throw new Error('screen_invitation_changed');
  const token=await sign({room:roomName(body.meetingId),identity:grant.identity,person:{name:grant.name},screen:true});
  const latest=await flush(await query());
  if(latest.active?.id!==grant.id || latest.active.user_id!==actor)throw new Error('screen_invitation_changed');
  return {state:{...state,screen:latest},token,identity:grant.identity};
}
