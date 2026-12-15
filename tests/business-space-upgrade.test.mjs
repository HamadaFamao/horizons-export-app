import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPrivateSpacePreviewUrl,
  generateBookingTimeSlots,
  getEffectiveModuleState,
  isApprovedDigitalSeller,
  resolveSpaceModuleLabel,
} from '../src/lib/businessSpaceHelpers.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('businessSpaceHelpers resolve custom module labels, effective module states, and booking slots', () => {
  const pageWithCustom = {
    category: 'real_estate',
    enabled_modules: { catalog: true, booking: true },
    menu_url: '',
    booking_url: '',
    module_labels: {
      catalog: 'عقاراتنا المتاحة',
      booking: 'حجز معاينة عقار',
      directions: 'موقع المكتب',
    },
  };

  assert.equal(resolveSpaceModuleLabel(pageWithCustom, 'catalog', true), 'عقاراتنا المتاحة');
  assert.equal(resolveSpaceModuleLabel(pageWithCustom, 'booking', true), 'حجز معاينة عقار');
  assert.equal(resolveSpaceModuleLabel(pageWithCustom, 'directions', true), 'موقع المكتب');

  // Defaults by category and approval state
  assert.equal(resolveSpaceModuleLabel({ category: 'restaurant_cafe' }, 'catalog', true), 'قائمة الطعام');
  assert.equal(resolveSpaceModuleLabel({ category: 'services' }, 'catalog', false), 'Services');
  assert.equal(
    resolveSpaceModuleLabel({ category: 'creative_content', digital_seller_status: 'none' }, 'digital_store', true),
    'معرض الأعمال والاعتماد'
  );
  assert.equal(
    resolveSpaceModuleLabel({ category: 'creative_content', digital_seller_status: 'approved' }, 'digital_store', true),
    'المتجر الرقمي'
  );

  assert.equal(getEffectiveModuleState({ enabled_modules: { catalog: true }, menu_url: 'https://x.com' }, 'catalog'), 'active');
  assert.equal(getEffectiveModuleState({ enabled_modules: { catalog: false }, menu_url: 'https://x.com' }, 'catalog'), 'external_only');
  assert.equal(getEffectiveModuleState({ enabled_modules: { catalog: false }, menu_url: '' }, 'catalog'), 'inactive');

  assert.equal(isApprovedDigitalSeller({ digital_seller_status: 'approved' }), true);
  assert.equal(isApprovedDigitalSeller({ digital_seller_status: 'pending' }), false);

  assert.deepEqual(
    generateBookingTimeSlots({ closed: false, open: '09:00', close: '12:00' }, 60),
    ['09:00', '10:00', '11:00']
  );
  assert.deepEqual(
    generateBookingTimeSlots({ closed: false, open: '10:00', close: '11:00' }, 30),
    ['10:00', '10:30']
  );
  assert.deepEqual(
    generateBookingTimeSlots({ closed: true, open: '09:00', close: '17:00' }, 60),
    []
  );
});

