export const RECEIPT_PROTOCOL = 'studio-receipt-v1';
export const MOMENT_RECEIPT_PROTOCOL = 'moment-receipt-v1';
export function receiptAttempt(owner, post, protocol = RECEIPT_PROTOCOL) {
  if (![RECEIPT_PROTOCOL,MOMENT_RECEIPT_PROTOCOL].includes(protocol)) throw Error('Unsupported publication protocol');
  if (!owner || post.user_id !== owner || post.type !== 'video') throw Error('Unsupported studio publication');
  return {protocol,id:crypto.randomUUID(),owner,status:'confirmation-pending',startedAt:Date.now(),
    payload:{p_caption:post.caption ?? null,p_media_url:post.media_url,p_thumbnail_url:post.thumbnail_url ?? null,p_visibility:post.visibility}};
}
export function recoverableAttempt(attempt, owner) {
  return [RECEIPT_PROTOCOL,MOMENT_RECEIPT_PROTOCOL].includes(attempt?.protocol) && attempt.owner === owner && Boolean(attempt.id && attempt.payload?.p_media_url);
}
export function createPublicationReceiptAdapter(client, {moments = false} = {}) {
  const validate = attempt => {if(!recoverableAttempt(attempt,attempt?.owner))throw Error('Unsupported publication attempt');};
  async function call(name,args) {
    const {data,error}=await client.rpc(name,args);
    if(error)throw error;
    if(!data || !['committed','not_found','not_committed'].includes(data.state) || (data.state==='committed'&&!/^\d+$/.test(data.post_id)))throw Error('Unrecognized publication result');
    return data;
  }
  return {
    createAttempt:(owner,post)=>receiptAttempt(owner,post,moments?MOMENT_RECEIPT_PROTOCOL:RECEIPT_PROTOCOL),
    check:attempt=>{validate(attempt);return call('get_studio_publication_result',{p_request:attempt.id});},
    publish:attempt=>{validate(attempt);return call(attempt.protocol===MOMENT_RECEIPT_PROTOCOL?'publish_moment_video_once':'publish_studio_video_once',{p_request:attempt.id,...attempt.payload});},
  };
}
