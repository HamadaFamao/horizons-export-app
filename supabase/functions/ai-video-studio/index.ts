import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const STYLE_PROMPTS: Record<string, string> = {
  cinematic:
    'Ultra-detailed cinematic photography, anamorphic lens bokeh, golden hour volumetric lighting, rich film color grading, photorealistic 8k camera movement, no text on screen',
  anime:
    'Masterpiece modern anime cinema frame, Makoto Shinkai atmospheric lighting, luminous skies, expressive detailed scenery, vibrant cel-shaded artistry, no text on screen',
  neon_cyber:
    'Futuristic neon cyberpunk metropolis, glowing magenta and cyan reflections on rain-slicked streets, atmospheric mist, volumetric light beams, Unreal Engine 5 realism, no text on screen',
  dreamy_3d:
    'Pixar and DreamWorks inspired 3D cinema animation, soft global illumination, tactile miniature world textures, magical warm depth of field, charming atmosphere, no text on screen',
  luxury_editorial:
    'High-fashion luxury editorial cinematography, Vogue aesthetic, dramatic rim lighting, sleek architectural minimalism, warm champagne and obsidian palette, 85mm prime lens, no text on screen',
};

interface SceneDraft {
  caption: string;
  imagePrompt: string;
}

interface StoryboardPlan {
  title: string;
  hashtags: string[];
  narrationScript: string;
  veoPrompt: string;
  scenes: SceneDraft[];
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function cleanSecret(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function resolveGeminiKey(): string {
  return (
    cleanSecret(Deno.env.get('GEMINI_API_KEY')) ||
    cleanSecret(Deno.env.get('GOOGLE_AI_API_KEY')) ||
    cleanSecret(Deno.env.get('GOOGLE_GENERATIVE_AI_API_KEY'))
  );
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Wraps raw 16-bit signed little-endian PCM audio (returned by Gemini TTS audio/L16)
 * in a standard 44-byte RIFF WAV header so HTMLAudioElement & Web Audio decodeAudioData work everywhere.
 */
function wrapPcm16InWavBase64(pcmBytes: Uint8Array, sampleRate = 24000, numChannels = 1): string {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBytes.byteLength;
  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      wav[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  wav.set(pcmBytes, 44);

  return `data:audio/wav;base64,${bytesToBase64(wav)}`;
}

async function generateGeminiStoryboard(
  geminiKey: string,
  userPrompt: string,
  styleDesc: string,
  durationSec: number
): Promise<StoryboardPlan> {
  const systemInstruction = `You are an award-winning cinema director for Famo AI Video Studio.
Given the user's idea, return ONLY valid JSON matching this exact schema:
{
  "title": "short catchy title in the SAME language as the user's prompt (max 55 chars)",
  "hashtags": ["tag1", "tag2", "tag3", "FamoAI"],
  "narrationScript": "natural engaging spoken voiceover in the SAME language as the user's prompt lasting ~${Math.max(5, Math.min(18, durationSec - 1))} seconds (max 42 words)",
  "veoPrompt": "vivid cinematic English prompt for Google Veo video generation describing realistic subject action, camera movement (tracking shot, drone push-in, shallow depth of field), lighting, environment, and sound ambience. Style: ${styleDesc}. Strictly NO text, NO words, NO watermarks.",
  "scenes": [
    {
      "caption": "short poetic subtitle in the user's language (max 8 words)",
      "imagePrompt": "detailed photorealistic English visual prompt for scene 1 establishing shot (${styleDesc}). Strictly NO text or letters in image."
    },
    {
      "caption": "short poetic subtitle in the user's language (max 8 words)",
      "imagePrompt": "detailed photorealistic English visual prompt for scene 2 dynamic focal action (${styleDesc}). Strictly NO text or letters in image."
    },
    {
      "caption": "short poetic subtitle in the user's language (max 8 words)",
      "imagePrompt": "detailed photorealistic English visual prompt for scene 3 memorable climax shot (${styleDesc}). Strictly NO text or letters in image."
    }
  ]
}`;

  const models = ['gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-flash-latest'];
  for (const model of models) {
    try {
      const resp = await fetch(`${GEMINI_API_BASE}/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.75,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) continue;
      const parsed = JSON.parse(rawText);
      const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes.slice(0, 3) : [];
      if (rawScenes.length > 0) {
        while (rawScenes.length < 3) {
          rawScenes.push(rawScenes[rawScenes.length - 1]);
        }
        return {
          title: String(parsed.title || userPrompt).slice(0, 80),
          hashtags: Array.isArray(parsed.hashtags)
            ? parsed.hashtags
                .map((h: unknown) => String(h).replace(/^#+/, '').trim())
                .filter(Boolean)
                .slice(0, 5)
            : ['FamoAI', 'Moments'],
          narrationScript: String(parsed.narrationScript || userPrompt).slice(0, 320),
          veoPrompt: String(parsed.veoPrompt || `${userPrompt}. ${styleDesc}`).slice(0, 950),
          scenes: rawScenes.map((s: Record<string, unknown>) => ({
            caption: String(s?.caption || '').slice(0, 90),
            imagePrompt: String(s?.imagePrompt || `${userPrompt}. ${styleDesc}`).slice(0, 800),
          })),
        };
      }
    } catch {
      // Try next Gemini model
    }
  }

  return {
    title: userPrompt.slice(0, 65),
    hashtags: ['Famo', 'FamoAI', 'Moments'],
    narrationScript: userPrompt.slice(0, 240),
    veoPrompt: `Cinematic full-motion video of ${userPrompt}. Smooth camera motion, natural physics, ${styleDesc}`,
    scenes: [
      {
        caption: userPrompt.slice(0, 55),
        imagePrompt: `Wide cinematic establishing shot of ${userPrompt}, ${styleDesc}`,
      },
      {
        caption: '',
        imagePrompt: `Dynamic medium camera angle of ${userPrompt}, rich detail, ${styleDesc}`,
      },
      {
        caption: '',
        imagePrompt: `Dramatic close-up finale shot of ${userPrompt}, ${styleDesc}`,
      },
    ],
  };
}

async function tryStartVeoGeneration(
  geminiKey: string,
  veoPrompt: string,
  aspectRatio: '9:16' | '16:9'
): Promise<{ operationName?: string; model?: string; lastError?: string }> {
  const veoModels = [
    'veo-3.1-fast-generate-preview',
    'veo-3.1-generate-preview',
    'veo-3.0-fast-generate-001',
    'veo-2.0-generate-001',
  ];

  let lastError = '';
  for (const model of veoModels) {
    try {
      const resp = await fetch(`${GEMINI_API_BASE}/models/${model}:predictLongRunning`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify({
          instances: [{ prompt: veoPrompt }],
          parameters: {
            aspectRatio,
            sampleCount: 1,
          },
        }),
      });

      const bodyText = await resp.text();
      if (!resp.ok) {
        lastError = `${model} (${resp.status}): ${bodyText.slice(0, 220)}`;
        continue;
      }

      const data = JSON.parse(bodyText);
      if (typeof data?.name === 'string' && data.name.includes('operations/')) {
        return { operationName: data.name, model };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return { lastError };
}

async function generateGeminiSceneImage(
  geminiKey: string,
  imagePrompt: string,
  aspectRatio: '9:16' | '16:9'
): Promise<{ dataUrl: string | null; error?: string }> {
  let lastErr = '';

  // 1. Try Gemini Native Image Generation models (:generateContent)
  const flashImageModels = [
    'gemini-3.1-flash-image',
    'gemini-2.5-flash-image',
    'gemini-3.1-flash-lite-image',
    'gemini-3-pro-image',
  ];

  for (const model of flashImageModels) {
    try {
      const body: Record<string, unknown> = {
        contents: [
          {
            parts: [
              {
                text: `Generate a high-resolution photorealistic vertical/cinematic scene (${aspectRatio} framing, strictly NO text or letters): ${imagePrompt}`,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio },
        },
      };

      const resp = await fetch(`${GEMINI_API_BASE}/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify(body),
      });

      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        lastErr = `${model} (${resp.status}): ${errTxt.slice(0, 180)}`;
        continue;
      }

      const data = await resp.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        for (const part of parts) {
          const inline = part?.inlineData || part?.inline_data;
          if (inline?.data) {
            const mime = inline.mimeType || inline.mime_type || 'image/png';
            return { dataUrl: `data:${mime};base64,${inline.data}` };
          }
        }
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  // 2. Fallback to Imagen 4 / Imagen 3 (:predict)
  const imagenModels = ['imagen-4.0-generate-001', 'imagen-3.0-generate-002'];
  for (const model of imagenModels) {
    try {
      const resp = await fetch(`${GEMINI_API_BASE}/models/${model}:predict`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify({
          instances: [{ prompt: imagePrompt }],
          parameters: {
            sampleCount: 1,
            aspectRatio,
          },
        }),
      });

      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        lastErr = `${model} (${resp.status}): ${errTxt.slice(0, 180)}`;
        continue;
      }

      const data = await resp.json();
      const pred = data?.predictions?.[0];
      const b64 = pred?.bytesBase64Encoded;
      if (b64) {
        const mime = pred?.mimeType || 'image/png';
        return { dataUrl: `data:${mime};base64,${b64}` };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  return { dataUrl: null, error: lastErr || 'image_generation_unavailable' };
}

async function generateGeminiVoiceoverDataUrl(
  geminiKey: string,
  narrationScript: string
): Promise<string | null> {
  if (!narrationScript.trim()) return null;
  const ttsModels = [
    'gemini-3.8-flash-tts',
    'gemini-2.5-flash-preview-tts',
    'gemini-3.1-flash-tts-preview',
  ];
  for (const ttsModel of ttsModels) {
    try {
      const resp = await fetch(`${GEMINI_API_BASE}/models/${ttsModel}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: narrationScript }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Kore',
                },
              },
            },
          },
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const inline =
        data?.candidates?.[0]?.content?.parts?.[0]?.inlineData ||
        data?.candidates?.[0]?.content?.parts?.[0]?.inline_data;
      if (!inline?.data) continue;

      const mime = String(inline.mimeType || inline.mime_type || 'audio/L16;rate=24000');
      if (mime.includes('wav') || mime.includes('mpeg') || mime.includes('mp3')) {
        return `data:${mime};base64,${inline.data}`;
      }

      const rateMatch = mime.match(/rate=(\d+)/i);
      const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
      const pcmBytes = base64ToBytes(inline.data);
      return wrapPcm16InWavBase64(pcmBytes, sampleRate, 1);
    } catch {
      // Try next TTS model
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const authHeader = req.headers.get('Authorization') ?? '';

    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const action = body?.action === 'poll' ? 'poll' : 'start';
    const rawPrompt = String(body?.prompt ?? '').trim();
    const styleKey = String(body?.style ?? 'cinematic').toLowerCase();
    const aspectRatio: '9:16' | '16:9' = body?.aspectRatio === '16:9' ? '16:9' : '9:16';
    const durationSec = Math.max(6, Math.min(20, Number(body?.durationSec) || 12));
    const includeVoiceover = body?.includeVoiceover !== false;
    const preferCoins = Boolean(body?.preferCoins);
    const adminContext = Boolean(body?.adminContext);

    // 1. Verify Google Gemini API Key is configured BEFORE checking or deducting any credits
    const geminiKey = resolveGeminiKey();
    if (!geminiKey) {
      return jsonResponse({
        ok: false,
        error: 'gemini_not_configured',
        chargedCoins: 0,
      });
    }

    // 2. Verify Admin Bypass if requested
    let allowAdminBypass = false;
    if (adminContext) {
      const [{ data: roleRows }, { data: profileRow }] = await Promise.all([
        supabase.from('user_roles').select('role').eq('user_id', user.id),
        supabase.from('users').select('role').eq('id', user.id).maybeSingle(),
      ]);
      const roles = new Set(
        (roleRows ?? []).map((r: { role?: string }) => String(r.role || '').toLowerCase())
      );
      if (profileRow?.role) roles.add(String(profileRow.role).toLowerCase());
      allowAdminBypass = roles.has('admin') || roles.has('owner');
    }

    // =========================================================================
    // ACTION: POLL (Google Veo Long-Running Video Operation)
    // =========================================================================
    if (action === 'poll') {
      const operationName = String(body?.operationName ?? '').trim();
      if (
        !operationName ||
        !/^(models\/[a-zA-Z0-9._-]+\/)?operations\/[a-zA-Z0-9._-]+$/.test(operationName)
      ) {
        return jsonResponse({ ok: false, error: 'invalid_operation_name' }, 400);
      }

      const pollResp = await fetch(`${GEMINI_API_BASE}/${operationName}`, {
        method: 'GET',
        headers: { 'x-goog-api-key': geminiKey },
      });

      if (!pollResp.ok) {
        const errTxt = await pollResp.text().catch(() => '');
        return jsonResponse({
          ok: false,
          error: 'gemini_generation_failed',
          detail: `Veo poll ${pollResp.status}: ${errTxt.slice(0, 200)}`,
          chargedCoins: 0,
        });
      }

      const pollData = await pollResp.json();
      if (!pollData?.done) {
        return jsonResponse({ ok: true, status: 'processing', operationName });
      }

      if (pollData?.error) {
        return jsonResponse({
          ok: false,
          error: 'gemini_generation_failed',
          detail: String(pollData.error.message || 'Veo operation failed'),
          chargedCoins: 0,
        });
      }

      const videoObj =
        pollData?.response?.generateVideoResponse?.generatedSamples?.[0]?.video ||
        pollData?.response?.generatedVideos?.[0]?.video ||
        pollData?.response?.videos?.[0];

      let mp4Bytes: Uint8Array | null = null;

      if (typeof videoObj?.bytesBase64Encoded === 'string' && videoObj.bytesBase64Encoded) {
        mp4Bytes = base64ToBytes(videoObj.bytesBase64Encoded);
      } else if (typeof videoObj?.videoBytes === 'string' && videoObj.videoBytes) {
        mp4Bytes = base64ToBytes(videoObj.videoBytes);
      } else if (typeof videoObj?.uri === 'string' && videoObj.uri) {
        const dlResp = await fetch(videoObj.uri, {
          headers: { 'x-goog-api-key': geminiKey },
          redirect: 'follow',
        });
        if (dlResp.ok) {
          mp4Bytes = new Uint8Array(await dlResp.arrayBuffer());
        }
      }

      if (!mp4Bytes || mp4Bytes.byteLength < 1024) {
        return jsonResponse({
          ok: false,
          error: 'gemini_generation_failed',
          detail: 'Veo completed without downloadable video bytes (safety filter or empty clip).',
          chargedCoins: 0,
        });
      }

      // Upload MP4 to Supabase Storage `posts` bucket so browser loads it cleanly via CORS
      const storageClient = serviceRoleKey
        ? createClient(supabaseUrl, serviceRoleKey)
        : supabase;
      const objectPath = `${user.id}/ai-studio/veo-${crypto.randomUUID()}.mp4`;
      const { error: uploadErr } = await storageClient.storage
        .from('posts')
        .upload(objectPath, mp4Bytes, {
          contentType: 'video/mp4',
          upsert: true,
        });

      if (uploadErr) {
        return jsonResponse({
          ok: false,
          error: 'gemini_generation_failed',
          detail: `Storage upload failed: ${uploadErr.message}`,
          chargedCoins: 0,
        });
      }

      const { data: pubUrlData } = storageClient.storage.from('posts').getPublicUrl(objectPath);
      const videoUrl = pubUrlData?.publicUrl || '';

      // Charge credit ONLY now that real Veo MP4 video is verified & stored!
      const { data: creditResult, error: creditError } = await supabase.rpc(
        'consume_ai_video_credit',
        {
          p_style: styleKey,
          p_admin_context: allowAdminBypass,
          p_prefer_coins: preferCoins,
        }
      );

      if (creditError || !creditResult?.ok) {
        return jsonResponse({
          ok: false,
          error: creditResult?.error || 'insufficient_coins',
          requiredCoins: creditResult?.required_coins ?? 300,
          walletCoins: creditResult?.wallet_coins ?? 0,
          chargedCoins: 0,
        });
      }

      return jsonResponse({
        ok: true,
        status: 'completed',
        engine: 'gemini_veo',
        videoUrl,
        billing: {
          mode: creditResult.mode,
          chargedCoins: creditResult.coins_charged ?? 0,
          walletCoinsAfter: creditResult.wallet_coins ?? null,
          monthlyUsed: creditResult.used_this_month ?? 0,
          monthlyLimit: creditResult.monthly_limit ?? null,
          remainingFree: creditResult.remaining_free ?? null,
          vipTier: creditResult.vip_tier ?? 0,
        },
      });
    }

    // =========================================================================
    // ACTION: START
    // =========================================================================
    if (rawPrompt.length < 4 || rawPrompt.length > 700) {
      return jsonResponse({ ok: false, error: 'invalid_prompt' }, 400);
    }

    // Pre-check eligibility WITHOUT deducting coins or VIP quota!
    if (!allowAdminBypass) {
      const { data: ent, error: entErr } = await supabase.rpc('get_ai_video_entitlement');
      if (entErr || !ent?.success) {
        return jsonResponse(
          { ok: false, error: 'entitlement_check_failed', detail: entErr?.message },
          403
        );
      }
      const eligible = preferCoins
        ? Boolean(ent.can_generate_coins || ent.is_unlimited)
        : Boolean(ent.can_generate_free || ent.can_generate_coins || ent.is_unlimited);

      if (!eligible) {
        return jsonResponse({
          ok: false,
          error: 'insufficient_coins',
          requiredCoins: ent.coin_price ?? 300,
          walletCoins: ent.wallet_coins ?? 0,
          monthlyUsed: ent.used_this_month ?? 0,
          monthlyLimit: ent.monthly_limit ?? 0,
          vipTier: ent.vip_tier ?? 0,
          chargedCoins: 0,
        });
      }
    }

    const styleDesc = STYLE_PROMPTS[styleKey] ?? STYLE_PROMPTS.cinematic;

    // 1. Build cinematic storyboard & Veo direction prompt with Gemini 2.5 Flash
    const plan = await generateGeminiStoryboard(geminiKey, rawPrompt, styleDesc, durationSec);

    // 2. Try Primary Engine: Google Veo real full-motion video generation!
    const veoAttempt = await tryStartVeoGeneration(geminiKey, plan.veoPrompt, aspectRatio);
    if (veoAttempt.operationName) {
      return jsonResponse({
        ok: true,
        status: 'processing',
        engine: 'gemini_veo',
        model: veoAttempt.model,
        operationName: veoAttempt.operationName,
        title: plan.title,
        hashtags: plan.hashtags,
        narrationScript: plan.narrationScript,
        style: styleKey,
        aspectRatio,
        durationSec,
      });
    }

    // 3. Fallback Engine: Google Gemini 2.5 Flash Image / Imagen 4 photorealistic scenes + Gemini TTS
    const [sceneResults, voiceoverDataUrl] = await Promise.all([
      Promise.all(
        plan.scenes.map(async (scene) => {
          const res = await generateGeminiSceneImage(geminiKey, scene.imagePrompt, aspectRatio);
          return {
            caption: scene.caption,
            imageDataUrl: res.dataUrl,
            error: res.error,
          };
        })
      ),
      includeVoiceover
        ? generateGeminiVoiceoverDataUrl(geminiKey, plan.narrationScript)
        : Promise.resolve(null),
    ]);

    const validScenes = sceneResults.filter((s) => Boolean(s.imageDataUrl));

    // STRICT FAIRNESS GATE: Never fall back to procedural SVG shapes and never charge on failure!
    if (validScenes.length < 2) {
      const firstErr =
        sceneResults.find((s) => s.error)?.error ||
        veoAttempt.lastError ||
        'Gemini visual models returned no images';
      return jsonResponse({
        ok: false,
        error: 'gemini_generation_failed',
        detail: firstErr,
        chargedCoins: 0,
      });
    }

    // Fill any single missing scene with an adjacent real AI scene (never fake SVG!)
    const finalScenes = sceneResults.map((s) => ({
      caption: s.caption,
      imageDataUrl: s.imageDataUrl || validScenes[0].imageDataUrl,
    }));

    // Charge credit ONLY now that real AI photographic scenes succeeded!
    const { data: creditResult, error: creditError } = await supabase.rpc(
      'consume_ai_video_credit',
      {
        p_style: styleKey,
        p_admin_context: allowAdminBypass,
        p_prefer_coins: preferCoins,
      }
    );

    if (creditError || !creditResult?.ok) {
      return jsonResponse({
        ok: false,
        error: creditResult?.error || 'insufficient_coins',
        requiredCoins: creditResult?.required_coins ?? 300,
        walletCoins: creditResult?.wallet_coins ?? 0,
        chargedCoins: 0,
      });
    }

    return jsonResponse({
      ok: true,
      status: 'completed',
      engine: 'gemini_imagen',
      style: styleKey,
      aspectRatio,
      durationSec,
      title: plan.title,
      hashtags: plan.hashtags,
      narrationScript: plan.narrationScript,
      scenes: finalScenes,
      voiceoverDataUrl,
      billing: {
        mode: creditResult.mode,
        chargedCoins: creditResult.coins_charged ?? 0,
        walletCoinsAfter: creditResult.wallet_coins ?? null,
        monthlyUsed: creditResult.used_this_month ?? 0,
        monthlyLimit: creditResult.monthly_limit ?? null,
        remainingFree: creditResult.remaining_free ?? null,
        vipTier: creditResult.vip_tier ?? 0,
      },
    });
  } catch (err) {
    console.error('[ai-video-studio] fatal error:', err);
    return jsonResponse(
      {
        ok: false,
        error: 'internal_error',
        message: err instanceof Error ? err.message : 'Unknown error',
        chargedCoins: 0,
      },
      500
    );
  }
});
