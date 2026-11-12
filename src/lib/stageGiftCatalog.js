// Voice Rooms and Broadcast use the same catalog eligibility, ordering and assets.
export function loadStageGiftCatalog(client){
 return client.from('gift_catalog').select('*').eq('is_room_gift_enabled',true).or('is_active.eq.true,is_exclusive.eq.true').order('sort_order',{ascending:true});
}
