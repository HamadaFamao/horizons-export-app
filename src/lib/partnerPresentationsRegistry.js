// Pure JS registry for FAMO's 6 isolated, confidential, 21-language partner presentations.
// Zero React or Supabase imports so Node unit tests & locale sync scripts can import directly.

export const PRESENTATION_SLUGS = Object.freeze({
  CREATOR_FAMILY_MANAGER: 'creator-family-manager',
  CONTENT_CREATORS: 'content-creators',
  ADVERTISING_AGENCY: 'advertising-agency',
  DIGITAL_CREATOR: 'digital-creator',
  RECHARGE_AGENT: 'recharge-agent',
  REGIONAL_DIRECTOR: 'regional-director',
});

export const PRESENTATION_LIST = Object.freeze([
  PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER,
  PRESENTATION_SLUGS.CONTENT_CREATORS,
  PRESENTATION_SLUGS.ADVERTISING_AGENCY,
  PRESENTATION_SLUGS.DIGITAL_CREATOR,
  PRESENTATION_SLUGS.RECHARGE_AGENT,
  PRESENTATION_SLUGS.REGIONAL_DIRECTOR,
]);

export const DEFAULT_PUBLIC_PAYOUT_TIERS = Object.freeze([
  { min_gems: 10000, payout_usd: 5 },
  { min_gems: 15000, payout_usd: 8 },
  { min_gems: 20000, payout_usd: 11 },
  { min_gems: 25000, payout_usd: 14 },
  { min_gems: 30000, payout_usd: 17 },
  { min_gems: 40000, payout_usd: 23 },
  { min_gems: 50000, payout_usd: 30 },
  { min_gems: 75000, payout_usd: 46 },
  { min_gems: 100000, payout_usd: 65 },
  { min_gems: 150000, payout_usd: 100 },
  { min_gems: 200000, payout_usd: 140 },
  { min_gems: 250000, payout_usd: 175 },
  { min_gems: 300000, payout_usd: 210 },
  { min_gems: 350000, payout_usd: 245 },
  { min_gems: 400000, payout_usd: 280 },
  { min_gems: 450000, payout_usd: 315 },
  { min_gems: 500000, payout_usd: 350 },
  { min_gems: 600000, payout_usd: 420 },
  { min_gems: 700000, payout_usd: 490 },
  { min_gems: 800000, payout_usd: 560 },
  { min_gems: 1000000, payout_usd: 700 },
]);

const DECK_THEMES = {
  [PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER]: {
    key: 'indigo',
    heroGradient: 'linear-gradient(135deg, #312e81 0%, #4f46e5 52%, #0f172a 100%)',
    twHero: 'from-indigo-900 via-indigo-600 to-slate-950',
    twAccentText: 'text-indigo-700 dark:text-indigo-300',
    twAccentBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    twAccentBorder: 'border-indigo-200 dark:border-indigo-800/80',
    accentHex: '#4f46e5',
  },
  [PRESENTATION_SLUGS.CONTENT_CREATORS]: {
    key: 'rose',
    heroGradient: 'linear-gradient(135deg, #881337 0%, #e11d48 52%, #0f172a 100%)',
    twHero: 'from-rose-950 via-rose-600 to-slate-950',
    twAccentText: 'text-rose-700 dark:text-rose-300',
    twAccentBg: 'bg-rose-50 dark:bg-rose-950/40',
    twAccentBorder: 'border-rose-200 dark:border-rose-800/80',
    accentHex: '#e11d48',
  },
  [PRESENTATION_SLUGS.ADVERTISING_AGENCY]: {
    key: 'amber',
    heroGradient: 'linear-gradient(135deg, #78350f 0%, #d97706 52%, #0f172a 100%)',
    twHero: 'from-amber-950 via-amber-600 to-slate-950',
    twAccentText: 'text-amber-700 dark:text-amber-300',
    twAccentBg: 'bg-amber-50 dark:bg-amber-950/40',
    twAccentBorder: 'border-amber-200 dark:border-amber-800/80',
    accentHex: '#d97706',
  },
  [PRESENTATION_SLUGS.DIGITAL_CREATOR]: {
    key: 'violet',
    heroGradient: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 52%, #0f172a 100%)',
    twHero: 'from-violet-950 via-violet-600 to-slate-950',
    twAccentText: 'text-violet-700 dark:text-violet-300',
    twAccentBg: 'bg-violet-50 dark:bg-violet-950/40',
    twAccentBorder: 'border-violet-200 dark:border-violet-800/80',
    accentHex: '#7c3aed',
  },
  [PRESENTATION_SLUGS.RECHARGE_AGENT]: {
    key: 'emerald',
    heroGradient: 'linear-gradient(135deg, #064e3b 0%, #059669 52%, #0f172a 100%)',
    twHero: 'from-emerald-950 via-emerald-600 to-slate-950',
    twAccentText: 'text-emerald-700 dark:text-emerald-300',
    twAccentBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    twAccentBorder: 'border-emerald-200 dark:border-emerald-800/80',
    accentHex: '#059669',
  },
  [PRESENTATION_SLUGS.REGIONAL_DIRECTOR]: {
    key: 'sky',
    heroGradient: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 52%, #0f172a 100%)',
    twHero: 'from-sky-950 via-sky-600 to-slate-950',
    twAccentText: 'text-sky-700 dark:text-sky-300',
    twAccentBg: 'bg-sky-50 dark:bg-sky-950/40',
    twAccentBorder: 'border-sky-200 dark:border-sky-800/80',
    accentHex: '#0284c7',
  },
};

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function fmt(value) {
  return Number(value || 0).toLocaleString('en-US');
}

export function isArabicPresentationLocale(locale) {
  return String(locale || '').toLowerCase().startsWith('ar');
}

export function isRtlPresentationLocale(locale) {
  const code = String(locale || '').toLowerCase().split('-')[0];
  return code === 'ar' || code === 'ur' || code === 'fa' || code === 'he';
}

