import React,{useCallback,useMemo,useRef,useState} from 'react';import {createRoot} from 'react-dom/client';
import {CompetitionProvider,useCompetitionQuery} from '../../../src/features/competitions/CompetitionContext';
import {useIdentityFreshness} from '../../../src/features/competitions/useIdentityFreshness';
import {redactCompetitorIdentities} from '../../../src/features/competitions/identities';
import CompetitorAvatar from '../../../src/features/competitions/CompetitorAvatar';
function App(){
 const [account,setAccount]=useState('Alice'),[tick,force]=useState(0);
 const controls=useRef({holdMetadata:false,holdMedia:false,metadata:null,media:null,hidden:false,fail:false,metadataCount:0,mediaCount:0,revoked:0});
 const load=useCallback(async()=>{
  const start=performance.now(),owner=account,c=controls.current;c.metadataCount++;force(x=>x+1);
  if(c.holdMetadata){c.holdMetadata=false;await new Promise(resolve=>c.metadata=resolve);}else await new Promise(resolve=>setTimeout(resolve,2000));
  if(c.fail)throw Error('synthetic read failed');
  return {available:true,identity_state:'available',identity_valid_until:start+30000,rows:[{user_id:owner,display_name:c.hidden?null:owner,avatar_url:c.hidden?null:'/immutable-asset.png',rank:'1',score:'1'}]};
 },[account]);
 const getPhoto=useCallback(async(src,{signal})=>{
  const c=controls.current;c.mediaCount++;force(x=>x+1);
  if(c.holdMedia){c.holdMedia=false;await new Promise(resolve=>c.media=resolve);} // Deliberately ignores cancellation to test late-result fencing.
  return await(await fetch('/fixture-avatar.png')).blob();
 },[account]);
 const adapter=useMemo(()=>({getCompetitorAvatar:getPhoto}),[getPhoto]);
 const query=useCompetitionQuery(load,'owner:'+account),fresh=useIdentityFreshness(query),board=query.data?.identity_state&&!fresh?redactCompetitorIdentities(query.data):query.data,row=board?.rows[0];
 return <CompetitionProvider adapter={adapter}><h1>LOCAL PRESENTATION TEST — NO AUTHORITY</h1>
  <p>Account: <span data-testid="account">{account}</span></p><p data-testid="refresh-state">{query.refreshing?'refreshing':'ready'}</p>
  <p data-testid="counts">{controls.current.metadataCount}:{controls.current.mediaCount}</p>
  <p data-testid="row-name">{row?.display_name||'Competitor'}</p><p data-testid="score">{row?.score||'no score'}</p>
  {row&&<CompetitorAvatar name={row.display_name||'Competitor'} src={row.avatar_url} revision={query.data.identity_valid_until}/>}
  <button onClick={()=>controls.current.holdMetadata=true}>Hold next metadata</button>
  <button onClick={()=>controls.current.holdMedia=true}>Hold next media</button>
  <button onClick={()=>{controls.current.metadata?.();controls.current.metadata=null;}}>Release metadata</button>
  <button onClick={()=>{controls.current.media?.();controls.current.media=null;}}>Release media</button>
  <button onClick={()=>controls.current.hidden=true}>Hide identity</button>
  <button onClick={()=>controls.current.fail=true}>Fail metadata</button>
  <button onClick={()=>setAccount(account==='Alice'?'Bob':'Alice')}>Switch account</button>
  <button onClick={query.refresh}>Refresh</button>
 </CompetitionProvider>;
}
createRoot(document.getElementById('root')).render(<App/>);
