begin;
set local lock_timeout='5s';
do $$ declare d text;old text;replacement text;begin
 d=pg_get_functiondef('famo_private.broadcast_preview_base_api(uuid,text,jsonb)'::regprocedure);
 old='update famo_private.broadcast_contexts set broadcast_id=(r#>>''{broadcast,id}'')::uuid,phase=''active'',updated_at=clock_timestamp() where actor_id=p_actor;';
 replacement='update famo_private.broadcast_contexts set generation=generation+case when broadcast_id is distinct from (r#>>''{broadcast,id}'')::uuid then 1 else 0 end,
 operation_id=case when broadcast_id is distinct from (r#>>''{broadcast,id}'')::uuid then null else operation_id end,
 broadcast_id=(r#>>''{broadcast,id}'')::uuid,phase=''active'',updated_at=clock_timestamp() where actor_id=p_actor;';
 if position(old in d)=0 then raise exception 'unexpected_preview_context_definition';end if;
 d=replace(d,old,replacement);
 old='update famo_private.broadcast_contexts set broadcast_id=bid,phase=''active'',updated_at=clock_timestamp() where actor_id=target;';
 replacement='update famo_private.broadcast_contexts set generation=generation+case when broadcast_id is distinct from bid then 1 else 0 end,
 operation_id=case when broadcast_id is distinct from bid then null else operation_id end,
 broadcast_id=bid,phase=''active'',updated_at=clock_timestamp() where actor_id=target;';
 if position(old in d)=0 then raise exception 'unexpected_guest_context_definition';end if;
 execute replace(d,old,replacement);
end $$;
commit;
