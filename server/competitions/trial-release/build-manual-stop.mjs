import fs from 'node:fs';import assert from 'node:assert/strict';
const dir='server/competitions/trial-release/',rows=JSON.parse(fs.readFileSync(dir+'stop-predecessors.json'));
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,()=>b);};
const guards=rows.map(f=>"if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='"+f.schema+"' and p.proname='"+f.name+"' and pg_get_function_identity_arguments(p.oid)=$args$"+f.arguments+"$args$ and md5(pg_get_functiondef(p.oid))='"+f.definition_md5+"' and pg_get_userbyid(p.proowner)='"+f.owner+"' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('"+f.acl+"'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: "+f.name+"';end if;").join('\n');
const patches=[];
for(const f of rows){let s=f.definition;
if(f.name==='guard_cycle'){
 s=once(s,"and c.cancellation_reason is null and new.cancellation_reason is null","and c.cancellation_reason is null and new.cancellation_reason is null and not (c.is_trial and c.state='settled')");
 s=once(s,"if new.state='settlement_pending' and clock_timestamp()<new.ends_at then","if new.state='settlement_pending' and clock_timestamp()<new.ends_at and not (new.is_trial and famo_competitions.trial_stop_proof(new.id,'award')) then");
 s=once(s,"if new.state='settled' then raise exception 'competition_grant_adapter_not_implemented'; end if;","if new.state='settled' and not (new.is_trial and famo_competitions.trial_stop_proof(new.id,'award')) then raise exception 'competition_grant_adapter_not_implemented'; end if;");
 s=once(s,"if new.is_trial then perform famo_competition_admin.require_settings_access();","if new.is_trial then perform famo_competition_admin.require_settings_access();\n if not famo_competitions.trial_stop_proof(new.id,'cancel') then raise exception 'competition_stop_decision_required';end if;");
}else if(f.name==='competition_trial_admin'){
 s=once(s,"elsif p_op='cancel' then","elsif p_op='cancel' then\n raise exception 'competition_manual_stop_required' using errcode='PT409';");
}else if(f.name==='competition_admin_settings'){
 s=once(s,"'trial_operations_available',true","'trial_operations_available',true,'trial_awards_available',coalesce(public.is_admin(auth.uid()),false)");
}else if(f.name==='public_cycle'){
 s=once(s,"'rewards_granted',false","'rewards_granted',c.state='settled','rewards_completed_at',(select s.summary->'completed_at' from famo_competitions.trial_stops s where s.competition_id=c.id and s.decision='award'),'stop_decision',(select s.decision from famo_competitions.trial_stops s where s.competition_id=c.id)");
}else if(f.name==='competition_public_read'){
 s=once(s,"'state',cycle->>'state',","'state',cycle->>'state','rewards_granted',cycle->'rewards_granted','rewards_completed_at',cycle->'rewards_completed_at',");
}else continue;
patches.push(s+';');
}
const sql="-- Manual trial stop. Existing Gift/Wallet/VIP/Staff authority unchanged.\nset local lock_timeout='3s';\ndo $preflight$ begin\n"+guards+"\nend $preflight$;\n"+fs.readFileSync(dir+'manual-stop.sql','utf8')+'\n'+patches.join('\n');
fs.writeFileSync(dir+'manual-stop-candidate.sql',sql);console.log({bytes:Buffer.byteLength(sql),patched:patches.length});
