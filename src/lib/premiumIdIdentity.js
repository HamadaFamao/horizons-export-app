export function isPremiumNumber(value) {return /^[1-9][0-9]{3,5}$/.test(String(value));}
export async function fetchPremiumIdentities(client,ids=[],number=null) {
 const unique=[...new Set(ids.filter(Boolean))];const rows=[];
 if(number!==null&&!isPremiumNumber(number))return [];
 for(let start=0;start<Math.max(unique.length,number===null?0:1);start+=100){
  const {data,error}=await client.rpc('premium_id_identities',{p_user_ids:unique.slice(start,start+100),p_number:number});
  if(error)throw error;if(!Array.isArray(data))throw Error('Invalid Premium ID response');rows.push(...data);
 }
 return rows;
}
export async function resolvePremiumNumber(client,number){
 if(!isPremiumNumber(number))return null;
 const rows=await fetchPremiumIdentities(client,[],String(number));return rows[0]||null;
}
// Never overwrite profile_id: links and all existing social actions remain canonical.
export function attachPremiumIdentities(profiles,aliases){
 const byId=new Map(aliases.map(x=>[x.id,x]));
 return profiles.map(p=>{const a=byId.get(p.id);return {...p,premium_id:a?.premium_id||null,premium_expires_at:a?.premium_expires_at||null,premium_server_now:a?.server_now||null};});
}
