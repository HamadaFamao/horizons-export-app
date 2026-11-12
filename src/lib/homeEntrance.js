import {visualDestination,visualText} from './visualContent.js';
import {layoutItems} from './visualLayout.js';
export const HOME_ENTRANCE_LOCATIONS = [
 {key:'home.entrance',label:'Home welcome',layout:'hero',enabled:true},
 {key:'home.moments',label:'Famo moments',layout:'slides',enabled:true},
];
export function homeEntranceCopy(items,arabic=false){
 const item=layoutItems(items||[])[0];
 return {id:item?.id,title:visualText(item,'title',arabic)||(arabic?'أهلًا بيك في Famo':'Life feels closer in Famo.'),description:visualText(item,'description',arabic)||(arabic?'ناس تشبهك. لحظات تجمعكم.':'Your people. Your moments. Your place.'),kicker:visualText(item,'cta',arabic)||(arabic?'عالمك يبدأ هنا':'YOUR WORLD STARTS HERE')};
}
export function homeManagedMoments(items,arabic=false){return layoutItems(items||[]).flatMap(item=>{const href=visualDestination(item.destination),title=visualText(item,'title',arabic);return href?.startsWith('/')&&title?[{id:item.id,title,href}]:[];});}

export async function ensureHomeEntranceLocation(key,request){
 const space=HOME_ENTRANCE_LOCATIONS.find(item=>item.key===key);
 if(!space)throw new Error('Unknown Home text location');
 const catalog=await request('catalog');
 if(catalog.locations.some(item=>item.key===key))return catalog;
 await request('location.save',space);
 return request('catalog');
}
