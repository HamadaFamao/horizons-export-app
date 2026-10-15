-- RELEASE CANDIDATE, NOT APPLIED: add cosmetics to existing trial authority, preserve every Staff/Admin/session/stop check.
begin;
do $predecessor$
begin
 if md5(pg_get_functiondef('public.competition_trial_stop(jsonb)'::regprocedure))<>'3d9b6ab4396eee7629a0e2c9dfbc6b7b'
 or md5(pg_get_functiondef('public.competition_trial_admin(text,jsonb)'::regprocedure))<>'15b9dd3a20980803b4dd5662242404a9' then
 raise exception 'cosmetic_reward_predecessor_drift';end if;
end $predecessor$;
do $$declare body text;needle text;begin
 body=pg_get_functiondef('public.competition_trial_stop(jsonb)'::regprocedure);
 needle='else raise exception ''competition_reward_adapter_unavailable'';end if;';
 if (length(body)-length(replace(body,needle,'')))/length(needle)<>1 then raise exception 'cosmetic_stop_predecessor_drift';end if;
 body=replace(body,needle,'elsif r.reward->>''kind'' in(''accessory'',''profile_frame'',''title_badge'') then receipt=famo_private.grant_competition_cosmetic(ctx); '||needle);
 execute body;
 body=pg_get_functiondef('public.competition_trial_admin(text,jsonb)'::regprocedure);
 needle='r->>''kind'' not in(''coins'',''vip'')';
 if (length(body)-length(replace(body,needle,'')))/length(needle)<>1 then raise exception 'cosmetic_start_predecessor_drift';end if;
 body=replace(body,needle,'(r->>''kind'' not in(''coins'',''vip'') and not exists(select 1 from famo_private.cosmetic_slots s where s.item_id=(r->>''item_id'')::uuid and s.revision=(r->>''revision'')::integer))');
 needle='cfg=settings.configuration;';
 if (length(body)-length(replace(body,needle,'')))/length(needle)<>1 then raise exception 'cosmetic_config_predecessor_drift';end if;
 body=replace(body,needle,needle||' perform famo_competition_admin.validate_catalog((select coalesce(jsonb_agg(r),''[]'') from jsonb_array_elements(cfg->''reward_tiers'') t cross join lateral jsonb_array_elements(t->''rewards'') r));');
 execute body;
end$$;
commit;
