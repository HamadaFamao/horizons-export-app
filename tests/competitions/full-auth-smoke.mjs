import {fullAuthFixture} from './full-auth-fixture.mjs';
const f=await fullAuthFixture();
try{
 const s=await f.auth('/token?grant_type=password',{data:f.credentials.editor});
 console.log(JSON.stringify({evidence:f.evidence,loginStatus:s.status,hasSession:!!s.data?.access_token}));
} finally {await f.stop();}
