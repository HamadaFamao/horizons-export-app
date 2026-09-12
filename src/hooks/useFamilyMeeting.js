import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { watchFamilyMeeting } from '@/lib/familyMeeting';
import { callMeeting, meetingClient } from '@/lib/familyMeetingApi';
import { createMeetingMedia, emptyMedia } from '@/lib/familyMeetingMedia';

const empty = { data: null, loading: true, pending: '', error: null };
export default function useFamilyMeeting(familyId, userId) {
  const [state, setState] = useState(empty);
  const controller = useRef(null);
  const transport = useRef(null);
  const activeMeeting = useRef(null);
  const [media, setMedia] = useState(emptyMedia);
  useEffect(() => {
    setState(empty);
    if (!familyId || !userId) return;
    const connection=createMeetingMedia({onState:setMedia,onDisconnected:reason=>{if(reason!=='duplicate')void controller.current?.run('leave');else void controller.current?.refresh();}});
    transport.current=connection;
    const current = watchFamilyMeeting({ client: meetingClient(supabase), familyId, onState: value => {
      setState({ ...value, familyId, userId });
      if(activeMeeting.current && (!value.data?.meeting || value.data.meeting.id!==activeMeeting.current || value.data.self?.removed)) {
        void connection.leave(value.data?.self?.removed?'removed':'ended');activeMeeting.current=null;
      }
      const person=value.data?.participants?.find(p=>p.user_id===userId);
      if(person)connection.setLeaderMuted(person.muted_by_leader===true);
    } });
    controller.current = current;
    return () => { current.stop(); controller.current = null;connection.dispose();transport.current=null;activeMeeting.current=null; };
  }, [familyId, userId]);
  const current = state.familyId === familyId && state.userId === userId ? state : empty;
  const run = async (action,target,options) => {
    if(action==='leave') {activeMeeting.current=null;void transport.current?.leave();void controller.current?.run('leave');return true;}
    if(!await controller.current?.run(action,target,options))return false;
    if(action==='start'||action==='join') {
      const connection=transport.current;
      const connected=await connection?.connect(async()=>{
        // Read again after Start so the new meeting ID comes from the server.
        const latest=await callMeeting(supabase,{familyId,action:'read'});
        if(!latest.state?.meeting)throw new Error('meeting_changed');
        const id=latest.state.meeting.id;
        const credential=await callMeeting(supabase,{familyId,action:'connect',meetingId:id});
        if(transport.current===connection)activeMeeting.current=id;
        return {...credential,identity:userId};
      });
      if(!connected && transport.current===connection){activeMeeting.current=null;void controller.current?.run('leave');}
      return connected;
    }
    return true;
  };
  return { ...current,media,run,refresh:()=>controller.current?.refresh(),device:(kind,enabled)=>transport.current?.device(kind,enabled),startAudio:()=>transport.current?.startAudio() };
}
