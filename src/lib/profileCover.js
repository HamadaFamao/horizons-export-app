export const COVER_BUCKET = 'profile-covers';
export const COVER_MAX_BYTES = 8 * 1024 * 1024;
const types = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};

export function validateCover(file) {
  if (!file || !types[file.type]) throw Error('Choose a JPG, PNG or WebP image.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > COVER_MAX_BYTES) throw Error('Choose an image smaller than 8 MB.');
  return types[file.type];
}
export function coverPlacement(value = {}) {
  const coordinate = n => Number.isFinite(n) && n >= 0 && n <= 100 ? n : 50;
  return {fit:value.fit === 'contain' ? 'contain' : 'cover', x:coordinate(value.x), y:coordinate(value.y)};
}
export function coverRecord(client, record) {
  if (!record) return null;
  return {revision:record.revision, path:record.object_path, placement:coverPlacement({fit:record.fit,x:record.position_x,y:record.position_y}), url:client.storage.from(COVER_BUCKET).getPublicUrl(record.object_path).data.publicUrl};
}
export async function readCover(client, userId) {
  const {data,error} = await client.rpc('read_profile_cover', {p_user_id:userId});
  if (error) throw Error('Cover could not be loaded. Please try again.');
  return coverRecord(client,data);
}

// Keep this attempt for retries after an uncertain response. Never re-upload or
// mint a new operation merely because the commit response was lost.
export function beginCoverSave(client, {actorId,current,file,placement}, uuid = () => crypto.randomUUID()) {
  const operationId = uuid();
  const position = coverPlacement(placement);
  const extension = file ? validateCover(file) : null;
  const path = file ? `${actorId}/${operationId}.${extension}` : current?.path;
  if (!path) throw Error('Choose a cover image first.');
  let uploaded = !file;
  let busy = false;
  const assertActor = async () => {
    const {data,error} = await client.auth.getUser();
    if (error || data?.user?.id !== actorId) throw Error('Your account changed. Reopen the cover editor.');
  };
  return async () => {
    if (busy) throw Error('A cover save is already in progress.');
    busy = true;
    try {
      await assertActor();
      if (!uploaded) {
        const {error} = await client.storage.from(COVER_BUCKET).upload(path,file,{upsert:false,contentType:file.type,cacheControl:'31536000'});
        // A lost upload acknowledgement may leave this immutable path present.
        // The commit independently validates its actual owner/type/size.
        if (error && String(error.statusCode) !== '409' && error.message !== 'The resource already exists') throw Error('Upload failed. Your current cover is unchanged. Try again.');
        uploaded = true;
      }
      await assertActor();
      const {data,error} = await client.rpc('commit_profile_cover', {
        p_operation_id:operationId,p_expected_revision:current?.revision || null,
        p_object_path:path,p_fit:position.fit,p_x:position.x,p_y:position.y,
      });
      if (error) {
        if (error.message?.includes('cover_conflict')) throw Error('Your cover changed on another device. Close and reopen the editor.');
        throw Error('Save could not be confirmed. Retry to check this same save safely.');
      }
      await assertActor();
      return {cover:coverRecord(client,data.cover),status:data.status};
    } finally {busy = false;}
  };
}
