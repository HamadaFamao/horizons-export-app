import {supabase} from '@/lib/supabaseClient';
import {createPublicationReceiptAdapter} from '@/lib/audioStudio/publicationReceipt.mjs';
const defaultPublicationAdapter=createPublicationReceiptAdapter(supabase,{moments:import.meta.env?.VITE_MOMENTS_CLASSIFICATION==='1'});
import RecordedVideoResult from './RecordedVideoResult';

import './compact-studio.css';
import React,{useEffect,useRef,useState,useCallback} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import PostUploader from '@/components/PostUploader';
import MomentCaptureEntry from './MomentCaptureEntry';
import DeviceCompositionEditor from './DeviceCompositionEditor';

import {resolvedDraftOwner} from '@/lib/audioStudio/launchPolicy.mjs';
import {createDeviceAudioAdapter} from '@/lib/audioStudio/deviceAdapter.mjs';
import {createDraftSession} from '@/lib/audioStudio/draftSession.mjs';
import {readDraft,writeDraft} from '@/lib/audioStudio/draftStore.mjs';
const db='famo-account-studio-drafts-v1';
const store={read:key=>readDraft(db,key),write:(key,data,revision)=>writeDraft(data,revision,db,key)};
function Workspace({owner,publishEnabled,publicationAdapter}){
 const [initial,setInitial]=useState(null),[loaded,setLoaded]=useState(false),[status,setStatus]=useState({saved:false}),session=useRef();const [adapter]=useState(createDeviceAudioAdapter);
 useEffect(()=>{setLoaded(false);let alive=true;const s=createDraftSession({accountId:owner,draftId:'launch-video',store,onState:setStatus});session.current=s;s.load().then(d=>{if(alive){setInitial(d);setLoaded(true);}}).catch(e=>{if(alive)setStatus({saved:false,error:e.message});});const warn=e=>{if(s.dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{alive=false;window.removeEventListener('beforeunload',warn);void s.close().catch(()=>{});adapter.dispose();};},[owner,adapter]);
 const change=useCallback(data=>session.current.change(data),[]);
 return <section className="compact-studio moment-editor" aria-label="Account studio draft"><header className="studio-draft-heading"><span className="studio-eyebrow">FAMO STUDIO</span><h2>Create a moment</h2></header><details><summary>About this draft</summary><p>Saved for your signed-in account on this device. Drafts do not sync between devices.</p><p>Record with music from your device, then review your caption and privacy before sharing.</p></details><div className="moment-save-row"><p role="status">{status.error?'Draft not saved — keep this page open':status.saved?'Saved on this device':'Loading or saving draft…'}</p>{status.error&&<p role="alert">{status.error}</p>}<button type="button" disabled={!loaded} onClick={()=>void session.current.retry().catch(()=>{})}><span aria-hidden="true">💾</span> Save draft</button></div>{loaded&&<PostUploader momentLayout publicationAdapter={publicationAdapter} localReview={!publishEnabled} initialType="video" localDraft={initial} onLocalDraftChange={change} localDraftSaved={status.saved} renderRecorder={p=><MomentCaptureEntry {...p}/>} renderMediaEditor={p=>p.initialEditorState?.embeddedAudio?<RecordedVideoResult streamlined {...p} previewOnly={!publishEnabled} file={p.sourceFile}/>:<DeviceCompositionEditor key={p.sourceFile.name+':'+p.sourceFile.size} {...p}/>}/>}</section>;
}
export default function AccountStudioDraft({publishEnabled=false,publicationAdapter=defaultPublicationAdapter}){const auth=useAuth(),owner=resolvedDraftOwner(auth);if(auth.loading||auth.isHydrating)return <p role="status">Getting your account ready…</p>;if(!owner)return <p><a href="/auth">Sign in</a> to open your saved studio draft.</p>;return <Workspace key={owner} owner={owner} publishEnabled={publishEnabled} publicationAdapter={publicationAdapter}/>;}





