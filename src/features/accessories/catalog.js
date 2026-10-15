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
  if(item.acquisition==='vip')return {kind:'vip',price:null};
  if(item.acquisition==='reward')return {kind:'reward',price:null};
  if(item.acquisition==='coins' && Number.isSafeInteger(item.price_coins) && item.price_coins>0)return {kind:'coins',price:item.price_coins};
  return {kind:'unpriced',price:null};
}

const FRAME_COLLECTION = [...CHAMPIONSHIP_FRAMES,
 {id:'famo-aurora-v1',slug:'aurora',name:'Aurora',name_ar:'شفق',tone:'teal'},
 {id:'famo-velvet-v1',slug:'velvet',name:'Velvet',name_ar:'مخمل',tone:'violet'},
].map(item=>item.kind?item:Object.freeze({...item,kind:'accessory',subtype:'avatar_frame',revision:1,acquisition:'coins',price_coins:null,image_url:'/accessories/championship/'+item.slug+'.svg',catalog_status:'design_ready'}));

const NEW_DESIGNS = [
  {
    "id": "famo-regalia-v1",
    "slug": "regalia",
    "name": "Regalia",
    "name_ar": "هالة الملكية",
    "subtype": "avatar_frame",
    "acquisition": "vip",
    "tone": "gold",
    "kind": "accessory",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/regalia.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-starkeeper-v1",
    "slug": "starkeeper",
    "name": "Star Keeper",
    "name_ar": "حارس النجوم",
    "subtype": "badge",
    "acquisition": "reward",
    "tone": "gold",
    "kind": "title_badge",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/starkeeper.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-rose-voice-v1",
    "slug": "rose-voice",
    "name": "Rose Voice",
    "name_ar": "صوت الورد",
    "subtype": "badge",
    "acquisition": "coins",
    "tone": "rose",
    "kind": "title_badge",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/rose-voice.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-royal-mark-v1",
    "slug": "royal-mark",
    "name": "Royal Mark",
    "name_ar": "الوسام الملكي",
    "subtype": "badge",
    "acquisition": "vip",
    "tone": "violet",
    "kind": "title_badge",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/royal-mark.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-rose-chat-v1",
    "slug": "rose-chat",
    "name": "Rose Whisper",
    "name_ar": "همسة ورد",
    "subtype": "chat_bubble",
    "acquisition": "reward",
    "tone": "rose",
    "kind": "accessory",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/rose-chat.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-ocean-chat-v1",
    "slug": "ocean-chat",
    "name": "Ocean Echo",
    "name_ar": "صدى البحر",
    "subtype": "chat_bubble",
    "acquisition": "coins",
    "tone": "teal",
    "kind": "accessory",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/ocean-chat.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-midnight-chat-v1",
    "slug": "midnight-chat",
    "name": "Midnight",
    "name_ar": "منتصف الليل",
    "subtype": "chat_bubble",
    "acquisition": "vip",
    "tone": "violet",
    "kind": "accessory",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/midnight-chat.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-rose-roadster-v1",
    "slug": "rose-roadster",
    "name": "Rose Roadster",
    "name_ar": "رودستر الورد",
    "subtype": "vehicle",
    "acquisition": "reward",
    "tone": "rose",
    "kind": "vehicle",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/rose-roadster.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-aurora-coupe-v1",
    "slug": "aurora-coupe",
    "name": "Aurora Coupe",
    "name_ar": "كوبيه الشفق",
    "subtype": "vehicle",
    "acquisition": "coins",
    "tone": "teal",
    "kind": "vehicle",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/aurora-coupe.svg",
    "catalog_status": "design_ready"
  },
  {
    "id": "famo-royal-airship-v1",
    "slug": "royal-airship",
    "name": "Royal Airship",
    "name_ar": "المنطاد الملكي",
    "subtype": "vehicle",
    "acquisition": "vip",
    "tone": "gold",
    "kind": "vehicle",
    "revision": 1,
    "price_coins": null,
    "image_url": "/accessories/collection/royal-airship.svg",
    "catalog_status": "design_ready"
  }
];
const CATALOG_IDS = {
  "championship-sovereign-v1": "7f29be12-fbdf-44c9-a08b-8b00f29fbed8",
  "championship-moonlight-v1": "0ea2e1b0-1667-4f72-ad68-00725de9af20",
  "championship-ember-v1": "d07d2391-223d-422e-a3a9-ea12fd6a46fb",
  "championship-rose-laurel-v1": "9155a104-f8f9-425a-a9da-285fed5a5a1a",
  "famo-aurora-v1": "771c1c14-7386-435b-a245-f9187fcd7550",
  "famo-velvet-v1": "96744659-9bae-48d4-a6de-00a7b01086b8",
  "famo-regalia-v1": "6ec9af37-c7e1-4751-a4fe-95c92dd7f654",
  "famo-starkeeper-v1": "9e0d4aa2-9774-487a-a905-ea1120564fb3",
  "famo-rose-voice-v1": "d11c7a0f-ef52-420f-a2f4-652f061c1a20",
  "famo-royal-mark-v1": "93dc9c30-5372-482c-a8af-cf240273add7",
  "famo-rose-chat-v1": "d26f476d-15f8-4730-a0b7-3276494c8225",
  "famo-ocean-chat-v1": "7c446677-7253-4bd2-a057-a65e2162dcd6",
  "famo-midnight-chat-v1": "7aed0949-d652-4341-a222-a8e3ab329c12",
  "famo-rose-roadster-v1": "ddf968d5-92b3-4f9f-a184-de6b09c46631",
  "famo-aurora-coupe-v1": "95fb4d97-ca96-459f-ad3d-6546f8ed922c",
  "famo-royal-airship-v1": "da2447cb-9d94-40d8-aec3-3766ec9b2727"
};
export const STORE_COLLECTION = [...FRAME_COLLECTION,...NEW_DESIGNS].map(item=>Object.freeze({...item,catalog_id:CATALOG_IDS[item.id]}));
export const ACCESSORY_COLLECTION = STORE_COLLECTION.filter(item=>item.subtype!=="vehicle");
export const DESIGN_REWARD_CATALOG = STORE_COLLECTION.map(item=>({...item,design_id:item.id,id:item.catalog_id,grant_available:false}));
