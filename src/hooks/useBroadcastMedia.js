import {useEffect,useRef,useState,useCallback} from 'react';
import {Room,RoomEvent,Track} from 'livekit-client';
import {createBroadcastMedia} from '@/lib/broadcastMedia';
export default function useBroadcastMedia(){
 const controller=useRef(null),[state,setState]=useState({status:'idle',tracks:[],mic:false,camera:false,audio:true,error:''});
 useEffect(()=>{const c=createBroadcastMedia({Room,RoomEvent,Track,document,onChange:patch=>setState(s=>({...s,...patch}))});controller.current=c;return()=>{c.dispose();if(controller.current===c)controller.current=null;};},[]);
 return {...state,connect:useCallback(c=>controller.current?.connect(c),[]),leave:useCallback(()=>controller.current?.disconnect(),[]),device:useCallback((k,v)=>controller.current?.device(k,v),[]),switchCamera:useCallback(()=>controller.current?.switchCamera(),[]),startAudio:useCallback(()=>controller.current?.startAudio(),[])};
}
