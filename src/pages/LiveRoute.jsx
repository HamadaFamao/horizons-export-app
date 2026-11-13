import React,{useEffect,useState} from 'react';
import {Navigate,useParams,useLocation} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import BroadcastPage from './BroadcastPage';
export default function LiveRoute(){
 const {t}=useTranslation();
 const location=useLocation(),{broadcastId}=useParams(),[result,setResult]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{if(location.state?.viewerFeed)return;let active=true;setResult(null);setError('');broadcast('live_resolve',{broadcastId}).then(r=>{if(active)setResult(r);}).catch(e=>{if(active)setError(broadcastMessage(e));});return()=>{active=false;};},[broadcastId,retry,location.state?.viewerFeed]);
 if(location.state?.viewerFeed)return <BroadcastPage/>;
 if(result?.channel)return <Navigate replace state={location.state} to={'/live/channel/'+result.channel.id}/>;
 if(result?.legacy)return <BroadcastPage/>;
 return <main className="broadcast-page" role="status">{error||t('s3.liveRoute.openingLive')}{error&&<button onClick={()=>setRetry(n=>n+1)}>{t('s3.liveRoute.retry')}</button>}</main>;
}
