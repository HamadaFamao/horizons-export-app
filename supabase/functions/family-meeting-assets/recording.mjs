import {roomName} from '../family-meeting/core.mjs';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const statuses=['starting','active','stopping','ready','failed','failed','ready'];
const names={EGRESS_STARTING:0,EGRESS_ACTIVE:1,EGRESS_ENDING:2,EGRESS_COMPLETE:3,EGRESS_FAILED:4,EGRESS_ABORTED:5,EGRESS_LIMIT_REACHED:6};
export function recordingEvent(info) {
  const file=info.fileResults?.[0];
  const request=info.roomComposite||info.request?.value;
  const path=file?.filename||request?.fileOutputs?.[0]?.filepath||request?.file?.filepath;
  const parts=path?.match(/^([0-9a-f-]{36})\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.mp4$/i);
  if(!parts||!parts.slice(1).every(uuid)||info.roomName!==roomName(parts[2])||!info.egressId)return null;
  let status=statuses[typeof info.status==='number'?info.status:names[info.status]];
  if(!status)return null;
  if(status==='ready'&&!(Number(file?.size)>0))status='failed';
  return {p_recording_id:parts[3],p_egress_id:info.egressId,p_status:status,p_event_at:String(info.updatedAt||info.endedAt||info.startedAt||'0'),p_size:file?.size?String(file.size):null,p_duration:file?.duration?Number(file.duration)/1e9:null};
}
export const recordingView=(result,available)=>({available,ended:result.ended,recordings:result.recordings.map(r=>({id:r.id,status:r.status,created_at:r.created_at,finished_at:r.finished_at,duration_seconds:r.duration_seconds,size:r.size,downloadable:result.ended&&r.status==='ready'}))});
export async function meetingRecordingRequest({body,actor,db,update,live,egress,presign,available,now=Date.now}) {
  const {familyId,meetingId,recordingId=null,action='recording_read'}=body;
  if(!uuid(actor)||!uuid(familyId)||!uuid(meetingId)||!['recording_read','recording_start','recording_stop','recording_download'].includes(action)||(['recording_start','recording_stop','recording_download'].includes(action)&&!uuid(recordingId)))throw Error('meeting_action_invalid');
  let connected=null;
  const query=(op='read')=>db({p_actor:actor,p_family_id:familyId,p_meeting_id:meetingId,p_action:op,p_recording_id:recordingId,p_connected:connected});
  let result=await query(); // Canonical membership before provider calls or signed URLs.
  if(action==='recording_download'){const file=await query('download');return {url:await presign(file.path,file.name)};}
  if(['recording_start','recording_stop'].includes(action)){
    if(!available)throw Error('recording_not_configured');
    connected=((await live('ListParticipants',{room:roomName(meetingId)},true))?.participants||[]).map(p=>p.identity).filter(uuid);
    result=await query(action.slice(10));
    if(result.started){
      const record=result.recordings.find(r=>r.id===recordingId);
      // Reserve once before the external request. An ambiguous timeout is never retried blindly.
      try{const info=await egress.start(roomName(meetingId),record.storage_key);const event=recordingEvent(info);if(event)await update(event);}
      catch{throw Error('recording_start_pending');}
    }
  }
  if(available&&result.recordings.some(r=>['starting','active','stopping'].includes(r.status))){
    const list=await egress.list(roomName(meetingId));
    for(const record of result.recordings.filter(r=>['starting','active','stopping'].includes(r.status))){
      const info=list.find(info=>info.egressId===record.egress_id||recordingEvent(info)?.p_recording_id===record.id);
      if(info){
        const event=recordingEvent(info);if(event)await update(event);
        if(record.stop_requested_at&&event&&['starting','active'].includes(event.p_status)){const stopped=await egress.stop(info.egressId);const next=recordingEvent(stopped);if(next)await update(next);}
      }else if(!record.egress_id&&now()-Date.parse(record.created_at)>300000){
        await update({p_recording_id:record.id,p_egress_id:null,p_status:'failed',p_event_at:String(BigInt(now())*1000000n)});
      }
    }
    result=await query();
  }
  return recordingView(result,available);
}
