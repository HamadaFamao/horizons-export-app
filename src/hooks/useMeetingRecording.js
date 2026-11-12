import {useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {callMeetingAssets} from '@/lib/familyMeetingAssets';
export default function useMeetingRecording(familyId,meetingId) {
  const [state,setState]=useState({data:null,error:null,pending:false}),controller=useRef(null);
  useEffect(()=>{
    setState({data:null,error:null,pending:false});if(!familyId||!meetingId)return;
    let alive=true,busy=false,latest=null;
    const run=async(action='recording_read',recordingId)=>{
      if(busy)return;busy=true;if(action!=='recording_read')setState(previous=>({...previous,pending:true,error:null}));
      try{const result=await callMeetingAssets(supabase,{familyId,meetingId,action,recordingId});if(alive){if(!result.url)latest=result;setState({data:latest,error:null,pending:false});}return result;}
      catch(error){if(alive)setState(previous=>({...previous,error:error.message,pending:false}));}
      finally{busy=false;}
    };
    controller.current=run;void run();
    const timer=setInterval(()=>{if(!latest?.ended||latest.recordings?.some(r=>['starting','active','stopping'].includes(r.status)))void run();},6000);
    return()=>{alive=false;controller.current=null;clearInterval(timer);};
  },[familyId,meetingId]);
  return {...state,run:(action,id)=>controller.current?.(action,id)};
}