function interpolate(template, vars = {}) {
  return String(template ?? '').replace(/\{\{(\w+)\}\}/g, (_, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{{${k}}}`
  );
}

export function extractPresentationLiveMetrics(liveConfig = {}, payoutTiers = []) {
  const cfg = liveConfig && typeof liveConfig === 'object' ? liveConfig : {};
  const dual = cfg.dual_track_agencies && typeof cfg.dual_track_agencies === 'object' ? cfg.dual_track_agencies : {};
  const sp = cfg.influencer_sponsorships && typeof cfg.influencer_sponsorships === 'object' ? cfg.influencer_sponsorships : {};
  const div = cfg.regional_divisions && typeof cfg.regional_divisions === 'object' ? cfg.regional_divisions : {};
  const cb = div.competition_bonuses && typeof div.competition_bonuses === 'object' ? div.competition_bonuses : {};
  const adPricing = cfg.ad_pricing && typeof cfg.ad_pricing === 'object' ? cfg.ad_pricing : {};
  const dailyRates = adPricing.daily_rates_coins && typeof adPricing.daily_rates_coins === 'object' ? adPricing.daily_rates_coins : {};
  const geoMult = adPricing.geo_multipliers && typeof adPricing.geo_multipliers === 'object' ? adPricing.geo_multipliers : {};
  const ct = cfg.creator_tiers && typeof cfg.creator_tiers === 'object' ? cfg.creator_tiers : {};
  const t1 = ct.tier1_post_gifts || {};
  const t2 = ct.tier2_view_rewards || {};
  const t3 = ct.tier3_profile_gifts || {};

  const bulkTiers =
    Array.isArray(cfg.recharge_agent_bulk_tiers) && cfg.recharge_agent_bulk_tiers.length > 0
      ? cfg.recharge_agent_bulk_tiers
      : [
          { min_usd: 1000, max_usd: 4999, base_coins: 1000000, bonus_coins: 100000, bonus_percent: 10 },
          { min_usd: 5000, max_usd: 9999, base_coins: 5000000, bonus_coins: 750000, bonus_percent: 15 },
          { min_usd: 10000, max_usd: 19999, base_coins: 10000000, bonus_coins: 2000000, bonus_percent: 20 },
          { min_usd: 20000, max_usd: null, base_coins: 20000000, bonus_coins: 5000000, bonus_percent: 25 },
        ];

  const cleanTiers =
    Array.isArray(payoutTiers) && payoutTiers.filter((t) => t && t.is_active !== false && num(t.payout_usd, 0) > 0).length > 0
      ? payoutTiers.filter((t) => t && t.is_active !== false && num(t.payout_usd, 0) > 0)
      : DEFAULT_PUBLIC_PAYOUT_TIERS;

  return {
    coinsPerUsd: num(cfg.coins_per_usd, 1000),
    leaderCommissionPct: Math.round(num(cfg.leader_commission_rate, 0.2) * 1000) / 10,
    leaderGemUsdRate: num(cfg.leader_gem_usd_rate, 0.0005),
    creatorReferralPct: num(dual.creator_referral_rate_pct, 5),
    creatorReferralDays: num(dual.creator_referral_window_days, 90),
    adCommissionPct: num(dual.ad_agency_commission_pct, 8),
    adNewClientPct: num(dual.ad_agency_new_client_referral_rate_pct, 5),
    adNewClientDays: num(dual.ad_agency_new_client_window_days, 90),
    spFeePct: num(sp.platform_fee_pct, 15),
    spMinCoins: num(sp.min_budget_coins, 5000),
    spMaxSplitPct: num(sp.max_agency_split_pct, 50),
    divFamilyAdPct: num(div.default_family_ad_rate_pct, 3),
    divRechargePct: num(div.default_recharge_volume_rate_pct, 1.5),
    compBonuses: {
      dailyPct: num(cb.daily_pct, 5),
      dailyCoins: num(cb.daily_podium_bonus_coins, 250),
      weeklyPct: num(cb.weekly_pct, 10),
      weeklyCoins: num(cb.weekly_podium_bonus_coins, 500),
      monthlyPct: num(cb.monthly_pct, 12),
      monthlyCoins: num(cb.monthly_podium_bonus_coins, 2000),
      yearlyPct: num(cb.yearly_seasonal_pct, 15),
      yearlyCoins: num(cb.yearly_seasonal_podium_bonus_coins, 5000),
      pkLivePct: num(cb.pk_live_pct, 8),
      pkLiveCoins: num(cb.pk_live_podium_bonus_coins, 500),
      arcadePct: num(cb.arcade_templates_pct, 8),
    },
    dailyRates: {
      promoted_post: num(dailyRates.promoted_post, 1500),
      promoted_room_live: num(dailyRates.promoted_room_live, 2500),
      banner: num(dailyRates.banner, 3000),
      carousel_shelf: num(dailyRates.carousel_shelf, 4000),
    },
    geoMultipliers: {
      single_country: num(geoMult.single_country, 1),
      multi_country: num(geoMult.multi_country, 1.4),
      global: num(geoMult.global, 1.8),
    },
    creatorTiers: {
      t1Followers: num(t1.min_followers, 500),
      t1RoomLevel: num(t1.min_room_level, 5),
      t1Views: num(t1.min_video_views, 1000),
      t2Followers: num(t2.min_followers, 1000),
      t2Views: num(t2.min_video_views, 5000),
      t2GemsPer1k: num(t2.gems_per_1000_views, 200),
      t3Followers: num(t3.min_followers, 10000),
      t3Hours: num(t3.min_broadcast_hours, 300),
    },
    bulkTiers,
    payoutTiers: cleanTiers,
    withdrawalStartDay: num(cfg.withdrawal_cycle?.window_start_day, 1),
    withdrawalEndDay: num(cfg.withdrawal_cycle?.window_end_day, 7),
  };
}

export function buildPresentationTranslationBundle() {
  const en = {
    ui: {
      whyPartner: 'Why Partner With FAMO?',
      earningPrograms: 'Earning Programs & Revenue Streams',
      builtInTools: 'Built-In Platform Tools & Features',
      howToStart: 'How to Get Started',
      keyTerms: 'Key Terms & Policies',
      safeguards: 'Safeguards & Protection',
      openLiveDeck: 'Open Live Presentation',
      copyLink: 'Copy Link',
      downloadFile: 'Download',
      downloadOffline: 'Download Offline File',
      signInJoin: 'Sign In / Join FAMO',
      contactHq: 'Contact FAMO HQ',
      allDecksAdmin: 'Admin Hub',
      navOverview: 'Overview',
      navWhy: 'Why FAMO',
      navEarnings: 'Earnings',
      navRates: 'Rates',
      navTools: 'Tools',
      navSteps: 'Steps',
      navTerms: 'Terms',
      restrictedTitle: 'Dedicated Invitation Link Required',
      restrictedDesc: 'Each FAMO partner presentation is tailored to a specific role as part of our administrative organization. Please open the dedicated link shared with you by FAMO Administration or your manager.',
      linkCopiedTitle: 'Presentation link copied',
      executiveHubTitle: 'FAMO Partner Presentations Hub',
      executiveHubBadge: 'Executive Hub · Regional Directors & Senior Administration',
      executiveHubSubtitle: 'All 6 official FAMO partner presentations in one place (21 languages). Open any presentation, download an offline copy, or copy an isolated link for a specific partner tier.',
      allPresentations: 'All Presentations',
      hubShareTitle: 'Executive Hub Share Link (Regional Directors & Senior HQ)',
      copyHubLink: 'Copy Hub Link',
      hubLinkCopied: 'Executive Hub link copied',
      downloadedTitle: 'Presentation downloaded (.html)',
      downloadedDesc: 'Opens offline on phones & desktops and can be printed as PDF or shared directly.',
      backHome: 'Back to FAMO',
      gemsUnit: 'Gems',
      coinsUnit: 'Coins',
      eventsBadge: 'Events',
      liveGiftsBadge: 'Live Gifts',
      yourPriceBadge: 'Your Price',
      customBadge: 'Custom',
      verifiedBadge: 'Verified',
      platformPaidTag: 'Platform-Paid',
      freedomLabel: '100%',
      confidentialFooter: 'Official Partner Presentation · FAMO DIGITAL TALENT · https://getfamo.com',
      colFixedGemTier: 'Fixed Gem Tier',
      colPayoutUsd: 'Payout (USD)',
      colTierProgram: 'Tier / Program',
      colCoreReq: 'Core Requirement',
      colRewardBenefit: 'Reward / Benefit',
      colAdFormat: 'Ad Format',
      colDailyRateCoins: 'Daily Rate (Coins)',
      colUsdApprox: 'USD Approx.',
      colGeoScope: 'Geo Scope',
      colMultiplier: 'Multiplier',
      colExampleDailyRate: 'Example Daily Rate',
      colTier: 'Tier',
      colTotalSalesUsd: 'Total Sales (USD Eq.)',
      colPlatformFee: 'Platform Fee',
      colCreatorKeeps: 'Creator Keeps',
      colCategory: 'Category',
      colPracticalExamples: 'Practical Examples',
      colBatchUsd: 'Batch (USD)',
      colBaseCoins: 'Base Coins',
      colBonusCoins: 'Bonus Coins',
      colBonusPct: 'Bonus %',
      colManifestTotalUsd: 'Manifest Total (USD)',
      colCompetitionEvent: 'Competition / Event',
      colFixedPodiumBonus: 'Fixed Podium Bonus',
      autoPerWinner: 'Auto per winner',
      under1000: 'Under $1,000',
    },
    decks: {
      'creator-family-manager': {
        categoryTag: 'Executive Partner Deck · Family Management',
        title: 'Creator Family Manager',
        subtitle: 'Build and lead your Creator Family on FAMO, coach live hosts & creators, and earn transparent recurring commissions with direct self-withdrawal for every member.',
        heroTagline: 'Zero Custody Hassle · Automated Commissions · Built-in Meeting Studio',
        stats: ['Leader Gem Commission', 'Referral Bonus ({{refDays}}d)', 'Min Fixed Gem Tier', 'Monthly Payout Window'],
        pillars: [
          { title: 'Transparent Automated Payouts', desc: 'Your {{leaderPct}}% commission posts directly to your unified Gems wallet with a timestamped ledger tracking opening balance, sources, and every movement.' },
          { title: 'Direct Member Self-Withdrawal', desc: 'Every member withdraws directly via their preferred method—zero custody risk, higher creator trust, and zero manual payout distribution burden.' },
          { title: 'Open Collaboration Ecosystem', desc: 'Your affiliated creators and designers can collaborate with Certified Ad Agencies for extra income without ever leaving your Creator Family.' },
          { title: 'Seamless Full-Service Upgrade', desc: 'Merge Advertising or Recharge capabilities later under your same verified identity with no ID or selfie re-upload required.' },
        ],
        earnings: [
          { tag: 'Stream 1', title: 'Recurring Family Gem Commission', desc: 'Calculated automatically on gems earned by your hosts & creators across Voice Rooms, Live Broadcasts, and gifts (reference rate: ${{leaderGemRate}} / gem).' },
          { tag: 'Stream 2', title: 'User & Recharge Referral Bonus', desc: 'Ongoing {{refDays}}-day attribution bonus on every new user onboarded through your agency referral link.' },
          { tag: 'Stream 3', title: 'Family Achievements & Leaderboards', desc: 'Daily, weekly, monthly, seasonal, and Team PK rankings that boost visibility and attract high-performing hosts.' },
        ],
        tableTitles: ['Fixed Gem Withdrawal Tiers (Direct Monthly Payout)'],
        tools: [
          'Top-earner member leaderboard per cycle with transparent member gem totals.',
          'Family Moderators panel to delegate day-to-day community supervision.',
          'Family Meeting Studio: inline chat, participant list, raise-hand/stage approval, image/file sharing, and floating minimize bar.',
          'Meeting Recordings: 60 free weekly minutes saved for 48 hours so absent members can catch up, expandable with Coins.',
          'Dedicated Family Chat with inline full-size image viewing.',
          'Detailed Gems & Source Ledger integrated with one unified withdrawal request form.',
        ],
        steps: [
          { title: 'Receive Private HQ Invitation', desc: 'Get your direct partner offer link bound to your FAMO account (#ID).' },
          { title: 'Submit Details & Live KYC', desc: 'Upload your ID front side and capture a live selfie via FAMO Camera directly on the offer page.' },
          { title: 'HQ Review & Approval', desc: 'Administration reviews your file and activates your family (optional refundable deposit only if requested).' },
          { title: 'Launch & Grow Your Team', desc: 'Your verified badge and Family HQ dashboard activate immediately so you can recruit hosts and earn.' },
        ],
        terms: [
          'Withdrawals open days {{withdrawalStartDay}}–{{withdrawalEndDay}} each month when opened by HQ, limited to 1 request per user per cycle.',
          'Members pick any fixed gem tier to withdraw and keep all remaining gems safely in their wallet.',
          'Minimum payout follows the chosen payout method (PayPal, Official Recharge Agent, local wallets, or bank transfer).',
          'Strict legal-age compliance (18+ or local majority), zero fake accounts, and zero hidden member fees.',
        ],
        safeguards: [
          'Leaders cannot withdraw pooled member earnings—protecting both creators and managers.',
          'Immutable timestamped ledger displaying opening balances, commissions, gifts, and deductions.',
          'Any optional refundable security deposit is held in a dedicated restricted bank reserve and refunded on clean closure.',
        ],
        ctaTitle: 'Ready to Lead a Top Creator Family on FAMO?',
        ctaSubtitle: 'Connect with FAMO Administration or a Regional Director to receive your private onboarding invitation.',
      },
      'content-creators': {
        categoryTag: 'Creator Growth Deck · Live & Content',
        title: 'Content Creators & Live Hosts',
        subtitle: 'Turn your voice, creativity, and audience into sustainable income through Live Streams, Voice Rooms, Post Gifts, View Rewards, and voluntary Celebrity Video Ads.',
        heroTagline: '5 Income Streams · Direct Self-Payouts · Full Control Over Ad Pricing',
        stats: ['Gems / 1,000 Video Views', 'Min Withdrawal (10k Gems)', 'Followers for Celebrity Ads', 'Monthly Payout Days'],
        pillars: [
          { title: '100% Direct Self-Payouts', desc: 'Your earned Gems belong directly to you—pick any fixed gem tier to withdraw and keep the remaining balance safely in your wallet.' },
          { title: 'Clear Unlock Milestones', desc: 'Start monetizing post gifts at just 500 followers, unlock view rewards next, then profile gifts and brand sponsorship deals.' },
          { title: 'Creative Independence', desc: 'Join a Creator Family for coaching while freely collaborating with Ad Agencies—always keeping the right to accept or decline any ad brief.' },
          { title: 'Pro Studio & AR Tools', desc: 'Built-in Pro AR beauty & 3D effects, video templates, crystal-clear Voice Rooms, and exciting Team PK competitions.' },
        ],
        earnings: [
          { tag: 'Live & Voice', title: 'Real-Time Broadcast & Voice Room Gifts', desc: 'Receive animated interactive gifts during Live Broadcasts, Voice Rooms, and PK battles—automatically credited as Gems.' },
          { tag: 'Tier 1', title: 'Post & Short-Video Gifts', desc: 'Unlocks at {{t1Followers}} followers or Room Level {{t1RoomLevel}}+ with {{t1Views}} video views and clean standing.' },
          { tag: 'Tier 2', title: 'Video View Rewards Program', desc: 'Reach {{t2Followers}} followers and {{t2Views}} views to earn automatic Gems per 1,000 qualified views.' },
          { tag: 'Brand Deals', title: 'Celebrity Video-Ad Collaborations', desc: 'At 10,000+ followers + 100h live + 100h video views, opt in voluntarily, set your minimum price & duration, and accept/decline each brief freely.' },
        ],
        tableTitles: ['Creator Monetization Tier Requirements', 'Sample Fixed Gem Payout Tiers'],
        rows: {
          t1Name: 'Tier 1: Post Gifts',
          t1Req: '{{t1Followers}} followers + {{t1Views}} views (or Voice Room LVL {{t1RoomLevel}})',
          t1Benefit: 'Receive gifts on posts',
          t2Name: 'Tier 2: View Rewards',
          t2Req: '{{t2Followers}} followers + {{t2Views}} views',
          t2Benefit: '{{t2GemsPer1k}} Gems / 1,000 views',
          t3Name: 'Tier 3: Profile Gifts',
          t3Req: '{{t3Followers}} followers + {{t3Hours}}h live',
          t3Benefit: 'Direct profile gifting',
          celebName: 'Celebrity Video-Ad Opt-In',
          celebReq: '10,000 followers + 100h live + 100h video views',
          celebBenefit: 'Set min price & visibility to Ad Agencies',
        },
        tools: [
          'Live Broadcast Studio with real-time Pro AR beauty filters and 3D effects.',
          'Multi-seat Voice Rooms, Team PK battles, and daily/weekly/monthly championships.',
          'Collapsible Celebrity Ad Nomination bar (top of the Family page & inside the Live Broadcast start screen), alongside direct Ad Agency delegation, Earnings & Digital Store shortcuts.',
          'Dedicated Important Invitations Inbox so brand briefs & agency invites never get buried.',
          'Detailed Gems Wallet & Source Ledger showing the origin and timestamp of every Gem.',
        ],
        steps: [
          { title: 'Create & Polish Your Profile', desc: 'Set up your avatar, bio, and niche—then start publishing authentic content.' },
          { title: 'Stream, Host & Grow', desc: 'Build followers, live hours, and views to automatically unlock monetization tiers.' },
          { title: 'Optional Family & Brand Deals', desc: 'Join a Creator Family for coaching and accept Ad Agency briefs on your own terms.' },
          { title: 'Withdraw Directly Each Month', desc: 'Submit 1 self-withdrawal request during days {{withdrawalStartDay}}–{{withdrawalEndDay}} via your chosen payout channel.' },
        ],
        terms: [
          'Legal age of majority (18+ or higher where local law requires) is mandatory for creator payouts.',
          'Sponsored creator briefs are protected by Escrow before execution.',
          'Creators may update their minimum ad price/duration or opt out of agency listings anytime.',
          'Illegal content, harassment, fake engagement, or duplicate accounts are strictly prohibited.',
        ],
        safeguards: [
          'Any bonus earned by a family or division on championships never deducts from your winner prize—FAMO pays it separately.',
          'No ad or sponsored video can ever run under your name without your explicit approval on that specific brief.',
        ],
        ctaTitle: 'Start Your Creator Journey on FAMO Today',
        ctaSubtitle: 'Sign up free, publish your best moments, and unlock audience & brand monetization.',
      },
      'advertising-agency': {
        categoryTag: 'Commercial Partner Deck · Ad Agencies',
        title: 'Certified Advertising Agencies',
        subtitle: 'A complete agency engine for promoted campaigns, Promo Cards, design & digital products, and celebrity sponsorships—combining platform-paid commissions with full pricing freedom.',
        heroTagline: 'Platform-Paid Commissions + Full Pricing Freedom + Public Offers Page',
        stats: ['Platform Ad Commission', 'New Client Bonus ({{adNewClientDays}}d)', 'Max Agency Split (Escrow)', 'Creative & Talent Pricing'],
        pillars: [
          { title: 'Extra Commission Paid by FAMO', desc: 'Earn {{adPct}}% on delegated promotion spend plus {{adNewClientPct}}% on new advertiser recharges for {{adNewClientDays}} days—paid directly by FAMO.' },
          { title: 'Total Commercial Pricing Freedom', desc: 'Designers price creative work, digital products, and ready-made spaces; your agency sets its split per campaign and negotiates celebrity ad pricing directly.' },
          { title: 'Public Agency Offers Showcase', desc: 'Your dedicated /ad-agency/offers page highlights service packages, verified creators, and celebrity partners in clean tabs with structured Client Requests.' },
          { title: 'Flexible Multi-Role Creative Team', desc: 'Recruit skilled designers and creators into your Ad Agency team without forcing them to leave their Creator Family.' },
        ],
        earnings: [
          { tag: 'Platform-Paid', title: 'Promotion & Promo Card Commission', desc: 'Auto-credited on delegated promoted posts, Voice Rooms, Live Broadcasts, banners, and carousels.' },
          { tag: 'Client Acquisition', title: 'New Advertiser Referral Bonus', desc: 'Paid by FAMO for {{adNewClientDays}} days on recharges by new advertisers referred via your permanent agency link.' },
          { tag: 'Creative Margin', title: 'Design, Digital Products & Ready Spaces', desc: 'Full pricing freedom for design assets and store templates, with agency-defined commission splits per campaign.' },
          { tag: 'Escrow Deals', title: 'Celebrity & Broadcaster Sponsorships', desc: 'Min {{spMinCoins}} Coins: {{spFeePct}}% platform escrow fee deducted first; remaining {{spNetPoolPct}}% split by agreement.' },
        ],
        tableTitles: ['Reference Daily Promotion Rates ({{coinsPerUsd}} Coins = $1 USD)', 'Geographic Targeting Multipliers (Promoted Post Example)'],
        rows: {
          post: 'Promoted Post',
          room: 'Promoted Room / Live',
          banner: 'Main Banner',
          carousel: 'Featured Carousel Shelf',
          single: 'Single Country (Base)',
          multi: 'Multi-Country',
          global: 'Global Reach',
        },
        tools: [
          'Direct Ad Agency delegation triggers on Posts, Business Spaces, Voice Rooms, and Live Broadcasts.',
          'Package Builder powering your live public Agency Offers Page automatically.',
          'Dedicated Client Requests queue (packages + celebrity ads) with message, profile link & space context.',
          'Celebrity Video-Ad invite workflow separating approved partners (with avatars) from pending invites.',
          'Digital Store / Rising Creator portfolio review & approval queue inside your studio.',
          'Structured creator application form link with business-space & sales readiness questions.',
        ],
        steps: [
          { title: 'Receive Private Ad Agency Offer', desc: 'Direct link tied to your FAMO #ID with official terms and commission rates.' },
          { title: 'Submit Profile & Live KYC', desc: 'Pick a unique agency name, upload ID front side, and capture a live FAMO camera selfie.' },
          { title: 'Approval & Instant Activation', desc: 'Receive your verified Ads Agent badge and full Ad Agency Studio upon approval.' },
          { title: 'Publish Packages & Close Deals', desc: 'Launch service packages, onboard designers & celebrities, and share your public Offers URL.' },
        ],
        terms: [
          'Agency names are enforced unique platform-wide to prevent impersonation.',
          'Clients may revoke delegation or refund unspent Promo Card balances anytime.',
          'Every celebrity/host retains full freedom to accept/decline briefs and update their minimum pricing.',
          'Eligible for in-place upgrade to add Creator Family or Recharge capabilities with zero KYC re-upload.',
        ],
        safeguards: [
          'Escrow safeguards both advertisers and creators on every sponsorship deal.',
          'Mandatory ad disclosure labels and strict commercial compliance standards.',
          'Any optional refundable security deposit is kept in a restricted reserve and refunded on clean closure.',
        ],
        ctaTitle: 'Launch Your Certified Ad Agency on FAMO',
        ctaSubtitle: 'Request your private onboarding invitation from FAMO HQ and start launching campaigns.',
      },
      'digital-creator': {
        categoryTag: 'Digital Creator Deck · Design & Store',
        title: 'Digital Creators & Designers',
        subtitle: 'Launch your Creative Business Space and protected Digital Store, sell designs, templates, and digital files with full pricing freedom, and keep up to 90% of every sale.',
        heroTagline: 'Keep 80%–90% · Full Pricing Freedom · Protected File Delivery',
        stats: ['Creator Keeps Per Sale', 'Lowest Fee (Elite Tier)', 'Digital Product Categories', 'Direct Store + Agency Deals'],
        pillars: [
          { title: 'Growing Creator Revenue Share', desc: 'Start keeping 80% (Rising Creator), auto-upgrade to 85% (Pro Designer), and reach 90% (Elite Studio) as your sales grow.' },
          { title: 'Protected File Delivery', desc: 'Your digital assets live in private encrypted storage and unlock only for verified buyers via signed download links after payment.' },
          { title: 'Custom Client Orders & Agencies', desc: 'Send private custom offers directly to clients, and collaborate with multiple Certified Ad Agencies without leaving your family.' },
          { title: 'Dual Approval Pathway', desc: 'Unlock your Digital Store either directly through HQ Administration or via endorsement from a Certified Advertising Agency.' },
        ],
        earnings: [
          { tag: 'Public Store', title: 'Ready-Made Digital Products', desc: 'Sell graphic designs, video/motion packs, photo assets, ready space templates, audio files, PDF e-books, and more.' },
          { tag: 'Custom Orders', title: 'Bespoke Client Design Deliverables', desc: 'Set custom pricing for individual clients and deliver protected files directly inside FAMO.' },
          { tag: 'Agency Track', title: 'Agency Campaign Collaborations', desc: 'Produce creatives for advertiser campaigns via Certified Ad Agencies with transparent per-campaign splits.' },
        ],
        tableTitles: ['Digital Store Creator Tiers & Revenue Share', 'Supported Digital Product Types'],
        rows: {
          rising: 'Rising Creator',
          pro: 'Pro Designer',
          elite: 'Elite Studio',
          catDesign: 'Design / Graphics',
          exDesign: 'Logos, brand kits, ad posters, room banners',
          catVideo: 'Video / Motion',
          exVideo: 'Intros, reel edits, short promo videos',
          catTemplate: 'Ready Space Templates',
          exTemplate: 'Turnkey business space layouts & assets',
          catOther: 'Audio / PDF / Photos',
          exOther: 'Sound packs, guides, asset bundles',
        },
        tools: [
          'Full Creative Business Space with front-row Digital Store showcase strip.',
          'Built-in portfolio approval submission to HQ Administration or any Certified Ad Agency.',
          'Isolated workspace tab for every external Ad Agency you collaborate with—no clutter.',
          'Optional feed spotlight post generated automatically when publishing new digital items.',
          'Secure buyer library with signed expiring download links protecting your IP.',
        ],
        steps: [
          { title: 'Launch Your Business Space', desc: 'Create your creative space on FAMO and showcase your best portfolio samples.' },
          { title: 'Get Digital Store Approved', desc: 'Submit your portfolio to HQ Administration or a Certified Advertising Agency.' },
          { title: 'Upload Assets & Set Prices', desc: 'Upload protected files, set your own prices, and publish directly to your storefront.' },
          { title: 'Scale Sales & Agency Deals', desc: 'Fulfill public & custom client orders and grow from 80% to 90% creator keep rate.' },
        ],
        terms: [
          'All uploaded assets must be original or properly licensed with zero copyright infringement.',
          'Creators control their own prices; agency campaigns agree on a transparent split per delegation.',
          'All commissions and platform fee tiers (20% / 15% / 10%) are calculated automatically and shown live.',
        ],
        safeguards: [
          'Private encrypted storage and time-limited signed URLs protect your creative files.',
          'Guaranteed upfront checkout ensures you never deliver digital work unpaid.',
        ],
        ctaTitle: 'Turn Your Creativity Into a 24/7 Digital Store',
        ctaSubtitle: 'Open your Business Space on FAMO today and monetize your designs safely.',
      },
      'recharge-agent': {
        categoryTag: 'Liquidity Partner Deck · Recharge Agents',
        title: 'Official Recharge Agents',
        subtitle: 'Become FAMO’s certified local liquidity partner: buy wholesale Coins with up to 25% bonus and fulfill consolidated monthly creator payouts with automatic wholesale Coin compensation.',
        heroTagline: '10%–25% Wholesale Bonus · Escrow Safety · Auto Payout Compensation',
        stats: ['Wholesale Bonus Range', 'Base Coins per $1 USD', 'Payout Compensation Bonus', 'Order Protection'],
        pillars: [
          { title: 'Escalating Wholesale Margins', desc: 'Purchase inventory at {{coinsPerUsd}} base Coins/$1 with free wholesale bonuses scaling from 10% up to 25% on larger top-ups.' },
          { title: 'Monthly Payout Compensation Bonus', desc: 'Fulfill consolidated creator payout manifests and receive automatic wholesale Coin compensation (+5% under $1,000, 10%–25% matching bulk tiers above).' },
          { title: 'Audit-Grade Activity Ledger', desc: 'Clearly distinguishes direct top-ups, payout compensations (with request IDs), commissions, client transfers (with avatars), and escrow releases.' },
          { title: 'Safe Mobile Operations', desc: 'Live availability switches (Active / Away / Offline) include a confirmation step to prevent accidental taps on mobile.' },
        ],
        earnings: [
          { tag: 'Direct Sales', title: 'Wholesale Coin Inventory Bonus', desc: 'Larger wholesale batches unlock higher bonus Coin percentages, boosting your direct resale margin.' },
          { tag: 'Payout Manifests', title: 'Creator Payout Compensation', desc: 'Pay out consolidated user withdrawal batches locally and earn instant wholesale Coin compensation displayed transparently upfront.' },
          { tag: 'Official Directory', title: 'Featured Local Agent Listing', desc: 'Verified badge and local payment methods showcased directly to users in your country for both top-ups and payouts.' },
        ],
        tableTitles: ['Wholesale Coin Purchase & Bonus Tiers', 'Monthly Payout Manifest Compensation Rates'],
        tools: [
          'Dedicated Recharge Agent Panel (or isolated tab inside a merged Full-Service Agency).',
          'High-visibility red alert badges on assigned withdrawal payouts and proofs.',
          'Consolidated payout manifests showing user totals and exact wholesale Coin compensation at every stage.',
          'Filterable detailed activity ledger distinguishing top-ups, compensations, commissions, and transfers.',
          '2-step confirmation dialog on live availability switches (Active / Away / Offline).',
        ],
        steps: [
          { title: 'Receive Private Agent Offer', desc: 'Direct offer bound to your FAMO #ID listing official wholesale bonus tiers.' },
          { title: 'List Payment Methods & Live KYC', desc: 'Specify supported local payment rails, upload ID front, and take a live FAMO camera selfie.' },
          { title: 'Review & Optional Deposit', desc: 'HQ reviews your profile (optional refundable security deposit held in restricted reserve if required).' },
          { title: 'Activate & Fulfill Orders', desc: 'Your verified Recharge Agent badge goes live for both top-ups and monthly payout manifests.' },
        ],
        terms: [
          'Honor official rates, respond promptly, and retain verified payment receipts.',
          'Wholesale balances are non-refundable once partially used, except in exceptional cases such as agency closure or suspension subject to HQ review.',
          'Never request user passwords or transact via unverified third-party accounts.',
        ],
        safeguards: [
          'Escrow locks Coins securely during transactions until verified receipt confirmation.',
          'Payment proofs are verified on every manifest prior to releasing wholesale compensation.',
          'Any optional refundable security deposit is kept in a restricted reserve and refunded on clean closure.',
        ],
        ctaTitle: 'Become a Certified Recharge Agent in Your Region',
        ctaSubtitle: 'Reach out to FAMO HQ or your Regional Director to receive your private onboarding offer.',
      },
      'regional-director': {
        categoryTag: 'Strategic Expansion Deck · Regional Division',
        title: 'Regional Division Director',
        subtitle: 'Lead FAMO’s expansion across your country or region, recruit agencies & recharge agents, manage a staff team of up to 12 assistants, and earn recurring overrides plus competition win bonuses.',
        heroTagline: 'Override Commissions + Full Podium Bonuses + 0% Fee Coin Liquidation',
        stats: ['Agency & Ad Override', 'Recharge Volume Override', 'Competition Win Bonuses', 'Staff Seats w/ Permissions'],
        pillars: [
          { title: 'Compounding Regional Overrides', desc: 'Earn {{divFamPct}}% on supervised Creator & Ad Agency activity plus {{divRechPct}}% on linked Recharge Agent volume.' },
          { title: 'Extra Competition Win Bonuses', desc: 'Whenever any affiliated creator, family, or agency finishes Top-3, FAMO pays your division {{minCompPct}}%–{{maxCompPct}}% plus the full fixed podium bonus—zero deduction from the winner.' },
          { title: 'Flexible 0% Fee Liquidation', desc: 'Transfer/sell separated division Coins at wholesale to Recharge Agents, at retail to any user (#ID), or submit a monthly cashout request.' },
          { title: 'Full Regional Command Portal', desc: 'Appoint up to 12 staff assistants with custom permissions, pre-review agent payout proofs, and issue 5–60 min temporary moderation inside your territory.' },
        ],
        earnings: [
          { tag: 'Recurring Override', title: 'Agencies, Families & Ads Activity', desc: 'Automatic monthly override from every Creator, Ad, or Full-Service Agency assigned to your division.' },
          { tag: 'Recharge Volume', title: 'Linked Recharge Agent Volume', desc: 'Tracks automatically across every Recharge Agent recruited or assigned under your territory.' },
          { tag: 'Event Bonuses', title: 'Per-Winner Top-3 Competition Bonuses', desc: 'Example monthly win ({{exMonthlyPrize}} Coins): {{exMonthlyPct}}% ({{exMonthlyPctBonus}}) + {{exMonthlyPodiumCoins}} full podium bonus = {{exMonthlyTotal}} Coins.' },
        ],
        tableTitles: ['Per-Event Regional Competition Win Bonuses'],
        rows: {
          yearly: 'Yearly & Major Seasonal',
          monthly: 'Monthly Championship',
          weekly: 'Weekly Championship',
          pkLive: 'Team PK / Live / Voice',
          arcade: 'Arcade & Video Templates',
          daily: 'Daily Championships',
        },
        tools: [
          'Strictly separated Regional Earnings Wallet (distinct from personal Coins & Gems).',
          'Direct recruitment & Upgrade/Merge (#ID) portal auto-linking approved partners to your division.',
          'Staff Management panel for up to 12 assistants with granular director-assigned permissions.',
          'Pre-review queue for affiliated Recharge Agent payout proof receipts prior to HQ finalization.',
          'Temporary regional moderation (5–60 min suspensions) scoped strictly to your division with HQ alert.',
          'Transfer/Liquidation flow listing your own division’s Recharge Agents first with profile avatars.',
        ],
        steps: [
          { title: 'Territory Scoping & Strategic Offer', desc: 'HQ issues a tailored offer specifying region code, countries, and override rates.' },
          { title: 'Live KYC & Expansion Plan', desc: 'Upload ID front, capture live FAMO camera selfie, and optionally attach business proof or plan.' },
          { title: 'HQ Approval & Portal Activation', desc: 'Your Regional Director badge and portal unlock upon approval (and optional deposit if requested).' },
          { title: 'Build Staff & Scale Partners', desc: 'Appoint assistants, recruit agencies/agents, and drive regional championship wins.' },
        ],
        terms: [
          'All 3 Top-3 ranks do not need to come from one division—each affiliated winner earns a separate bonus.',
          'Fixed podium Coin bonuses are paid in FULL on top of the percentage (never multiplied).',
          'Regional Directors may not legally bind FAMO or sign external contracts without written authorization.',
          'Quarterly HQ performance reviews ensure sustainable growth and regional service quality.',
        ],
        safeguards: [
          'Temporary regional suspensions (5–60 min) apply strictly to your division and instantly alert HQ.',
          'Any optional refundable security deposit is kept in a restricted reserve and refunded on clean closure.',
        ],
        ctaTitle: 'Lead FAMO’s Expansion in Your Territory',
        ctaSubtitle: 'Contact FAMO HQ to discuss territory assignment and receive your custom regional partnership offer.',
      },
    },
  };

  const ar = {
    ui: {
      whyPartner: 'لماذا الشراكة مع فامو؟',
      earningPrograms: 'برامج ومصادر الأرباح',
      builtInTools: 'الأدوات والمزايا الجاهزة داخل المنصة',
      howToStart: 'خطوات البدء والتفعيل',
      keyTerms: 'أهم الشروط والسياسات',
      safeguards: 'الضمانات والحماية',
      openLiveDeck: 'فتح العرض المباشر',
      copyLink: 'نسخ الرابط',
      downloadFile: 'تحميل',
      downloadOffline: 'تحميل العرض كملف مستقل',
      signInJoin: 'سجّل الدخول / أنشئ حسابك',
      contactHq: 'تواصل مع الإدارة',
      allDecksAdmin: 'معرض الإدارة',
      navOverview: 'نظرة عامة',
      navWhy: 'المزايا',
      navEarnings: 'الأرباح',
      navRates: 'النسب والأسعار',
      navTools: 'الأدوات',
      navSteps: 'خطوات البدء',
      navTerms: 'الشروط',
      restrictedTitle: 'مطلوب رابط العرض المخصص',
      restrictedDesc: 'كل عرض تقديمي في فامو مخصص لفئة محددة ضمن التنظيم الإداري للمنصة. يرجى فتح الرابط المباشر المرسل لك من الإدارة أو من مديرك المختص.',
      linkCopiedTitle: 'تم نسخ رابط العرض',
      executiveHubTitle: 'معرض عروض الشراكة الرسمي — فامو',
      executiveHubBadge: 'المعرض التنفيذي المجمّع · للمديرين الإقليميين والإدارة العليا',
      executiveHubSubtitle: 'جميع عروض الشراكة الرسمية الستة في صفحة واحدة (21 لغة). يمكنك تصفح أي عرض، تحميل نسخة للعمل دون إنترنت، أو نسخ رابط مستقل لكل فئة لمشاركته بأمان.',
      allPresentations: 'جميع العروض',
      hubShareTitle: 'رابط مشاركة العروض المجمّعة (للمدير الإقليمي والإدارة العليا)',
      copyHubLink: 'نسخ رابط العروض المجمّعة',
      hubLinkCopied: 'تم نسخ رابط العروض المجمّعة',
      downloadedTitle: 'تم تحميل العرض كملف مستقل (.html)',
      downloadedDesc: 'يعمل بدون إنترنت على الهاتف والكمبيوتر ويمكن طباعته كـ PDF أو مشاركته مباشرة.',
      backHome: 'العودة إلى فامو',
      gemsUnit: 'جوهرة',
      coinsUnit: 'عملة',
      eventsBadge: 'مسابقات',
      liveGiftsBadge: 'هدايا حية',
      yourPriceBadge: 'سعرك الخاص',
      customBadge: 'تسعير حر',
      verifiedBadge: 'شارة رسمية',
      platformPaidTag: 'تدفعها المنصة',
      freedomLabel: 'حرة',
      confidentialFooter: 'عرض تقديمي رسمي للشركاء · FAMO DIGITAL TALENT · https://getfamo.com',
      colFixedGemTier: 'فئة الجواهر الثابتة',
      colPayoutUsd: 'القيمة بالدولار (USD)',
      colTierProgram: 'المستوى / البرنامج',
      colCoreReq: 'الشرط الأساسي',
      colRewardBenefit: 'الميزة / العائد',
      colAdFormat: 'نوع الإعلان',
      colDailyRateCoins: 'السعر / يوم (Coins)',
      colUsdApprox: 'معادل USD',
      colGeoScope: 'النطاق الجغرافي',
      colMultiplier: 'المعامل',
      colExampleDailyRate: 'التكلفة / يوم',
      colTier: 'المستوى',
      colTotalSalesUsd: 'إجمالي المبيعات (معادل USD)',
      colPlatformFee: 'حصة المنصة',
      colCreatorKeeps: 'صافي ربح المبدع',
      colCategory: 'الفئة',
      colPracticalExamples: 'أمثلة عملية',
      colBatchUsd: 'قيمة الدفعة (USD)',
      colBaseCoins: 'العملات الأساسية',
      colBonusCoins: 'البونص المجاني',
      colBonusPct: 'النسبة',
      colManifestTotalUsd: 'إجمالي الكشف (USD)',
      colCompetitionEvent: 'المسابقة / الفعالية',
      colFixedPodiumBonus: 'مكافأة الصدارة الثابتة',
      autoPerWinner: 'تلقائي لكل فائز',
      under1000: 'أقل من $1,000',
    },
    decks: {
      'creator-family-manager': {
        categoryTag: 'عرض الشراكة التنفيذي · إدارة العائلات',
        title: 'مدير عائلة المبدعين',
        subtitle: 'ابنِ عائلتك الإبداعية على فامو، طوّر المضيفين وصنّاع المحتوى، وحقق عمولة شهرية مستمرة بشفافية كاملة وسحب ذاتي مباشر للأعضاء.',
        heroTagline: 'قيادة بلا وساطة مالية · أرباح تلقائية · استوديو اجتماعات متكامل',
        stats: ['عمولة مدير العائلة', 'عمولة الإحالات ({{refDays}} يوم)', 'أدنى فئة جواهر للسحب', 'نافذة السحب الشهري'],
        pillars: [
          { title: 'عمولة شفافة وتلقائية', desc: 'تُضاف عمولتك ({{leaderPct}}%) تلقائياً إلى محفظتك الموحدة مع سجل مفصّل يوضح الرصيد السابق وكل حركة باليوم والساعة ومصدرها.' },
          { title: 'سحب ذاتي مباشر للأعضاء', desc: 'يسحب كل عضو أرباحه بنفسه عبر وسيلة الدفع المناسبة له دون وساطة مدير العائلة، مما يزيل العبء المالي ويعزز ثقة المبدعين.' },
          { title: 'مرونة كاملة بدون منافسة مغلقة', desc: 'يمكن لمبدعيك ومصمميك التعاون مع وكالات الإعلان المعتمدة لتحقيق دخل إضافي دون مغادرة عائلتك أو خسارة عمولتك.' },
          { title: 'مسار ترقية إلى وكالة شاملة', desc: 'يمكنك مستقبلاً دمج وكالة إعلانات أو وكالة شحن في نفس كيانك الموثّق دون إعادة رفع الهوية أو السيلفي.' },
        ],
        earnings: [
          { tag: 'مصدر الدخل 1', title: 'عمولة الجواهر من نشاط أعضاء العائلة', desc: 'تحتسب تلقائياً على الجواهر التي يحققها المضيفون وصنّاع المحتوى في الغرف الصوتية والبث المباشر والهدايا (السعر المرجعي: ${{leaderGemRate}} لكل جوهرة).' },
          { tag: 'مصدر الدخل 2', title: 'عمولة إحالة المستخدمين والشحن', desc: 'عمولة مستمرة لمدة {{refDays}} يوماً لكل مستخدم جديد ينضم عبر رابط الإحالة الخاص بوكالتك.' },
          { tag: 'مصدر الدخل 3', title: 'إنجازات العائلة وتصنيف الصدارة', desc: 'فرص فوز أسبوعية وشهرية وموسمية ومباريات PK ترفع ظهور عائلتك وتجذب المضيفين الجدد والداعمين.' },
        ],
        tableTitles: ['فئات تحويل الجواهر الثابتة (السحب الذاتي الشهري)'],
        tools: [
          'لوحة أعضاء العائلة مرتّبة حسب الأكثر أرباحاً في كل دورة مع إجمالي الجواهر لكل عضو.',
          'إدارة المشرفين وتحديد صلاحياتهم داخل العائلة.',
          'استوديو اجتماعات العائلة: شات مدمج، قائمة الحضور، قبول طلبات الصعود للمشاركة، مرفقات وصور، وتصغير الاجتماع أثناء تصفح التطبيق.',
          'تسجيل اجتماعات العائلة: 60 دقيقة مجانية أسبوعياً تُحفظ لمدة 48 ساعة للأعضاء الغائبين، مع إمكانية التمديد بالعملات.',
          'شات العائلة المحمي مع معاينة الصور مباشرة داخل المحادثة.',
          'سجل تفصيلي لحركة الجواهر ومصدرها + نموذج سحب موحد مع المحفظة الشخصية.',
        ],
        steps: [
          { title: 'استلام دعوة الشراكة الخاصة', desc: 'تصلك الدعوة المباشرة عبر رسائل فامو الرسمية برقم حسابك (#ID).' },
          { title: 'تعبئة البيانات وتوثيق الهوية', desc: 'أرفق صورة الهوية (أمامي) وصورة سيلفي مباشرة عبر كاميرا فامو داخل صفحة العرض.' },
          { title: 'مراجعة الإدارة والاعتماد', desc: 'يُراجع فريق الإدارة طلبك ويعتمد العائلة (مع خيار تأمين مالي مسترد عند الحاجة فقط).' },
          { title: 'انطلاق العائلة واستقطاب المضيفين', desc: 'تظهر شارة الوكالة ولوحة الإدارة مباشرة لتبدأ بناء فريقك وتحقيق العمولات.' },
        ],
        terms: [
          'نافذة إرسال طلبات السحب من يوم {{withdrawalStartDay}} إلى يوم {{withdrawalEndDay}} من كل شهر عند فتح الدورة من لوحة الإدارة، بطلب واحد لكل مستخدم في كل دورة.',
          'يختار كل عضو بنفسه فئة الجواهر الثابتة المطلوب سحبها ويحتفظ بباقي رصيد الجواهر في محفظته.',
          'يُحدّد الحد الأدنى للسحب حسب وسيلة الدفع المختارة (PayPal، وكيل الشحن الرسمي، المحافظ المحلية، أو التحويل البنكي).',
          'الالتزام بالسن القانوني (18+ أو أعلى حسب قوانين الدولة) ومنع الحسابات الوهمية أو الرسوم المخفية.',
        ],
        safeguards: [
          'لا يمكن لمدير العائلة سحب أرباح الأعضاء نيابةً عنهم — حماية مالية كاملة للطرفين.',
          'سجل محاسبي غير قابل للتلاعب يوضح الرصيد السابق وكل حركة وتاريخها ومصدرها.',
          'عند طلب تأمين مالي مسترد اختياري يُحفظ في حساب احتياطي مقيّد ولا يُصرف من فامو ويُسترد عند الإغلاق السليم.',
        ],
        ctaTitle: 'جاهز لقيادة عائلة مبدعين ناجحة على فامو؟',
        ctaSubtitle: 'تواصل مع إدارة فامو أو أحد المديرين الإقليميين للحصول على رابط التأسيس المباشر الخاص بحسابك.',
      },
      'content-creators': {
        categoryTag: 'دليل المبدعين التنفيذي · البث والمحتوى',
        title: 'صنّاع المحتوى والمبدعون والمذيعون',
        subtitle: 'حوّل شغفك وموهبتك إلى دخل حقيقي ومستمر عبر البث المباشر، الغرف الصوتية، هدايا المنشورات، مكافآت المشاهدات، وإعلانات المشاهير الاختيارية.',
        heroTagline: '5 مسارات ربح · سحب ذاتي مباشر · تحكم كامل في أسعار إعلاناتك',
        stats: ['جوهرة لكل 1,000 مشاهدة فيديو', 'أدنى جواهر للسحب ($5)', 'متابع لبرنامج إعلانات المشاهير', 'أيام السحب كل شهر'],
        pillars: [
          { title: 'سحب مباشر بدون وسطاء', desc: 'أرباحك من الجواهر لك وحدك بالكامل — تختار فئة الجواهر التي تريد سحبها في أيام السحب وتحتفظ بالباقي في محفظتك.' },
          { title: 'تدرّج واضح في مستويات الربح', desc: 'من 500 متابع فقط تفتح هدايا المنشورات، ثم مكافآت المشاهدات، ثم هدايا الملف الشخصي، وحتى تعاون العلامات التجارية.' },
          { title: 'استقلالية تامة مع الوكالات', desc: 'يمكنك الانضمام لعائلة مبدعين للتطوير، وفي نفس الوقت التعاون مع أي وكالة إعلانات أو رفض أي عرض إعلاني لا يناسبك.' },
          { title: 'أدوات إنتاج وبث احترافية', desc: 'فلاتر وتجميل AR وتأثيرات 3D احترافية، قوالب فيديو، غرف صوتية عالية الجودة، ومنافسات PK حماسية.' },
        ],
        earnings: [
          { tag: 'البث والغرف', title: 'الهدايا المباشرة في البث والغرف الصوتية', desc: 'استقبل هدايا تفاعلية عالية الجودة من جمهورك أثناء البث المباشر أو داخل الغرف الصوتية ومباريات PK وتتحول تلقائياً إلى جواهر.' },
          { tag: 'المستوى 1', title: 'هدايا المنشورات والفيديوهات', desc: 'تُفعَّل عند تحقيق {{t1Followers}} متابع أو مستوى غرفة {{t1RoomLevel}}+ مع {{t1Views}} مشاهدة وسجل نظيف.' },
          { tag: 'المستوى 2', title: 'مكافآت مشاهدات الفيديو', desc: 'عند وصولك إلى {{t2Followers}} متابع و{{t2Views}} مشاهدة تحصل على جواهر إضافية على كل 1,000 مشاهدة مؤهلة.' },
          { tag: 'إعلانات المشاهير', title: 'تفويض إعلانات الفيديو والعلامات التجارية', desc: 'بعد تخطي 10,000 متابع + 100 ساعة بث + 100 ساعة مشاهدات فيديو يمكنك تفعيل الترشيح الاختياري وتحديد الحد الأدنى لسعرك ومدتك.' },
        ],
        tableTitles: ['متطلبات مستويات ربح المبدعين', 'أمثلة من فئات سحب الجواهر الثابتة'],
        rows: {
          t1Name: 'المستوى 1: هدايا المنشورات',
          t1Req: '{{t1Followers}} متابع + {{t1Views}} مشاهدة (أو غرفة صوتية LVL {{t1RoomLevel}})',
          t1Benefit: 'استقبال الهدايا على المنشورات',
          t2Name: 'المستوى 2: مكافآت المشاهدات',
          t2Req: '{{t2Followers}} متابع + {{t2Views}} مشاهدة',
          t2Benefit: '{{t2GemsPer1k}} جوهرة / 1,000 مشاهدة',
          t3Name: 'المستوى 3: هدايا الملف الشخصي',
          t3Req: '{{t3Followers}} متابع + {{t3Hours}} ساعة بث',
          t3Benefit: 'هدايا مباشرة على البروفايل',
          celebName: 'برنامج ترشيح المشاهير للإعلانات',
          celebReq: '10,000 متابع + 100 ساعة بث + 100 ساعة مشاهدة',
          celebBenefit: 'تحديد حد أدنى للسعر والظهور لوكالات الإعلان',
        },
        tools: [
          'استوديو البث المباشر مع فلاتر وتجميل AR وتأثيرات 3D احترافية.',
          'الغرف الصوتية الجماعية والمباريات التنافسية (PK) والبطولات اليومية والأسبوعية والشهرية.',
          'شريط متابعة تقدمك نحو برنامج ترشيح المشاهير للإعلانات (أعلى صفحة العائلة وفي واجهة بدء البث المباشر)، بجانب اختصارات تفويض وكالات الإعلان والأرباح والمتجر الرقمي.',
          'صندوق دعوات وإشعارات هامة مخصص لضمان عدم ضياع أي عرض تعاون أو إعلان بين الإشعارات العادية.',
          'سجل محفظة جواهر مفصّل يوضح مصدر كل جوهرة بالتاريخ والساعة.',
        ],
        steps: [
          { title: 'أنشئ حسابك وجهّز بروفايلك', desc: 'أضف صورتك ونبذتك وحدد مجالك وابدأ نشر محتوى أصلي وجذاب.' },
          { title: 'فعّل نشاطك في البث والغرف', desc: 'احصد المتابعين وساعات البث والمشاهدات لفتح مستويات الربح تلقائياً.' },
          { title: 'تعاون مع عائلة أو وكالة إعلانات', desc: 'اختر عائلة للتدريب والدعم أو اقبل دعوات وكالات الإعلان بشروطك وأسعارك.' },
          { title: 'اسحب أرباحك مباشرة شهرياً', desc: 'أرسل طلب سحبك الذاتي خلال أيام {{withdrawalStartDay}}–{{withdrawalEndDay}} عبر الوسيلة الأنسب لك.' },
        ],
        terms: [
          'السن القانوني 18+ (أو أعلى حسب قوانين دولة الإقامة) إلزامي لجميع المبدعين المؤهلين للسحب.',
          'تُحفظ أي صفقة رعاية مشاهير عبر نظام الضمان (Escrow) لحماية حق المذيع قبل التنفيذ.',
          'يمكنك تعديل الحد الأدنى لسعر إعلانك أو إيقاف ظهورك في قائمة المرشحين في أي وقت.',
          'يُمنع المحتوى غير القانوني أو المضلل أو استخدام مشاهدات/هدايا وهمية.',
        ],
        safeguards: [
          'لا يُخصم أي شيء من جائزة الفائز عند صرف مكافآت البطولات للعائلات أو الإدارات — تدفعها فامو من ميزانيتها.',
          'لا يُنشر أي إعلان باسمك إلا بموافقتك الصريحة على كل عرض على حدة.',
        ],
        ctaTitle: 'ابدأ رحلتك كمبدع محترف على فامو اليوم',
        ctaSubtitle: 'سجّل حسابك مجاناً، أنشئ محتواك، وافتح أبواب الدخل من جمهورك ومن العلامات التجارية.',
      },
      'advertising-agency': {
        categoryTag: 'عرض الشراكة التجاري · وكالات الإعلان',
        title: 'وكلاء الإعلان المعتمدون',
        subtitle: 'منظومة متكاملة لإدارة الحملات الإعلانية، بطاقات الترويج، التصميم والمنتجات الرقمية، وإعلانات المشاهير — مع عمولة مباشرة من المنصة وحرية تسعير تجارية كاملة.',
        heroTagline: 'عمولة تدفعها فامو + حرية تسعير كاملة + صفحة باقات وعروض عامة',
        stats: ['عمولة المنصة على الترويج', 'مكافأة عملاء جدد ({{adNewClientDays}} يوم)', 'حصة الوكالة من صافي الرعاية', 'حرية تسعير التصميم والمشاهير'],
        pillars: [
          { title: 'عمولة إضافية من فامو نفسها', desc: 'تحصل على {{adPct}}% من ميزانية الترويج والنشر المفوضة + {{adNewClientPct}}% على شحن المعلنين الجدد لمدة {{adNewClientDays}} يوماً دون تحميل العميل أي رسم إضافي.' },
          { title: 'حرية تسعير تجارية كاملة', desc: 'يحدد المصمم سعر التصميم والمنتج الرقمي والمساحات الجاهزة، وتحدد الوكالة نسبتها الخاصة عند التفويض، كما تتفاوض بحرية على أسعار إعلانات المشاهير.' },
          { title: 'صفحة باقات وعروض عامة خاصة بك', desc: 'رابط مخصص (/ad-agency/offers) يعرض باقاتك، مبدعيك المعتمدين، وقائمة المشاهير المرشحين في تبويبات منفصلة مع نموذج طلب مباشر للعملاء.' },
          { title: 'تعاون مرن مع المصممين دون ترك عائلاتهم', desc: 'يمكنك ضم مصممين ومبدعين محترفين لفريق وكالتك الإعلانية حتى لو كانوا أعضاء في عائلات مبدعين أخرى.' },
        ],
        earnings: [
          { tag: 'تدفعها المنصة', title: 'عمولة إدارة الترويج والنشر وبطاقات الترويج', desc: 'تُحتسب تلقائياً على جميع حملات المنشورات والغرف والبث المباشر والبانرات المفوضة لك.' },
          { tag: 'استقطاب عملاء', title: 'مكافأة استقطاب معلنين جدد', desc: 'تدفعها فامو لمدة {{adNewClientDays}} يوماً على شحن كل عميل جديد يسجل عبر رابط الإحالة الثابت لوكالتك.' },
          { tag: 'تصميم ومساحات', title: 'التصميم والمنتجات الرقمية والمساحات الجاهزة', desc: 'تحديد سعر مستقل لكل خدمة أو منتج رقمي مع ضبط نسبة الوكالة عند تفويض المصمم في كل حملة.' },
          { tag: 'رعايات Escrow', title: 'صفقات رعاية المشاهير والمذيعين', desc: 'حد أدنى {{spMinCoins}} عملة: تُخصم {{spFeePct}}% رسوم ضمان للمنصة ثم يُقسّم الصافي ({{spNetPoolPct}}%) بالاتفاق مع المذيع.' },
        ],
        tableTitles: ['الأسعار اليومية المرجعية للترويج ({{coinsPerUsd}} عملة = $1 USD)', 'معاملات الاستهداف الجغرافي (مثال على المنشور الممول/يوم)'],
        rows: {
          post: 'منشور ممول',
          room: 'غرفة / بث مباشر ممول',
          banner: 'بانر إعلاني رئيسي',
          carousel: 'رف كاروسيل مميز',
          single: 'دولة واحدة (الأساسي)',
          multi: 'عدة دول مختارة',
          global: 'استهداف عالمي',
        },
        tools: [
          'زر تفويض وكالة إعلان مباشر من المنشورات والمساحات والغرف الصوتية والبث المباشر.',
          'باني باقات خدمات احترافي يغذّي صفحة عروض الوكالة العامة تلقائياً.',
          'قسم مخصص لطلبات العملاء (باقات + إعلانات مشاهير) مع رسالة العميل ورابط ملفه والمساحة المطلوبة.',
          'إرسال دعوات تعاون رسمية للمشاهير مع فصل المقبولين بالصورة الشخصية عن الدعوات المعلّقة.',
          'استقبال ومراجعة طلبات اعتماد تفعيل المتاجر الرقمية للمبدعين الصاعدين.',
          'رابط طلب انضمام مخصص للمصممين والمبدعين بأسئلة تقييمية جاهزة.',
        ],
        steps: [
          { title: 'استلام دعوة وكالة الإعلان', desc: 'رابط خاص مرتبط برقم حسابك (#ID) يتضمن الشروط والنسب المعتمدة.' },
          { title: 'إكمال البيانات والتوثيق المباشر', desc: 'أضف اسم الوكالة الفريد وبياناتك وأرفق الهوية وسيلفي كاميرا فامو المباشرة.' },
          { title: 'الاعتماد والتفعيل الفوري', desc: 'بعد موافقة الإدارة تحصل على شارة "وكيل إعلاني" (Ads Agent) ولوحة الوكالة.' },
          { title: 'انشر باقاتك وابدأ استقبال العملاء', desc: 'أنشئ باقاتك الأولى وضم فريق المصممين والمشاهير وشارك صفحة عروضك.' },
        ],
        terms: [
          'أسماء الوكالات فريدة ومحمية داخل المنصة لمنع التشابه أو انتحال العلامات.',
          'يمكن للعميل إلغاء التفويض أو استرداد الرصيد غير المنفق من بطاقة الترويج في أي وقت.',
          'يملك المذيع أو المشهور كامل الحرية في قبول أو رفض أي طلب إعلان وتعديل سعره الأدنى في أي وقت.',
          'يمكن الترقية لاحقاً إلى وكالة شاملة (إضافة عائلة مبدعين أو وكالة شحن) دون إعادة توثيق.',
        ],
        safeguards: [
          'حماية المعلنين والمذيعين عبر نظام الضمان (Escrow) في صفقات الرعاية.',
          'جميع الإعلانات تخضع لسياسات المحتوى الآمن والإفصاح الإعلاني الواضح.',
          'أي تأمين مالي مسترد اختياري يُحفظ في حساب احتياطي مقيّد ويُسترد عند إنهاء الشراكة السليم.',
        ],
        ctaTitle: 'حوّل علاقاتك التجارية إلى وكالة إعلانات مربحة على فامو',
        ctaSubtitle: 'اطلب دعوة التأسيس المباشرة من إدارة فامو وابدأ بناء محفظة عملائك ومبدعيك.',
      },
      'digital-creator': {
        categoryTag: 'دليل المبدع الرقمي · التصميم والمتاجر',
        title: 'المبدع الرقمي والمصمم',
        subtitle: 'أنشئ مساحة عملك الإبداعية ومتجرك الرقمي المحمي، بع تصاميمك وقوالبك ومنتجاتك الرقمية بحرية تسعير كاملة، واحتفظ بما يصل إلى 90% من كل عملية بيع.',
        heroTagline: 'احتفظ بنسبة 80% إلى 90% · تسعير حر · حماية تلقائية للملفات',
        stats: ['صافي ربح المبدع من المبيعات', 'أدنى عمولة (شريك النخبة)', 'فئات منتجات رقمية مدعومة', 'مصادر دخل (مباشر + وكالات)'],
        pillars: [
          { title: 'نسبة ربح تصاعدية لصالحك', desc: 'تبدأ بالاحتفاظ بـ 80% (صانع صاعد)، وترتفع تلقائياً إلى 85% (مصمم معتمد) ثم 90% (شريك النخبة) مع نمو مبيعاتك.' },
          { title: 'ملفاتك محمية ومسلّمة تلقائياً', desc: 'تُخزَّن ملفاتك في تخزين خاص مشفّر ولا تُفتح إلا للمشتري عبر رابط موقّت بعد إتمام الدفع بنجاح.' },
          { title: 'عروض خاصة للعملاء والوكالات', desc: 'أنشئ منتجاً مخصصاً لعميل محدد بالاتفاق، أو اعمل مع وكالات الإعلان المعتمدة دون الحاجة لترك عائلتك.' },
          { title: 'اعتماد سريع عبر الإدارة أو وكالة إعلان', desc: 'يمكن تفعيل متجرك الرقمي سواء عبر إدارة فامو أو بتوصية واعتماد وكالة إعلانات معتمدة.' },
        ],
        earnings: [
          { tag: 'متجر عام', title: 'بيع المنتجات الرقمية الجاهزة', desc: 'تصاميم جرافيك، فيديو ومونتاج، ألبومات صور، قوالب مساحات جاهزة، ملفات صوتية، كتيبات PDF والمزيد.' },
          { tag: 'عمل مخصص', title: 'تنفيذ طلبات التصميم الخاصة للعملاء', desc: 'يحدد المبدع سعره بحرية ويسلّم الملف داخل منصة فامو محمياً بنظام الطلبات الخاصة.' },
          { tag: 'تعاون وكالات', title: 'العمل مع وكالات الإعلان المعتمدة', desc: 'نفّذ حملات وتصاميم للعملاء عبر وكالات الإعلان مع تحديد نسبة الوكالة بكل وضوح قبل كل حملة.' },
        ],
        tableTitles: ['شرائح عمولة المتجر الرقمي وتدرّج المبدع', 'أنواع المنتجات الرقمية المدعومة في المتجر'],
        rows: {
          rising: 'صانع صاعد (Rising Creator)',
          pro: 'مصمم معتمد (Pro Designer)',
          elite: 'شريك النخبة (Elite Studio)',
          catDesign: 'تصميم / جرافيك',
          exDesign: 'شعارات، هويات بصرية، بوسترات إعلانية، بنرات غرف',
          catVideo: 'فيديو / مونتاج',
          exVideo: 'مقدمات، ريلز جاهزة، إعلانات قصيرة',
          catTemplate: 'قوالب مساحات جاهزة',
          exTemplate: 'تصميم وتجهيز واجهات مساحات أعمال كاملة',
          catOther: 'صوتيات / PDF / صور',
          exOther: 'مؤثرات صوتية، كتيبات إرشادية، حزم صور',
        },
        tools: [
          'مساحة أعمال إبداعية متكاملة (Business Space) مع شريط عرض المنتجات الرقمية في الواجهة.',
          'بوابة إرسال طلب اعتماد المتجر الرقمي سواء للإدارة أو لوكالة إعلانات معتمدة.',
          'تبويب منفصل لكل وكالة إعلان تتعاون معها دون خلط بياناتها مع عائلتك أو وكالات أخرى.',
          'نشر تلقائي لمنشور عرض في التغذية عند إضافة منتج جديد لزيادة الوصول والمبيعات.',
          'مكتبة مشتريات رقمية موحدة للمشترين مع روابط تحميل موقّتة وآمنة.',
        ],
        steps: [
          { title: 'أنشئ مساحة عملك الإبداعية', desc: 'افتح مساحة نشاطك على فامو وأضف نماذج أعمالك وسيرتك الاحترافية.' },
          { title: 'اطلب اعتماد المتجر الرقمي', desc: 'أرسل ملف أعمالك للاعتماد من الإدارة أو عبر وكالة إعلان معتمدة.' },
          { title: 'ارفع منتجاتك وحدد أسعارك', desc: 'ارفع الملفات المحمية وضع السعر الذي يناسبك مع عرض فوري للعملاء.' },
          { title: 'بع وتوسّع مع الوكالات', desc: 'استقبل طلبات الشراء والتصاميم الخاصة وارتقِ من 80% إلى 90% صافي ربح.' },
        ],
        terms: [
          'يجب أن تكون جميع الملفات والمصنفات من ملكيتك أو مرخصة لك قانونياً وخالية من انتهاك حقوق النشر.',
          'يحتفظ المصمم بحرية تحديد أسعاره، وعند العمل عبر وكالة إعلانات يتفق الطرفان على نسبة الوكالة لكل حملة.',
          'الأسعار المرجعية للتحويل داخل المتجر الرقمي تخضع لإعدادات المنصة المعلنة بكل شفافية.',
        ],
        safeguards: [
          'تخزين خاص مشفّر وروابط تحميل موقّتة تمنع سرقة الملفات أو مشاركتها غير المصرح بها.',
          'تحصيل كامل قيمة المنتج قبل تسليم الملف يمنع مخاطر عدم السداد.',
        ],
        ctaTitle: 'حوّل إبداعك إلى متجر رقمي يعمل لك 24/7',
        ctaSubtitle: 'أنشئ مساحتك الإبداعية على فامو اليوم وابدأ بيع تصاميمك وقوالبك بأمان واحترافية.',
      },
      'recharge-agent': {
        categoryTag: 'عرض الشراكة المالية · وكلاء الشحن',
        title: 'وكلاء الشحن المعتمدون',
        subtitle: 'كن شريك السيولة الرسمي في دولتك، اشترِ العملات بأسعار الجملة مع بونص تصاعدي حتى 25%، ونفّذ كشوف سحب الأرباح المجمّعة مع تعويض تلقائي بالعملات.',
        heroTagline: 'بونص جملة 10%–25% · حماية Escrow · تعويض تلقائي عن السحوبات',
        stats: ['بونص الشراء بالجملة', 'عملة أساسية لكل $1', 'بونص تعويض صرف الأرباح', 'حماية تلقائية لكل عملية'],
        pillars: [
          { title: 'هامش ربح تصاعدي ومضمون', desc: 'اشترِ رصيد العملات بالجملة بسعر أساسي {{coinsPerUsd}} عملة/$1 مع بونص مجاني يبدأ من 10% ويصل إلى 25% على الدفعات الكبيرة.' },
          { title: 'دخل إضافي من كشوف سحب الأرباح', desc: 'عند تنفيذ دفع أرباح المستخدمين عبر كشف السحب المجمّع، تُعوَّض فوراً بالعملات بأسعار الجملة (+5% لأقل من $1,000 و10%–25% للدفعات الأكبر).' },
          { title: 'سجل محاسبي تفصيلي ودقيق', desc: 'يفصّل لك السجل بين الشحن المباشر، تعويض السحوبات (برقم الطلب)، العمولات، وتحويلات العملاء بصورة العميل واسمه.' },
          { title: 'أمان تشغيلي وتقليل الأخطاء', desc: 'أزرار حالة التوفر (نشط / بعيد / غير متصل) محمية بخطوة تأكيد لمنع التغيير غير المقصود من الموبايل.' },
        ],
        earnings: [
          { tag: 'شحن مباشر', title: 'بونص الشراء بالجملة لبيع العملات', desc: 'كلما زاد حجم دفعتك زاد البونص المجاني من العملات وارتفع هامش ربحك المباشر.' },
          { tag: 'تعويض السحوبات', title: 'تعويض تنفيذ كشوف السحب الشهرية', desc: 'تستقبل كشفاً مجمّعاً لعدة مستخدمين وترفع إيصالات الدفع، وتظهر قيمة تعويضك بالعملات بوضوح في كل خطوة.' },
          { tag: 'ثقة العملاء', title: 'الظهور في دليل وكلاء الشحن الرسمي', desc: 'تظهر شارتك ووسائل الدفع المحلية المتاحة أمام جميع مستخدمي بلدك لشراء العملات أو استلام أرباحهم.' },
        ],
        tableTitles: ['شرائح الشراء بالجملة والبونص لوكلاء الشحن', 'جدول تعويض صرف أرباح المستخدمين (بالعملات)'],
        tools: [
          'لوحة وكيل الشحن المستقلة (أو تبويب مخصص داخل الوكالة الشاملة عند الدمج).',
          'إدارة طلبات السحب المحالة مع تنبيهات حمراء واضحة على الشارة والقائمة.',
          'كشوف سحب مجمّعة تعرض مجموع المبالغ المطلوبة وقيمة تعويضك بالعملات قبل الدفع وبعد الاعتماد.',
          'سجل محفظة تفصيلي مع تبويبات فلترة وبحث لكل نوع حركة مالية.',
          'خطوة تأكيد عند تغيير حالة التوفر لمنع التحويل العرضي إلى غير متصل.',
        ],
        steps: [
          { title: 'استلام دعوة وكيل الشحن', desc: 'رابط خاص مرتبط برقم حسابك (#ID) يتضمن الشرائح والسياسة الرسمية.' },
          { title: 'تحديد وسائل الدفع والتوثيق المباشر', desc: 'أدخل وسائل الدفع المحلية المدعومة وأرفق الهوية وسيلفي كاميرا فامو المباشرة.' },
          { title: 'المراجعة والتأمين الاختياري', desc: 'تراجع الإدارة طلبك (وقد تطلب تأميناً مالياً مسترداً يُحفظ في حساب مقيّد قبل التفعيل).' },
          { title: 'بدء الشحن وتنفيذ السحوبات', desc: 'تظهر شارتك الرسمية فوراً وتبدأ استقبال طلبات الشحن وكشوف السحب المجمّعة.' },
        ],
        terms: [
          'الالتزام الكامل بالأسعار الرسمية والرد السريع والاحتفاظ بإيصالات التحويل المالية.',
          'الرصيد المشترى بالجملة غير قابل للاسترداد النقدي بعد استخدام جزء منه، إلا في حالات استثنائية مثل إغلاق الوكالة أو إيقافها وتُسوّى وفق مراجعة الإدارة.',
          'يُمنع منعاً باتاً طلب كلمات مرور المستخدمين أو التحويل عبر حسابات طرف ثالث غير مطابقة.',
        ],
        safeguards: [
          'نظام الضمان (Escrow) يحمي رصيد العملات أثناء التحويل حتى تأكيد استلام الدفع.',
          'تُراجع إيصالات الدفع في كل كشف سحب قبل صرف التعويض.',
          'أي تأمين مالي مسترد اختياري يُحفظ في حساب بنكي مقيّد ولا يُصرف من فامو ويُسترد عند الإغلاق السليم.',
        ],
        ctaTitle: 'كن وكيل الشحن الرسمي الأول في منطقتك',
        ctaSubtitle: 'تواصل مع إدارة فامو أو المدير الإقليمي لاستلام عرض التأسيس الرسمي.',
      },
      'regional-director': {
        categoryTag: 'عرض الشراكة الاستراتيجي · الإدارة الإقليمية',
        title: 'المدير الإقليمي الفرعي',
        subtitle: 'قُد توسع فامو في دولتك أو منطقتك، استقطب الوكالات ووكلاء الشحن، ابنِ فريقك الخاص (حتى 12 مساعداً)، واربح عمولات إشرافية مستمرة ومكافآت مسابقات وتسييل مباشر.',
        heroTagline: 'عمولات إشرافية + مكافآت مسابقات كاملة + تسييل مباشر 0% رسوم',
        stats: ['عمولة الوكالات والإعلانات', 'عمولة حجم الشحن', 'مكافآت الفوز بالمسابقات', 'مساعدين بصلاحيات مخصصة'],
        pillars: [
          { title: 'عمولات إشرافية متراكمة ومستمرة', desc: 'تربح {{divFamPct}}% من نشاط وكالات المبدعين والإعلانات التابعة لإدارتك، و{{divRechPct}}% من حجم عمليات وكلاء الشحن المرتبطين بك.' },
          { title: 'مكافآت مسابقات لا تُخصم من الفائز', desc: 'عند فوز أي مبدع أو عائلة أو وكالة من إدارتك في المراكز الـ 3 الأولى تحصل إدارتك على {{minCompPct}}%–{{maxCompPct}}% + مكافأة صدارة ثابتة كاملة تدفعها فامو.' },
          { title: 'تسييل مرن لعملات الإدارة (0% رسوم)', desc: 'حوّل أو بع عملات محفظة الإدارة مباشرة بأسعار الجملة لوكلاء الشحن، أو بسعر المستخدم النهائي لأي مستخدم، أو اطلب سحباً نقدياً شهرياً.' },
          { title: 'بوابة قيادة متكاملة وصلاحيات إشرافية', desc: 'كوّن فريقك الخاص (حتى 12 مساعداً)، راجع إيصالات وكلاء الشحن قبل HQ، وطبّق حظراً مؤقتاً وقائياً (5–60 دقيقة) داخل إقليمك فقط.' },
        ],
        earnings: [
          { tag: 'عمولة مستمرة', title: 'نشاط الوكالات والعائلات والإعلانات', desc: 'عائد إشرافي مستمر من كل وكالة مبدعين أو إعلانات أو وكالة شاملة تابعة لإدارتك.' },
          { tag: 'حجم الشحن', title: 'عمولة عمليات وكلاء الشحن الإقليميين', desc: 'ترتبط تلقائياً بكل وكيل شحن مُسنَد أو مستقطب عبر بوابة إدارتك.' },
          { tag: 'مكافآت فوز', title: 'مكافآت المسابقات والصدارة (فوق النسبة)', desc: 'مثال بطولة شهرية بجائزة {{exMonthlyPrize}} عملة: {{exMonthlyPct}}% ({{exMonthlyPctBonus}}) + {{exMonthlyPodiumCoins}} مكافأة صدارة كاملة = {{exMonthlyTotal}} عملة.' },
        ],
        tableTitles: ['جدول مكافآت المسابقات والفعاليات للإدارة الإقليمية'],
        rows: {
          yearly: 'البطولة السنوية والموسمية الكبرى',
          monthly: 'البطولة الشهرية الكبرى',
          weekly: 'البطولة الأسبوعية للمبدعين',
          pkLive: 'تحديات الفرق وPK والبث والغرف',
          arcade: 'مسابقات الأركيد وقوالب الفيديو',
          daily: 'البطولات والتقييمات اليومية',
        },
        tools: [
          'محفظة أرباح إقليمية منفصلة تماماً عن المحفظة الشخصية للمدير وعن رصيد الجواهر.',
          'بوابة استقطاب مباشرة وإرسال طلبات تأسيس أو ترقية/دمج (#ID) تُربط تلقائياً بإدارتك بعد الاعتماد.',
          'إدارة فريق العمل (حتى 12 مساعداً) مع لوحة تحديد صلاحيات دقيقة لكل مساعد.',
          'مراجعة إيصالات الدفع لوكلاء الشحن التابعين قبل الاعتماد النهائي من الإدارة العليا.',
          'أدوات حظر مؤقت (5–60 دقيقة) للمستخدمين والغرف والبث التابع لإدارتك مع إشعار فوري للإدارة العليا.',
          'نموذج تحويل/بيع أرباح يعرض وكلاء الشحن التابعين لك أولاً بصور البروفايل لدقة الاختيار.',
        ],
        steps: [
          { title: 'تحديد النطاق واستلام العرض الاستراتيجي', desc: 'تُرسل لك الإدارة العليا عرضاً مخصصاً يشمل رمز الإقليم والدول والنسب.' },
          { title: 'توثيق الهوية وخطة التوسع', desc: 'أرفق الهوية وسيلفي كاميرا فامو المباشرة (وخطتك أو سجلك التجاري إن وجد).' },
          { title: 'اعتماد الإدارة العليا وتفعيل البوابة', desc: 'تُفعّل بوابة الإدارة الإقليمية وشارة المدير الإقليمي فور الاعتماد (أو سداد التأمين إن طُلب).' },
          { title: 'بناء الفريق واستقطاب الوكالات', desc: 'عيّن مساعديك وابدأ دعوة الوكالات ووكلاء الشحن وتنمية المنافسة الإقليمية.' },
        ],
        terms: [
          'لا يُشترط أن تكون المراكز الـ 3 الأولى كلها من نفس الإدارة؛ تُصرف مكافأة مستقلة عن كل فائز تابع لإدارتك في أي مركز من الـ 3 الأولى.',
          'مكافأة الصدارة الثابتة تُصرف كاملة فوق النسبة المئوية وليست مضروبة فيها.',
          'لا تمنح الإدارة الإقليمية حق تمثيل فامو قانونياً أو توقيع عقود خارجية دون تفويض خطي مسبق.',
          'تُراجع الإدارة العليا الأداء ربع السنوي لضمان جودة التوسع والنمو.',
        ],
        safeguards: [
          'الحظر المؤقت الإقليمي (5–60 دقيقة) محصور في نطاق إدارتك فقط ويُرسل تلقائياً لإشراف الإدارة العليا.',
          'أي تأمين مالي مسترد اختياري يُحفظ في حساب احتياطي مقيّد ولا يُصرف من فامو ويُسترد عند الإغلاق السليم.',
        ],
        ctaTitle: 'قُد توسع فامو في دولتك أو منطقتك',
        ctaSubtitle: 'تواصل مع الإدارة العليا في فامو لمناقشة النطاق الجغرافي واستلام عرض الشراكة الإقليمي.',
      },
    },
  };

  return { en, ar };
}

export function getPresentationSummaryCard(slug, { locale = 'en', t = null, liveConfig = {}, payoutTiers = [] } = {}) {
  const spec = getPresentationSpec(slug, { locale, t, liveConfig, payoutTiers });
  return {
    slug: spec.slug,
    categoryTag: spec.categoryTag,
    title: spec.title,
    subtitle: spec.subtitle,
    theme: spec.theme,
    headlineStats: spec.heroStats.slice(0, 2),
  };
}

export function getPresentationSpec(slug, { locale = 'en', t = null, liveConfig = {}, payoutTiers = [] } = {}) {
  const ar = isArabicPresentationLocale(locale);
  const effectiveSlug = PRESENTATION_LIST.includes(slug) ? slug : PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER;
  const m = extractPresentationLiveMetrics(liveConfig, payoutTiers);
  const bundle = buildPresentationTranslationBundle();
  const fbRoot = ar ? bundle.ar : bundle.en;
  const fbDeck = fbRoot.decks[effectiveSlug];
  const cb = m.compBonuses;
  const minComp = Math.min(cb.dailyPct, cb.weeklyPct, cb.monthlyPct, cb.yearlyPct, cb.pkLivePct, cb.arcadePct);
  const maxComp = Math.max(cb.dailyPct, cb.weeklyPct, cb.monthlyPct, cb.yearlyPct, cb.pkLivePct, cb.arcadePct);
  const exMonthlyPrize = 20000;
  const exMonthlyPctBonus = Math.floor((exMonthlyPrize * cb.monthlyPct) / 100);
  const exMonthlyTotal = exMonthlyPctBonus + cb.monthlyCoins;

  const vars = {
    coinsPerUsd: fmt(m.coinsPerUsd),
    leaderPct: m.leaderCommissionPct,
    leaderGemRate: m.leaderGemUsdRate,
    refPct: m.creatorReferralPct,
    refDays: m.creatorReferralDays,
    minGemTier: fmt(m.payoutTiers[0]?.min_gems || 10000),
    withdrawalStartDay: m.withdrawalStartDay,
    withdrawalEndDay: m.withdrawalEndDay,
    t1Followers: fmt(m.creatorTiers.t1Followers),
    t1RoomLevel: m.creatorTiers.t1RoomLevel,
    t1Views: fmt(m.creatorTiers.t1Views),
    t2Followers: fmt(m.creatorTiers.t2Followers),
    t2Views: fmt(m.creatorTiers.t2Views),
    t2GemsPer1k: fmt(m.creatorTiers.t2GemsPer1k),
    t3Followers: fmt(m.creatorTiers.t3Followers),
    t3Hours: fmt(m.creatorTiers.t3Hours),
    adPct: m.adCommissionPct,
    adNewClientPct: m.adNewClientPct,
    adNewClientDays: m.adNewClientDays,
    spFeePct: m.spFeePct,
    spMinCoins: fmt(m.spMinCoins),
    spMaxSplitPct: m.spMaxSplitPct,
    spNetPoolPct: Math.max(0, 100 - m.spFeePct),
    bulkMinPct: m.bulkTiers[0]?.bonus_percent ?? 10,
    bulkMaxPct: m.bulkTiers[m.bulkTiers.length - 1]?.bonus_percent ?? 25,
    divFamPct: m.divFamilyAdPct,
    divRechPct: m.divRechargePct,
    minCompPct: minComp,
    maxCompPct: maxComp,
    exMonthlyPrize: fmt(exMonthlyPrize),
    exMonthlyPct: cb.monthlyPct,
    exMonthlyPctBonus: fmt(exMonthlyPctBonus),
    exMonthlyPodiumCoins: fmt(cb.monthlyCoins),
    exMonthlyTotal: fmt(exMonthlyTotal),
  };

  const tr = (key, fallback) => {
    const resolvedFallback = interpolate(fallback, vars);
    if (typeof t === 'function') {
      const out = t(`partnerPresentations.${key}`, { defaultValue: resolvedFallback, ...vars });
      if (out && out !== `partnerPresentations.${key}`) return interpolate(out, vars);
    }
    return resolvedFallback;
  };

  const ui = {};
  for (const [k, v] of Object.entries(fbRoot.ui)) {
    ui[k] = tr(`ui.${k}`, v);
  }

  const dp = `decks.${effectiveSlug}`;
  const pillars = fbDeck.pillars.map((p, i) => ({
    title: tr(`${dp}.pillars.${i}.title`, p.title),
    desc: tr(`${dp}.pillars.${i}.desc`, p.desc),
  }));
  const tools = fbDeck.tools.map((item, i) => tr(`${dp}.tools.${i}`, item));
  const steps = fbDeck.steps.map((st, i) => ({
    step: `0${i + 1}`,
    title: tr(`${dp}.steps.${i}.title`, st.title),
    desc: tr(`${dp}.steps.${i}.desc`, st.desc),
  }));
  const terms = fbDeck.terms.map((item, i) => tr(`${dp}.terms.${i}`, item));
  const safeguards = fbDeck.safeguards.map((item, i) => tr(`${dp}.safeguards.${i}`, item));

  let heroStats = [];
  let earningPrograms = [];
  let rateTables = [];

  if (effectiveSlug === PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER) {
    heroStats = [
      { value: `${m.leaderCommissionPct}%`, label: tr(`${dp}.stats.0`, fbDeck.stats[0]) },
      { value: `${m.creatorReferralPct}%`, label: tr(`${dp}.stats.1`, fbDeck.stats[1]) },
      { value: vars.minGemTier, label: tr(`${dp}.stats.2`, fbDeck.stats[2]) },
      { value: `${m.withdrawalStartDay}–${m.withdrawalEndDay}`, label: tr(`${dp}.stats.3`, fbDeck.stats[3]) },
    ];
    earningPrograms = [
      { tag: tr(`${dp}.earnings.0.tag`, fbDeck.earnings[0].tag), rate: `${m.leaderCommissionPct}%`, title: tr(`${dp}.earnings.0.title`, fbDeck.earnings[0].title), desc: tr(`${dp}.earnings.0.desc`, fbDeck.earnings[0].desc) },
      { tag: tr(`${dp}.earnings.1.tag`, fbDeck.earnings[1].tag), rate: `${m.creatorReferralPct}%`, title: tr(`${dp}.earnings.1.title`, fbDeck.earnings[1].title), desc: tr(`${dp}.earnings.1.desc`, fbDeck.earnings[1].desc) },
      { tag: tr(`${dp}.earnings.2.tag`, fbDeck.earnings[2].tag), rate: ui.eventsBadge, title: tr(`${dp}.earnings.2.title`, fbDeck.earnings[2].title), desc: tr(`${dp}.earnings.2.desc`, fbDeck.earnings[2].desc) },
    ];
    rateTables = [
      {
        title: tr(`${dp}.tableTitles.0`, fbDeck.tableTitles[0]),
        columns: [ui.colFixedGemTier, ui.colPayoutUsd],
        rows: m.payoutTiers
          .filter((tier) => [10000, 20000, 30000, 50000, 75000, 100000, 150000, 250000, 500000, 1000000].includes(num(tier.min_gems, 0)))
          .map((tier) => [`${fmt(tier.min_gems)} ${ui.gemsUnit}`, `$${num(tier.payout_usd, 0).toFixed(2)}`]),
      },
    ];
  } else if (effectiveSlug === PRESENTATION_SLUGS.CONTENT_CREATORS) {
    heroStats = [
      { value: vars.t2GemsPer1k, label: tr(`${dp}.stats.0`, fbDeck.stats[0]) },
      { value: vars.minGemTier, label: tr(`${dp}.stats.1`, fbDeck.stats[1]) },
      { value: '10k+', label: tr(`${dp}.stats.2`, fbDeck.stats[2]) },
      { value: `${m.withdrawalStartDay}–${m.withdrawalEndDay}`, label: tr(`${dp}.stats.3`, fbDeck.stats[3]) },
    ];
    earningPrograms = [
      { tag: tr(`${dp}.earnings.0.tag`, fbDeck.earnings[0].tag), rate: ui.liveGiftsBadge, title: tr(`${dp}.earnings.0.title`, fbDeck.earnings[0].title), desc: tr(`${dp}.earnings.0.desc`, fbDeck.earnings[0].desc) },
      { tag: tr(`${dp}.earnings.1.tag`, fbDeck.earnings[1].tag), rate: `${vars.t1Followers}+`, title: tr(`${dp}.earnings.1.title`, fbDeck.earnings[1].title), desc: tr(`${dp}.earnings.1.desc`, fbDeck.earnings[1].desc) },
      { tag: tr(`${dp}.earnings.2.tag`, fbDeck.earnings[2].tag), rate: `${vars.t2GemsPer1k} / 1K`, title: tr(`${dp}.earnings.2.title`, fbDeck.earnings[2].title), desc: tr(`${dp}.earnings.2.desc`, fbDeck.earnings[2].desc) },
      { tag: tr(`${dp}.earnings.3.tag`, fbDeck.earnings[3].tag), rate: ui.yourPriceBadge, title: tr(`${dp}.earnings.3.title`, fbDeck.earnings[3].title), desc: tr(`${dp}.earnings.3.desc`, fbDeck.earnings[3].desc) },
    ];
    rateTables = [
      {
        title: tr(`${dp}.tableTitles.0`, fbDeck.tableTitles[0]),
        columns: [ui.colTierProgram, ui.colCoreReq, ui.colRewardBenefit],
        rows: [
          [tr(`${dp}.rows.t1Name`, fbDeck.rows.t1Name), tr(`${dp}.rows.t1Req`, fbDeck.rows.t1Req), tr(`${dp}.rows.t1Benefit`, fbDeck.rows.t1Benefit)],
          [tr(`${dp}.rows.t2Name`, fbDeck.rows.t2Name), tr(`${dp}.rows.t2Req`, fbDeck.rows.t2Req), tr(`${dp}.rows.t2Benefit`, fbDeck.rows.t2Benefit)],
          [tr(`${dp}.rows.t3Name`, fbDeck.rows.t3Name), tr(`${dp}.rows.t3Req`, fbDeck.rows.t3Req), tr(`${dp}.rows.t3Benefit`, fbDeck.rows.t3Benefit)],
          [tr(`${dp}.rows.celebName`, fbDeck.rows.celebName), tr(`${dp}.rows.celebReq`, fbDeck.rows.celebReq), tr(`${dp}.rows.celebBenefit`, fbDeck.rows.celebBenefit)],
        ],
      },
      {
        title: tr(`${dp}.tableTitles.1`, fbDeck.tableTitles[1]),
        columns: [ui.colFixedGemTier, ui.colPayoutUsd],
        rows: m.payoutTiers
          .filter((tier) => [10000, 25000, 50000, 100000, 150000, 250000, 500000, 1000000].includes(num(tier.min_gems, 0)))
          .map((tier) => [`${fmt(tier.min_gems)} ${ui.gemsUnit}`, `$${num(tier.payout_usd, 0).toFixed(2)}`]),
      },
    ];
  } else if (effectiveSlug === PRESENTATION_SLUGS.ADVERTISING_AGENCY) {
    const basePost = m.dailyRates.promoted_post;
    const singleCoins = Math.round(basePost * m.geoMultipliers.single_country);
    const multiCoins = Math.round(basePost * m.geoMultipliers.multi_country);
    const globalCoins = Math.round(basePost * m.geoMultipliers.global);
    heroStats = [
      { value: `${m.adCommissionPct}%`, label: tr(`${dp}.stats.0`, fbDeck.stats[0]) },
      { value: `${m.adNewClientPct}%`, label: tr(`${dp}.stats.1`, fbDeck.stats[1]) },
      { value: `≤ ${m.spMaxSplitPct}%`, label: tr(`${dp}.stats.2`, fbDeck.stats[2]) },
      { value: ui.freedomLabel, label: tr(`${dp}.stats.3`, fbDeck.stats[3]) },
    ];
    earningPrograms = [
      { tag: tr(`${dp}.earnings.0.tag`, fbDeck.earnings[0].tag), rate: `${m.adCommissionPct}%`, title: tr(`${dp}.earnings.0.title`, fbDeck.earnings[0].title), desc: tr(`${dp}.earnings.0.desc`, fbDeck.earnings[0].desc) },
      { tag: tr(`${dp}.earnings.1.tag`, fbDeck.earnings[1].tag), rate: `${m.adNewClientPct}%`, title: tr(`${dp}.earnings.1.title`, fbDeck.earnings[1].title), desc: tr(`${dp}.earnings.1.desc`, fbDeck.earnings[1].desc) },
      { tag: tr(`${dp}.earnings.2.tag`, fbDeck.earnings[2].tag), rate: ui.customBadge, title: tr(`${dp}.earnings.2.title`, fbDeck.earnings[2].title), desc: tr(`${dp}.earnings.2.desc`, fbDeck.earnings[2].desc) },
      { tag: tr(`${dp}.earnings.3.tag`, fbDeck.earnings[3].tag), rate: `≤ ${m.spMaxSplitPct}%`, title: tr(`${dp}.earnings.3.title`, fbDeck.earnings[3].title), desc: tr(`${dp}.earnings.3.desc`, fbDeck.earnings[3].desc) },
    ];
    rateTables = [
      {
        title: tr(`${dp}.tableTitles.0`, fbDeck.tableTitles[0]),
        columns: [ui.colAdFormat, ui.colDailyRateCoins, ui.colUsdApprox],
        rows: [
          [tr(`${dp}.rows.post`, fbDeck.rows.post), fmt(m.dailyRates.promoted_post), `$${(m.dailyRates.promoted_post / m.coinsPerUsd).toFixed(2)}`],
          [tr(`${dp}.rows.room`, fbDeck.rows.room), fmt(m.dailyRates.promoted_room_live), `$${(m.dailyRates.promoted_room_live / m.coinsPerUsd).toFixed(2)}`],
          [tr(`${dp}.rows.banner`, fbDeck.rows.banner), fmt(m.dailyRates.banner), `$${(m.dailyRates.banner / m.coinsPerUsd).toFixed(2)}`],
          [tr(`${dp}.rows.carousel`, fbDeck.rows.carousel), fmt(m.dailyRates.carousel_shelf), `$${(m.dailyRates.carousel_shelf / m.coinsPerUsd).toFixed(2)}`],
        ],
      },
      {
        title: tr(`${dp}.tableTitles.1`, fbDeck.tableTitles[1]),
        columns: [ui.colGeoScope, ui.colMultiplier, ui.colExampleDailyRate],
        rows: [
          [tr(`${dp}.rows.single`, fbDeck.rows.single), `${m.geoMultipliers.single_country.toFixed(1)}x`, `${fmt(singleCoins)} ${ui.coinsUnit} ($${(singleCoins / m.coinsPerUsd).toFixed(2)})`],
          [tr(`${dp}.rows.multi`, fbDeck.rows.multi), `${m.geoMultipliers.multi_country.toFixed(1)}x`, `${fmt(multiCoins)} ${ui.coinsUnit} ($${(multiCoins / m.coinsPerUsd).toFixed(2)})`],
          [tr(`${dp}.rows.global`, fbDeck.rows.global), `${m.geoMultipliers.global.toFixed(1)}x`, `${fmt(globalCoins)} ${ui.coinsUnit} ($${(globalCoins / m.coinsPerUsd).toFixed(2)})`],
        ],
      },
    ];
  } else if (effectiveSlug === PRESENTATION_SLUGS.DIGITAL_CREATOR) {
    heroStats = [
      { value: '80%–90%', label: tr(`${dp}.stats.0`, fbDeck.stats[0]) },
      { value: '10%', label: tr(`${dp}.stats.1`, fbDeck.stats[1]) },
      { value: '7+', label: tr(`${dp}.stats.2`, fbDeck.stats[2]) },
      { value: '2', label: tr(`${dp}.stats.3`, fbDeck.stats[3]) },
    ];
    earningPrograms = [
      { tag: tr(`${dp}.earnings.0.tag`, fbDeck.earnings[0].tag), rate: '80%–90%', title: tr(`${dp}.earnings.0.title`, fbDeck.earnings[0].title), desc: tr(`${dp}.earnings.0.desc`, fbDeck.earnings[0].desc) },
      { tag: tr(`${dp}.earnings.1.tag`, fbDeck.earnings[1].tag), rate: ui.yourPriceBadge, title: tr(`${dp}.earnings.1.title`, fbDeck.earnings[1].title), desc: tr(`${dp}.earnings.1.desc`, fbDeck.earnings[1].desc) },
      { tag: tr(`${dp}.earnings.2.tag`, fbDeck.earnings[2].tag), rate: ui.customBadge, title: tr(`${dp}.earnings.2.title`, fbDeck.earnings[2].title), desc: tr(`${dp}.earnings.2.desc`, fbDeck.earnings[2].desc) },
    ];
    rateTables = [
      {
        title: tr(`${dp}.tableTitles.0`, fbDeck.tableTitles[0]),
        columns: [ui.colTier, ui.colTotalSalesUsd, ui.colPlatformFee, ui.colCreatorKeeps],
        rows: [
          [tr(`${dp}.rows.rising`, fbDeck.rows.rising), '$0 – $999', '20%', '80%'],
          [tr(`${dp}.rows.pro`, fbDeck.rows.pro), '$1,000 – $1,999', '15%', '85%'],
          [tr(`${dp}.rows.elite`, fbDeck.rows.elite), '$2,000+', '10%', '90%'],
        ],
      },
      {
        title: tr(`${dp}.tableTitles.1`, fbDeck.tableTitles[1]),
        columns: [ui.colCategory, ui.colPracticalExamples],
        rows: [
          [tr(`${dp}.rows.catDesign`, fbDeck.rows.catDesign), tr(`${dp}.rows.exDesign`, fbDeck.rows.exDesign)],
          [tr(`${dp}.rows.catVideo`, fbDeck.rows.catVideo), tr(`${dp}.rows.exVideo`, fbDeck.rows.exVideo)],
          [tr(`${dp}.rows.catTemplate`, fbDeck.rows.catTemplate), tr(`${dp}.rows.exTemplate`, fbDeck.rows.exTemplate)],
          [tr(`${dp}.rows.catOther`, fbDeck.rows.catOther), tr(`${dp}.rows.exOther`, fbDeck.rows.exOther)],
        ],
      },
    ];
  } else if (effectiveSlug === PRESENTATION_SLUGS.RECHARGE_AGENT) {
    heroStats = [
      { value: `${vars.bulkMinPct}%–${vars.bulkMaxPct}%`, label: tr(`${dp}.stats.0`, fbDeck.stats[0]) },
      { value: vars.coinsPerUsd, label: tr(`${dp}.stats.1`, fbDeck.stats[1]) },
      { value: '+5%–25%', label: tr(`${dp}.stats.2`, fbDeck.stats[2]) },
      { value: 'Escrow', label: tr(`${dp}.stats.3`, fbDeck.stats[3]) },
    ];
    earningPrograms = [
      { tag: tr(`${dp}.earnings.0.tag`, fbDeck.earnings[0].tag), rate: `${vars.bulkMinPct}%–${vars.bulkMaxPct}%`, title: tr(`${dp}.earnings.0.title`, fbDeck.earnings[0].title), desc: tr(`${dp}.earnings.0.desc`, fbDeck.earnings[0].desc) },
      { tag: tr(`${dp}.earnings.1.tag`, fbDeck.earnings[1].tag), rate: '+5%–25%', title: tr(`${dp}.earnings.1.title`, fbDeck.earnings[1].title), desc: tr(`${dp}.earnings.1.desc`, fbDeck.earnings[1].desc) },
      { tag: tr(`${dp}.earnings.2.tag`, fbDeck.earnings[2].tag), rate: ui.verifiedBadge, title: tr(`${dp}.earnings.2.title`, fbDeck.earnings[2].title), desc: tr(`${dp}.earnings.2.desc`, fbDeck.earnings[2].desc) },
    ];
    rateTables = [
      {
        title: tr(`${dp}.tableTitles.0`, fbDeck.tableTitles[0]),
        columns: [ui.colBatchUsd, ui.colBaseCoins, ui.colBonusCoins, ui.colBonusPct],
        rows: m.bulkTiers.map((tier) => [
          tier.max_usd != null ? `$${fmt(tier.min_usd)} – $${fmt(tier.max_usd)}` : `$${fmt(tier.min_usd)}+`,
          fmt(tier.base_coins),
          `+${fmt(tier.bonus_coins)}`,
          `${num(tier.bonus_percent, 0)}%`,
        ]),
      },
      {
        title: tr(`${dp}.tableTitles.1`, fbDeck.tableTitles[1]),
        columns: [ui.colManifestTotalUsd, ui.colBaseCoins, ui.colBonusPct],
        rows: [
          [ui.under1000, `${vars.coinsPerUsd} ${ui.coinsUnit} / $1`, '+5%'],
          ['$1,000 – $4,999', `${vars.coinsPerUsd} ${ui.coinsUnit} / $1`, '+10%'],
          ['$5,000 – $9,999', `${vars.coinsPerUsd} ${ui.coinsUnit} / $1`, '+15%'],
          ['$10,000 – $19,999', `${vars.coinsPerUsd} ${ui.coinsUnit} / $1`, '+20%'],
          ['$20,000+', `${vars.coinsPerUsd} ${ui.coinsUnit} / $1`, '+25%'],
        ],
      },
    ];
  } else {
    heroStats = [
      { value: `${m.divFamilyAdPct}%`, label: tr(`${dp}.stats.0`, fbDeck.stats[0]) },
      { value: `${m.divRechargePct}%`, label: tr(`${dp}.stats.1`, fbDeck.stats[1]) },
      { value: `${minComp}%–${maxComp}%`, label: tr(`${dp}.stats.2`, fbDeck.stats[2]) },
      { value: '12', label: tr(`${dp}.stats.3`, fbDeck.stats[3]) },
    ];
    earningPrograms = [
      { tag: tr(`${dp}.earnings.0.tag`, fbDeck.earnings[0].tag), rate: `${m.divFamilyAdPct}%`, title: tr(`${dp}.earnings.0.title`, fbDeck.earnings[0].title), desc: tr(`${dp}.earnings.0.desc`, fbDeck.earnings[0].desc) },
      { tag: tr(`${dp}.earnings.1.tag`, fbDeck.earnings[1].tag), rate: `${m.divRechargePct}%`, title: tr(`${dp}.earnings.1.title`, fbDeck.earnings[1].title), desc: tr(`${dp}.earnings.1.desc`, fbDeck.earnings[1].desc) },
      { tag: tr(`${dp}.earnings.2.tag`, fbDeck.earnings[2].tag), rate: `${minComp}%–${maxComp}%`, title: tr(`${dp}.earnings.2.title`, fbDeck.earnings[2].title), desc: tr(`${dp}.earnings.2.desc`, fbDeck.earnings[2].desc) },
    ];
    rateTables = [
      {
        title: tr(`${dp}.tableTitles.0`, fbDeck.tableTitles[0]),
        columns: [ui.colCompetitionEvent, ui.colBonusPct, ui.colFixedPodiumBonus],
        rows: [
          [tr(`${dp}.rows.yearly`, fbDeck.rows.yearly), `${cb.yearlyPct}%`, `+${fmt(cb.yearlyCoins)} ${ui.coinsUnit}`],
          [tr(`${dp}.rows.monthly`, fbDeck.rows.monthly), `${cb.monthlyPct}%`, `+${fmt(cb.monthlyCoins)} ${ui.coinsUnit}`],
          [tr(`${dp}.rows.weekly`, fbDeck.rows.weekly), `${cb.weeklyPct}%`, `+${fmt(cb.weeklyCoins)} ${ui.coinsUnit}`],
          [tr(`${dp}.rows.pkLive`, fbDeck.rows.pkLive), `${cb.pkLivePct}%`, `+${fmt(cb.pkLiveCoins)} ${ui.coinsUnit}`],
          [tr(`${dp}.rows.arcade`, fbDeck.rows.arcade), `${cb.arcadePct}%`, ui.autoPerWinner],
          [tr(`${dp}.rows.daily`, fbDeck.rows.daily), `${cb.dailyPct}%`, `+${fmt(cb.dailyCoins)} ${ui.coinsUnit}`],
        ],
      },
    ];
  }

  return {
    slug: effectiveSlug,
    theme: DECK_THEMES[effectiveSlug] || DECK_THEMES[PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER],
    ui,
    categoryTag: tr(`${dp}.categoryTag`, fbDeck.categoryTag),
    title: tr(`${dp}.title`, fbDeck.title),
    subtitle: tr(`${dp}.subtitle`, fbDeck.subtitle),
    heroTagline: tr(`${dp}.heroTagline`, fbDeck.heroTagline),
    heroStats,
    valuePillars: pillars,
    earningPrograms,
    rateTables,
    platformTools: tools,
    onboardingSteps: steps,
    termsHighlights: terms,
    safeguards,
    ctaTitle: tr(`${dp}.ctaTitle`, fbDeck.ctaTitle),
    ctaSubtitle: tr(`${dp}.ctaSubtitle`, fbDeck.ctaSubtitle),
  };
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStandalonePresentationHtml(spec, { locale = 'en', dir = null, shareUrl = '' } = {}) {
  const cleanLang = String(locale || 'en').toLowerCase().split('-')[0] || 'en';
  const resolvedDir = dir === 'rtl' || dir === 'ltr' ? dir : isRtlPresentationLocale(cleanLang) ? 'rtl' : 'ltr';
  const ui = spec?.ui || buildPresentationTranslationBundle().en.ui;
  const safeShare = shareUrl || `https://getfamo.com/`;
  const accent = spec?.theme?.accentHex || '#4f46e5';
  const heroGrad = spec?.theme?.heroGradient || 'linear-gradient(135deg, #312e81, #4f46e5, #0f172a)';

  const statsHtml = (spec.heroStats || [])
    .map(
      (s) =>
        `<div class="stat"><div class="stat-val" dir="ltr">${escapeHtml(s.value)}</div><div class="stat-lbl">${escapeHtml(s.label)}</div></div>`
    )
    .join('');

  const pillarsHtml = (spec.valuePillars || [])
    .map(
      (p, idx) =>
        `<div class="card"><div class="pill-num">0${idx + 1}</div><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.desc)}</p></div>`
    )
    .join('');

  const earningsHtml = (spec.earningPrograms || [])
    .map(
      (e) =>
        `<div class="card earn"><div class="earn-top"><span class="tag">${escapeHtml(e.tag)}</span><span class="rate">${escapeHtml(e.rate)}</span></div><h3>${escapeHtml(e.title)}</h3><p>${escapeHtml(e.desc)}</p></div>`
    )
    .join('');

  const tablesHtml = (spec.rateTables || [])
    .map((tbl) => {
      const thead = (tbl.columns || []).map((c) => `<th>${escapeHtml(c)}</th>`).join('');
      const tbody = (tbl.rows || [])
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('');
      const cards = (tbl.rows || [])
        .map(
          (row) =>
            `<div class="m-row">${row
              .map(
                (cell, ci) =>
                  `<div class="m-kv"><span class="m-k">${escapeHtml(tbl.columns[ci] || '')}</span><span class="m-v">${escapeHtml(cell)}</span></div>`
              )
              .join('')}</div>`
        )
        .join('');
      return `<section class="section"><h2>${escapeHtml(tbl.title)}</h2><div class="desktop-tbl"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div><div class="mobile-cards">${cards}</div></section>`;
    })
    .join('');

  const toolsHtml = (spec.platformTools || [])
    .map((tItem) => `<div class="check-item"><span class="dot"></span><span>${escapeHtml(tItem)}</span></div>`)
    .join('');

  const stepsHtml = (spec.onboardingSteps || [])
    .map(
      (st) =>
        `<div class="step-card"><div class="step-no">${escapeHtml(st.step)}</div><h3>${escapeHtml(st.title)}</h3><p>${escapeHtml(st.desc)}</p></div>`
    )
    .join('');

  const termsHtml = (spec.termsHighlights || []).map((tItem) => `<li>${escapeHtml(tItem)}</li>`).join('');
  const safeHtml = (spec.safeguards || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(cleanLang)}" dir="${resolvedDir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(spec.title)} — FAMO</title>
<style>
  :root { --accent: ${accent}; --bg: #f8fafc; --card: #ffffff; --text: #0f172a; --muted: #475569; --border: #e2e8f0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: var(--bg); color: var(--text); line-height: 1.65; overflow-x: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .wrap { max-width: 960px; margin: 0 auto; padding: 14px; }
  .hero { background: ${heroGrad}; color: #fff; border-radius: 22px; padding: 28px 22px; box-shadow: 0 20px 40px -18px rgba(15,23,42,.38); }
  .brand { display: inline-flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.25); padding: 6px 12px; border-radius: 999px; margin-bottom: 14px; }
  .hero h1 { font-size: clamp(24px, 5vw, 38px); line-height: 1.2; margin: 0 0 10px; font-weight: 900; }
  .hero p { font-size: clamp(14px, 2.5vw, 16px); margin: 0 0 12px; color: rgba(255,255,255,.92); max-width: 68ch; }
  .tagline { font-size: 12px; font-weight: 700; color: rgba(255,255,255,.88); margin-bottom: 18px; }
  .stats { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
  .stat { background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.22); border-radius: 14px; padding: 12px; }
  .stat-val { font-size: clamp(18px, 3.6vw, 24px); font-weight: 900; line-height: 1.15; }
  .stat-lbl { font-size: 11px; color: rgba(255,255,255,.86); margin-top: 3px; }
  .section { background: var(--card); border: 1px solid var(--border); border-radius: 18px; padding: 20px; margin-top: 16px; break-inside: avoid; }
  .section h2 { margin: 0 0 14px; font-size: 18px; font-weight: 800; color: var(--text); }
  .grid-2 { display: grid; grid-template-columns: 1fr; gap: 12px; }
  .card { border: 1px solid var(--border); border-radius: 14px; padding: 14px; background: #f8fafc; min-width: 0; }
  .card h3 { margin: 6px 0 4px; font-size: 15px; font-weight: 800; }
  .card p { margin: 0; font-size: 13px; color: var(--muted); }
  .pill-num { font-size: 11px; font-weight: 900; color: var(--accent); letter-spacing: .06em; }
  .earn-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .tag { font-size: 11px; font-weight: 700; color: var(--accent); background: #fff; border: 1px solid var(--border); padding: 2px 9px; border-radius: 999px; }
  .rate { font-size: 15px; font-weight: 900; color: var(--accent); }
  .desktop-tbl { display: none; overflow-x: auto; border: 1px solid var(--border); border-radius: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: start; }
  th { background: #f1f5f9; font-weight: 700; }
  tr:last-child td { border-bottom: 0; }
  .mobile-cards { display: flex; flex-direction: column; gap: 10px; }
  .m-row { border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; background: #f8fafc; }
  .m-kv { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; padding: 2px 0; }
  .m-k { color: var(--muted); font-weight: 600; }
  .m-v { font-weight: 800; text-align: end; }
  .check-list { display: grid; grid-template-columns: 1fr; gap: 8px; }
  .check-item { display: flex; gap: 9px; align-items: flex-start; font-size: 13px; padding: 9px 11px; border: 1px solid var(--border); border-radius: 11px; background: #f8fafc; }
  .dot { width: 8px; height: 8px; border-radius: 999px; background: var(--accent); margin-top: 7px; flex-shrink: 0; }
  .step-card { border: 1px solid var(--border); border-radius: 14px; padding: 14px; background: #fff; }
  .step-no { display: inline-block; font-size: 11px; font-weight: 900; color: #fff; background: var(--accent); border-radius: 8px; padding: 2px 8px; }
  .step-card h3 { margin: 8px 0 4px; font-size: 14.5px; font-weight: 800; }
  .step-card p { margin: 0; font-size: 12.5px; color: var(--muted); }
  ul.clean { margin: 0; padding-inline-start: 18px; font-size: 13px; color: var(--muted); }
  ul.clean li { margin-bottom: 6px; }
  .cta { background: #0f172a; color: #fff; border-radius: 18px; padding: 24px 20px; margin-top: 16px; text-align: center; }
  .cta h2 { margin: 0 0 8px; font-size: 20px; font-weight: 900; }
  .cta p { margin: 0 0 14px; font-size: 13px; color: #cbd5e1; }
  .cta a { display: inline-block; background: var(--accent); color: #fff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 20px; border-radius: 999px; }
  .foot { text-align: center; font-size: 11px; color: #64748b; padding: 18px 8px 8px; word-break: break-word; }
  @media (min-width: 640px) {
    .wrap { padding: 24px; }
    .hero { padding: 38px 34px; }
    .stats { grid-template-columns: repeat(4, minmax(0,1fr)); }
    .grid-2 { grid-template-columns: repeat(2, minmax(0,1fr)); }
    .check-list { grid-template-columns: repeat(2, minmax(0,1fr)); }
    .desktop-tbl { display: block; }
    .mobile-cards { display: none; }
  }
  @media print {
    body { background: #fff; }
    .wrap { max-width: 100%; padding: 0; }
    .desktop-tbl { display: block; }
    .mobile-cards { display: none; }
    .section, .hero, .cta { break-inside: avoid; box-shadow: none; }
  }
</style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <div class="brand">FAMO · ${escapeHtml(spec.categoryTag)}</div>
      <h1>${escapeHtml(spec.title)}</h1>
      <p>${escapeHtml(spec.subtitle)}</p>
      <div class="tagline">${escapeHtml(spec.heroTagline)}</div>
      <div class="stats">${statsHtml}</div>
    </header>

    <section class="section">
      <h2>${escapeHtml(ui.whyPartner)}</h2>
      <div class="grid-2">${pillarsHtml}</div>
    </section>

    <section class="section">
      <h2>${escapeHtml(ui.earningPrograms)}</h2>
      <div class="grid-2">${earningsHtml}</div>
    </section>

    ${tablesHtml}

    <section class="section">
      <h2>${escapeHtml(ui.builtInTools)}</h2>
      <div class="check-list">${toolsHtml}</div>
    </section>

    <section class="section">
      <h2>${escapeHtml(ui.howToStart)}</h2>
      <div class="grid-2">${stepsHtml}</div>
    </section>

    <section class="section">
      <div class="grid-2">
        <div>
          <h2>${escapeHtml(ui.keyTerms)}</h2>
          <ul class="clean">${termsHtml}</ul>
        </div>
        <div>
          <h2>${escapeHtml(ui.safeguards)}</h2>
          <ul class="clean">${safeHtml}</ul>
        </div>
      </div>
    </section>

    <section class="cta">
      <h2>${escapeHtml(spec.ctaTitle)}</h2>
      <p>${escapeHtml(spec.ctaSubtitle)}</p>
      <a href="${escapeHtml(safeShare)}">${escapeHtml(ui.openLiveDeck)}</a>
    </section>

    <footer class="foot">
      ${escapeHtml(ui.confidentialFooter)} · ${escapeHtml(safeShare)}
    </footer>
  </div>
</body>
</html>`;
}
