// Gesture classification is independent of admission. Only the server switch
// transaction may authorize a new Viewer context.
export const FEED_INTERACTIVE='button,a,input,textarea,select,[role="button"],[role="dialog"],[role="alertdialog"],[contenteditable="true"],.classic-chat,.broadcast-chat,.live-tools-sheet,.pk-supporters,.pk-score,.pk-hud,[data-no-live-swipe]';
export function feedDirection(dx,dy,duration){
 if(duration>1000||Math.abs(dy)<90||Math.abs(dy)<Math.abs(dx)*1.8)return 0;
 return dy<0?1:-1;
}
export function feedTarget(items,current,direction){
 const eligible=items.filter((x,i,a)=>x?.id&&(!x.state||x.state==='live')&&a.findIndex(y=>y.id===x.id)===i).sort((a,b)=>a.id.localeCompare(b.id));
 if(!direction||!eligible.some(x=>x.id!==current))return null;
 const index=eligible.findIndex(x=>x.id===current),step=direction>0?1:-1;
 return eligible[index<0?(step>0?0:eligible.length-1):(index+step+eligible.length)%eligible.length]||null;
}
export function feedGestureSurface(target,root){
 if(!target?.closest||target.closest(FEED_INTERACTIVE))return false;
 // Restrict initiation to the video/placeholder surface, never general page,
 // chat, sheets, gift overlays or another independently scrolling container.
 if(!target.closest('.broadcast-stage,.pk-rival-video,.live-feed-neutral,.live-ended-screen'))return false;
 for(let el=target;el&&el!==root;el=el.parentElement){
  const style=getComputedStyle(el);
  if(/auto|scroll/.test(style.overflowY)&&el.scrollHeight>el.clientHeight+2)return false;
 }
 return true;
}
