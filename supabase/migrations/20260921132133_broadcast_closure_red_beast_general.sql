begin;
set local lock_timeout='5s';

-- Explicit user authorization: Red Beast is purchasable in General with every
-- existing financial/catalog value preserved. Do not touch historical ledgers.
do $$
declare before_row jsonb; after_row jsonb;
begin
 select to_jsonb(g) into before_row from public.gift_catalog g where id=80 for update;
 if before_row is null or before_row->>'name_en'<>'Red Beast'
    or before_row->>'code'<>'car' or before_row->>'category'<>'general'
    or before_row->>'cost'<>'1500' or before_row->>'gems_awarded'<>'1500'
    or before_row->>'reward_level'<>'34'
    or before_row->>'is_active'<>'true' or before_row->>'is_room_gift_enabled'<>'true'
    or before_row->>'is_lucky'<>'false' or before_row->>'is_vip_only'<>'false'
    or before_row->>'is_exclusive'<>'false' then
  raise exception 'Red Beast catalog changed; recheck before applying the approved eligibility correction';
 end if;
 update public.gift_catalog set bag_only=false where id=80;
 select to_jsonb(g) into after_row from public.gift_catalog g where id=80;
 if (before_row-'bag_only') is distinct from (after_row-'bag_only') then
  raise exception 'Red Beast correction changed fields beyond bag_only';
 end if;
end $$;
commit;
