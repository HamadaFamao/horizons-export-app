import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { AccessToken } from "npm:livekit-server-sdk";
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
    const { room, user } = await req.json();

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

    const at = new AccessToken(apiKey, apiSecret, {
      identity: identity.user.id,
    });

    at.addGrant({
      roomJoin: true,
      room: String(room),
      canPublish: true,
      canSubscribe: true,
    });

    const token = await at.toJwt();

    return new Response(JSON.stringify({ token }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || "Unexpected error" }),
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

