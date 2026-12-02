import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';

const repoRoot = path.resolve(import.meta.dirname, '..');

const supabaseMockUrl =
  'data:text/javascript,' +
  encodeURIComponent(`
    export const supabase = {
      rpc: async () => ({ data: null, error: null }),
    };
  `);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient.js' || specifier === '@/lib/supabaseClient') {
      return { shortCircuit: true, url: supabaseMockUrl };
    }
    if (specifier.startsWith('@/')) {
      const resolved = new URL(specifier.slice(2), `file://${repoRoot}/src/`).href;
      return nextResolve(resolved, context);
    }
    return nextResolve(specifier, context);
  },
});

const { detectPostLanguage, extractPostIdFromInput } = await import('../src/lib/demoVisitorsService.js');

test('extractPostIdFromInput extracts IDs from URLs and raw IDs without breaking plain text', () => {
  assert.equal(extractPostIdFromInput('https://getfamo.com/post/386'), '386');
  assert.equal(extractPostIdFromInput('https://getfamo.com/post/386?ref=share&utm=1'), '386');
  assert.equal(extractPostIdFromInput('https://getfamo.com/moments/465/'), '465');
  assert.equal(extractPostIdFromInput('/post/366'), '366');
  assert.equal(extractPostIdFromInput('https://getfamo.com/?postId=308'), '308');
  assert.equal(extractPostIdFromInput('#386'), '386');
  assert.equal(extractPostIdFromInput('386'), '386');
  assert.equal(extractPostIdFromInput('Doaa M'), '');
  assert.equal(extractPostIdFromInput('تجربة المنشورات'), '');
  assert.equal(extractPostIdFromInput(''), '');
});

test('detectPostLanguage accurately detects post languages and respects explicit post.language', () => {
  assert.equal(detectPostLanguage('أهلا بكم في مطعمنا الجديد بالرياض'), 'ar');
  assert.equal(detectPostLanguage('Fresh single-origin coffee roasted daily in Stockholm'), 'en');
  assert.equal(detectPostLanguage('Bonjour à tous, très beau partage aujourd’hui!'), 'fr');
  assert.equal(detectPostLanguage('Harika bir paylaşım olmuş çok teşekkürler'), 'tr');
  assert.equal(detectPostLanguage('¡Hola amigos! Qué hermoso lugar para visitar'), 'es');
  assert.equal(detectPostLanguage('Hallo zusammen, sehr schön gemacht!'), 'de');
  assert.equal(detectPostLanguage('Kjempefint innlegg på norsk i dag'), 'nb');
  assert.equal(detectPostLanguage(''), 'ar');

  // Explicit post.language precedence
  assert.equal(detectPostLanguage('Hello world', 'fr'), 'fr');
  assert.equal(detectPostLanguage('Hello world', 'no'), 'nb');
  assert.equal(detectPostLanguage('مرحبا بكم', 'auto'), 'ar');
});

test('LiveRoomPage and BroadcastAudience subscribe to Realtime demo visitor updates', () => {
  const roomSrc = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'LiveRoomPage.jsx'), 'utf8');
  const broadcastSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'broadcast', 'BroadcastAudience.jsx'),
    'utf8'
  );

  for (const src of [roomSrc, broadcastSrc]) {
    assert.match(src, /demo_visitor_settings/);
    assert.match(src, /demo_targeted_visits/);
    assert.match(src, /tickSurfaceDemoVisitors/);
  }
});

test('DemoAccountsControlCenter exposes all 4 Phase 3 sections cleanly', () => {
  const ctrlSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'admin', 'DemoAccountsControlCenter.jsx'),
    'utf8'
  );
  assert.match(ctrlSrc, /online_presence_enabled/);
  assert.match(ctrlSrc, /show_in_active_circle/);
  assert.match(ctrlSrc, /apply_to_voice_rooms/);
  assert.match(ctrlSrc, /apply_to_broadcasts/);
  assert.match(ctrlSrc, /upsertDemoTargetedVisit/);
  assert.match(ctrlSrc, /stopDemoTargetedVisit/);
  assert.match(ctrlSrc, /runDemoPostEngagement/);
  assert.match(ctrlSrc, /detectPostLanguage/);
  assert.match(ctrlSrc, /Master Switch — App-Wide/);
  assert.match(ctrlSrc, /Sub-Option — Home Strip/);
  assert.match(ctrlSrc, /online_presence_enabled:\s*true,\s*show_in_active_circle:\s*true/);
});

test('ActiveCircleStrip and SQL migration show full online wave without LIMIT 8 starvation', () => {
  const stripSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'home', 'ActiveCircleStrip.jsx'),
    'utf8'
  );
  assert.match(stripSrc, /get_active_social_circle[\s\S]*p_limit:\s*80/);
  assert.match(stripSrc, /demo_visitor_settings/);
  assert.match(stripSrc, /removeChannel/);

  const sqlSrc = fs.readFileSync(
    path.join(repoRoot, 'supabase', 'migrations', '20261202070000_phase32_active_circle_online_fix.sql'),
    'utf8'
  );
  assert.doesNotMatch(sqlSrc, /LIMIT\s+8\b/i);
  const scoredSection = sqlSrc.slice(sqlSrc.indexOf('scored AS ('));
  const onlineSortIdx = scoredSection.indexOf("e.last_active_at > now() - interval '3 minutes'");
  const demoRankSortIdx = scoredSection.indexOf('(e.demo_rank = 0) DESC');
  assert.ok(onlineSortIdx > 0 && demoRankSortIdx > onlineSortIdx, 'Online ordering must come before demo_rank');
});

test('all 21 locale files include required s4.admin.demoControl keys', () => {
  const localesDir = path.join(repoRoot, 'src', 'locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 21);

  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(data?.s4?.admin?.demoControl?.centerTitle, `${file} missing demoControl.centerTitle`);
    assert.ok(data?.s4?.admin?.demoControl?.tabOnline, `${file} missing demoControl.tabOnline`);
    assert.ok(data?.s4?.admin?.demoControl?.tabTargeted, `${file} missing demoControl.tabTargeted`);
    assert.ok(data?.s4?.admin?.demoControl?.tabPosts, `${file} missing demoControl.tabPosts`);
  }
});
