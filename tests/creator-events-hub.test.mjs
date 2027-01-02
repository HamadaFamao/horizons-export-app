import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('creator events migration defines tables, bucket, routing, refunds & zero public gift leak', () => {
  const sql = read('supabase/migrations/20270102050000_creator_events_showcase_and_review.sql');
  assert.match(sql, /'event-media'/);
  assert.match(sql, /creator_event_settings/);
  assert.match(sql, /creator_event_gift_passes/);
  assert.match(sql, /creator_events/);
  assert.match(sql, /creator_event_reminders/);
  assert.match(sql, /'can_review_events'/);
  assert.match(sql, /VALUES \(1, 500, 1500, 2500, ARRAY\[1, 3, 7\], 6\)/);
  assert.match(sql, /'creator_event_escrow'/);
  assert.match(sql, /'creator_event_refund'/);
  assert.match(sql, /status = 'available', used_event_id = NULL/);
  assert.match(sql, /admin_assign_creator_event/);
  assert.match(sql, /regional_division_list_assigned_events/);
  assert.match(sql, /admin_grant_creator_event_pass/);
  assert.match(sql, /admin_create_official_event/);
  assert.match(sql, /creator_mark_event_live/);
  assert.match(sql, /toggle_creator_event_reminder/);

  // Public feed RPC block must NEVER project funding_source or gift_pass_id
  const pubStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.get_creator_events_public_feed');
  const pubEnd = sql.indexOf('GRANT EXECUTE ON FUNCTION public.get_creator_events_public_feed');
  assert.ok(pubStart > 0 && pubEnd > pubStart);
  const pubBody = sql.slice(pubStart, pubEnd);
  assert.doesNotMatch(pubBody, /'funding_source'/);
  assert.doesNotMatch(pubBody, /'gift_pass_id'/);
  assert.doesNotMatch(pubBody, /'total_cost_coins'/);
  assert.doesNotMatch(pubBody, /'escrow_status'/);
  assert.match(pubBody, /p\.verified/);
  assert.doesNotMatch(pubBody, /is_verified/);
});

test('event templates, artwork surface & public EventsPage enforce visual parity and free scheduled strip', () => {
  const templates = read('src/lib/creatorEventsTemplates.js');
  for (const id of ['neon_stage', 'velvet_voice', 'golden_premiere', 'arena_clash', 'royal_gala', 'clean_editorial']) {
    assert.match(templates, new RegExp(`id:\\s*'${id}'`));
  }

  const surface = read('src/components/events/EventArtworkSurface.jsx');
  assert.match(surface, /show_text_overlay/);
  assert.doesNotMatch(surface, /funding_source/);
  assert.doesNotMatch(surface, /admin_gift/);

  const page = read('src/pages/EventsPage.jsx');
  assert.match(page, /EventHeroCarousel/);
  assert.match(page, /EventCardStripShelf/);
  assert.match(page, /EventCard/);
  assert.match(page, /LiveSchedulesSection/);
  assert.doesNotMatch(page, /admin_gifted|Admin Gifted|FAMO Pick/);
});

test('HQ Admin, Regional Division portal, App routes, ExploreFamoShowcase & AppHeader are wired', () => {
  const adminPage = read('src/pages/admin/AdminCreatorEvents.jsx');
  assert.match(adminPage, /adminAssignCreatorEvent/);
  assert.match(adminPage, /adminGrantCreatorEventPass/);
  assert.match(adminPage, /adminUpdateCreatorEventSettings/);
  assert.match(adminPage, /reviewCreatorEvent/);

  const adminLayout = read('src/pages/admin/AdminLayout.jsx');
  assert.match(adminLayout, /id:\s*'creatorEvents'/);
  assert.match(adminLayout, /href:\s*'events'/);
  assert.match(adminLayout, /pendingEventsCount/);

  const portal = read('src/pages/partner/RegionalDivisionPortal.jsx');
  assert.match(portal, /DivisionEventsReviewTab/);
  assert.match(portal, /canReviewEvents/);
  assert.match(portal, /key:\s*'events'/);

  const divSvc = read('src/lib/regionalDivisionService.js');
  assert.match(divSvc, /key:\s*'can_review_events'/);

  const app = read('src/App.jsx');
  assert.match(app, /path="\/events" element=\{<EventsPage \/>\}/);
  assert.match(app, /path="events" element=\{<AdminSectionGuard permission="can_manage_banners"><AdminCreatorEvents \/><\/AdminSectionGuard>\}/);

  const showcase = read('src/components/home/ExploreFamoShowcase.jsx');
  assert.match(showcase, /events:'\/events'/);

  const header = read('src/components/AppHeader.jsx');
  assert.match(header, /href:\s*'\/events'/);
});

test('all 21 locale JSON files include eventsHub, header.events & admin nav creatorEvents', () => {
  const localesDir = path.join(ROOT, 'src/locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json')).sort();
  assert.equal(files.length, 21);
  for (const file of files) {
    const json = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(json?.eventsHub?.title, `${file} missing eventsHub.title`);
    assert.ok(json?.eventsHub?.filters?.voiceRooms, `${file} missing eventsHub.filters.voiceRooms`);
    assert.ok(json?.eventsHub?.sections?.freeScheduledLives, `${file} missing freeScheduledLives`);
    assert.ok(json?.s1?.header?.events, `${file} missing s1.header.events`);
    assert.ok(json?.s4?.admin?.layout?.nav?.creatorEvents, `${file} missing s4.admin.layout.nav.creatorEvents`);
  }
});

