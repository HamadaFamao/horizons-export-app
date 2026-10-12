import {createLocalAvatarCommands} from './avatar-commands.mjs';
import {UPLOAD_MAX_BYTES} from './normalize-avatar.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const error=status=>Object.assign(Error('identity_request_invalid'),{status});
export async function handleLocalAvatarRequest(req,{pool,store}){
 const commands=createLocalAvatarCommands({pool,store});
 if(req.method==='GET')return commands.head();
 const key=req.headers['idempotency-key'],match=req.headers['if-match'];
 if(!uuid.test(key||'')||typeof match!=='string'||(match!=='"none"'&&!uuid.test(match.slice(1,-1)))||
  !match.startsWith('"')||!match.endsWith('"'))throw error(400);
 const expected=match==='"none"'?null:match.slice(1,-1);
 if(req.method==='DELETE')return commands.remove({key,expected});
 const type=req.headers['content-type']?.split(';')[0];
 if(!['image/png','image/jpeg','image/webp'].includes(type))throw error(415);
 if(Number(req.headers['content-length'])>UPLOAD_MAX_BYTES)throw error(413);
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>UPLOAD_MAX_BYTES)throw error(413);chunks.push(chunk);}
 return commands.upload({bytes:Buffer.concat(chunks),type,key,expected});
}