test('SQL migration 20261215010000 implements search UUID fix, booking slots, custom labels, catalog gallery & dual digital creator approval', () => {
  const sql = readText('supabase/migrations/20261215010000_business_space_complete_upgrade.sql');

  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS module_labels jsonb'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS catalog_gallery jsonb'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS hide_directions boolean'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS creator_portfolio jsonb'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS digital_seller_status text'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS affiliated_agency_id uuid'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS preview_gallery jsonb'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS preview_video_url text'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS included_highlights text[]'));

  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.search_business_space_users'));
  assert.ok(sql.includes('p.id,'));

  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.get_business_page_booking_availability'));
  assert.ok(sql.includes('booking_slot_full'));
  assert.ok(sql.includes('booking_day_closed'));

  assert.ok(sql.includes('DROP FUNCTION IF EXISTS public.update_business_page_modules(uuid, jsonb, jsonb, jsonb);'));
  assert.ok(sql.includes('digital_seller_approval_required'));
  assert.ok(sql.includes('portfolio_samples_required'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.save_business_page_creator_portfolio'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.list_advertising_agencies_for_creators'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.submit_digital_seller_approval_request'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.review_digital_seller_request'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.list_digital_seller_requests'));
  assert.ok(sql.includes("'affiliated_agency', v_affiliated_agency"));
});

test('Business Space UI wires all 7 upgrades cleanly across Hub, Settings, Modules, Admin & Ad Agency', () => {
  const settings = readText('src/components/business/BusinessPageSettingsModal.jsx');
  assert.ok(settings.includes('searchBusinessSpaceUsers'));
  assert.ok(!settings.includes('findHomePeople'));
  assert.ok(settings.includes('data-testid="module-custom-labels-panel"'));
  assert.ok(settings.includes('data-testid="booking-availability-config"'));
  assert.ok(settings.includes('data-testid="booking-availability-toggle"'));
  assert.ok(settings.includes('data-testid={`module-status-badge-${mod.k}`}'));

  const catalog = readText('src/components/business/SpaceCatalogSection.jsx');
  assert.ok(catalog.includes('data-testid="catalog-gallery-section"'));
  assert.ok(catalog.includes('resolveSpaceModuleLabel'));
  assert.ok(catalog.includes('catalogGallery'));

  const booking = readText('src/components/business/SpaceBookingSection.jsx');
  assert.ok(booking.includes('getBusinessPageBookingAvailability'));
  assert.ok(booking.includes('data-testid="booking-slot-picker"'));
  assert.ok(booking.includes('resolveSpaceModuleLabel'));

  const store = readText('src/components/business/SpaceDigitalStoreSection.jsx');
  assert.ok(store.includes('searchBusinessSpaceUsers'));
  assert.ok(!store.includes('findHomePeople'));
  assert.ok(store.includes('data-testid="digital-assign-agency-btn"'));
  assert.ok(store.includes('data-testid="digital-product-showcase-modal"'));
  assert.ok(store.includes('preview_gallery'));
  assert.ok(store.includes('included_highlights'));

  const portfolio = readText('src/components/business/SpaceCreatorPortfolioApproval.jsx');
  assert.ok(portfolio.includes('data-testid="creator-portfolio-section"'));
  assert.ok(portfolio.includes('data-testid="creator-approval-panel"'));
  assert.ok(portfolio.includes('data-testid="submit-digital-approval-btn"'));
  assert.ok(portfolio.includes('submitDigitalSellerApprovalRequest'));

  const hub = readText('src/pages/BusinessPagesHub.jsx');
  assert.ok(hub.includes('data-testid="space-directions-section"'));
  assert.ok(hub.includes('data-testid="creator-affiliated-agency-badge"'));
  assert.ok(hub.includes('SpaceCreatorPortfolioApproval'));
  assert.ok(hub.includes('isApprovedDigitalSeller'));
  assert.ok(hub.includes('hide_directions'));

  const adminBp = readText('src/pages/admin/AdminBusinessPages.jsx');
  assert.ok(adminBp.includes('data-testid="admin-digital-seller-tab"'));
  assert.ok(adminBp.includes('reviewDigitalSellerRequest'));

  const agencyPanel = readText('src/components/family/AdAgencyStudioPanel.jsx');
  assert.ok(agencyPanel.includes('data-testid="agency-digital-creator-requests"'));
  assert.ok(agencyPanel.includes('reviewDigitalSellerRequest'));
});

test('SQL migration 20261215020000 & UI fixes resolve Save Modules TDZ, wallet coins balance, front showcases, and Space privacy', () => {
  assert.equal(
    buildPrivateSpacePreviewUrl('https://getfamo.com/', 'my-studio', 'tok123'),
    'https://getfamo.com/business/my-studio?access=tok123'
  );
  assert.equal(
    buildPrivateSpacePreviewUrl('', 'my-studio', ''),
    'https://getfamo.com/business/my-studio'
  );
  assert.equal(buildPrivateSpacePreviewUrl('https://getfamo.com', '', 'tok123'), 'https://getfamo.com');

  const sql = readText('supabase/migrations/20261215020000_business_space_privacy_and_fixes.sql');
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS is_unlisted boolean'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS private_access_token text'));
  assert.ok(sql.includes('business_page_private'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.owner_set_business_page_privacy'));

  // 1. Save Modules TDZ bug fixed: mergedModules must be declared BEFORE nextBookingConfig reads mergedModules.booking
  const settings = readText('src/components/business/BusinessPageSettingsModal.jsx');
  const declIdx = settings.indexOf('const mergedModules =');
  const readIdx = settings.indexOf('const nextBookingConfig = mergedModules.booking');
  assert.ok(declIdx > 0 && readIdx > 0 && declIdx < readIdx, 'mergedModules must precede nextBookingConfig');
  assert.ok(settings.includes('data-testid="space-privacy-card"'));
  assert.ok(settings.includes('ownerSetBusinessPagePrivacy'));

  // 2 & 3. Front portfolio & automatic front showcase strip on BusinessPagesHub
  const showcase = readText('src/components/business/SpaceFrontShowcaseStrip.jsx');
  assert.ok(showcase.includes('data-testid="front-digital-products-strip"'));
  assert.ok(showcase.includes('data-testid="front-catalog-strip"'));

  const hub = readText('src/pages/BusinessPagesHub.jsx');
  assert.ok(hub.includes('data-testid="front-creator-portfolio-wrap"'));
  assert.ok(hub.includes('<SpaceFrontShowcaseStrip'));
  assert.ok(hub.includes('data-testid="space-unlisted-banner"'));
  assert.ok(hub.includes('data-testid="space-editor-unlisted-checkbox"'));
  assert.ok(hub.includes("searchParams.get('access')"));

  // 4. Buyer wallet Coins fix (wallets via useCoins, never profile?.coins)
  const store = readText('src/components/business/SpaceDigitalStoreSection.jsx');
  assert.ok(store.includes('useCoins'));
  assert.ok(store.includes('walletCoins'));
  assert.ok(!store.includes('profile?.coins'));

  const transfer = readText('src/components/business/SpaceTransferInboxBanner.jsx');
  assert.ok(transfer.includes('useCoins'));
  assert.ok(transfer.includes('walletCoins'));
});

test('SQL migration 20261215030000 & UI lock approved creator transfers and support Digital Store Space showcase + feed autopost', () => {
  const sql = readText('supabase/migrations/20261215030000_business_space_transfer_lock_and_showcase.sql');
  assert.ok(sql.includes('approved_creator_page_non_transferable'));
  assert.ok(sql.includes('trg_cancel_transfers_on_creator_approval'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS showcase_business_page_id uuid'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS linked_post_id bigint'));
  assert.ok(sql.includes('publish_to_page_posts'));

  const settings = readText('src/components/business/BusinessPageSettingsModal.jsx');
  assert.ok(settings.includes('data-testid="creator-transfer-locked-notice"'));
  assert.ok(settings.includes('isApprovedDigitalSeller(page)'));

  const transfer = readText('src/components/business/SpaceTransferInboxBanner.jsx');
  assert.ok(transfer.includes('approved_creator_page_non_transferable'));

  const embedCard = readText('src/components/business/BusinessPageEmbedCard.jsx');
  assert.ok(embedCard.includes('accessToken'));
  assert.ok(embedCard.includes('pageData'));

  const postCard = readText('src/components/PostCard.jsx');
  assert.ok(postCard.includes('accessToken={bizAccessToken}'));

  const store = readText('src/components/business/SpaceDigitalStoreSection.jsx');
  assert.ok(store.includes('data-testid="digital-showcase-space-picker"'));
  assert.ok(store.includes('data-testid="digital-publish-space-post-checkbox"'));
  assert.ok(store.includes('showcase_business_page_id'));
  assert.ok(store.includes('BusinessPageEmbedCard'));
});
