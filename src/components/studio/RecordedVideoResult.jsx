import React,{useEffect,useState} from 'react';
import {recordedDraftStage} from '../../lib/audioStudio/recordedDraftStage.mjs';
export default function RecordedVideoResult({file,initialEditorState,commitEditorState,draftSaved,previewOnly=true,streamlined=false}){
 const [url,setUrl]=useState(''),[error,setError]=useState('');
 useEffect(()=>{const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u);},[file]);
 const composing=initialEditorState?.draftStage==='compose';
 async function move(){setError('');try{await commitEditorState(recordedDraftStage(initialEditorState,file,composing?'studio':'compose'));}catch(e){setError('Draft not ready — your video and text are kept. Save draft, then try again.');}}
 if(streamlined)return <details><summary>⬇ Download video</summary><div className="moment-extra"><a href={url} download={file.name||'famo-recorded.webm'} className="studio-download">Download recorded video</a><p>Music is included. Your original recording stays in this draft until you publish.</p></div></details>;
 return <section aria-label="Video with recorded music"><h3>{composing?'Review your post':'Your recorded video'}</h3><p>{composing?'Check your caption and privacy below. Nothing has been published.':'Music is already included. Your caption and privacy will stay with this video.'}</p><button type="button" disabled={!draftSaved||!commitEditorState} onClick={move}><span aria-hidden="true">{composing?'↩':'✓'}</span> {composing?'Back to studio':'Use video in post draft'}</button>{error&&<p role="alert">{error}</p>}<p><a href={url} download={file.name||'famo-recorded.webm'} className="studio-download"><span aria-hidden="true">⬇️</span> Download recorded video</a></p><p>{previewOnly?"Preview · Publishing disabled":"Nothing is published until you press Publish Post."}</p></section>;
}


