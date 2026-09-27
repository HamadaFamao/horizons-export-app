import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {connectionCommand,connectionError,watchConnections} from '@/lib/connections';
export default function useConnectionStats(profileId){
 const {user}=useAuth(),[stats,setStats]=useState(null),[error,setError]=useState(''),refreshRef=useRef(()=>{});
 useEffect(()=>{
  let active=true,busy=false,dirty=false,stop,timer;setStats(null);setError('');
  const refresh=async()=>{if(!active||!profileId||!user?.id)return;if(busy){dirty=true;return;}busy=true;
   try{const data=await connectionCommand('stats',{profileId});if(active){setStats(data);setError('');if(!stop)stop=watchConnections([user.id,data.user_id],refresh);}}
   catch(e){if(active)setError(connectionError(e));}
   finally{busy=false;if(active&&dirty){dirty=false;timer=setTimeout(refresh,100);}}
  };const recover=()=>{if(!document.hidden&&!stop)void refresh();};refreshRef.current=refresh;void refresh();window.addEventListener('online',recover);document.addEventListener('visibilitychange',recover);return()=>{active=false;clearTimeout(timer);stop?.();window.removeEventListener('online',recover);document.removeEventListener('visibilitychange',recover);};
 },[profileId,user?.id]);
 return {stats,error,refresh:()=>refreshRef.current()};
}
