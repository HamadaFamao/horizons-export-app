BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.messages ADD COLUMN shared_content jsonb, ADD COLUMN client_request_id uuid;
CREATE UNIQUE INDEX messages_sender_request_unique ON public.messages(sender_id,client_request_id)
 WHERE client_request_id IS NOT NULL;

-- Identity only, never a copied caption/media URL or an access grant.
CREATE FUNCTION famo_private.shared_content_valid(c jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(jsonb_typeof(c)='object' AND c->>'version'='1'
 AND c->>'kind' IN('post','room','studio','profile') AND jsonb_typeof(c->'id')='string'
 AND c-'version'-'kind'-'id'='{}'::jsonb AND
 CASE WHEN c->>'kind' IN('room','studio') THEN c->>'id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
 ELSE c->>'id' ~ '^[1-9][0-9]{0,17}$' END,false)
$$;
REVOKE ALL ON FUNCTION famo_private.shared_content_valid(jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION famo_private.guard_shared_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.threads; recipient uuid;
BEGIN
 IF TG_OP='UPDATE' THEN
   IF NEW.shared_content IS DISTINCT FROM OLD.shared_content OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
   OR (OLD.client_request_id IS NOT NULL AND (NEW.sender_id IS DISTINCT FROM OLD.sender_id OR NEW.thread_id IS DISTINCT FROM OLD.thread_id OR NEW.body IS DISTINCT FROM OLD.body)) THEN
     RAISE EXCEPTION 'shared_message_immutable' USING ERRCODE='42501';
   END IF;
   RETURN NEW;
 END IF;
 IF NEW.shared_content IS NULL AND NEW.client_request_id IS NULL THEN RETURN NEW;END IF;
 IF NOT famo_private.shared_content_valid(NEW.shared_content) OR NEW.client_request_id IS NULL THEN RAISE EXCEPTION 'invalid_shared_content' USING ERRCODE='22023';END IF;
 SELECT * INTO t FROM public.threads WHERE id=NEW.thread_id;
 IF auth.uid() IS NULL OR NEW.sender_id IS DISTINCT FROM auth.uid() OR NOT coalesce(auth.uid() IN(t.user_a,t.user_b),false) THEN
   RAISE EXCEPTION 'share_not_authorized' USING ERRCODE='42501';END IF;
 recipient:=CASE WHEN t.user_a=auth.uid() THEN t.user_b ELSE t.user_a END;
 IF recipient IS NULL OR NOT famo_private.connections_allowed(auth.uid(),recipient)
 OR EXISTS(SELECT 1 FROM public.profiles WHERE id=recipient AND coalesce(do_not_disturb,false)) THEN
   RAISE EXCEPTION 'share_recipient_unavailable' USING ERRCODE='42501';END IF;
 IF NOT coalesce(t.open_until>now(),false) AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND vip_until>now()) THEN
   RAISE EXCEPTION 'share_chat_locked' USING ERRCODE='42501';END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION famo_private.guard_shared_message() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_shared_message BEFORE INSERT OR UPDATE ON public.messages
FOR EACH ROW EXECUTE FUNCTION famo_private.guard_shared_message();

-- Invoker keeps the existing Messages RLS and notification/unread triggers.
CREATE FUNCTION public.send_shared_content_message(p_thread_id uuid,p_request_id uuid,p_content jsonb,p_text text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE m public.messages; actor uuid:=auth.uid(); label text; route text; body_text text;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'share_not_authenticated' USING ERRCODE='42501';END IF;
 IF p_request_id IS NULL OR p_content IS NULL OR length(coalesce(p_text,''))>4000 THEN RAISE EXCEPTION 'invalid_shared_content' USING ERRCODE='22023';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.threads WHERE id=p_thread_id AND actor IN(user_a,user_b)) THEN RAISE EXCEPTION 'share_not_authorized' USING ERRCODE='42501';END IF;
 label:=CASE p_content->>'kind' WHEN 'post' THEN 'Famo post' WHEN 'room' THEN 'Famo room' WHEN 'studio' THEN 'Famo Podcast invitation' WHEN 'profile' THEN 'Famo profile' END;
 route:=CASE p_content->>'kind' WHEN 'post' THEN 'post' WHEN 'room' THEN 'rooms' WHEN 'studio' THEN 'creator/session' WHEN 'profile' THEN 'user' END;
 body_text:=CASE WHEN btrim(coalesce(p_text,''))<>'' THEN btrim(p_text)||E'\n\n' ELSE '' END||label||E'\nhttps://getfamo.com/'||route||'/'||(p_content->>'id');
 PERFORM pg_advisory_xact_lock(hashtextextended('famo-share:'||actor::text||':'||p_request_id::text,0));
 SELECT * INTO m FROM public.messages WHERE sender_id=actor AND client_request_id=p_request_id;
 IF FOUND THEN
   IF m.thread_id IS DISTINCT FROM p_thread_id OR m.shared_content IS DISTINCT FROM p_content OR m.body IS DISTINCT FROM body_text THEN
     RAISE EXCEPTION 'share_request_conflict' USING ERRCODE='22023';END IF;
   RETURN jsonb_build_object('message',to_jsonb(m),'replayed',true);
 END IF;
 INSERT INTO public.messages(thread_id,sender_id,body,shared_content,client_request_id)
 VALUES(p_thread_id,actor,body_text,p_content,p_request_id) RETURNING * INTO m;
 RETURN jsonb_build_object('message',to_jsonb(m),'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.send_shared_content_message(uuid,uuid,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_shared_content_message(uuid,uuid,jsonb,text) TO authenticated;

-- The same audience rules as the approved Connections profile-posts RPC.
-- Reposts must not disclose a now-private original. No posts RLS/grants changed.
CREATE FUNCTION famo_private.shared_post_visible(p_id bigint) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.posts; next_id bigint:=p_id; visited bigint[]:='{}'; viewer uuid:=auth.uid();
BEGIN
 LOOP
   IF next_id=ANY(visited) OR cardinality(visited)>=10 THEN RETURN false;END IF;
   visited:=array_append(visited,next_id);
   SELECT * INTO p FROM public.posts WHERE id=next_id;
   IF NOT FOUND OR p.is_active IS DISTINCT FROM true THEN RETURN false;END IF;
   IF viewer IS NOT NULL AND NOT famo_private.connections_allowed(viewer,p.user_id) THEN RETURN false;END IF;
   IF NOT (coalesce(p.visibility,'public')='public' OR p.user_id=viewer
     OR (p.visibility='friends' AND famo_private.connections_mutual(viewer,p.user_id))
     OR (p.visibility='followers' AND EXISTS(SELECT 1 FROM public.user_follows WHERE follower_id=viewer AND following_id=p.user_id))) IS TRUE THEN RETURN false;END IF;
   IF p.repost_of IS NULL THEN RETURN true;END IF;
   next_id:=p.repost_of;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION famo_private.shared_post_visible(bigint) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_shared_content(p_kind text,p_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF p_kind='post' AND p_id ~ '^[1-9][0-9]{0,17}$' THEN
   IF NOT famo_private.shared_post_visible(p_id::bigint) THEN RETURN jsonb_build_object('available',false);END IF;
   SELECT jsonb_build_object('available',true,'kind','post','id',p.id::text,'type',p.type,'caption',p.caption,
     'media_url',p.media_url,'thumbnail_url',p.thumbnail_url,'duration_seconds',p.duration_seconds,
     'visibility',p.visibility,'is_active',p.is_active,'is_pinned',p.is_pinned,'created_at',p.created_at,
     'user_id',p.user_id,'user_name',u.name,'user_avatar',u.avatar_url,'user_profile_id',u.profile_id)
   INTO result FROM public.posts p JOIN public.profiles u ON u.id=p.user_id WHERE p.id=p_id::bigint;
   RETURN coalesce(result,jsonb_build_object('available',false));
 ELSIF p_kind='room' AND auth.uid() IS NOT NULL AND p_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
   IF public.room_voice_access(p_id::uuid) IS DISTINCT FROM true THEN RETURN jsonb_build_object('available',false);END IF;
   SELECT jsonb_build_object('available',true,'kind','room','id',r.id::text,'title',r.title,'thumbnail_url',r.avatar_url)
   INTO result FROM public.live_rooms r WHERE r.id=p_id::uuid;
   RETURN coalesce(result,jsonb_build_object('available',false));
 END IF;
 -- Studio/profile use an identity-only card. Their existing destination performs
 -- authorization. No private session title, host or media is exposed here.
 RETURN jsonb_build_object('available',false);
END $$;
REVOKE ALL ON FUNCTION public.get_shared_content(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_content(text,text) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
