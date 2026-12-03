export const studioPresets=[{id:'modern',name:'Modern Podcast',image:'/live-studios/modern.webp'},{id:'minimal',name:'Minimal Studio',image:'/live-studios/minimal.webp'},{id:'night',name:'Night Lounge',image:'/live-studios/night.webp'}];
export const studioShots=[['wide','Wide'],['host','Host Focus'],['guest','Guest Focus'],['conversation','Conversation']];
export function studioPresentation(value){
 return {
  mode:value?.mode==='podcast'?'podcast':'classic',
  preset:studioPresets.some(s=>s.id===value?.preset)?value.preset:'modern',
  shot:studioShots.some(([id])=>id===value?.shot)?value.shot:'wide',
  anchor:value?.anchor==='left'?'left':'right',
  ...(value?.focusUserId?{focusUserId:String(value.focusUserId)}:{}),
 };
}
// Normalized scene positions; no roles or memberships are changed by framing.
export function studioPlacements(people,shot='wide',focusUserId=null){
 const count=people.length;if(!count)return [];
 let focus=-1;
 if(shot==='host')focus=people.findIndex(p=>p.host);
 else if(shot==='guest'){
  if(focusUserId)focus=people.findIndex(p=>!p.host&&p.user_id===focusUserId);
  if(focus<0)focus=people.findIndex(p=>!p.host);
 }
 const weights=people.map((p,i)=>focus>=0?(i===focus?2:1):shot==='conversation'?(i<2?1.5:.75):1),total=weights.reduce((a,b)=>a+b,0);let cursor=.04;
 return people.map((p,i)=>{const width=.92*weights[i]/total,emphasized=focus===i||(shot==='conversation'&&i<2),height=emphasized?.78:focus>=0||shot==='conversation'?.58:.73;const placement={...p,x:cursor,y:.85-height,width,height};cursor+=width;return placement;});
}
