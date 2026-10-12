// Uses existing authenticated profile RLS and Quality RPC. No service-role mutation.
export function createLocalQualityProfile({pool}){
 if(pool.options.host!=='127.0.0.1'||pool.options.user!=='competition_test')throw Error('local_only');
 return async(name)=>{
  if(name!==undefined&&(typeof name!=='string'||!name.trim()||name.length>120))throw Object.assign(Error('invalid_name'),{status:400});
  const c=await pool.connect();let broken;
  try{
   await c.query('begin');
   await c.query("set local statement_timeout='5s';set local lock_timeout='3s';set local role famo_identity_host");
   await c.query('select famo_identity.my_avatar()');
   await c.query('set local role authenticated');
   if(name!==undefined){
    const r=await c.query('update public.profiles set name=$1 where id=auth.uid() returning id',[name.trim()]);
    if(r.rowCount!==1)throw Object.assign(Error('profile_unavailable'),{status:403});
   }
   const status=(await c.query('select public.profile_quality_status() value')).rows[0].value;
   await c.query('set local role famo_identity_host');
   const avatar=(await c.query('select famo_identity.my_avatar() value')).rows[0].value;
   await c.query('reset role');await c.query('commit');return {...status,avatar};
  }catch(e){try{await c.query('rollback');}catch(r){broken=r;}throw e;}finally{c.release(broken);}
 };
}
