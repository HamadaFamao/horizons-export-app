import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_TEMPLATES = [
  'neon_stage',
  'velvet_voice',
  'golden_premiere',
  'arena_clash',
  'royal_gala',
  'clean_editorial',
];
const VALID_LAYOUTS = ['spotlight_split', 'center_premiere', 'magazine_ribbon', 'host_duet'];
const VALID_FONTS = ['Cairo', 'Tajawal', 'Changa', 'Amiri', 'Outfit'];
const VALID_SIZES = ['sm', 'md', 'lg'];
const VALID_ALIGNS = ['start', 'center', 'end'];
const VALID_POSITIONS = ['top', 'center', 'bottom'];
const VALID_STYLES = ['glow_waves', 'spotlight_beams', 'cinema_frame', 'geometric_grid'];

const VARIANT_PALETTES = [
  { template_id: 'neon_stage', layout_preset: 'spotlight_split', font_family: 'Cairo', title_size: 'lg', text_color: '#ffffff', accent_color: '#38bdf8', headline_align: 'start', text_position: 'center', visual_style: 'spotlight_beams' },
  { template_id: 'royal_gala', layout_preset: 'center_premiere', font_family: 'Amiri', title_size: 'lg', text_color: '#fde68a', accent_color: '#fbbf24', headline_align: 'center', text_position: 'center', visual_style: 'cinema_frame' },
  { template_id: 'arena_clash', layout_preset: 'magazine_ribbon', font_family: 'Changa', title_size: 'lg', text_color: '#ffffff', accent_color: '#fb7185', headline_align: 'start', text_position: 'bottom', visual_style: 'geometric_grid' },
  { template_id: 'golden_premiere', layout_preset: 'spotlight_split', font_family: 'Tajawal', title_size: 'md', text_color: '#fde68a', accent_color: '#fbbf24', headline_align: 'start', text_position: 'center', visual_style: 'cinema_frame' },
  { template_id: 'velvet_voice', layout_preset: 'host_duet', font_family: 'Cairo', title_size: 'md', text_color: '#a5f3fc', accent_color: '#a78bfa', headline_align: 'start', text_position: 'bottom', visual_style: 'glow_waves' },
  { template_id: 'clean_editorial', layout_preset: 'magazine_ribbon', font_family: 'Outfit', title_size: 'lg', text_color: '#fecdd3', accent_color: '#34d399', headline_align: 'center', text_position: 'center', visual_style: 'geometric_grid' },
];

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

function buildVariantFallback(input: {
  variant_seed?: number;
  current_template_id?: string;
  event_language?: string;
  has_guest?: boolean;
}) {
  const seed = Math.max(0, Math.floor(Number(input.variant_seed || 0)));
  const isAr = String(input.event_language || 'en').toLowerCase().startsWith('ar');
  let pick = VARIANT_PALETTES[seed % VARIANT_PALETTES.length];
  if (input.current_template_id && pick.template_id === input.current_template_id) {
    pick = VARIANT_PALETTES[(seed + 1) % VARIANT_PALETTES.length];
  }
  return {
    ...pick,
    layout_preset: input.has_guest && seed % 2 === 1 ? 'host_duet' : pick.layout_preset,
    suggested_subtitle: isAr
      ? 'انضم الآن وشاركنا أجمل اللحظات المباشرة'
      : 'Join live guests, surprises & real-time moments',
    source: 'heuristic',
  };
}

function sanitizeAiDesign(
  raw: Record<string, unknown>,
  fallback: ReturnType<typeof buildVariantFallback>,
  currentTemplateId: string
) {
  const tplRaw = String(raw.template_id || '');
  const tpl = VALID_TEMPLATES.includes(tplRaw) && tplRaw !== currentTemplateId ? tplRaw : fallback.template_id;
  const layout = VALID_LAYOUTS.includes(String(raw.layout_preset || '')) ? String(raw.layout_preset) : fallback.layout_preset;
  const font = VALID_FONTS.includes(String(raw.font_family || '')) ? String(raw.font_family) : fallback.font_family;
  const size = VALID_SIZES.includes(String(raw.title_size || '')) ? String(raw.title_size) : fallback.title_size;
  const align = VALID_ALIGNS.includes(String(raw.headline_align || '')) ? String(raw.headline_align) : fallback.headline_align;
  const pos = VALID_POSITIONS.includes(String(raw.text_position || '')) ? String(raw.text_position) : fallback.text_position;
  const style = VALID_STYLES.includes(String(raw.visual_style || '')) ? String(raw.visual_style) : fallback.visual_style;
  const accent = String(raw.accent_color || '').trim();
  const textColor = String(raw.text_color || '').trim();
  const sub = String(raw.suggested_subtitle || '').trim().slice(0, 90);

  return {
    template_id: tpl,
    layout_preset: layout,
    font_family: font,
    title_size: size,
    text_color: /^#[0-9a-fA-F]{6}$/.test(textColor) ? textColor : fallback.text_color,
    accent_color: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : fallback.accent_color,
    headline_align: align,
    text_position: pos,
    visual_style: style,
    suggested_subtitle: sub || fallback.suggested_subtitle,
    source: 'ai',
  };
}

