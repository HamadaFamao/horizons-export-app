do $guard$ begin
if md5(pg_get_functiondef('famo_competition_admin.reward_catalog()'::regprocedure)) is distinct from '3e87e4771aba1e3bf14317d38dd1ebe9'
or md5(pg_get_functiondef('famo_competition_admin.validate_catalog(jsonb)'::regprocedure)) is distinct from '0096be00c9581901aa7c78f4bdf97bab'
then raise exception 'store_catalog_predecessor_drift';end if;
end $guard$;
-- Scoped presentation catalog. No Coins, VIP, Bag, ownership, cycle or grant writes.
-- 16 original designs; purchases and cosmetic execution remain unavailable.
set local lock_timeout='5s';
create or replace function famo_competition_admin.reward_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'revision',r.revision,'kind',case i.family when 'chat-bubble' then 'accessory' when 'profile-frame' then 'profile_frame' when 'badge' then 'title_badge' when 'title' then 'title_badge' else i.family end,'name',r.display_name,'image_url',(select a->>'uri' from jsonb_array_elements(r.asset_manifest->'assets') a where a->>'role'='thumbnail' and a->>'mime' in('image/png','image/webp','image/jpeg') limit 1),'acquisition',case when 'reward-only'=any(r.availability) then 'reward' when 'vip'=any(r.availability) then 'vip' when 'general'=any(r.availability) then 'coins' else null end,'grant_available',false) order by i.code),'[]')
 from famo_private.virtual_items i join lateral(select v.* from famo_private.virtual_item_revisions v where v.item_id=i.id order by revision desc limit 1) r on true
 where i.status='active' and i.family in('vehicle','accessory','profile-frame','badge','title','chat-bubble')
$$;
create or replace function famo_competition_admin.validate_catalog(p_rewards jsonb) returns void language plpgsql volatile security definer set search_path='' as $$
declare r jsonb;family text;
begin
 for r in select value from jsonb_array_elements(p_rewards) where value->>'kind' not in('coins','vip') order by value->>'item_id' loop
  select i.family into family from famo_private.virtual_items i join famo_private.virtual_item_revisions v on v.item_id=i.id
   where i.id=(r->>'item_id')::uuid and v.revision=(r->>'revision')::integer and i.status='active' for share of i,v;
  if not found or (case family when 'chat-bubble' then 'accessory' when 'profile-frame' then 'profile_frame' when 'badge' then 'title_badge' when 'title' then 'title_badge' else family end) is distinct from r->>'kind'
  then raise exception 'competition_reward_catalog_reference_invalid';end if;
 end loop;
end$$;
revoke all on function famo_competition_admin.reward_catalog(),famo_competition_admin.validate_catalog(jsonb) from public,anon,authenticated,service_role;


