
import fs from 'node:fs';import assert from 'node:assert/strict';
import {patchedGiftDefinition} from '../local-candidate/install-gift-acceptance.mjs';
const dir='server/competitions/trial-release/',read=p=>fs.readFileSync(p,'utf8').replaceAll('\r\n','\n');
const gifts=JSON.parse(read(dir+'gift-predecessors.json')),prior=JSON.parse(read(dir+'competition-predecessors.json'));
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,()=>b);};
const guard=f=>"if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='"+f.schema+"' and p.proname='"+f.name+"' and pg_get_function_identity_arguments(p.oid)=$args$"+f.arguments+"$args$ and md5(pg_get_functiondef(p.oid))='"+f.definition_md5+"' and pg_get_userbyid(p.proowner)='"+f.owner+"' and p.proacl::text is not distinct from "+(f.acl===null?'null':"'"+f.acl+"'")+") then raise exception 'competition_predecessor_drift: "+f.schema+"."+f.name+"';end if;";
let patches=[];
for(const f of prior){let s=f.definition;
 if(f.name==='guard_cycle'){
  s=once(s,"if new.id<>old.id or new.series_id<>old.series_id","if new.is_trial is distinct from old.is_trial then raise exception 'competition_trial_identity_immutable';end if;\n  if new.id<>old.id or new.series_id<>old.series_id");
  s=once(s,"raise exception 'competition_authority_not_integrated';","if not new.is_trial then raise exception 'competition_authority_not_integrated';end if;\n    perform famo_competitions.require_trial_publication(new.id);");
  s=once(s,"if old.state not in ('draft','scheduled') or (old.state='scheduled' and clock_timestamp()>=old.starts_at) then","if not new.is_trial and (old.state not in ('draft','scheduled') or (old.state='scheduled' and clock_timestamp()>=old.starts_at)) then");
  s=once(s,"if new.state='cancelled' then","if new.state='cancelled' then\n    if new.is_trial then perform famo_competition_admin.require_settings_access();\n      if new.cancellation_reason is distinct from 'trial_cancelled_without_rewards' then raise exception 'competition_trial_cancel_required';end if;\n    end if;");
 }else if(f.name==='guard_weekly_calendar'){
  s=once(s,"begin\n","begin\n if new.is_trial then\n  if new.timezone<>'Europe/Oslo' or new.ends_at is distinct from (new.cycle_date+7+time '00:00') at time zone 'Europe/Oslo' or new.starts_at<(new.cycle_date+time '00:00') at time zone 'Europe/Oslo' then raise exception 'competition_trial_calendar_invalid';end if;\n  if tg_op='UPDATE' and new.defaults_revision is distinct from old.defaults_revision then raise exception 'competition_defaults_origin_immutable';end if;\n  return new;\n end if;\n");
 }else if(f.name.startsWith('create_cycle')){
  s=once(s,'where series_id=p_series and cycle_date=p_cycle_date','where series_id=p_series and not is_trial and cycle_date=p_cycle_date');
  if(f.name==='create_cycle_before_defaults')s=once(s,"where series_id=p_series and starts_at<first_at","where series_id=p_series and not is_trial and starts_at<first_at");
 }else continue;
 patches.push({f,sql:s});
}
const staff=read('server/competitions/local-candidate/staff-eligibility.sql');
const staffPart=staff.slice(staff.indexOf('create function famo_competitions.require_staff_policy()'),staff.indexOf('-- Runs inside each grant'));
let acceptance=read('server/competitions/local-candidate/gift-acceptance-v1.sql');
const sql="-- Scoped Championship trial activation. No Staff/VIP/Wallet authority replacement, no reward grant execution.\nset local lock_timeout='3s';\ndo $preflight$ begin\n if current_user<>'postgres' then raise exception 'competition_installer_required';end if;\n"+[...gifts,...patches.map(p=>p.f)].map(guard).join('\n')+"\n if to_regnamespace('famo_gift_acceptance') is not null then raise exception 'competition_acceptance_already_installed';end if;\nend $preflight$;\n"+acceptance+'\n'+gifts.map(f=>{const s=patchedGiftDefinition(f);assert.ok(s);return s+';';}).join('\n')+'\n'+staffPart+'\n'+read(dir+'authority.sql')+'\n'+patches.map(p=>p.sql+';').join('\n')+"\nrevoke all on function famo_competitions.require_staff_policy(),famo_competitions.freeze_before_staff(uuid) from public,anon,authenticated,service_role;\n"+read(dir+'settings-workspace.sql');
fs.writeFileSync(dir+'candidate.sql',sql);
fs.writeFileSync(dir+'manifest.json',JSON.stringify({giftChanges:gifts.map(f=>({schema:f.schema,name:f.name,arguments:f.arguments,before:f.definition_md5,acl:f.acl})),competitionChanges:patches.map(p=>p.f.signature),staffAuthorityChanged:false,vipAuthorityChanged:false,walletAuthorityChanged:false,rewardExecutionInstalled:false},null,2));
console.log({bytes:Buffer.byteLength(sql),giftFunctions:gifts.length,competitionFunctions:patches.length});
