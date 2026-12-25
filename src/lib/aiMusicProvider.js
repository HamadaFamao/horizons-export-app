import { supabase } from '@/lib/supabaseClient';

export const AI_MUSIC_PROVIDERS = [
  { id: 'custom_http', label: 'Custom HTTP API' },
  { id: 'suno', label: 'Suno' },
  { id: 'udio', label: 'Udio' },
  { id: 'elevenlabs', label: 'ElevenLabs Music' },
  { id: 'mureka', label: 'Mureka' },
  { id: 'replicate', label: 'Replicate' },
];

export const AI_MUSIC_STYLE_PRESETS = [
  { id: 'pop', label: 'Pop', labelAr: 'بوب' },
  { id: 'hiphop', label: 'Hip-Hop', labelAr: 'هيب هوب' },
  { id: 'electronic', label: 'Electronic / EDM', labelAr: 'إلكترونيك' },
  { id: 'arabic', label: 'Arabic Fusion', labelAr: 'طربي / عربي حديث' },
  { id: 'chill', label: 'Lo-Fi / Chill', labelAr: 'هادي / لو فاي' },
  { id: 'classical', label: 'Cinematic / Orchestral', labelAr: 'سينمائي / أوركسترا' },
  { id: 'ambient', label: 'Ambient', labelAr: 'محيطي هادئ' },
];

export const AI_MUSIC_MOOD_PRESETS = [
  { id: 'energetic', label: 'Energetic', labelAr: 'حماسي' },
  { id: 'happy', label: 'Happy / Uplifting', labelAr: 'مبهج' },
  { id: 'romantic', label: 'Romantic', labelAr: 'رومانسي' },
  { id: 'epic', label: 'Epic / Royal', labelAr: 'ملحمي / فاخر' },
  { id: 'calm', label: 'Calm / Dreamy', labelAr: 'هادئ / حالم' },
  { id: 'dramatic', label: 'Dramatic', labelAr: 'درامي' },
];

export const AI_MUSIC_DURATION_OPTIONS = [15, 30, 60, 120];

async function getBearerHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Authentication required');
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function getAiMusicProviderStatus() {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin-ai-music', {
    method: 'GET',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function requestAiSongGeneration(payload) {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/admin-ai-music', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !data?.status) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}
