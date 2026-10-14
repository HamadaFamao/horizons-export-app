// Original reusable artwork. Presentation registry, not an entitlement or grant authority.
// Published economy catalog IDs/prices must be supplied by the approved catalog adapter.
export const CHAMPIONSHIP_FRAMES = [
  {id:'championship-sovereign-v1',slug:'sovereign',name:'Sovereign',name_ar:'تاج السيادة',rank:1,tone:'gold'},
  {id:'championship-moonlight-v1',slug:'moonlight',name:'Moonlight',name_ar:'هالة القمر',rank:2,tone:'silver'},
  {id:'championship-ember-v1',slug:'ember',name:'Ember',name_ar:'وهج الأبطال',rank:3,tone:'bronze'},
  {id:'championship-rose-laurel-v1',slug:'rose-laurel',name:'Rose Laurel',name_ar:'إكليل فامو',rank:10,tone:'rose'},
].map(item=>Object.freeze({...item,kind:'accessory',subtype:'avatar_frame',revision:1,acquisition:'reward',price_coins:null,
  image_url:'/accessories/championship/'+item.slug+'.svg',catalog_status:'design_ready'}));
export function frameForRank(rank){return CHAMPIONSHIP_FRAMES.find(item=>rank>0&&rank<=item.rank) || null;}
export function accessoryOffer(item){
  if(item.acquisition==='reward')return {kind:'reward',price:null};
  if(item.acquisition==='coins' && Number.isSafeInteger(item.price_coins) && item.price_coins>0)return {kind:'coins',price:item.price_coins};
  return {kind:'unpriced',price:null};
}

export const ACCESSORY_COLLECTION = [...CHAMPIONSHIP_FRAMES,
 {id:'famo-aurora-v1',slug:'aurora',name:'Aurora',name_ar:'شفق',tone:'teal'},
 {id:'famo-velvet-v1',slug:'velvet',name:'Velvet',name_ar:'مخمل',tone:'violet'},
].map(item=>item.kind?item:Object.freeze({...item,kind:'accessory',subtype:'avatar_frame',revision:1,acquisition:'coins',price_coins:null,image_url:'/accessories/championship/'+item.slug+'.svg',catalog_status:'design_ready'}));