do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='7f29be12-fbdf-44c9-a08b-8b00f29fbed8'::uuid or code='championship-sovereign-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='7f29be12-fbdf-44c9-a08b-8b00f29fbed8'::uuid and i.code='championship-sovereign-v1' and i.family='accessory' and i.status='active' and r.revision=1 and r.display_name='Sovereign' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/sovereign.png","mime":"image/png","width":480,"height":480,"bytes":50940,"sha256":"f162f9b3c813c8f8a544af3a22428a89ac4a4711f9ea12fffbc680fa65c8dce7"}]}'::jsonb and r.availability=array['reward-only','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('7f29be12-fbdf-44c9-a08b-8b00f29fbed8'::uuid,'championship-sovereign-v1','accessory','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('7f29be12-fbdf-44c9-a08b-8b00f29fbed8'::uuid,1,'Sovereign','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['reward-only','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/sovereign.png","mime":"image/png","width":480,"height":480,"bytes":50940,"sha256":"f162f9b3c813c8f8a544af3a22428a89ac4a4711f9ea12fffbc680fa65c8dce7"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='0ea2e1b0-1667-4f72-ad68-00725de9af20'::uuid or code='championship-moonlight-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='0ea2e1b0-1667-4f72-ad68-00725de9af20'::uuid and i.code='championship-moonlight-v1' and i.family='accessory' and i.status='active' and r.revision=1 and r.display_name='Moonlight' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/moonlight.png","mime":"image/png","width":480,"height":480,"bytes":48366,"sha256":"1ad3b6153dd021b7fa7f9d7aecc91076bb66912805ec4147bc31d23cf41163ab"}]}'::jsonb and r.availability=array['reward-only','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('0ea2e1b0-1667-4f72-ad68-00725de9af20'::uuid,'championship-moonlight-v1','accessory','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('0ea2e1b0-1667-4f72-ad68-00725de9af20'::uuid,1,'Moonlight','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['reward-only','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/moonlight.png","mime":"image/png","width":480,"height":480,"bytes":48366,"sha256":"1ad3b6153dd021b7fa7f9d7aecc91076bb66912805ec4147bc31d23cf41163ab"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='d07d2391-223d-422e-a3a9-ea12fd6a46fb'::uuid or code='championship-ember-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='d07d2391-223d-422e-a3a9-ea12fd6a46fb'::uuid and i.code='championship-ember-v1' and i.family='accessory' and i.status='active' and r.revision=1 and r.display_name='Ember' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/ember.png","mime":"image/png","width":480,"height":480,"bytes":51116,"sha256":"35350110aad0f6cf89c23e1081f2d49e5c1c50e02bb3224418acc6fdac33d4e6"}]}'::jsonb and r.availability=array['reward-only','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('d07d2391-223d-422e-a3a9-ea12fd6a46fb'::uuid,'championship-ember-v1','accessory','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('d07d2391-223d-422e-a3a9-ea12fd6a46fb'::uuid,1,'Ember','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['reward-only','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/ember.png","mime":"image/png","width":480,"height":480,"bytes":51116,"sha256":"35350110aad0f6cf89c23e1081f2d49e5c1c50e02bb3224418acc6fdac33d4e6"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='9155a104-f8f9-425a-a9da-285fed5a5a1a'::uuid or code='championship-rose-laurel-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='9155a104-f8f9-425a-a9da-285fed5a5a1a'::uuid and i.code='championship-rose-laurel-v1' and i.family='accessory' and i.status='active' and r.revision=1 and r.display_name='Rose Laurel' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/rose-laurel.png","mime":"image/png","width":480,"height":480,"bytes":51708,"sha256":"7e25c50a7105b7f9137622d17663b8e4a5e3a8a60b6b80d7daec602a81b4a825"}]}'::jsonb and r.availability=array['reward-only','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('9155a104-f8f9-425a-a9da-285fed5a5a1a'::uuid,'championship-rose-laurel-v1','accessory','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('9155a104-f8f9-425a-a9da-285fed5a5a1a'::uuid,1,'Rose Laurel','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['reward-only','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/rose-laurel.png","mime":"image/png","width":480,"height":480,"bytes":51708,"sha256":"7e25c50a7105b7f9137622d17663b8e4a5e3a8a60b6b80d7daec602a81b4a825"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='771c1c14-7386-435b-a245-f9187fcd7550'::uuid or code='famo-aurora-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='771c1c14-7386-435b-a245-f9187fcd7550'::uuid and i.code='famo-aurora-v1' and i.family='accessory' and i.status='active' and r.revision=1 and r.display_name='Aurora' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/aurora.png","mime":"image/png","width":480,"height":480,"bytes":51747,"sha256":"f3d8b36555d11e3a54288bc48f6d99bf47b831065e4fbd9befc95764c4ec3c39"}]}'::jsonb and r.availability=array['general']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('771c1c14-7386-435b-a245-f9187fcd7550'::uuid,'famo-aurora-v1','accessory','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('771c1c14-7386-435b-a245-f9187fcd7550'::uuid,1,'Aurora','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['general']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/aurora.png","mime":"image/png","width":480,"height":480,"bytes":51747,"sha256":"f3d8b36555d11e3a54288bc48f6d99bf47b831065e4fbd9befc95764c4ec3c39"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='96744659-9bae-48d4-a6de-00a7b01086b8'::uuid or code='famo-velvet-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='96744659-9bae-48d4-a6de-00a7b01086b8'::uuid and i.code='famo-velvet-v1' and i.family='accessory' and i.status='active' and r.revision=1 and r.display_name='Velvet' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/velvet.png","mime":"image/png","width":480,"height":480,"bytes":49273,"sha256":"afc8297ab3f97b529c24d7d82c80d617a46d391cfc114a0ff49af264181a7c44"}]}'::jsonb and r.availability=array['general']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('96744659-9bae-48d4-a6de-00a7b01086b8'::uuid,'famo-velvet-v1','accessory','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('96744659-9bae-48d4-a6de-00a7b01086b8'::uuid,1,'Velvet','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['general']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/championship/velvet.png","mime":"image/png","width":480,"height":480,"bytes":49273,"sha256":"afc8297ab3f97b529c24d7d82c80d617a46d391cfc114a0ff49af264181a7c44"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='6ec9af37-c7e1-4751-a4fe-95c92dd7f654'::uuid or code='famo-regalia-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='6ec9af37-c7e1-4751-a4fe-95c92dd7f654'::uuid and i.code='famo-regalia-v1' and i.family='accessory' and i.status='active' and r.revision=1 and r.display_name='Regalia' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/regalia.png","mime":"image/png","width":480,"height":480,"bytes":31943,"sha256":"c83925d00f0eac3f3d08b331fc68941052567cca3945bfd0886b35e7e4ad1dda"}]}'::jsonb and r.availability=array['vip','exclusive','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('6ec9af37-c7e1-4751-a4fe-95c92dd7f654'::uuid,'famo-regalia-v1','accessory','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('6ec9af37-c7e1-4751-a4fe-95c92dd7f654'::uuid,1,'Regalia','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['vip','exclusive','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/regalia.png","mime":"image/png","width":480,"height":480,"bytes":31943,"sha256":"c83925d00f0eac3f3d08b331fc68941052567cca3945bfd0886b35e7e4ad1dda"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='9e0d4aa2-9774-487a-a905-ea1120564fb3'::uuid or code='famo-starkeeper-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='9e0d4aa2-9774-487a-a905-ea1120564fb3'::uuid and i.code='famo-starkeeper-v1' and i.family='badge' and i.status='active' and r.revision=1 and r.display_name='Star Keeper' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/starkeeper.png","mime":"image/png","width":480,"height":480,"bytes":28064,"sha256":"0a1438f495c443e54127a7548a3440f7be31fa937c55750bea470ca6377af2d9"}]}'::jsonb and r.availability=array['reward-only','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('9e0d4aa2-9774-487a-a905-ea1120564fb3'::uuid,'famo-starkeeper-v1','badge','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('9e0d4aa2-9774-487a-a905-ea1120564fb3'::uuid,1,'Star Keeper','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['reward-only','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/starkeeper.png","mime":"image/png","width":480,"height":480,"bytes":28064,"sha256":"0a1438f495c443e54127a7548a3440f7be31fa937c55750bea470ca6377af2d9"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='d11c7a0f-ef52-420f-a2f4-652f061c1a20'::uuid or code='famo-rose-voice-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='d11c7a0f-ef52-420f-a2f4-652f061c1a20'::uuid and i.code='famo-rose-voice-v1' and i.family='badge' and i.status='active' and r.revision=1 and r.display_name='Rose Voice' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/rose-voice.png","mime":"image/png","width":480,"height":480,"bytes":26944,"sha256":"5d6c67dedcc01d2326d8721ac9b55444505f75935b2adb9b36982e948ce97c06"}]}'::jsonb and r.availability=array['general']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('d11c7a0f-ef52-420f-a2f4-652f061c1a20'::uuid,'famo-rose-voice-v1','badge','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('d11c7a0f-ef52-420f-a2f4-652f061c1a20'::uuid,1,'Rose Voice','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['general']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/rose-voice.png","mime":"image/png","width":480,"height":480,"bytes":26944,"sha256":"5d6c67dedcc01d2326d8721ac9b55444505f75935b2adb9b36982e948ce97c06"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='93dc9c30-5372-482c-a8af-cf240273add7'::uuid or code='famo-royal-mark-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='93dc9c30-5372-482c-a8af-cf240273add7'::uuid and i.code='famo-royal-mark-v1' and i.family='badge' and i.status='active' and r.revision=1 and r.display_name='Royal Mark' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/royal-mark.png","mime":"image/png","width":480,"height":480,"bytes":29929,"sha256":"859053efa9e6c76b7c51426f183ab6e7aab25713b7d9374dab0ad240bff36c33"}]}'::jsonb and r.availability=array['vip','exclusive','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('93dc9c30-5372-482c-a8af-cf240273add7'::uuid,'famo-royal-mark-v1','badge','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('93dc9c30-5372-482c-a8af-cf240273add7'::uuid,1,'Royal Mark','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['profile'],array['vip','exclusive','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/royal-mark.png","mime":"image/png","width":480,"height":480,"bytes":29929,"sha256":"859053efa9e6c76b7c51426f183ab6e7aab25713b7d9374dab0ad240bff36c33"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='d26f476d-15f8-4730-a0b7-3276494c8225'::uuid or code='famo-rose-chat-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='d26f476d-15f8-4730-a0b7-3276494c8225'::uuid and i.code='famo-rose-chat-v1' and i.family='chat-bubble' and i.status='active' and r.revision=1 and r.display_name='Rose Whisper' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/rose-chat.png","mime":"image/png","width":480,"height":480,"bytes":20500,"sha256":"5822472402916eab62841e4b2f20447dca0ac3bd690ceacf44acfde80de6ede8"}]}'::jsonb and r.availability=array['reward-only','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('d26f476d-15f8-4730-a0b7-3276494c8225'::uuid,'famo-rose-chat-v1','chat-bubble','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('d26f476d-15f8-4730-a0b7-3276494c8225'::uuid,1,'Rose Whisper','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['chat'],array['reward-only','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/rose-chat.png","mime":"image/png","width":480,"height":480,"bytes":20500,"sha256":"5822472402916eab62841e4b2f20447dca0ac3bd690ceacf44acfde80de6ede8"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='7c446677-7253-4bd2-a057-a65e2162dcd6'::uuid or code='famo-ocean-chat-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='7c446677-7253-4bd2-a057-a65e2162dcd6'::uuid and i.code='famo-ocean-chat-v1' and i.family='chat-bubble' and i.status='active' and r.revision=1 and r.display_name='Ocean Echo' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/ocean-chat.png","mime":"image/png","width":480,"height":480,"bytes":25378,"sha256":"b5f4d4a437ac010061764a3700e741de9289ff928b2129c2dc6f2d7a216ffdf5"}]}'::jsonb and r.availability=array['general']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('7c446677-7253-4bd2-a057-a65e2162dcd6'::uuid,'famo-ocean-chat-v1','chat-bubble','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('7c446677-7253-4bd2-a057-a65e2162dcd6'::uuid,1,'Ocean Echo','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['chat'],array['general']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/ocean-chat.png","mime":"image/png","width":480,"height":480,"bytes":25378,"sha256":"b5f4d4a437ac010061764a3700e741de9289ff928b2129c2dc6f2d7a216ffdf5"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='7aed0949-d652-4341-a222-a8e3ab329c12'::uuid or code='famo-midnight-chat-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='7aed0949-d652-4341-a222-a8e3ab329c12'::uuid and i.code='famo-midnight-chat-v1' and i.family='chat-bubble' and i.status='active' and r.revision=1 and r.display_name='Midnight' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/midnight-chat.png","mime":"image/png","width":480,"height":480,"bytes":21778,"sha256":"417bc6b8ccd318737bc4af9670d86efb31671e075b1c64a508767688ad31a80b"}]}'::jsonb and r.availability=array['vip','exclusive','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('7aed0949-d652-4341-a222-a8e3ab329c12'::uuid,'famo-midnight-chat-v1','chat-bubble','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('7aed0949-d652-4341-a222-a8e3ab329c12'::uuid,1,'Midnight','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['chat'],array['vip','exclusive','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/midnight-chat.png","mime":"image/png","width":480,"height":480,"bytes":21778,"sha256":"417bc6b8ccd318737bc4af9670d86efb31671e075b1c64a508767688ad31a80b"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='ddf968d5-92b3-4f9f-a184-de6b09c46631'::uuid or code='famo-rose-roadster-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='ddf968d5-92b3-4f9f-a184-de6b09c46631'::uuid and i.code='famo-rose-roadster-v1' and i.family='vehicle' and i.status='active' and r.revision=1 and r.display_name='Rose Roadster' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/rose-roadster.png","mime":"image/png","width":480,"height":480,"bytes":22924,"sha256":"33045f91103e585d5d7964ac067b3585743f38f4c28e37daa5bc7091bfce9aeb"}]}'::jsonb and r.availability=array['reward-only','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('ddf968d5-92b3-4f9f-a184-de6b09c46631'::uuid,'famo-rose-roadster-v1','vehicle','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('ddf968d5-92b3-4f9f-a184-de6b09c46631'::uuid,1,'Rose Roadster','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['voice-room'],array['reward-only','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/rose-roadster.png","mime":"image/png","width":480,"height":480,"bytes":22924,"sha256":"33045f91103e585d5d7964ac067b3585743f38f4c28e37daa5bc7091bfce9aeb"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='95fb4d97-ca96-459f-ad3d-6546f8ed922c'::uuid or code='famo-aurora-coupe-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='95fb4d97-ca96-459f-ad3d-6546f8ed922c'::uuid and i.code='famo-aurora-coupe-v1' and i.family='vehicle' and i.status='active' and r.revision=1 and r.display_name='Aurora Coupe' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/aurora-coupe.png","mime":"image/png","width":480,"height":480,"bytes":23375,"sha256":"4509219ef3286f4d359a724684b13ec512cb02271e305fa7c373183b32e1f0e2"}]}'::jsonb and r.availability=array['general']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('95fb4d97-ca96-459f-ad3d-6546f8ed922c'::uuid,'famo-aurora-coupe-v1','vehicle','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('95fb4d97-ca96-459f-ad3d-6546f8ed922c'::uuid,1,'Aurora Coupe','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['voice-room'],array['general']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/aurora-coupe.png","mime":"image/png","width":480,"height":480,"bytes":23375,"sha256":"4509219ef3286f4d359a724684b13ec512cb02271e305fa7c373183b32e1f0e2"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;

do $seed$ begin
 if exists(select 1 from famo_private.virtual_items where id='da2447cb-9d94-40d8-aec3-3766ec9b2727'::uuid or code='famo-royal-airship-v1') then
  if not exists(select 1 from famo_private.virtual_items i join famo_private.virtual_item_revisions r on r.item_id=i.id where i.id='da2447cb-9d94-40d8-aec3-3766ec9b2727'::uuid and i.code='famo-royal-airship-v1' and i.family='vehicle' and i.status='active' and r.revision=1 and r.display_name='Royal Airship' and r.asset_manifest='{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/royal-airship.png","mime":"image/png","width":480,"height":480,"bytes":24925,"sha256":"214e597a0b8eadb095be2a6dd3f8e08059a4487529ece5cd4722592c7b0f5cf0"}]}'::jsonb and r.availability=array['vip','exclusive','never-purchasable']::text[]) then raise exception 'store_catalog_conflicting_identity';end if;
 else
  insert into famo_private.virtual_items(id,code,family,status) values('da2447cb-9d94-40d8-aec3-3766ec9b2727'::uuid,'famo-royal-airship-v1','vehicle','active');
  insert into famo_private.virtual_item_revisions(item_id,revision,display_name,description,surfaces,availability,asset_manifest,source_rights) values('da2447cb-9d94-40d8-aec3-3766ec9b2727'::uuid,1,'Royal Airship','Original FAMO still artwork. Preview only; purchase and equip are not enabled.',array['voice-room'],array['vip','exclusive','never-purchasable']::text[],'{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/collection/royal-airship.png","mime":"image/png","width":480,"height":480,"bytes":24925,"sha256":"214e597a0b8eadb095be2a6dd3f8e08059a4487529ece5cd4722592c7b0f5cf0"}]}'::jsonb,'Original FAMO artwork created for the platform; source SVG retained in repository.');
 end if;
end $seed$;
