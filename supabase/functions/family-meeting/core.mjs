export const ROOM_PREFIX = 'famo-family-meeting-';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const allowed = new Set(['read','start','join','leave','heartbeat','mute','remove','end','connect']);
export const roomName = id => { if (!uuid(id)) throw new Error('meeting_changed'); return ROOM_PREFIX + id; };
export const sources = muted => muted ? [1] : [1,2]; // LiveKit CAMERA, MICROPHONE. No screen/data publishing.

// Dependencies are injected so authorization and delivery failures can be tested.
export async function meetingRequest({ body, actor, db, live, sign, syncScreens }) {
  if (!uuid(actor)) throw new Error('authentication_required');
  const { familyId, action = 'read', meetingId = null, target = null, planId = null } = body;
  if (!uuid(familyId) || !allowed.has(action) || (meetingId !== null && !uuid(meetingId)) || (target !== null && !uuid(target)) || (planId !== null && (!uuid(planId) || action !== 'start'))) throw new Error('meeting_action_invalid');
  let connected = null;
  const query = (op, extra = {}) => db({p_actor:actor,p_family_id:familyId,p_action:op,p_meeting_id:meetingId,p_target_user_id:target,p_connected:connected,...(op==='start' && planId ? {p_plan_id:planId} : {}),...extra});
  let result = await query('read'); // Canonical membership before any LiveKit operation.
  async function deliver(jobs) {
    const ack = [];
    for (const job of jobs) {
      const room = roomName(job.meeting_id);
      if (job.action === 'mute') {
        for (const identity of job.targets) {
          const person = await live('GetParticipant',{room,identity},true);
          if (person) {
            await live('UpdateParticipant',{room,identity,permission:{canPublish:true,canSubscribe:true,canPublishData:false,canPublishSources:sources(true),canUpdateMetadata:false}});
            for (const track of person.tracks || []) if (track.source === 'MICROPHONE' || track.source === 2) await live('MutePublishedTrack',{room,identity,trackSid:track.sid,muted:true},true);
          }
        }
      } else {
        // Cloud's explicit cutoff also revokes tokens for disconnected users.
        for (const identity of job.targets) await live('RemoveParticipant',{room,identity,revokeTokenTs:Math.floor(Date.now()/1000)+30},true);
        if (job.action === 'end') await live('DeleteRoom',{room},true);
      }
      ack.push(job.id);
    }
    return ack;
  }
  let ack = await deliver(result.jobs);
  if (ack.length) result = await query('read',{p_ack:ack});
  // No client presence claim can grant moderator authority. Resolve a fresh roster
  // before a mutation; a disconnected moderator cannot manage an active room.
  const before = result.state.meeting;
  if(action!=='read'||!before){
    connected = before ? ((await live('ListParticipants',{room:roomName(before.id)},true))?.participants || []).map(p=>p.identity).filter(uuid) : [];
    result = await query('read');
  }
  if (action !== 'read') {
    if (['start','end','mute','remove'].includes(action) && result.state.role !== 'leader' && (!( ['mute','remove'].includes(action) ? result.state.can_moderate : result.state.can_manage) || (before && !connected.includes(actor)))) throw new Error('family_leader_required');
    if (action === 'start') await live('ListRooms',{names:[]}); // Verify configuration before creating an active meeting.
    result = await query(action === 'connect' ? 'join' : action);
    ack = await deliver(result.jobs);
    if (ack.length) result = await query('read',{p_ack:ack});
  }
  let state = result.state;
  if (state.meeting) {
    const room = roomName(state.meeting.id);
    const roster = (await live('ListParticipants',{room},true))?.participants || [];
    connected = roster.map(p=>p.identity).filter(uuid);
    result = await query('sync',{p_meeting_id:state.meeting.id,p_connected:roster.map(p=>p.identity).filter(uuid)});
    state = result.state;
    if (!state.meeting || roomName(state.meeting.id) !== room) throw new Error('meeting_changed');
    if (syncScreens) state = {...state,screen:await syncScreens(state,roster)};
    // Removed/departed Family members must not retain a media connection.
    const permitted = new Map(state.participants.map(p=>[p.user_id,p]));
    for (const person of roster) {
      const member = permitted.get(person.identity);
      if (!member && person.identity !== state.screen?.active?.identity && person.kind!==2 && person.kind!=='EGRESS') await live('RemoveParticipant',{room,identity:person.identity,...(action==='leave'&&person.identity===actor?{}:{revokeTokenTs:Math.floor(Date.now()/1000)+30})},true);
      else if (member?.muted_by_leader && (person.permission?.canPublishSources || []).some(s=>s === 2 || s === 'MICROPHONE')) {
        await live('UpdateParticipant',{room,identity:person.identity,permission:{canPublish:true,canSubscribe:true,canPublishData:false,canPublishSources:sources(true),canUpdateMetadata:false}},true);
        for (const track of person.tracks || []) if (track.source === 2 || track.source === 'MICROPHONE') await live('MutePublishedTrack',{room,identity:person.identity,trackSid:track.sid,muted:true},true);
      }
    }
    const joining = ['start','join','connect'].includes(action);
    const connectedIds = new Set(roster.map(p=>p.identity));
    state = {...state,self:{...state.self,joined:state.self.joined && (connectedIds.has(actor)||joining)},participants:state.participants.filter(p=>connectedIds.has(p.user_id)||(joining&&p.user_id===actor)).map(p=>({...p,connection:connectedIds.has(p.user_id)?'connected':'connecting'}))};
    if (action === 'connect') {
      const person = permitted.get(actor);
      if (!state.self.joined || !person) throw new Error('meeting_removed');
      const token = await sign({room,identity:actor,person});
      // No credential is returned after a concurrent end/removal/ownership change.
      const latest = (await query('read')).state;
      if (latest.meeting?.id !== state.meeting.id || !latest.self.joined) throw new Error('meeting_changed');
      if (latest.participants.find(p=>p.user_id===actor)?.muted_by_leader !== person.muted_by_leader) throw new Error('meeting_changed');
      return {state,token};
    }
  } else {
    if (syncScreens) state = {...state,screen:await syncScreens(state,[])};
    if (action === 'connect') throw new Error('meeting_changed');
  }
  return {state};
}
