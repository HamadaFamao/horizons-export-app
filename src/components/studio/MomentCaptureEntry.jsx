import React,{useState} from 'react';
import MusicRecorder from './MusicRecorder';
import DeviceCompositionEditor from './DeviceCompositionEditor';
export default function MomentCaptureEntry(props){
 const [mode,setMode]=useState(props.editorState?.composition?'photos':'record');
 const [busy,setBusy]=useState(false);
 return <><div role="group" aria-label="Moment source"><button type="button" disabled={busy} aria-pressed={mode==='record'} onClick={()=>setMode('record')}>📷 Record with music</button><button type="button" disabled={busy} aria-pressed={mode==='photos'} onClick={()=>setMode('photos')}>🖼️ Photos with music</button></div>{mode==='record'?<MusicRecorder {...props} reviewTools={false} mixOnDevice onBusyChange={setBusy}/>:<DeviceCompositionEditor initialEditorState={props.editorState} commitEditorState={props.onChange} onCommit={props.onRecorded} draftSaved={props.draftSaved} onBusyChange={setBusy}/>}</>;
}
