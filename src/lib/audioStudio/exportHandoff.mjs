import {VIDEO_MAX_BYTES} from './videoLimits.mjs';
// Local handoff contract. Receipt must come from the trusted export adapter, not UI/URL input.
export async function prepareExportHandoff({owner,draftKey,revision,job,file}){
 if(!owner||!draftKey||!Number.isInteger(revision)||revision<1)throw Error('Saved account draft required');
 if(typeof job?.id!=='string'||!job.id||job?.state!=='ready'||job.owner!==owner||job.draftKey!==draftKey||job.draftRevision!==revision)throw Error('Export does not belong to this draft revision');
 if(!(file instanceof Blob)||file.type!=='video/mp4'||!file.size||file.size>VIDEO_MAX_BYTES||job.bytes!==file.size)throw Error('Invalid export file');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==job.sha256)throw Error('Export checksum mismatch');
 return Object.freeze({owner,draftKey,revision,jobId:job.id,file,sha256:hash});
}
export async function acceptExportHandoff({candidate,owner,draftKey,store,isActive=()=>true}){
 if(!isActive()||owner!==candidate.owner||draftKey!==candidate.draftKey)throw Error('Account or draft changed');
 const saved=await store.read(draftKey);
 if(!isActive())throw Error('Draft closed');
 if(saved?.data?.exportReceipt?.jobId===candidate.jobId&&saved.data.exportReceipt.sha256===candidate.sha256)return saved;
 if(saved?.revision!==candidate.revision)throw Error('Draft changed. Export again before replacing its video.');
 if(saved.data.type!=='video'||!saved.data.sourceFile)throw Error('Source video unavailable');
 const data={...saved.data,file:candidate.file,editorState:{...saved.data.editorState,pendingJob:null},exportReceipt:{jobId:candidate.jobId,sha256:candidate.sha256}};
 // Revision-checked store write rejects concurrent edits from another tab. No publisher is called.
 const revision=await store.write(draftKey,data,candidate.revision);
 return {data,revision};
}

