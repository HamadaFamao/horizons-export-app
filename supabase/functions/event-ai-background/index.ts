import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function cleanSecret(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function buildTextFreePrompt(input: {
  title: string;
  subtitle: string;
  category: string;
  displayFormat: string;
  mood: string;
}): string {
  const ratioDesc =
    input.displayFormat === 'hero_banner'
      ? 'ultra-wide horizontal panoramic stage backdrop (702x220 ratio), dark clean negative space on one side for crisp title overlay'
      : 'vertical portrait event poster background (4:5 ratio), balanced atmospheric center and darker lower area for crisp title overlay';
  const vibe =
    input.category === 'live_stream'
      ? 'concert spotlights, vibrant neon rim glow, glossy modern broadcast studio stage'
      : input.category === 'video_episode'
        ? 'luxury cinema lighting, warm golden bokeh, refined film premiere aesthetic'
        : 'velvet night audio lounge, glowing soundwave ribbons, rich indigo and cyan ambience';

  return [
    `High-resolution studio-grade digital background artwork for a live social event.`,
    `Format & composition: ${ratioDesc}.`,
    `Visual mood: ${vibe}. ${input.mood ? `Theme inspiration: ${input.mood}.` : ''}`,
    input.title ? `Subtle thematic tone inspired by: "${input.title.slice(0, 80)}".` : '',
    `Strictly NO text, NO letters, NO words, NO logos, NO watermarks, NO UI buttons anywhere in the image.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Pluggable backend image adapter.
 * Provider credentials stay strictly server-side; client responses never reveal the provider name.
 */
async function generateImageBytes(
  provider: string,
  apiKey: string,
  modelOverride: string,
  endpointOverride: string,
  prompt: string,
  displayFormat: string
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const isWide = displayFormat === 'hero_banner';

  if (provider === 'gemini') {
    const model = modelOverride || 'imagen-3.0-generate-002';
    const url =
      endpointOverride ||
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predict?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: {
          sampleCount: 1,
          aspectRatio: isWide ? '16:9' : '3:4',
        },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
    const mime = data?.predictions?.[0]?.mimeType || 'image/png';
    if (!b64) return null;
    return { bytes: decodeBase64ToBytes(b64), contentType: mime };
  }

  if (provider === 'openai') {
    const url = endpointOverride || 'https://api.openai.com/v1/images/generations';
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelOverride || 'gpt-image-1',
        prompt,
        size: isWide ? '1536x1024' : '1024x1536',
        n: 1,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const item = data?.data?.[0];
    if (item?.b64_json) {
      return { bytes: decodeBase64ToBytes(item.b64_json), contentType: 'image/png' };
    }
    if (item?.url) {
      const imgRes = await fetch(item.url);
      if (!imgRes.ok) return null;
      return {
        bytes: new Uint8Array(await imgRes.arrayBuffer()),
        contentType: imgRes.headers.get('content-type') || 'image/png',
      };
    }
    return null;
  }

  if (provider === 'flux' || provider === 'custom') {
    if (!endpointOverride) return null;
    const res = await fetch(endpointOverride, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelOverride || undefined,
        prompt,
        width: isWide ? 1404 : 800,
        height: isWide ? 440 : 1000,
      }),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (ct.startsWith('image/')) {
      return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: ct };
    }
    const data = await res.json();
    const b64 = data?.image_base64 || data?.b64_json || data?.data?.[0]?.b64_json;
    if (b64) {
      return { bytes: decodeBase64ToBytes(b64), contentType: 'image/png' };
    }
    const imgUrl = data?.image_url || data?.url || data?.data?.[0]?.url;
    if (imgUrl) {
      const imgRes = await fetch(imgUrl);
      if (!imgRes.ok) return null;
      return {
        bytes: new Uint8Array(await imgRes.arrayBuffer()),
        contentType: imgRes.headers.get('content-type') || 'image/png',
      };
    }
    return null;
  }

  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ success: false, code: 'method_not_allowed' }, 405);

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = cleanSecret(Deno.env.get('SUPABASE_URL'));
    const anonKey = cleanSecret(Deno.env.get('SUPABASE_ANON_KEY'));
    const serviceRoleKey = cleanSecret(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
    if (!authHeader || !supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ success: false, code: 'unauthorized' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();
    if (authErr || !user) {
      return jsonResponse({ success: false, code: 'unauthorized' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: settings } = await adminClient
      .from('creator_event_settings')
      .select('ai_artwork_enabled')
      .eq('id', 1)
      .maybeSingle();

    if (!settings?.ai_artwork_enabled) {
      return jsonResponse({ success: false, code: 'ai_artwork_not_enabled' });
    }

    const provider = cleanSecret(Deno.env.get('AI_IMAGE_PROVIDER') || 'gemini').toLowerCase();
    const apiKey = cleanSecret(Deno.env.get('AI_IMAGE_API_KEY'));
    const modelOverride = cleanSecret(Deno.env.get('AI_IMAGE_MODEL'));
    const endpointOverride = cleanSecret(Deno.env.get('AI_IMAGE_ENDPOINT'));

    if (!apiKey) {
      return jsonResponse({ success: false, code: 'provider_not_configured' });
    }

    const body = await req.json().catch(() => ({}));
    const prompt = buildTextFreePrompt({
      title: String(body?.title || '').trim(),
      subtitle: String(body?.subtitle || '').trim(),
      category: String(body?.event_category || 'voice_room'),
      displayFormat: String(body?.display_format || 'hero_banner'),
      mood: String(body?.mood || '').trim(),
    });

    const generated = await generateImageBytes(
      provider,
      apiKey,
      modelOverride,
      endpointOverride,
      prompt,
      String(body?.display_format || 'hero_banner')
    );

    if (!generated) {
      return jsonResponse({ success: false, code: 'generation_failed' });
    }

    const ext = generated.contentType.includes('jpeg') || generated.contentType.includes('jpg') ? 'jpg' : 'png';
    const path = `${user.id}/events/ai-bg-${Date.now()}.${ext}`;
    const { error: uploadErr } = await adminClient.storage
      .from('event-media')
      .upload(path, generated.bytes, {
        contentType: generated.contentType,
        upsert: false,
      });

    if (uploadErr) {
      return jsonResponse({ success: false, code: 'storage_upload_failed' });
    }

    const { data: pub } = adminClient.storage.from('event-media').getPublicUrl(path);
    return jsonResponse({
      success: true,
      image_url: pub?.publicUrl || '',
    });
  } catch {
    return jsonResponse({ success: false, code: 'internal_error' }, 500);
  }
});
