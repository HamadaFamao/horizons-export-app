import React,{useState,useRef,useEffect} from 'react';
import {acceptExportHandoff} from '@/lib/audioStudio/exportHandoff.mjs';
export default function ExportDraftHandoff({candidate,owner,draftKey,store,onAccepted}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const active=useRef(true);useEffect(()=>{active.current=true;return()=>{active.current=false;};},[owner,draftKey]);
 if(!candidate)return <details><summary>Export to draft</summary><p>A completed export can be reviewed and added to this draft here. Export is currently unavailable. Nothing is published automatically.</p></details>;
 async function accept(){if(busy)return;setBusy(true);setError('');try{const record=await acceptExportHandoff({candidate,owner,draftKey,store,isActive:()=>active.current});if(active.current)await onAccepted(record);}catch(e){if(active.current)setError(e.message);}finally{if(active.current)setBusy(false);}}
 return <section aria-label="Review exported video"><p>Ready to replace the draft video. Caption and visibility stay unchanged.</p><button type="button" disabled={busy} onClick={accept}>Use exported video in draft</button>{error&&<p role="alert">{error}</p>}<p>This does not publish your post.</p></section>;
}
