// Public project identity only. Never import database connection code into media workers.
export const projectRef='wymywyrdahtahkfxxkkt';
export function isPublicAPIKey(value){
 if(typeof value!=='string'||value.length>16000||/[\r\n]/.test(value))return false;
 if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(value))return true;
 try{
  const parts=value.split('.');if(parts.length!==3)return false;
  const p=JSON.parse(Buffer.from(parts[1],'base64url'));
  return p.role==='anon'&&p.ref===projectRef&&p.iss==='supabase'&&Number.isSafeInteger(p.exp)&&p.exp>Date.now()/1000;
 }catch{return false;}
}
