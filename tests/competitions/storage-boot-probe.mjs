import {privateStorageFixture} from './private-storage-fixture.mjs';
import {normalizeAvatar} from '../../server/security/local-candidate/normalize-avatar.mjs';
import {createRequire} from 'node:module';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
import {randomUUID} from 'node:crypto';
import {sha256} from '../../server/security/local-candidate/private-object-store.mjs';
const f=await privateStorageFixture();
try{const input=await sharp({create:{width:64,height:64,channels:3,background:'#b93455'}}).png().toBuffer();
const png=await normalizeAvatar(input,'image/png'),key=randomUUID()+'/'+randomUUID()+'.png';
await f.store.put(key,png,sha256(png));console.log({bytes:(await f.store.read(key)).length,storage:f.evidence});await f.store.remove(key);
}finally{await f.stop();}
