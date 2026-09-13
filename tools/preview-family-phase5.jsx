import React,{useState,useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {LocalVideoTrack} from 'livekit-client';
import {prepareMeetingBackground} from '@/lib/familyMeetingBackground.js';
import MeetingCard from '@/components/family/MeetingCard';
import {FamilyMeetingView} from '@/components/family/FamilyMeetingRoom.jsx';
import '@/index.css';
const q=new URLSearchParams(location.search),role=q.get('role')||'leader',ar=q.has('ar');
const people=[{user_id:'leader',name:'Alex',role:'leader'},{user_id:'member',name:'Maya',role:'member'},{user_id:'moderator',name:'Noor',role:'moderator'}];
function Preview(){
 const [background,setBackground]=useState('none'),[devicePending,setDevicePending]=useState(''),[error,setError]=useState(null),[videoTrack,setVideoTrack]=useState(null),[diagnostic,setDiagnostic]=useState('Background processor not started');
 const track=useRef(null),timer=useRef(null),epoch=useRef(0);
 const [data,setData]=useState({role,can_moderate:role!=='member',can_manage:role==='moderator'&&q.has('absent'),family_name:'The Kindred Collective',meeting:{id:'fixture',title:'Weekly creative planning'},participants:people.filter(p=>!q.has('absent')||p.role!=='leader'),self:{joined:true},screen:{active:null,invitation:null,requests:q.has('request')?[{id:'request',user_id:'member',name:'Maya'}]:[]}});
 useEffect(()=>()=>{++epoch.current;clearInterval(timer.current);track.current?.stop();void track.current?.stopProcessor();},[]);
 const changeBackground=async value=>{
   const generation=++epoch.current;setDevicePending('background');setError(null);setVideoTrack(null);clearInterval(timer.current);track.current?.stop();await track.current?.stopProcessor();
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;const context=canvas.getContext('2d');let frame=0;
   const draw=()=>{frame++;context.fillStyle='#d3a963';context.fillRect(0,0,640,360);context.fillStyle='#78674d';context.fillRect(20,20,150,250);context.fillStyle='#b0c5bd';context.fillRect(460,30,140,230);context.fillStyle='#517270';context.beginPath();context.ellipse(320,350,120,140,0,0,7);context.fill();context.fillStyle='#e3baa0';context.beginPath();context.ellipse(320,150,59,76,0,0,7);context.fill();context.fillStyle='#332b29';context.beginPath();context.ellipse(320,94,60,24,0,0,7);context.fill();context.fillRect(297,148,8,6);context.fillRect(336,148,8,6);context.fillStyle='#b57467';context.fillRect(307,187,28,4);context.fillStyle='#fff';context.font='14px sans-serif';context.fillText('Synthetic camera · '+frame,18,340);};draw();timer.current=setInterval(draw,1000/20);
   const next=new LocalVideoTrack(canvas.captureStream(20).getVideoTracks()[0]);track.current=next;let processed=0;
   try{await prepareMeetingBackground(next,value,async()=>{const module=await import('@livekit/track-processors');return {...module,BackgroundProcessor:options=>module.BackgroundProcessor({...options,onFrameProcessed:stats=>{options.onFrameProcessed(stats);processed++;if(processed%10===0)setDiagnostic(value+' · '+processed+' processed frames');}})};});if(generation!==epoch.current){next.stop();await next.stopProcessor();return;}setBackground(value);setVideoTrack(next);setDiagnostic(value==='none'?'No background selected':'Processing '+value);}
   catch(error){setError(error.message==='background_unsupported'?'background_unsupported':'background_failed');setDiagnostic('Background error: '+error.message);next.stop();}
   finally{if(generation===epoch.current)setDevicePending('');}
 };
 const screenAction=async(action,target,grantId)=>{setData(previous=>{const screen={...previous.screen};if(action==='screen_request')screen.requests=[{id:'request',user_id:role,name:'Maya'}];if(['screen_decline','screen_withdraw'].includes(action)){screen.requests=[];screen.invitation=null;}if(action==='screen_approve'){screen.requests=[];screen.invitation={id:grantId,user_id:'member',name:'Maya',inviter_name:'Alex'};}if(action==='screen_invite')screen.invitation={id:'invitation',user_id:target,name:people.find(p=>p.user_id===target).name,inviter_name:'Alex'};if(action==='screen_stop')screen.active=null;return {...previous,screen};});return true;};
 const share=()=>setData(previous=>({...previous,screen:{...previous.screen,active:{id:'active',user_id:role,name:people.find(p=>p.user_id===role).name,identity:'family-screen:fixture'}}}));
 const state={data,loading:false,pending:'',error:null,run:async action=>{if(action==='end')setData(previous=>({...previous,meeting:null}));return true;},refresh:()=>{},media:{status:'connected',participants:people.filter(p=>!q.has('absent')||p.role!=='leader').map(p=>({...p,microphone:true,camera:p.user_id===role&&!!videoTrack,videoTrack:p.user_id===role?videoTrack:null})),canPlayAudio:true,background,devicePending,error,screens:[]},background:changeBackground,device:()=>{},shareMyScreen:share,acceptScreen:share,screenAction};
 if(q.has('archive'))return <div className="family-meeting" dir={ar?"rtl":"ltr"}><div className="family-meeting__room"><MeetingCard familyId="fixture" meeting={{id:'fixture',title:'Weekly creative planning',started_at:new Date().toISOString(),ended_at:new Date().toISOString(),duration_seconds:3900,participants:people,files:1,recordings:0,notes_version:1}} ar={ar} expanded/><p>Local fixture · synthetic meeting data</p></div></div>;
 return <><FamilyMeetingView family={{id:'fixture',name:'The Kindred Collective'}} userId={role} state={state} recording={{data:{available:false,recordings:[]}}} ar={ar}/><div style={{padding:20}}><strong>Local fixture · synthetic participants and camera · no real meeting</strong><p role="status">{diagnostic}</p><nav style={{display:'flex',gap:20,flexWrap:'wrap'}}><a href='/?request'>Leader requests</a><a href='/?role=member'>Member</a><a href='/?role=moderator&absent'>Moderator without Leader</a><a href='/?request&ar'>Arabic</a></nav></div></>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><Preview/></BrowserRouter>);
