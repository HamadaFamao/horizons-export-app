import { installHostedCosmeticRealtime } from '@/features/inventory/hostedRealtime';
import { createClient } from '@supabase/supabase-js';

// Read environment variables safely across browser Vite bundles and Node SSR tests.
const metaEnv =
  (typeof import.meta !== 'undefined' && import.meta.env) ||
  globalThis?.process?.env ||
  {};
const isBrowser = typeof window !== 'undefined';

const supabaseUrl = metaEnv.VITE_SUPABASE_URL;
const supabaseAnonKey = metaEnv.VITE_SUPABASE_ANON_KEY;

if (isBrowser) {
  console.log('[Supabase] URL:', supabaseUrl);
}

// Guard: Check if environment variables are present in the browser runtime
if (isBrowser && (!supabaseUrl || !supabaseAnonKey)) {
  console.error(
    '❌ Missing Supabase environment variables!',
    'Please ensure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set in your .env file.'
  );
}

// Create and export Supabase client with SSR-safe fallbacks when evaluated under Node tests
export const supabase = createClient(
  supabaseUrl || 'http://127.0.0.1:54321',
  supabaseAnonKey || 'public-anon-placeholder',
  {
    auth: {
      persistSession: isBrowser,
      autoRefreshToken: isBrowser,
      detectSessionInUrl: isBrowser,
    },
  }
);

const disposeCosmeticRealtime = installHostedCosmeticRealtime(supabase, {
  enabled: isBrowser && metaEnv.VITE_COSMETIC_REALTIME_ENABLED === 'true',
});
if (typeof import.meta !== 'undefined' && import.meta.hot) {
  import.meta.hot.dispose(disposeCosmeticRealtime);
}
