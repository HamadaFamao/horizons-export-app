import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { SignJWT } from "npm:jose@5.9.6";
import { createClient } from "npm:@supabase/supabase-js@2.30.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: corsHeaders });
  }

  try {
    const { room, user, protocol } = await req.json();
    if (protocol !== 'voice-context-v1' || Deno.env.get('VOICE_MEDIA_CONTEXT_PROTOCOL') !== 'v1') {
      return Response.json({ error: 'voice_reentry_required' }, { status: 409, headers: corsHeaders });
    }

    // Family credentials are issued only by the authenticated Family gateway.
    if (String(room).toLowerCase().startsWith("famo-family-meeting-")) {
      return new Response(JSON.stringify({error:"family_gateway_required"}), {status:403,headers:{...corsHeaders,"Content-Type":"application/json"}});
    }

    const authorization = req.headers.get("Authorization") || "";
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const jwt = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!jwt) {
      return new Response(JSON.stringify({ error: "authentication_required" }), { status: 401, headers: corsHeaders });
    }
    const { data: identity, error: authError } = await supabase.auth.getUser(jwt);
    if (authError || !identity?.user || String(user) !== identity.user.id) {
      return new Response(JSON.stringify({ error: "authentication_required" }), { status: 401, headers: corsHeaders });
    }
    const { data: allowed, error: accessError } = await supabase.rpc("room_admission_access", { p_room_id: room });
    if (accessError || allowed !== true) {
      return new Response(JSON.stringify({ error: "room_unavailable" }), { status: 403, headers: corsHeaders });
    }

    const apiKey = Deno.env.get("LIVEKIT_API_KEY");
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
    const livekitUrl = (
      Deno.env.get("LIVEKIT_URL") ||
      Deno.env.get("VOICE_LIVEKIT_URL") ||
      "wss://singlesdate-voice-axhc4zy4.livekit.cloud"
    ).trim();

    if (!apiKey || !apiSecret) {
      return new Response(
        JSON.stringify({ error: "Missing LiveKit secrets" }),
        {
          status: 500,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
          },
        }
      );
    }

    const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: context, error: contextError } = await service.rpc('voice_media_open', {
      p_room_id: room, p_actor_id: identity.user.id,
    });
    if (contextError || !context || context.actor_id !== identity.user.id || context.room_id !== room ||
        !Number.isSafeInteger(context.nbf) || Math.abs(Date.now()/1000 - context.nbf) > 10) {
      return Response.json({ error: 'voice_context_unavailable' }, { status: 503, headers: corsHeaders });
    }
    // Fixed birth nbf: signing/delivery racing retirement never creates a post-cutoff token for X.
    // Every connection receives a new server context; no token reissue to a retired identity.
    // Use a 24h token exp so LiveKit SDK internal WebSocket reconnects during long rooms never fail with expired JWT;
    // server-side kick/ban/leave still revokes access immediately via voice_media_worker REMOVE operations.
    const token = await new SignJWT({ video: {
      roomJoin: true, room: String(room), canSubscribe: true, canPublish: false,
      canPublishData: false, canUpdateOwnMetadata: false, canPublishSources: [],
    } }).setProtectedHeader({ alg: 'HS256' }).setIssuer(apiKey).setSubject(context.identity)
      .setNotBefore(context.nbf).setExpirationTime(context.nbf + 86400)
      .sign(new TextEncoder().encode(apiSecret));
    const { data: current, error: currentError } = await supabase.rpc('voice_media_snapshot', { p_room_id: room });
    if (currentError || !current?.some((c: { context_id: string }) => c.context_id === context.context_id)) {
      return Response.json({ error: 'voice_context_retired' }, { status: 409, headers: corsHeaders });
    }

    return new Response(JSON.stringify({ token, url: livekitUrl, context, protocol: 'voice-context-v1' }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch {
    return new Response(
      JSON.stringify({ error: "voice_token_unavailable" }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  }
});

