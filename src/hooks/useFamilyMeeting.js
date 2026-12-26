import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { watchFamilyMeeting } from '@/lib/familyMeeting';
import { callMeeting, meetingClient } from '@/lib/familyMeetingApi';
import { createMeetingMedia, emptyMedia } from '@/lib/familyMeetingMedia';
import { createMeetingScreen, emptyScreen } from '@/lib/familyMeetingScreen';

const empty = { data: null, loading: true, pending: '', error: null };
export default function useFamilyMeeting(familyId, userId) {
  const [state, setState] = useState(empty);
  const controller = useRef(null);
  const transport = useRef(null);
  const activeMeeting = useRef(null);
  const [media, setMedia] = useState(emptyMedia);
  const [screenMedia,setScreenMedia]=useState(emptyScreen);
  const [screenError,setScreenError]=useState(null);
  const [screenPending,setScreenPending]=useState(false);
  const sharing=useRef(null);
  const screenView=useRef(null);
  const screenActions=useRef(null);
  useEffect(() => {
    setState(empty);setMedia(emptyMedia);setScreenMedia(emptyScreen);setScreenError(null);setScreenPending(false);screenView.current=null;
    if (!familyId || !userId) return;
    let disposed=false,meetingId=null;
    const applyScreen=view=>{
      if(!view || (screenView.current?.checked_at && view.checked_at<screenView.current.checked_at))return;
      screenView.current=view;screenConnection.sync(view);
    };
    const requestScreen=async(action,target,grantId,quiet=false)=>{
      try {
        if(!quiet){setScreenError(null);setScreenPending(true);}
        const result=await callMeeting(supabase,{familyId,meetingId,action,target,grantId});
        if(!disposed){applyScreen(result.state?.screen);setState(previous=>({...previous,data:previous.data?{...previous.data,screen:screenView.current}:previous.data}));void controller.current?.refresh();}
        return result;
      } catch(error) {if(!disposed&&!quiet)setScreenError(error.message);throw error;}
      finally {if(!disposed&&!quiet)setScreenPending(false);}
    };
    screenActions.current=requestScreen;
    const screenConnection=createMeetingScreen({onState:value=>{if(!disposed)setScreenMedia(value);},onFinished:id=>requestScreen('screen_stop',null,id,true).catch(()=>{})});
    sharing.current=screenConnection;
    const connection=createMeetingMedia({onState:setMedia,onDisconnected:reason=>{screenConnection.stop('disconnected');if(reason!=='duplicate')void controller.current?.run('leave');else void controller.current?.refresh();}});
    transport.current=connection;
    const current = watchFamilyMeeting({ client: meetingClient(supabase), familyId, onState: value => {
      meetingId=value.data?.meeting?.id || null;
      applyScreen(value.data?.screen);
      setState({ ...value,data:value.data?{...value.data,screen:screenView.current}:value.data, familyId, userId });
      if(activeMeeting.current && (!value.data?.meeting || value.data.meeting.id!==activeMeeting.current || value.data.self?.removed)) {
        screenConnection.stop('meeting_ended',false);void connection.leave(value.data?.self?.removed?'removed':'ended');activeMeeting.current=null;
      }
      const person=value.data?.participants?.find(p=>p.user_id===userId);
      if(person)connection.setLeaderMuted(person.muted_by_leader===true);
    } });
    controller.current = current;
    return () => { disposed=true;screenConnection.dispose();sharing.current=null;screenActions.current=null;current.stop(); controller.current = null;connection.dispose();transport.current=null;activeMeeting.current=null; };
  }, [familyId, userId]);
  const current = state.familyId === familyId && state.userId === userId ? state : empty;
  const run = async (action,target,options) => {
    if(action==='leave') {sharing.current?.stop();activeMeeting.current=null;void transport.current?.leave();void controller.current?.run('leave');return true;}
    if(!await controller.current?.run(action,target,options))return false;
    if(action==='start'||action==='join') {
      const connection=transport.current;
      const connected=await connection?.connect(async()=>{
        // Skip redundant `read` round-trip when the meeting ID is already known from join/start.
        let id = controller.current?.getMeetingId?.() || null;
        if (!id) {
          const latest = await callMeeting(supabase, { familyId, action: 'read' });
          if (!latest.state?.meeting) throw new Error('meeting_changed');
          id = latest.state.meeting.id;
        }
        const credential=await callMeeting(supabase,{familyId,action:'connect',meetingId:id});
        if(transport.current===connection)activeMeeting.current=id;
        return {...credential,identity:userId};
      });
      if(!connected && transport.current===connection){activeMeeting.current=null;void controller.current?.run('leave');}
      return connected;
    }
    return true;
  };
  const screenAction=async(action,target,grantId)=>{
    if(action==='screen_stop' && screenMedia.grantId===grantId)sharing.current?.stop('stopped',false);
    try {await screenActions.current?.(action,target,grantId);return true;}catch{return false;}
  };
  const acceptScreen=()=>{setScreenError(null);return sharing.current?.accept(screenView.current?.invitation,id=>screenActions.current('screen_accept',null,id,true));};
  const shareMyScreen=()=>{setScreenError(null);return sharing.current?.accept({id:crypto.randomUUID(),provisional:true},id=>screenActions.current('screen_start_self',null,id,true));};
  return { ...current,media,screenMedia,screenError,screenPending,screenAction,acceptScreen,shareMyScreen,run,refresh:()=>controller.current?.refresh(),device:(kind,enabled)=>transport.current?.device(kind,enabled),background:value=>transport.current?.background(value),switchCamera:()=>transport.current?.switchCamera(),startAudio:()=>transport.current?.startAudio() };
}
