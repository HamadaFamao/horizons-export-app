// Synthetic streams and in-memory RPC fixtures; never opens a real meeting.
import React,{useState,useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {MeetingPreparationForm} from '@/components/family/MeetingPreparationForm';
import {FamilyMeetingView} from '@/components/family/FamilyMeetingRoom';
import MeetingCard from '@/components/family/MeetingCard';
import useTemporaryMeetingRecording from '@/hooks/useTemporaryMeetingRecording';
import '@/index.css';
const q=new URLSearchParams(location.search),ar=q.has('ar'),id='00000000-0000-4000-8000-000000000001';
const people=[{id:'leader',user_id:'leader',name:'Alex',role:'leader'},{id:'member',user_id:'member',name:'Maya',role:'member'},{id:'moderator',user_id:'moderator',name:'Noor',role:'moderator'}];
function Preview(){
 const [joined,setJoined]=useState(false),[tracks,setTracks]=useState([]),[result,setResult]=useState(''),[deleted,setDeleted]=useState(false);
 const resources=useRef(null);
 const start=async()=>{
  const ctx=new AudioContext();await ctx.resume();const oscillator=ctx.createOscillator(),out=ctx.createMediaStreamDestination();oscillator.frequency.value=330;oscillator.connect(out);oscillator.start();
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;const drawing=canvas.getContext('2d');let frame=0;
  const paint=()=>{drawing.fillStyle=frame++%2?'#598bb0':'#b49d73';drawing.fillRect(0,0,640,360);drawing.fillStyle='#fff';drawing.font='32px sans-serif';drawing.fillText('Synthetic camera '+frame,40,180);};paint();
  const timer=setInterval(paint,100),stream=canvas.captureStream(12);
  const wrap=track=>({mediaStreamTrack:track,attach(element){element.srcObject=new MediaStream([track]);},detach(element){element.srcObject=null;}});
  setTracks([wrap(stream.getVideoTracks()[0]),wrap(out.stream.getAudioTracks()[0])]);resources.current={ctx,oscillator,timer,stream};setJoined(true);
 };
 const leave=()=>{setJoined(false);const r=resources.current;if(r){clearInterval(r.timer);r.stream.getTracks().forEach(t=>t.stop());r.oscillator.stop();void r.ctx.close();resources.current=null;}setTracks([]);};
 useEffect(()=>()=>{const r=resources.current;if(r){clearInterval(r.timer);r.stream.getTracks().forEach(t=>t.stop());r.oscillator.stop();void r.ctx.close();}},[]);
 const state={data:{role:'leader',can_manage:true,can_moderate:true,meeting:{id,title:'Creative weekly planning'},participants:people,self:{joined},screen:{active:tracks[0]?{id:'screen',identity:'screen',name:'Maya',user_id:'member'}:null}},loading:false,pending:'',media:{status:joined?'connected':'idle',participants:people.map(p=>({...p,microphone:joined,camera:joined,videoTrack:tracks[0],audioTrack:tracks[1]})),screens:tracks[0]?[{identity:'screen',track:tracks[0]}]:[],canPlayAudio:true},run:async action=>{if(action==='join')await start();if(action==='leave'||action==='end')leave();return true;},refresh(){},device(){},screenAction(){},shareMyScreen(){},background(){}};
 const recording=useTemporaryMeetingRecording(id,'leader',state);
 if(q.has('form'))return <div className="family-meeting"><div className="meeting-preparation-dialog" style={{maxWidth:600,margin:'auto',padding:24}}><h1>Prepare a meeting</h1><MeetingPreparationForm members={people} ar={ar} onSubmit={v=>setResult(JSON.stringify(v))} onClose={()=>setResult('Cancelled')}/><output style={{overflowWrap:'anywhere'}}>{result}</output></div></div>;
 if(q.has('archive'))return <div className="family-meeting" dir={ar?'rtl':'ltr'}><div className="family-meeting__room">{deleted?<p>Meeting deleted</p>:<MeetingCard expanded familyId={id} meeting={{id,title:'Creative weekly planning',started_at:new Date().toISOString(),ended_at:new Date().toISOString(),duration_seconds:3600,participants:people,files:1,notes_version:1,recordings:0,can_delete:true}} ar={ar} onDeleted={()=>setDeleted(true)}/>}</div></div>;
 return <><FamilyMeetingView family={{id,name:'Kindred Collective'}} userId="leader" state={state} recording={recording} ar={ar}/><output style={{position:'fixed',top:0,left:0,fontSize:10}}>Synthetic fixture · {recording.local.status} · {recording.local.bytes||0} bytes</output></>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><Preview/></BrowserRouter>);
