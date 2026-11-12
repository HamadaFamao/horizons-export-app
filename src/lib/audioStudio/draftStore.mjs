// Browser-only, origin-scoped review draft. Never stores server IDs or blob URLs.
const DB='famo-audio-review-draft-v1';
export async function openDraftStore(name=DB){
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open(name,1);
    r.onupgradeneeded=()=>r.result.createObjectStore('drafts');
    r.onerror=()=>reject(r.error);
    r.onblocked=()=>reject(Error('Close other Studio review tabs and retry.'));
    r.onsuccess=()=>resolve(r.result);
  });
}
export async function readDraft(name=DB,key='current'){
  const db=await openDraftStore(name);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts','readonly'),r=tx.objectStore('drafts').get(key);
    tx.oncomplete=()=>{db.close();const value=r.result;if(value&&value.version!==1)reject(Error('Saved draft version is not supported. Nothing was overwritten.'));else resolve(value||null);};
    tx.onabort=()=>{db.close();reject(tx.error||Error('Draft read failed'));};
  });
}
export async function writeDraft(data,expectedRevision,name=DB,key='current'){
  const db=await openDraftStore(name);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite'),store=tx.objectStore('drafts');let conflict=false;
    const r=store.get(key);
    r.onsuccess=()=>{
      if((r.result?.revision||0)!==expectedRevision){conflict=true;tx.abort();return;}
      try { store.put({version:1,revision:expectedRevision+1,savedAt:Date.now(),data},key); }
      catch { tx.abort(); }
    };
    tx.oncomplete=()=>{db.close();resolve(expectedRevision+1);};
    tx.onabort=()=>{db.close();reject(Error(conflict?'Another tab changed this draft. Keep this page open; do not overwrite it.':'Draft could not be saved (storage unavailable or full). Keep this page open and retry.'));};
  });
}
