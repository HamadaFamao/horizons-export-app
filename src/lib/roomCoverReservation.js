// Local release gate lives at the caller. No fallback upload on RPC failure.
export async function reserveRoomCover(client,{roomId,userId,extension}) {
  const {data,error}=await client.rpc('reserve_room_cover_v1',{p_room_id:roomId,p_extension:extension});
  if(error)throw error;
  if(!userId||data?.user_id!==userId||data?.room_id!==roomId)throw Error('room_cover_reservation_unavailable');
  if(data.status==='created')return data;
  if(data.status!=='reserved'||data.object_name!==`${roomId}/avatar.${extension}`)throw Error('room_cover_reservation_unavailable');
  return data;
}