test('CreateCreatorEventModal loads async getAllCountries safely without useMemo crash', () => {
  const modal = read('src/components/events/CreateCreatorEventModal.jsx');
  assert.doesNotMatch(modal, /useMemo\(\(\) => getAllCountries/);
  assert.match(modal, /getAllCountries\(\)[\s\S]*\.then\(/);
  assert.match(modal, /Array\.isArray\(list\)/);
});

test('Events v2 fixes: Home showcase link, 702x220 AI banner, real profile, 1d default, ends_at, required room & back-close', () => {
  const managed = read('src/components/home/ManagedHomeShowcase.jsx');
  assert.match(managed, /item\.key === 'events'\s*\?\s*'\/events'/);

  const modal = read('src/components/events/CreateCreatorEventModal.jsx');
  assert.doesNotMatch(modal, /user_metadata\?\.name/);
  assert.match(modal, /useState\(1\)/);
  assert.match(modal, /endsAtLocal/);
  assert.match(modal, /maxAllowedDays/);
  assert.match(modal, /generateAiEventDesign/);
  assert.match(modal, /useModalBackClose/);
  assert.match(modal, /eventCategory === 'voice_room' && !officialMode && !targetRoomId/);

  const surface = read('src/components/events/EventArtworkSurface.jsx');
  assert.match(surface, /aspect-\[702\/220\]/);
  assert.match(surface, /ai_design_config/);
  assert.match(surface, /layoutPreset/);
  assert.match(surface, /whitespace-nowrap/);

  const detail = read('src/components/events/EventDetailModal.jsx');
  assert.match(detail, /useModalBackClose/);
  assert.match(detail, /aria-label=\{isAr \? 'إغلاق' : 'Close'\}/);

  const page = read('src/pages/EventsPage.jsx');
  assert.match(page, /useModalBackClose/);
  assert.match(page, /creatorProfile=\{studioData\.creator_profile\}/);

  const mig = read('supabase/migrations/20270102070000_creator_events_v2_ux_ai_expiry.sql');
  assert.match(mig, /ai_design_config/);
  assert.match(mig, /voice_room_required/);
  assert.match(mig, /COALESCE\(e\.ends_at, e\.starts_at \+ interval '2 hours'\) > now\(\)/);
  assert.match(mig, /creator_profile/);
});

test('Events v3 fixes: no template name pill, typography studio, cohesive strip shelf, full review gallery & fair rotation', () => {
  const surface = read('src/components/events/EventArtworkSurface.jsx');
  assert.doesNotMatch(surface, /tpl\.labelAr/);
  assert.doesNotMatch(surface, /tpl\.labelEn/);
  assert.match(surface, /font_family/);
  assert.match(surface, /title_size/);
  assert.match(surface, /text_color/);
  assert.match(surface, /hideTopPills/);
  assert.match(surface, /reserveCloseSpace/);

  const strip = read('src/components/events/EventCardStripShelf.jsx');
  assert.match(strip, /gap-1\.5/);
  assert.match(strip, /hideTopPills=\{true\}/);

  const gallery = read('src/components/events/EventReviewAssetsGallery.jsx');
  assert.match(gallery, /strip_cards/);
  assert.match(gallery, /cover_image_url/);
  assert.match(gallery, /guest_avatar_url/);
  assert.match(gallery, /lightbox/);

  const admin = read('src/pages/admin/AdminCreatorEvents.jsx');
  assert.match(admin, /EventReviewAssetsGallery/);

  const div = read('src/components/partner/DivisionEventsReviewTab.jsx');
  assert.match(div, /EventReviewAssetsGallery/);

  const page = read('src/pages/EventsPage.jsx');
  assert.match(page, /fairRotateEventsByDay/);

  const mig3 = read('supabase/migrations/20270102080000_creator_events_v3_fair_rotation.sql');
  assert.match(mig3, /DATE_TRUNC\('day', b\.starts_at\) ASC, b\.sort_boost DESC, random\(\)/);

  const localesDir = path.join(ROOT, 'src/locales');
  const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8'));
  const ar = JSON.parse(fs.readFileSync(path.join(localesDir, 'ar.json'), 'utf8'));
  assert.equal(en.eventsHub.sections.allEvents, 'Featured Events');
  assert.equal(ar.eventsHub.sections.allEvents, 'فعاليات مختارة');
  assert.doesNotMatch(en.eventsHub.sections.allEvents, /Cards/i);
  assert.doesNotMatch(ar.eventsHub.sections.allEvents, /كروت/);
});

test('Vendor-agnostic AI background artwork hook & deferred enhancement entry exist with zero vendor names in UI', () => {
  const mig = read('supabase/migrations/20270102090000_events_ai_artwork_api_and_deferred_log.sql');
  assert.match(mig, /ai_artwork_enabled/);
  assert.match(mig, /ai-poster-and-background-generator-api/);
  assert.match(mig, /DROP FUNCTION IF EXISTS public\.admin_update_creator_event_settings\(integer, integer, integer\)/);

  const fn = read('supabase/functions/event-ai-background/index.ts');
  assert.match(fn, /AI_IMAGE_PROVIDER/);
  assert.match(fn, /AI_IMAGE_API_KEY/);
  assert.match(fn, /image_url/);

  const modal = read('src/components/events/CreateCreatorEventModal.jsx');
  assert.match(modal, /generateAiEventBackground/);
  assert.doesNotMatch(modal, /Gemini|Imagen|OpenAI|Flux|Ideogram|Canva|Nano Banana/i);

  const page = read('src/pages/EventsPage.jsx');
  assert.doesNotMatch(page, /Gemini|Imagen|OpenAI|Flux|Ideogram|Canva|Nano Banana/i);

  const admin = read('src/pages/admin/AdminCreatorEvents.jsx');
  assert.match(admin, /aiArtworkEnabled/);
});
