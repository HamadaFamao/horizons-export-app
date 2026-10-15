-- LOCAL ONLY. Additive read projection; no grant/equip/purchase/settlement changes.
begin;
create function public.cosmetic_appearance_read(p_surface text,p_context uuid,p_targets uuid[]) returns jsonb
language plpgsql volatile security definer set search_path='' set statement_timeout='4s' set lock_timeout='2s' as $body$
declare actor uuid;items jsonb;ttl integer;stamp timestamptz;
begin
 actor=famo_competitions.require_viewer();
 perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
 if p_surface is null or p_surface not in('profile','thread','room') or p_context is null
 or p_targets is null or coalesce(array_ndims(p_targets),1)<>1 or cardinality(p_targets)>50 or array_position(p_targets,null) is not null
 then raise exception 'cosmetic_context_invalid' using errcode='22023';end if;
 if p_surface='profile' and (cardinality(p_targets)<>1 or p_targets[1]<>p_context)
 then raise exception 'cosmetic_context_invalid' using errcode='22023';end if;
 if p_surface='thread' and not exists(select 1 from public.threads t where t.id=p_context and actor in(t.user_a,t.user_b)
 and famo_identity.account_ok(t.user_a) and famo_identity.account_ok(t.user_b) and famo_private.connections_allowed(t.user_a,t.user_b))
 then raise exception 'cosmetic_context_denied' using errcode='42501';end if;
 if p_surface='room' and public.room_admission_access(p_context) is distinct from true
 then raise exception 'cosmetic_context_denied' using errcode='42501';end if;
 stamp=clock_timestamp();
 select coalesce(jsonb_agg(x.payload order by x.user_id,x.slot),'[]'),coalesce(min(x.ttl),5000) into items,ttl from (
 select l.user_id,s.slot,jsonb_build_object('user_id',l.user_id,'slot',s.slot,'item_id',g.item_id,'revision',g.revision,
 'name',r.display_name,'image_url',(select a->>'uri' from jsonb_array_elements(r.asset_manifest->'assets') a where a->>'role'='thumbnail' limit 1)) payload,
 case when g.expires_at is null then 5000 else least(5000,greatest(0,floor(extract(epoch from (g.expires_at-stamp))*1000)))::integer end ttl
 from famo_private.cosmetic_loadouts l
 join famo_private.cosmetic_awards g on g.user_id=l.user_id
 join famo_private.cosmetic_slots s on s.item_id=g.item_id and s.revision=g.revision and l.slots->>s.slot=g.id::text
 join famo_private.virtual_items i on i.id=g.item_id and i.status='active'
 join famo_private.virtual_item_revisions r on r.item_id=g.item_id and r.revision=g.revision
 where l.user_id=any(p_targets) and famo_identity.can_disclose(l.user_id)
 and (s.slot<>'frame' or famo_identity.profile_photo_visible(l.user_id))
 and g.revoked_at is null and (g.expires_at is null or g.expires_at>stamp)
 and (p_surface='profile' or (p_surface='thread' and exists(select 1 from public.threads t where t.id=p_context and l.user_id in(t.user_a,t.user_b)))
 or (p_surface='room' and exists(select 1 from public.live_room_messages m where m.room_id=p_context and m.sender_user_id=l.user_id and m.deleted_at is null)))
 ) x;
 return jsonb_build_object('viewer_id',actor,'surface',p_surface,'context_id',p_context,'items',items,'valid_for_ms',ttl);
end $body$;
revoke all on function public.cosmetic_appearance_read(text,uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.cosmetic_appearance_read(text,uuid,uuid[]) to authenticated;
commit;
