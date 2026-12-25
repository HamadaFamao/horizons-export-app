// Provider-agnostic AI Song Generation endpoint for authorized FAMO staff.
// Connect ANY provider later by setting:
//   AI_MUSIC_PROVIDER  (e.g. 'custom_http' | 'suno' | 'udio' | 'elevenlabs' | 'mureka' | 'replicate')
//   AI_MUSIC_API_URL   (provider HTTPS generation endpoint)
//   AI_MUSIC_API_KEY   (provider secret API key)
// Optional:
//   AI_MUSIC_MODEL
//   AI_MUSIC_AUTH_HEADER (default: 'Authorization')

const SUPPORTED_PROVIDERS = ['custom_http', 'suno', 'udio', 'elevenlabs', 'mureka', 'replicate'];

function getSupabaseConfig() {
  const url = String(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
  ).replace(/\/+$/, '');
  const anonKey = String(
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  ).trim();
  return { url, anonKey };
}

function getAiMusicConfig() {
  const provider = String(process.env.AI_MUSIC_PROVIDER || 'custom_http').trim().toLowerCase();
  const apiUrl = String(process.env.AI_MUSIC_API_URL || '').trim();
  const apiKey = String(process.env.AI_MUSIC_API_KEY || '').trim();
  const model = String(process.env.AI_MUSIC_MODEL || '').trim() || undefined;
  const authHeader = String(process.env.AI_MUSIC_AUTH_HEADER || 'Authorization').trim();
  return {
    provider: SUPPORTED_PROVIDERS.includes(provider) ? provider : 'custom_http',
    apiUrl,
    apiKey,
    model,
    authHeader,
    configured: Boolean(apiUrl && apiKey),
  };
}

function sendJson(res, statusCode, body) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.statusCode = statusCode;
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return Promise.resolve(JSON.parse(req.body));
    } catch {
      return Promise.reject(new Error('invalid_json'));
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error('payload_too_large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('invalid_json'));
      }
    });
    req.on('error', reject);
  });
}

async function authorizeStaffCaller(req) {
  const authHeader = String(req.headers.authorization || req.headers.Authorization || '');
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    return { ok: false, status: 401, error: 'auth_required' };
  }
  const token = tokenMatch[1].trim();
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    return { ok: false, status: 500, error: 'supabase_env_missing' };
  }

  const userRes = await fetch(`${url}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'invalid_session' };
  }
  const user = await userRes.json();
  if (!user?.id) {
    return { ok: false, status: 401, error: 'invalid_session' };
  }

  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const [isAdminRes, permRes] = await Promise.all([
    fetch(`${url}/rest/v1/rpc/is_admin`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_user_id: user.id }),
    }),
    fetch(`${url}/rest/v1/rpc/has_staff_permission`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_user_id: user.id, p_perm: 'can_manage_reports' }),
    }),
  ]);

  const isAdmin = isAdminRes.ok ? Boolean(await isAdminRes.json()) : false;
  const hasPerm = permRes.ok ? Boolean(await permRes.json()) : false;

  if (!isAdmin && !hasPerm) {
    return { ok: false, status: 403, error: 'forbidden' };
  }

  return { ok: true, user };
}

function extractGeneratedAudio(data) {
  if (!data || typeof data !== 'object') return null;
  const candidateUrl =
    data.audio_url ||
    data.url ||
    data.data?.audio_url ||
    data.data?.url ||
    (Array.isArray(data.output) ? data.output[0] : null) ||
    data.tracks?.[0]?.audio_url ||
    data.tracks?.[0]?.url ||
    null;

  if (typeof candidateUrl !== 'string' || !/^https?:\/\//i.test(candidateUrl)) {
    return null;
  }

  return {
    audio_url: candidateUrl,
    title: data.title || data.data?.title || data.tracks?.[0]?.title || null,
    duration_sec:
      Number(data.duration_sec || data.duration || data.data?.duration_sec || data.tracks?.[0]?.duration) || 0,
    cover_url: data.cover_url || data.image_url || data.data?.cover_url || data.tracks?.[0]?.cover_url || null,
  };
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    return;
  }

  let auth;
  try {
    auth = await authorizeStaffCaller(req);
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err?.message || 'auth_check_failed' });
    return;
  }

  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const config = getAiMusicConfig();

  if (req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      configured: config.configured,
      provider: config.provider,
      model: config.model || null,
      supported_providers: SUPPORTED_PROVIDERS,
    });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err?.message || 'invalid_body' });
    return;
  }

  const prompt = String(body?.prompt || '').trim();
  if (prompt.length < 3 || prompt.length > 1000) {
    sendJson(res, 400, { ok: false, error: 'prompt_length_invalid' });
    return;
  }

  const draftRequest = {
    provider: SUPPORTED_PROVIDERS.includes(String(body?.provider || '').toLowerCase())
      ? String(body.provider).toLowerCase()
      : config.provider,
    model: config.model,
    prompt,
    title: String(body?.title || '').trim().slice(0, 120) || null,
    style: String(body?.style || 'pop').trim().slice(0, 60),
    mood: String(body?.mood || 'energetic').trim().slice(0, 60),
    category: String(body?.category || 'upbeat').trim().slice(0, 40),
    duration_sec: Math.min(180, Math.max(10, Math.round(Number(body?.duration_sec) || 30))),
    instrumental: Boolean(body?.instrumental),
    lyrics: body?.instrumental ? null : String(body?.lyrics || '').trim().slice(0, 2000) || null,
    language: String(body?.language || 'en').trim().slice(0, 16),
  };

  if (!config.configured) {
    sendJson(res, 200, {
      ok: true,
      success: false,
      status: 'provider_not_configured',
      provider: draftRequest.provider,
      required_env: ['AI_MUSIC_PROVIDER', 'AI_MUSIC_API_URL', 'AI_MUSIC_API_KEY'],
      draft_request: draftRequest,
    });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50_000);
  try {
    const authValue =
      config.authHeader.toLowerCase() === 'authorization'
        ? `Bearer ${config.apiKey}`
        : config.apiKey;

    const upstreamRes = await fetch(config.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [config.authHeader]: authValue,
      },
      body: JSON.stringify(draftRequest),
      signal: controller.signal,
    });

    const upstreamData = await upstreamRes.json().catch(() => ({}));
    if (!upstreamRes.ok) {
      sendJson(res, 502, {
        ok: false,
        success: false,
        status: 'provider_error',
        provider: config.provider,
        error: upstreamData?.error || upstreamData?.message || `HTTP ${upstreamRes.status}`,
      });
      return;
    }

    const generated = extractGeneratedAudio(upstreamData);
    if (!generated) {
      sendJson(res, 200, {
        ok: true,
        success: false,
        status: 'job_pending_or_invalid_response',
        provider: config.provider,
        raw_status: upstreamData?.status || null,
        job_id: upstreamData?.id || upstreamData?.job_id || null,
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      success: true,
      status: 'generated',
      track: {
        audio_url: generated.audio_url,
        title: generated.title || draftRequest.title || prompt.slice(0, 60),
        duration_sec: generated.duration_sec || draftRequest.duration_sec,
        cover_url: generated.cover_url,
        provider: config.provider,
      },
    });
  } catch (err) {
    sendJson(res, 504, {
      ok: false,
      success: false,
      status: 'provider_timeout_or_network_error',
      provider: config.provider,
      error: err?.message || 'request_failed',
    });
  } finally {
    clearTimeout(timer);
  }
}
