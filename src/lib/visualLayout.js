export const VISUAL_SIZES = {small:'Small Card',medium:'Medium Card',large:'Large Card',wide:'Wide Banner',hero:'Hero Banner',portrait:'Mobile Portrait Card'};
export function layoutClass(item){const size=item?.presentation?.size;return Object.hasOwn(VISUAL_SIZES,size)?` famo-size-${size}`:'';}
export function layoutItems(items){return items.filter(item=>item.presentation?.hidden!==true);}
export function moveVisual(items,id,target){const from=items.findIndex(i=>i.id===id),to=items.findIndex(i=>i.id===target);if(from<0||to<0||from===to)return items;const next=[...items];next.splice(to,0,next.splice(from,1)[0]);return next;}
export function orderedDraft(body,location,index){return {...body,placements:body.placements.map(p=>p.location===location?{...p,order:index*10}:p)};}

// Each request retains the existing revision check and per-item Preview gate.
// Report progress after every successful write so retries never repeat completed publications.
export async function persistLayout(rows,action,request,onProgress){
 const working=[...rows];
 for(let index=0;index<working.length;index++){
  let row=working[index];
  if(action==='save'&&!row.changed)continue;
  if(action==='publish'&&(row.changed||row.phase!=='Preview'))continue;
  if(row.changed){const saved=await request('save',{id:row.id,revision:row.revision,body:row.draft});row={...row,...saved,changed:false};working[index]=row;onProgress([...working]);}
  if(action!=='save'){const updated=await request(action,{id:row.id,revision:row.revision});working[index]={...row,...updated};onProgress([...working]);}
 }
 return working;
}
