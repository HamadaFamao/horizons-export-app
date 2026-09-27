// Area-scoped autosave coordinator. UI selection never owns or discards draft data.
export class VisualAreaDraft {
 constructor({request,storage,key,delay=650,notify=()=>{}}){Object.assign(this,{request,storage,key,delay,notify});this.remote=null;this.pending=new Map();this.sequence=0;this.status='loading';this.error=null;this.timer=null;this.flight=null;this.attempt=null;this.disposed=false;}
 view(){const entries=new Map((this.remote?.entries||[]).map(e=>[e.id,e]));for(const [id,p] of this.pending)entries.set(id,{...entries.get(id),...p.patch,pending:true});return {...this.remote,entries:[...entries.values()],status:this.status,error:this.error,backupUnavailable:Boolean(this.backupUnavailable),unsaved:this.pending.size>0};}
 emit(){if(!this.disposed)this.notify(this.view());}
 backup(){try{if(this.pending.size)this.storage?.setItem(this.key,JSON.stringify({revision:this.remote.revision,patches:[...this.pending.values()].map(p=>p.patch),attempt:this.attempt}));else this.storage?.removeItem(this.key);}catch{this.backupUnavailable=true;}}
 async load(){try{this.remote=await this.request('get',{});let recovery;try{const cached=this.storage?.getItem(this.key);recovery=cached?JSON.parse(cached):null;}catch{this.backupUnavailable=true;}if(recovery){for(const patch of recovery.patches||[])this.pending.set(patch.id,{patch,sequence:++this.sequence});this.attempt=recovery.attempt||null;this.status=recovery.revision===this.remote.revision?'unsaved':'conflict';if(this.status==='conflict')this.error={message:'visual_area_stale'};}else this.status='saved';this.emit();if(this.pending.size&&this.status!=='conflict')this.schedule();}catch(error){this.error=error;this.status='error';this.emit();}}
 edit(patch){if(!this.remote)throw new Error('Draft not loaded');this.publishAttempt=null;this.pending.set(patch.id,{patch,sequence:++this.sequence});this.status=this.status==='conflict'?'conflict':'unsaved';this.backup();this.emit();if(this.status!=='conflict')this.schedule();}
 schedule(){clearTimeout(this.timer);this.timer=setTimeout(()=>{this.flush().catch(()=>{});},this.delay);}
 async flush(){clearTimeout(this.timer);if(this.flight)return this.flight;if(this.status==='conflict')throw this.error;if(!this.pending.size)return;
  this.flight=(async()=>{try{while(this.pending.size&&!this.disposed){
   const captured=new Map(this.pending);if(!this.attempt)this.attempt={request_id:crypto.randomUUID(),revision:this.remote.revision,patches:[...captured.values()].map(p=>p.patch)};
   const sending=this.attempt;this.status='saving';this.backup();this.emit();const result=await this.request('save',sending);
   this.remote=result;this.attempt=null;
   for(const patch of sending.patches){const current=this.pending.get(patch.id);if(current&&JSON.stringify(current.patch)===JSON.stringify(patch))this.pending.delete(patch.id);}
   this.backup();this.status=this.pending.size?'unsaved':'saved';this.error=null;this.emit();
  }}catch(error){this.error=error;this.status=error.message==='visual_area_stale'?'conflict':'error';this.backup();this.emit();throw error;}finally{this.flight=null;}})();return this.flight;
 }
 async preview(){await this.flush();this.publishAttempt=null;try{this.remote=await this.request('preview',{revision:this.remote.revision});}catch(error){if(error.message==='visual_area_conflict')this.remote=await this.request('get',{});if(error.message==='visual_area_stale'){this.status='conflict';this.error=error;}this.emit();throw error;}this.emit();return this.view();}
 async publish(confirmShared=false){if(this.pending.size||this.remote.preview_revision!==this.remote.revision)throw new Error('visual_area_preview_required');if(!this.publishAttempt)this.publishAttempt={request_id:crypto.randomUUID(),revision:this.remote.revision,confirm_shared:confirmShared};try{this.remote=await this.request('publish',this.publishAttempt);}catch(error){if(error.message==='visual_area_conflict'){this.remote=await this.request('get',{});this.publishAttempt=null;}if(error.message==='visual_area_stale'){this.status='conflict';this.error=error;}this.emit();throw error;}this.publishAttempt=null;this.emit();return this.view();}
 async reconcile(keep){clearTimeout(this.timer);if(this.flight)await this.flight.catch(()=>{});const fresh=await this.request('get',{});this.remote=fresh;this.attempt=null;this.publishAttempt=null;if(!keep)this.pending.clear();this.status=this.pending.size?'unsaved':'saved';this.error=null;this.backup();this.emit();if(keep)await this.flush();}
 async resolve(id,choice){await this.flush();this.remote=await this.request('resolve',{revision:this.remote.revision,id,choice});this.emit();}
 dispose(){this.disposed=true;clearTimeout(this.timer);}
}
