// Gesture classification is independent of admission. Only the server switch
// transaction may authorize a new Viewer context.
export const FEED_INTERACTIVE='button,a,input,textarea,select,[role="button"],[role="dialog"],[role="alertdialog"],[contenteditable="true"],.classic-chat,.broadcast-chat,.live-tools-sheet,.pk-supporters,.pk-score,.pk-hud,[data-no-live-swipe]';
export function feedDirection(dx,dy,duration){
 if(duration>1000||Math.abs(dy)<90||Math.abs(dy)<Math.abs(dx)*1.8)return 0;
 return dy<0?1:-1;
}
export function feedTarget(items,current,direction){
 const index=items.findIndex(x=>x.id===current);
 return items[index<0?(direction>0?0:items.length-1):index+direction]||null;
}
export function feedGestureSurface(target,root){
 if(!target?.closest||target.closest(FEED_INTERACTIVE))return false;
 // Restrict initiation to the video/placeholder surface, never general page,
 // chat, sheets, gift overlays or another independently scrolling container.
 if(!target.closest('.broadcast-stage,.pk-rival-video,.live-feed-neutral'))return false;
 for(let el=target;el&&el!==root;el=el.parentElement){
  const style=getComputedStyle(el);
  if(/auto|scroll/.test(style.overflowY)&&el.scrollHeight>el.clientHeight+2)return false;
 }
 return true;
}