async function callGemini(prompt: string, apiKey: string): Promise<Record<string, unknown> | null> {
  for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.9,
              maxOutputTokens: 360,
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
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ success: false, error: 'method_not_allowed' }, 405);

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = cleanSecret(Deno.env.get('SUPABASE_URL'));
    const anonKey = cleanSecret(Deno.env.get('SUPABASE_ANON_KEY'));
    if (!authHeader || !supabaseUrl || !anonKey) return jsonResponse({ success: false, error: 'unauthorized' }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return jsonResponse({ success: false, error: 'unauthorized' }, 401);

    const body = await req.json().catch(() => ({}));
    const title = String(body?.title || '').trim().slice(0, 120);
    const subtitle = String(body?.subtitle || '').trim().slice(0, 140);
    const event_category = String(body?.event_category || 'voice_room');
    const display_format = String(body?.display_format || 'hero_banner');
    const event_language = String(body?.event_language || 'en');
    const design_mode = String(body?.design_mode || 'template');
    const current_template_id = String(body?.current_template_id || '');
    const variant_seed = Number(body?.variant_seed || 0);
    const has_guest = Boolean(body?.has_guest);

    const fallback = buildVariantFallback({ variant_seed, current_template_id, event_language, has_guest });
    const geminiKey = cleanSecret(Deno.env.get('GEMINI_API_KEY'));
    if (!geminiKey) return jsonResponse({ success: true, design: fallback });

    const prompt = [
      'You are a bold art director for FAMO live events.',
      `Design variation #${variant_seed + 1}. MUST pick a DIFFERENT template_id than "${current_template_id}" for an unmistakable visual refresh!`,
      `Title: ${title || 'Untitled Live Event'}`,
      `Subtitle: ${subtitle || '(none)'}`,
      `Category: ${event_category}`,
      `Mode: ${design_mode}`,
      `Format: ${display_format} (${display_format === 'hero_banner' ? 'wide ribbon 702x220px' : 'vertical card 4:5'})`,
      `Language: ${event_language}`,
      `Has Guest: ${has_guest ? 'yes' : 'no'}`,
      'Return ONLY valid JSON with exact keys:',
      `- template_id: one of ${JSON.stringify(VALID_TEMPLATES)} (NOT "${current_template_id}")`,
      `- layout_preset: one of ${JSON.stringify(VALID_LAYOUTS)}`,
      `- font_family: one of ${JSON.stringify(VALID_FONTS)} (prefer Arabic-friendly Cairo/Tajawal/Changa/Amiri for Arabic, Outfit/Cairo for English)`,
      `- title_size: one of ${JSON.stringify(VALID_SIZES)}`,
      '- text_color: bright readable 6-digit hex (e.g. #ffffff, #fde68a, #a5f3fc, #fecdd3)',
      '- accent_color: vibrant 6-digit hex glow',
      `- headline_align: one of ${JSON.stringify(VALID_ALIGNS)}`,
      `- text_position: one of ${JSON.stringify(VALID_POSITIONS)}`,
      `- visual_style: one of ${JSON.stringify(VALID_STYLES)}`,
      '- suggested_subtitle: short punchy tagline (max 60 chars) in the event language',
    ].join('\n');

    const parsed = await callGemini(prompt, geminiKey);
    const design = parsed ? sanitizeAiDesign(parsed, fallback, current_template_id) : fallback;
    return jsonResponse({ success: true, design });
  } catch (err) {
    return jsonResponse({ success: false, error: err instanceof Error ? err.message : 'internal_error' }, 500);
  }
});
