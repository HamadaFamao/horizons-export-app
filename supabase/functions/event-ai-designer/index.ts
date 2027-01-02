import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_TEMPLATES = new Set([
  'neon_stage',
  'velvet_voice',
  'golden_premiere',
  'arena_clash',
  'royal_gala',
  'clean_editorial',
]);

const VALID_LAYOUTS = new Set([
  'spotlight_split',
  'center_premiere',
  'magazine_ribbon',
  'host_duet',
]);

const VALID_STYLES = new Set([
  'glow_waves',
  'spotlight_beams',
  'cinema_frame',
  'geometric_grid',
]);

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function cleanSecret(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const s = (raw || '').trim();
  if (!s) return null;
  const unfenced = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildFallbackDesign(input: {
  event_category?: string;
  display_format?: string;
  event_language?: string;
  has_guest?: boolean;
}) {
  const cat = String(input.event_category || 'voice_room');
  const isAr = String(input.event_language || 'en').toLowerCase().startsWith('ar');
  const hasGuest = Boolean(input.has_guest);

  const template_id =
    cat === 'live_stream'
      ? 'neon_stage'
      : cat === 'video_episode'
        ? 'golden_premiere'
        : 'velvet_voice';

  const layout_preset = hasGuest
    ? 'host_duet'
    : input.display_format === 'hero_banner'
      ? 'spotlight_split'
      : 'center_premiere';

  const accent_color =
    cat === 'live_stream' ? '#fb7185' : cat === 'video_episode' ? '#fbbf24' : '#38bdf8';

  const badge_text = isAr
    ? cat === 'live_stream'
      ? 'سهرة مباشرة'
      : cat === 'video_episode'
        ? 'عرض حصري'
        : 'لقاء صوتي مميز'
    : cat === 'live_stream'
      ? 'LIVE SPECIAL'
      : cat === 'video_episode'
        ? 'PREMIERE EPISODE'
        : 'VOICE LOUNGE';

  return {
    template_id,
    layout_preset,
    accent_color,
    badge_text,
    suggested_subtitle: isAr
      ? 'انضم الآن وشاركنا أجمل اللحظات'
      : 'Join live guests, surprises & real-time moments',
    headline_align: layout_preset === 'center_premiere' ? 'center' : 'start',
    visual_style: cat === 'video_episode' ? 'cinema_frame' : cat === 'live_stream' ? 'spotlight_beams' : 'glow_waves',
    source: 'heuristic',
  };
}

function sanitizeAiDesign(raw: Record<string, unknown>, fallback: ReturnType<typeof buildFallbackDesign>) {
  const tpl = String(raw.template_id || '');
  const layout = String(raw.layout_preset || '');
  const style = String(raw.visual_style || '');
  const accent = String(raw.accent_color || '').trim();
  const badge = String(raw.badge_text || '').trim().slice(0, 32);
  const sub = String(raw.suggested_subtitle || '').trim().slice(0, 90);
  const align = String(raw.headline_align || '') === 'center' ? 'center' : 'start';

  return {
    template_id: VALID_TEMPLATES.has(tpl) ? tpl : fallback.template_id,
    layout_preset: VALID_LAYOUTS.has(layout) ? layout : fallback.layout_preset,
    accent_color: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : fallback.accent_color,
    badge_text: badge || fallback.badge_text,
    suggested_subtitle: sub || fallback.suggested_subtitle,
    headline_align: align,
    visual_style: VALID_STYLES.has(style) ? style : fallback.visual_style,
    source: 'ai',
  };
}

async function callGemini(prompt: string, apiKey: string): Promise<Record<string, unknown> | null> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.65,
              maxOutputTokens: 320,
              responseMimeType: 'application/json',
            },
          }),
        }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const parsed = extractJsonObject(text);
      if (parsed) return parsed;
    } catch {
      // try next model
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'method_not_allowed' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = cleanSecret(Deno.env.get('SUPABASE_URL'));
    const anonKey = cleanSecret(Deno.env.get('SUPABASE_ANON_KEY'));
    if (!authHeader || !supabaseUrl || !anonKey) {
      return jsonResponse({ success: false, error: 'unauthorized' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      return jsonResponse({ success: false, error: 'unauthorized' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const title = String(body?.title || '').trim().slice(0, 120);
    const subtitle = String(body?.subtitle || '').trim().slice(0, 140);
    const event_category = String(body?.event_category || 'voice_room');
    const display_format = String(body?.display_format || 'hero_banner');
    const event_language = String(body?.event_language || 'en');
    const has_guest = Boolean(body?.has_guest);

    const fallback = buildFallbackDesign({ event_category, display_format, event_language, has_guest });
    const geminiKey = cleanSecret(Deno.env.get('GEMINI_API_KEY'));

    if (!geminiKey) {
      return jsonResponse({ success: true, design: fallback });
    }

    const prompt = [
      'You are an elite art director for a modern live social app called FAMO.',
      'Choose the most balanced, high-contrast visual layout & palette for this event banner/card.',
      `Event Title: ${title || 'Untitled Live Event'}`,
      `Current Subtitle: ${subtitle || '(none)'}`,
      `Category: ${event_category}`,
      `Format: ${display_format} (${display_format === 'hero_banner' ? 'wide ribbon 702x220px' : 'vertical card 4:5'})`,
      `Language: ${event_language}`,
      `Has Guest Co-host: ${has_guest ? 'yes' : 'no'}`,
      'Return ONLY a valid JSON object with exact keys:',
      '- template_id: one of ["neon_stage","velvet_voice","golden_premiere","arena_clash","royal_gala","clean_editorial"]',
      '- layout_preset: one of ["spotlight_split","center_premiere","magazine_ribbon","host_duet"]',
      '- accent_color: 6-digit hex string (bright & high-contrast on dark gradient)',
      '- badge_text: short 2-3 word hype badge in the event language',
      '- suggested_subtitle: concise engaging tagline (max 60 chars) in the event language',
      '- headline_align: "start" or "center"',
      '- visual_style: one of ["glow_waves","spotlight_beams","cinema_frame","geometric_grid"]',
    ].join('\n');

    const parsed = await callGemini(prompt, geminiKey);
    const design = parsed ? sanitizeAiDesign(parsed, fallback) : fallback;
    return jsonResponse({ success: true, design });
  } catch (err) {
    return jsonResponse({ success: false, error: err instanceof Error ? err.message : 'internal_error' }, 500);
  }
});
