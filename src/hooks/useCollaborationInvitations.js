import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {collaboration} from '@/lib/collaboration';
export default function useCollaborationInvitations(){
 const {user}=useAuth();const [state,setState]=useState({userId:null,items:[],error:null});
 useEffect(()=>{if(!user?.id)return;let active=true,busy=false;const refresh=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true;try{const data=await collaboration('invitations');if(active)setState({userId:user.id,items:data.invitations,error:null});}catch(error){if(active)setState(s=>({...s,error}));}finally{busy=false;}};void refresh();const timer=setInterval(refresh,15000);document.addEventListener('visibilitychange',refresh);window.addEventListener('famo:collaboration',refresh);return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('famo:collaboration',refresh);};},[user?.id]);
 return {items:state.userId===user?.id?state.items:[],error:state.error,refresh:()=>window.dispatchEvent(new Event('famo:collaboration'))};
}
