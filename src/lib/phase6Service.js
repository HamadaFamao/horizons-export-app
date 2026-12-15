import { supabase } from '@/lib/supabaseClient';

export const BUSINESS_CATEGORIES = [
  { id: 'restaurant_cafe', icon: 'Utensils', color: 'from-orange-500/15 to-amber-500/10 text-amber-800 border-amber-500/35 dark:from-orange-500/20 dark:to-amber-500/10 dark:text-amber-300 dark:border-amber-500/30', labelAr: 'مطعم وكافيه', labelEn: 'Restaurant & Cafe' },
  { id: 'store', icon: 'ShoppingBag', color: 'from-emerald-500/15 to-teal-500/10 text-emerald-800 border-emerald-500/35 dark:from-emerald-500/20 dark:to-teal-500/10 dark:text-emerald-300 dark:border-emerald-500/30', labelAr: 'متجر وتجارة', labelEn: 'Store & Retail' },
  { id: 'creative_content', icon: 'Sparkles', color: 'from-fuchsia-500/15 to-pink-500/10 text-pink-800 border-pink-500/35 dark:from-fuchsia-500/20 dark:to-pink-500/10 dark:text-pink-300 dark:border-pink-500/30', labelAr: 'محتوى إبداعي', labelEn: 'Creative Content' },
  { id: 'services', icon: 'Briefcase', color: 'from-sky-500/15 to-blue-500/10 text-sky-800 border-sky-500/35 dark:from-sky-500/20 dark:to-blue-500/10 dark:text-sky-300 dark:border-sky-500/30', labelAr: 'خدمات مهنية', labelEn: 'Services' },
  { id: 'real_estate', icon: 'Building2', color: 'from-indigo-500/15 to-violet-500/10 text-indigo-800 border-indigo-500/35 dark:from-indigo-500/20 dark:to-violet-500/10 dark:text-indigo-300 dark:border-indigo-500/30', labelAr: 'عقارات', labelEn: 'Real Estate' },
  { id: 'tech', icon: 'Cpu', color: 'from-cyan-500/15 to-blue-500/10 text-cyan-800 border-cyan-500/35 dark:from-cyan-500/20 dark:to-blue-500/10 dark:text-cyan-300 dark:border-cyan-500/30', labelAr: 'تقنية وبرمجيات', labelEn: 'Technology' },
  { id: 'fashion', icon: 'Shirt', color: 'from-rose-500/15 to-pink-500/10 text-rose-800 border-rose-500/35 dark:from-rose-500/20 dark:to-pink-500/10 dark:text-rose-300 dark:border-rose-500/30', labelAr: 'أزياء وموضة', labelEn: 'Fashion' },
  { id: 'beauty', icon: 'Wand2', color: 'from-purple-500/15 to-fuchsia-500/10 text-purple-800 border-purple-500/35 dark:from-purple-500/20 dark:to-fuchsia-500/10 dark:text-purple-300 dark:border-purple-500/30', labelAr: 'تجميل وعناية', labelEn: 'Beauty & Care' },
  { id: 'education', icon: 'GraduationCap', color: 'from-lime-500/15 to-emerald-500/10 text-emerald-800 border-lime-600/35 dark:from-lime-500/20 dark:to-emerald-500/10 dark:text-lime-300 dark:border-lime-500/30', labelAr: 'تعليم وتدريب', labelEn: 'Education' },
  { id: 'entertainment', icon: 'Clapperboard', color: 'from-amber-500/15 to-red-500/10 text-amber-800 border-amber-500/35 dark:from-amber-500/20 dark:to-red-500/10 dark:text-amber-300 dark:border-amber-500/30', labelAr: 'ترفيه وفعاليات', labelEn: 'Entertainment' },
  { id: 'other', icon: 'Store', color: 'from-slate-500/15 to-slate-600/10 text-slate-700 border-slate-400/40 dark:from-slate-500/20 dark:to-slate-600/10 dark:text-slate-300 dark:border-slate-500/30', labelAr: 'نشاط آخر', labelEn: 'Other Business' },
];

export const BUSINESS_CATEGORY_MAP = Object.fromEntries(BUSINESS_CATEGORIES.map((c) => [c.id, c]));

export function getBusinessCategoryMeta(categoryId, lang = 'en') {
  const cat = BUSINESS_CATEGORY_MAP[categoryId] || BUSINESS_CATEGORY_MAP.other;
  const isAr = String(lang || 'en').toLowerCase().startsWith('ar');
  return {
    ...cat,
    label: isAr ? cat.labelAr : cat.labelEn,
  };
}

export const DOCUMENT_TYPES = [
  { id: 'national_id', labelAr: 'بطاقة الهوية الوطنية', labelEn: 'National ID Card' },
  { id: 'passport', labelAr: 'جواز السفر', labelEn: 'Passport' },
  { id: 'driver_license', labelAr: 'رخصة القيادة', labelEn: 'Driver License' },
  { id: 'commercial_register', labelAr: 'السجل التجاري / ترخيص العمل', labelEn: 'Commercial Register / License' },
];

export const AD_FORMATS = [
  {
    id: 'promoted_post',
    defaultDailyCoins: 1500,
    labelAr: 'ترويج منشور أو لحظة',
    labelEn: 'Promoted Post / Moment',
    descAr: 'دفع منشورك ليصل إلى المزيد من المستخدمين داخل الصفحة الرئيسية مع شارة عرض شريك.',
    descEn: 'Boost your post or moment across the main feed with a subtle partner label.',
  },
  {
    id: 'promoted_room_live',
    defaultDailyCoins: 2500,
    labelAr: 'ترويج غرفة صوتية أو بث مباشر',
    labelEn: 'Promoted Voice Room / Live',
    descAr: 'تثبيت غرفتك الصوتية أو بثك المباشر في أعلى قوائم الاكتشاف لجلب المزيد من الزوار.',
    descEn: 'Pin your voice room or live stream at the top of discovery directories.',
  },
  {
    id: 'banner',
    defaultDailyCoins: 3000,
    labelAr: 'بانر إعلاني بصري',
    labelEn: 'Visual Feed Banner',
    descAr: 'مساحة إعلانية واضحة وسط المنشورات بتصميم هادئ وزر إجراء مباشر لموقعك أو متجرك.',
    descEn: 'Clean visual banner inside the feed with a direct call-to-action.',
  },
  {
    id: 'carousel_shelf',
    defaultDailyCoins: 4000,
    labelAr: 'شريط كروت تفاعلي (من 2 إلى 6 كروت)',
    labelEn: 'Interactive Carousel Shelf (2–6 Cards)',
    descAr: 'شريط سحب جانبي مماثل لشريط اللحظات لعرض منتجاتك أو عروضك المتعددة باحترافية.',
    descEn: 'Swipeable multi-card shelf between feed posts showcasing 2 to 6 offers.',
  },
];

export const GEO_SCOPES = [
  { id: 'single_country', multiplier: 1.0, labelAr: 'دولة واحدة (1.0x)', labelEn: 'Single Country (1.0x)' },
  { id: 'multi_country', multiplier: 1.4, labelAr: 'عدة دول مختارة (1.4x)', labelEn: 'Multi-Country (1.4x)' },
  { id: 'global', multiplier: 1.8, labelAr: 'عالمي لكل المستخدمين (1.8x)', labelEn: 'Global All Users (1.8x)' },
];

export const PDF_WITHDRAWAL_TABLE = [
  { gems: 10000, usd: 5, coinsValue: 5000, label: '10K', eligibleDirect: false },
  { gems: 20000, usd: 10, coinsValue: 10000, label: '20K', eligibleDirect: false },
  { gems: 50000, usd: 25, coinsValue: 25000, label: '50K', eligibleDirect: false },
  { gems: 100000, usd: 55, coinsValue: 55000, label: '100K', eligibleDirect: false },
  { gems: 150000, usd: 100, coinsValue: 100000, label: '150K', eligibleDirect: true, isMinimumThreshold: true },
  { gems: 200000, usd: 130, coinsValue: 130000, label: '200K', eligibleDirect: true },
  { gems: 300000, usd: 200, coinsValue: 200000, label: '300K', eligibleDirect: true },
  { gems: 500000, usd: 340, coinsValue: 340000, label: '500K', eligibleDirect: true },
  { gems: 700000, usd: 480, coinsValue: 480000, label: '700K', eligibleDirect: true },
  { gems: 1000000, usd: 700, coinsValue: 700000, label: '1M', eligibleDirect: true },
];

function inferExtension(fileOrBlob, fallback = 'jpg') {
  const mime = String(fileOrBlob?.type || '').toLowerCase();
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('pdf')) return 'pdf';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  const name = String(fileOrBlob?.name || '');
  const parts = name.split('.');
  if (parts.length > 1) {
    const ext = parts.pop().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext;
  }
  return fallback;
}

export async function uploadBusinessAsset(userId, file, folder = 'general') {
  if (!userId) throw new Error('not_authenticated');
  if (!file) throw new Error('file_required');
  const ext = inferExtension(file, 'jpg');
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${userId}/${folder}/${Date.now()}-${rand}.${ext}`;
  const { error } = await supabase.storage
    .from('business-assets')
    .upload(path, file, {
      contentType: file.type || 'image/jpeg',
      upsert: false,
    });
  if (error) throw error;
  const { data: pub } = supabase.storage.from('business-assets').getPublicUrl(path);
  return {
    path,
    publicUrl: pub?.publicUrl || '',
  };
}

export async function uploadBusinessEventMedia(userId, file) {
  if (!userId) throw new Error('not_authenticated');
  if (!file) throw new Error('file_required');
  const mime = String(file.type || '').toLowerCase();
  const isVideo = mime.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name || '');
  const maxBytes = isVideo ? 100 * 1024 * 1024 : 15 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(isVideo ? 'video_too_large_max_100mb' : 'image_too_large_max_15mb');
  }
  const ext = inferExtension(file, isVideo ? 'mp4' : 'jpg');
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${userId}/events/${Date.now()}-${rand}.${ext}`;
  const { error } = await supabase.storage
    .from('business-assets')
    .upload(path, file, {
      contentType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
      upsert: false,
    });
  if (error) throw error;
  const { data: pub } = supabase.storage.from('business-assets').getPublicUrl(path);
  return {
    path,
    publicUrl: pub?.publicUrl || '',
    mediaType: isVideo ? 'video' : 'image',
  };
}

export async function uploadKycPrivateFile(userId, fileOrBlob, prefix = 'doc') {
  if (!userId) throw new Error('not_authenticated');
  if (!fileOrBlob) throw new Error('file_required');
  const ext = inferExtension(fileOrBlob, 'jpg');
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${userId}/${prefix}/${Date.now()}-${rand}.${ext}`;
  const { error } = await supabase.storage
    .from('kyc-verifications')
    .upload(path, fileOrBlob, {
      contentType: fileOrBlob.type || 'image/jpeg',
      upsert: false,
    });
  if (error) throw error;
  return { path };
}

export async function getKycSignedUrl(path, expiresInSeconds = 600) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const { data, error } = await supabase.storage
    .from('kyc-verifications')
    .createSignedUrl(path, expiresInSeconds);
  if (error) {
    console.warn('[KYC] Signed URL error:', error);
    return null;
  }
  return data?.signedUrl || null;
}

export async function getPhase6Config() {
  const { data, error } = await supabase.rpc('get_phase6_config');
  if (error) throw error;
  return data || {};
}

export async function adminUpdatePhase6Config(patch) {
  const { data, error } = await supabase.rpc('admin_update_phase6_config', { p_patch: patch });
  if (error) throw error;
  return data;
}

export async function saveBusinessPage(payload) {
  const { data, error } = await supabase.rpc('save_business_page', { p_payload: payload });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'save_business_page_failed');
  }
  return data;
}

export async function listBusinessPages({
  ownerId = null,
  category = null,
  search = null,
  limit = 50,
  followingOnly = false,
  countryCode = null,
  city = null,
} = {}) {
  const { data, error } = await supabase.rpc('list_business_pages', {
    p_owner_id: ownerId || null,
    p_category: category || null,
    p_search: search || null,
    p_limit: limit,
    p_following_only: Boolean(followingOnly),
    p_country_code: countryCode || null,
    p_city: city || null,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function getBusinessPageDetail(slugOrId, accessToken = null) {
  const { data, error } = await supabase.rpc('get_business_page_detail', {
    p_slug_or_id: String(slugOrId || ''),
    p_access_token: accessToken ? String(accessToken) : null,
  });
  if (error) throw error;
  if (!data || data.success === false) {
    if (data?.error === 'business_page_private') {
      return { _privateBlocked: true };
    }
    return null;
  }
  return data.page || data;
}

export async function ownerSetBusinessPagePrivacy(pageId, isUnlisted, regenerateToken = false) {
  const { data, error } = await supabase.rpc('owner_set_business_page_privacy', {
    p_page_id: pageId,
    p_is_unlisted: Boolean(isUnlisted),
    p_regenerate_token: Boolean(regenerateToken),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'update_privacy_failed');
  }
  return data?.page || data;
}

export async function toggleFollowBusinessPage(pageId) {
  const { data, error } = await supabase.rpc('toggle_follow_business_page', {
    p_page_id: pageId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'follow_failed');
  }
  return data;
}

export async function recordBusinessPageEvent(pageId, eventType = 'view') {
  if (!pageId) return null;
  try {
    const { data } = await supabase.rpc('record_business_page_event', {
      p_page_id: pageId,
      p_event_type: eventType,
    });
    return data;
  } catch {
    return null;
  }
}

export async function listBusinessPagePosts(pageId, limit = 24) {
  if (!pageId) return [];
  const { data, error } = await supabase.rpc('list_business_page_posts', {
    p_page_id: pageId,
    p_limit: limit,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function shareBusinessPageToFeed(pageId, caption = '', visibility = 'public') {
  if (!pageId) throw new Error('business_page_required');
  const { data, error } = await supabase.rpc('share_business_page_to_feed', {
    p_page_id: pageId,
    p_caption: caption ? String(caption).trim() : null,
    p_visibility: visibility || 'public',
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'share_business_page_failed');
  }
  return data;
}

export async function attachPostBusinessPage(postId, businessPageId) {
  if (!postId || !businessPageId) return null;
  const { data, error } = await supabase.rpc('attach_post_business_page', {
    p_post_id: Number(postId),
    p_business_page_id: businessPageId,
  });
  if (error) throw error;
  return data;
}

export async function setBroadcastBusinessPage(broadcastId, businessPageId) {
  if (!broadcastId || !businessPageId) return null;
  const { data, error } = await supabase.rpc('set_broadcast_business_page', {
    p_broadcast_id: broadcastId,
    p_business_page_id: businessPageId,
  });
  if (error) throw error;
  return data;
}

export async function getRoomsBusinessMeta(roomIds) {
  const valid = (roomIds || []).filter(Boolean);
  if (valid.length === 0) return {};
  try {
    const { data, error } = await supabase.rpc('get_rooms_business_meta', {
      p_room_ids: valid,
    });
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return {};
    return data;
  } catch {
    return {};
  }
}

export async function getBroadcastsBusinessMeta(broadcastIds) {
  const valid = (broadcastIds || []).filter(Boolean);
  if (valid.length === 0) return {};
  try {
    const { data, error } = await supabase.rpc('get_broadcasts_business_meta', {
      p_broadcast_ids: valid,
    });
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return {};
    return data;
  } catch {
    return {};
  }
}

export async function submitKycVerificationRequest(payload) {
  const { data, error } = await supabase.rpc('submit_kyc_verification_request', {
    p_payload: payload,
  });
  if (error) throw error;
  if (data && data.success === false) {
    const err = new Error(data.error || 'kyc_submit_failed');
    err.code = data.error;
    err.requiredCoins = data.required_coins;
    throw err;
  }
  return data;
}

export async function renewVerificationSubscription({
  targetType = 'user',
  businessPageId = null,
  planId = '1y',
} = {}) {
  const { data, error } = await supabase.rpc('renew_verification_subscription', {
    p_target_type: targetType,
    p_business_page_id: targetType === 'business_page' ? businessPageId : null,
    p_plan_id: planId || '1y',
  });
  if (error) throw error;
  if (data && data.success === false) {
    const err = new Error(data.error || 'renew_verification_failed');
    err.code = data.error;
    err.requiredCoins = data.required_coins;
    throw err;
  }
  return data;
}

export async function submitFamilyCreationRequest({
  proposedName,
  description,
  countryCode,
  logoUrl,
  agencyType = 'creator_management',
}) {
  const { data, error } = await supabase.rpc('submit_family_creation_request', {
    p_proposed_name: proposedName,
    p_description: description || null,
    p_country_code: countryCode || null,
    p_logo_url: logoUrl || null,
    p_agency_type: agencyType || 'creator_management',
  });
  if (error) throw error;
  if (data && data.success === false) {
    const err = new Error(data.error || 'family_request_failed');
    err.code = data.error;
    err.requiredCoins = data.required_coins;
    throw err;
  }
  return data;
}

export async function getMyKycAndFamilyRequests() {
  const { data, error } = await supabase.rpc('get_my_kyc_and_family_requests');
  if (error) throw error;
  return data || { kyc_requests: [], family_requests: [] };
}

export async function calculateAdCampaignQuote(format, durationDays, geoScope) {
  const { data, error } = await supabase.rpc('calculate_ad_campaign_quote', {
    p_format: format,
    p_duration_days: Number(durationDays || 7),
    p_geo_scope: geoScope || 'single_country',
  });
  if (error) throw error;
  return data;
}

export async function createAdCampaign(payload) {
  const { data, error } = await supabase.rpc('create_ad_campaign', { p_payload: payload });
  if (error) throw error;
  if (data && data.success === false) {
    const err = new Error(data.error || 'create_ad_campaign_failed');
    err.code = data.error;
    err.requiredCoins = data.required_coins;
    throw err;
  }
  return data;
}

export async function listMyAdCampaigns() {
  const { data, error } = await supabase.rpc('list_my_ad_campaigns');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function getActiveAdsBundle(countryCode = null) {
  try {
    const { data, error } = await supabase.rpc('get_active_ads_bundle', {
      p_country_code: countryCode || null,
    });
    if (error) return { carousel_shelves: [], banners: [], promoted_room_ids: [], promoted_broadcast_ids: [], adsense: null };
    return data || { carousel_shelves: [], banners: [], promoted_room_ids: [], promoted_broadcast_ids: [], adsense: null };
  } catch {
    return { carousel_shelves: [], banners: [], promoted_room_ids: [], promoted_broadcast_ids: [], adsense: null };
  }
}

export async function recordAdCampaignEvent(campaignId, eventType = 'impression', cardId = null) {
  if (!campaignId) return null;
  try {
    const { data } = await supabase.rpc('record_ad_campaign_event', {
      p_campaign_id: campaignId,
      p_event_type: eventType,
      p_card_id: cardId || null,
    });
    return data;
  } catch {
    return null;
  }
}

export async function getCreatorMonetizationStatus(userId) {
  const args = userId ? { p_user_id: userId } : {};
  const { data, error } = await supabase.rpc('get_creator_monetization_status', args);
  if (error) throw error;
  return data;
}

export async function canUserReceivePostGifts(userId) {
  if (!userId) return false;
  try {
    const { data, error } = await supabase.rpc('can_user_receive_post_gifts', { p_user_id: userId });
    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

export async function canUserReceiveProfileGifts(userId) {
  if (!userId) return false;
  try {
    const { data, error } = await supabase.rpc('can_user_receive_profile_gifts', { p_user_id: userId });
    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

export async function claimCreatorVideoViewRewards() {
  const { data, error } = await supabase.rpc('claim_creator_video_view_rewards');
  if (error) throw error;
  if (data && data.success === false) {
    const err = new Error(data.error || 'claim_view_rewards_failed');
    err.code = data.error;
    throw err;
  }
  return data;
}

export async function setMyFamilyWithdrawalMethod(method, note = null) {
  const { data, error } = await supabase.rpc('set_my_family_withdrawal_method', {
    p_method: method,
    p_note: note,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'set_withdrawal_method_failed');
  }
  return data;
}

export async function getWithdrawalGroupItems(requestId) {
  if (!requestId) return [];
  try {
    const { data, error } = await supabase.rpc('get_withdrawal_group_items', {
      p_request_id: Number(requestId),
    });
    if (error) return [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function adminGetPhase6Overview() {
  const { data, error } = await supabase.rpc('admin_get_phase6_overview');
  if (error) throw error;
  return data || {};
}

export async function adminReviewKycRequest(requestId, decision, note = null) {
  const { data, error } = await supabase.rpc('admin_review_kyc_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) throw error;
  if (data && data.success === false) throw new Error(data.error || 'admin_review_kyc_failed');
  return data;
}

export async function adminReviewFamilyCreationRequest(requestId, decision, note = null) {
  const { data, error } = await supabase.rpc('admin_review_family_creation_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) throw error;
  if (data && data.success === false) throw new Error(data.error || 'admin_review_family_failed');
  return data;
}

export async function adminReviewAdCampaign(campaignId, decision, note = null) {
  const { data, error } = await supabase.rpc('admin_review_ad_campaign', {
    p_campaign_id: campaignId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) throw error;
  if (data && data.success === false) throw new Error(data.error || 'admin_review_ad_failed');
  return data;
}

export async function adminToggleBusinessPage(pageId, isActive, isVerified) {
  const { data, error } = await supabase.rpc('admin_toggle_business_page', {
    p_page_id: pageId,
    p_is_active: isActive,
    p_is_verified: isVerified,
  });
  if (error) throw error;
  if (data && data.success === false) throw new Error(data.error || 'admin_toggle_business_failed');
  return data;
}

export async function adminSetCreatorMonetizationOverride(userId, { forceTier1 = null, forceTier2 = null, forceTier3 = null, note = null } = {}) {
  const { data, error } = await supabase.rpc('admin_set_creator_monetization_override', {
    p_target_user_id: userId,
    p_force_tier1: forceTier1,
    p_force_tier2: forceTier2,
    p_force_tier3: forceTier3,
    p_note: note || null,
  });
  if (error) throw error;
  return data;
}

export async function adminSeedPhase6DemoShowcase() {
  const { data, error } = await supabase.rpc('admin_seed_phase6_demo_showcase');
  if (error) throw error;
  return data;
}

export async function adminListBusinessPagesModeration() {
  const { data, error } = await supabase.rpc('admin_list_business_pages_moderation');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function adminModerateBusinessPage(pageId, patch) {
  const { data, error } = await supabase.rpc('admin_moderate_business_page', {
    p_page_id: pageId,
    p_patch: patch || {},
  });
  if (error) throw error;
  if (data && data.success === false) throw new Error(data.error || 'admin_moderate_business_page_failed');
  return data;
}

export async function adminSetVerificationBadge(
  targetType,
  targetId,
  verified,
  note = null,
  durationMonths = 12
) {
  const { data, error } = await supabase.rpc('admin_set_verification_badge', {
    p_target_type: targetType,
    p_target_id: targetId,
    p_verified: Boolean(verified),
    p_note: note || null,
    p_duration_months: durationMonths === 0 || durationMonths === null ? 0 : Number(durationMonths || 12),
  });
  if (error) throw error;
  if (data && data.success === false) throw new Error(data.error || 'admin_set_verification_badge_failed');
  return data;
}

export async function adminSearchUsersForVerification(query) {
  const { data, error } = await supabase.rpc('admin_search_users_for_verification', {
    p_query: String(query || '').trim(),
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function adminListVerifiedAccounts() {
  const { data, error } = await supabase.rpc('admin_list_verified_accounts');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function adminListFamilyCreationRequests() {
  const { data, error } = await supabase.rpc('admin_list_family_creation_requests');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function adminListRechargeAgents() {
  const { data, error } = await supabase.rpc('admin_list_recharge_agents');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function adminUpdateRechargeAgent(agentId, { name, countryCode, contactInfo, isActive }) {
  const { data, error } = await supabase.rpc('admin_update_recharge_agent', {
    p_agent_id: Number(agentId),
    p_name: name,
    p_country_code: countryCode || null,
    p_contact_info: contactInfo || null,
    p_is_active: Boolean(isActive),
  });
  if (error) throw error;
  if (data && data.success === false) throw new Error(data.error || 'admin_update_recharge_agent_failed');
  return data;
}

// ---------------------------------------------------------------------------
// Business Page Moderators, Dedicated Chat & Analytics Wrappers
// ---------------------------------------------------------------------------

export async function listBusinessPageModerators(pageId) {
  if (!pageId) return [];
  const { data, error } = await supabase.rpc('list_business_page_moderators', {
    p_page_id: pageId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_moderators_failed');
  }
  return Array.isArray(data?.moderators) ? data.moderators : [];
}

export async function upsertBusinessPageModerator(
  pageId,
  {
    userId,
    role = 'moderator',
    canPublish = true,
    canReplyMessages = true,
    canViewAnalytics = true,
    canEditPage = false,
  }
) {
  const { data, error } = await supabase.rpc('upsert_business_page_moderator', {
    p_page_id: pageId,
    p_user_id: userId,
    p_role: role,
    p_can_publish: Boolean(canPublish),
    p_can_reply_messages: Boolean(canReplyMessages),
    p_can_view_analytics: Boolean(canViewAnalytics),
    p_can_edit_page: Boolean(canEditPage),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'upsert_moderator_failed');
  }
  return data;
}

export async function removeBusinessPageModerator(pageId, userId) {
  const { data, error } = await supabase.rpc('remove_business_page_moderator', {
    p_page_id: pageId,
    p_user_id: userId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'remove_moderator_failed');
  }
  return data;
}

export async function getOrCreateBusinessPageThread(pageId) {
  const { data, error } = await supabase.rpc('get_or_create_business_page_thread', {
    p_page_id: pageId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'thread_failed');
  }
  return data?.thread || null;
}

export async function listBusinessPageThreads(pageId, limit = 40) {
  const { data, error } = await supabase.rpc('list_business_page_threads', {
    p_page_id: pageId,
    p_limit: limit,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_threads_failed');
  }
  return Array.isArray(data?.threads) ? data.threads : [];
}

export async function listBusinessPageMessages(threadId, limit = 80) {
  const { data, error } = await supabase.rpc('list_business_page_messages', {
    p_thread_id: threadId,
    p_limit: limit,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_messages_failed');
  }
  return {
    thread: data?.thread || null,
    messages: Array.isArray(data?.messages) ? data.messages : [],
  };
}

export async function sendBusinessPageMessage({
  pageId,
  body,
  threadId = null,
  asPage = false,
}) {
  const { data, error } = await supabase.rpc('send_business_page_message', {
    p_page_id: pageId,
    p_body: body,
    p_thread_id: threadId || null,
    p_as_page: Boolean(asPage),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'send_message_failed');
  }
  return data;
}

export async function getBusinessPageAnalytics(pageId, days = 30) {
  const { data, error } = await supabase.rpc('get_business_page_analytics', {
    p_page_id: pageId,
    p_days: Number(days || 30),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'analytics_failed');
  }
  return data;
}

export async function listBusinessPageFollowers(
  pageId,
  { search = '', limit = 50, offset = 0 } = {}
) {
  if (!pageId) {
    return { totalCount: 0, filteredCount: 0, followers: [] };
  }
  const { data, error } = await supabase.rpc('list_business_page_followers', {
    p_page_id: pageId,
    p_search: search?.trim() || null,
    p_limit: Number(limit || 50),
    p_offset: Number(offset || 0),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_followers_failed');
  }
  return {
    totalCount: Number(data?.total_count || 0),
    filteredCount: Number(data?.filtered_count || 0),
    followers: Array.isArray(data?.followers) ? data.followers : [],
  };
}

export async function listBusinessPageScheduleEvents(pageId, includePast = false) {
  if (!pageId) return [];
  const { data, error } = await supabase.rpc('list_business_page_schedule_events', {
    p_page_id: pageId,
    p_include_past: Boolean(includePast),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_schedule_events_failed');
  }
  return Array.isArray(data?.events) ? data.events : [];
}

export async function upsertBusinessPageScheduleEvent(pageId, payload) {
  const { data, error } = await supabase.rpc('upsert_business_page_schedule_event', {
    p_page_id: pageId,
    p_payload: payload,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'upsert_schedule_event_failed');
  }
  return data?.event || data;
}

export async function deleteBusinessPageScheduleEvent(eventId) {
  const { data, error } = await supabase.rpc('delete_business_page_schedule_event', {
    p_event_id: eventId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'delete_schedule_event_failed');
  }
  return data;
}

export async function publishBusinessPageEventToFeed(
  eventId,
  { caption = null, visibility = 'public' } = {}
) {
  if (!eventId) throw new Error('invalid_event');
  const { data, error } = await supabase.rpc('publish_business_page_event_to_feed', {
    p_event_id: eventId,
    p_caption: caption ? String(caption).trim() : null,
    p_visibility: visibility || 'public',
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'publish_event_to_feed_failed');
  }
  return data;
}

export async function createBusinessPageTransferInvite({
  pageId,
  toUserId,
  priceCoins = 0,
  note = null,
}) {
  const { data, error } = await supabase.rpc('create_business_page_transfer_invite', {
    p_page_id: pageId,
    p_to_user_id: toUserId,
    p_price_coins: Number(priceCoins || 0),
    p_note: note ? String(note).trim() : null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'create_transfer_failed');
  }
  return data?.transfer || data;
}

export async function listMyBusinessPageTransfers(pageId = null) {
  const { data, error } = await supabase.rpc('list_my_business_page_transfers', {
    p_page_id: pageId || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_transfers_failed');
  }
  return Array.isArray(data?.transfers) ? data.transfers : [];
}

export async function cancelBusinessPageTransferInvite(transferId) {
  const { data, error } = await supabase.rpc('cancel_business_page_transfer_invite', {
    p_transfer_id: transferId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'cancel_transfer_failed');
  }
  return data;
}

export async function declineBusinessPageTransferInvite(transferId) {
  const { data, error } = await supabase.rpc('decline_business_page_transfer_invite', {
    p_transfer_id: transferId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'decline_transfer_failed');
  }
  return data;
}

export async function acceptBusinessPageTransferInvite({
  transferId,
  keepPreviousOwner = false,
  modRole = 'editor',
  canPublish = true,
  canReplyMessages = true,
  canViewAnalytics = true,
  canEditPage = true,
}) {
  const { data, error } = await supabase.rpc('accept_business_page_transfer_invite', {
    p_transfer_id: transferId,
    p_keep_previous_owner: Boolean(keepPreviousOwner),
    p_mod_role: modRole || 'editor',
    p_can_publish: Boolean(canPublish),
    p_can_reply_messages: Boolean(canReplyMessages),
    p_can_view_analytics: Boolean(canViewAnalytics),
    p_can_edit_page: Boolean(canEditPage),
  });
  if (error) throw error;
  if (data && data.success === false) {
    const err = new Error(data.error || 'accept_transfer_failed');
    err.code = data.error;
    err.requiredCoins = data.required_coins;
    err.currentCoins = data.current_coins;
    throw err;
  }
  return data;
}

export async function ownerSetBusinessPageActive(pageId, isActive) {
  const { data, error } = await supabase.rpc('owner_set_business_page_active', {
    p_page_id: pageId,
    p_is_active: Boolean(isActive),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'toggle_active_failed');
  }
  return data;
}

export async function ownerDeleteBusinessPage(pageId, confirmName) {
  const { data, error } = await supabase.rpc('owner_delete_business_page', {
    p_page_id: pageId,
    p_confirm_name: String(confirmName || ''),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'delete_page_failed');
  }
  return data;
}

export const GEMS_PER_USD_WITHDRAWAL = 1500;

export const DIGITAL_PRODUCT_TYPES = [
  { id: 'design', labelAr: 'تصميم / جرافيك', labelEn: 'Design / Graphics' },
  { id: 'video', labelAr: 'فيديو / مونتاج', labelEn: 'Video / Motion' },
  { id: 'photo', labelAr: 'صورة / ألبوم رقمي', labelEn: 'Photo / Asset Pack' },
  { id: 'space_template', labelAr: 'قالب مساحة جاهز', labelEn: 'Ready Space Template' },
  { id: 'audio', labelAr: 'ملف صوتي / موسيقى', labelEn: 'Audio / Sound' },
  { id: 'ebook', labelAr: 'ملف PDF / كتيّب', labelEn: 'PDF / E-Book' },
  { id: 'other', labelAr: 'منتج رقمي آخر', labelEn: 'Other Digital File' },
];

export function getCreatorSalesTier(salesCoinsTotal = 0) {
  const coins = Number(salesCoinsTotal || 0);
  const usdEquivalent = coins / GEMS_PER_USD_WITHDRAWAL;
  if (usdEquivalent >= 2000) {
    return {
      id: 'elite',
      commissionPct: 10,
      labelAr: 'شريك النخبة',
      labelEn: 'Elite Studio',
      usdEquivalent,
      nextTierUsd: null,
      nextTierLabelAr: null,
      nextTierLabelEn: null,
      nextCommissionPct: null,
      progressPct: 100,
    };
  }
  if (usdEquivalent >= 1000) {
    return {
      id: 'pro',
      commissionPct: 15,
      labelAr: 'مصمم معتمد',
      labelEn: 'Pro Designer',
      usdEquivalent,
      nextTierUsd: 2000,
      nextTierLabelAr: 'شريك النخبة',
      nextTierLabelEn: 'Elite Studio',
      nextCommissionPct: 10,
      progressPct: Math.max(0, Math.min(100, ((usdEquivalent - 1000) / 1000) * 100)),
    };
  }
  return {
    id: 'rising',
    commissionPct: 20,
    labelAr: 'صانع صاعد',
    labelEn: 'Rising Creator',
    usdEquivalent,
    nextTierUsd: 1000,
    nextTierLabelAr: 'مصمم معتمد',
    nextTierLabelEn: 'Pro Designer',
    nextCommissionPct: 15,
    progressPct: Math.max(0, Math.min(100, (usdEquivalent / 1000) * 100)),
  };
}

export async function updateBusinessPageModules(
  pageId,
  {
    enabledModules = {},
    weeklyHours = null,
    bookingConfig = null,
    moduleLabels = null,
    catalogGallery = null,
  }
) {
  const { data, error } = await supabase.rpc('update_business_page_modules', {
    p_page_id: pageId,
    p_enabled_modules: enabledModules || {},
    p_weekly_hours: weeklyHours || null,
    p_booking_config: bookingConfig || null,
    p_module_labels: moduleLabels || null,
    p_catalog_gallery: catalogGallery || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'update_modules_failed');
  }
  return data?.page || data;
}

export async function listBusinessPageCatalogItems(pageId) {
  if (!pageId) return [];
  const { data, error } = await supabase.rpc('list_business_page_catalog_items', {
    p_page_id: pageId,
  });
  if (error) throw error;
  return Array.isArray(data?.items) ? data.items : [];
}

export async function upsertBusinessPageCatalogItem(pageId, payload) {
  const { data, error } = await supabase.rpc('upsert_business_page_catalog_item', {
    p_page_id: pageId,
    p_payload: payload,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'upsert_catalog_failed');
  }
  return data?.item || data;
}

export async function deleteBusinessPageCatalogItem(itemId) {
  const { data, error } = await supabase.rpc('delete_business_page_catalog_item', {
    p_item_id: itemId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'delete_catalog_failed');
  }
  return data;
}

export async function createBusinessPageBooking(pageId, payload) {
  const { data, error } = await supabase.rpc('create_business_page_booking', {
    p_page_id: pageId,
    p_payload: payload,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'create_booking_failed');
  }
  return data?.booking || data;
}

export async function listBusinessPageBookings(pageId) {
  if (!pageId) return [];
  const { data, error } = await supabase.rpc('list_business_page_bookings', {
    p_page_id: pageId,
  });
  if (error) throw error;
  return Array.isArray(data?.bookings) ? data.bookings : [];
}

export async function respondBusinessPageBooking(bookingId, status, reply = null) {
  const { data, error } = await supabase.rpc('respond_business_page_booking', {
    p_booking_id: bookingId,
    p_status: status,
    p_reply: reply || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'respond_booking_failed');
  }
  return data?.booking || data;
}

export async function listBusinessPageCoupons(pageId) {
  if (!pageId) return [];
  const { data, error } = await supabase.rpc('list_business_page_coupons', {
    p_page_id: pageId,
  });
  if (error) throw error;
  return Array.isArray(data?.coupons) ? data.coupons : [];
}

export async function upsertBusinessPageCoupon(pageId, payload) {
  const { data, error } = await supabase.rpc('upsert_business_page_coupon', {
    p_page_id: pageId,
    p_payload: payload,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'upsert_coupon_failed');
  }
  return data?.coupon || data;
}

export async function deleteBusinessPageCoupon(couponId) {
  const { data, error } = await supabase.rpc('delete_business_page_coupon', {
    p_coupon_id: couponId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'delete_coupon_failed');
  }
  return data;
}

export async function listBusinessPageReviews(pageId, limit = 40) {
  if (!pageId) return { ratingAvg: 0, reviewsCount: 0, reviews: [], myReview: null };
  const { data, error } = await supabase.rpc('list_business_page_reviews', {
    p_page_id: pageId,
    p_limit: Number(limit || 40),
  });
  if (error) throw error;
  return {
    ratingAvg: Number(data?.rating_avg || 0),
    reviewsCount: Number(data?.reviews_count || 0),
    reviews: Array.isArray(data?.reviews) ? data.reviews : [],
    myReview: data?.my_review || null,
  };
}

export async function upsertBusinessPageReview(pageId, rating, comment = null) {
  const { data, error } = await supabase.rpc('upsert_business_page_review', {
    p_page_id: pageId,
    p_rating: Number(rating),
    p_comment: comment ? String(comment).trim() : null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'upsert_review_failed');
  }
  return data;
}

export async function replyBusinessPageReview(reviewId, reply) {
  const { data, error } = await supabase.rpc('reply_business_page_review', {
    p_review_id: reviewId,
    p_reply: reply,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'reply_review_failed');
  }
  return data;
}

export async function deleteBusinessPageReview(reviewId) {
  const { data, error } = await supabase.rpc('delete_business_page_review', {
    p_review_id: reviewId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'delete_review_failed');
  }
  return data;
}

export async function toggleBusinessPagePinPost(pageId, postId) {
  const { data, error } = await supabase.rpc('toggle_business_page_pin_post', {
    p_page_id: pageId,
    p_post_id: Number(postId),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'toggle_pin_failed');
  }
  return data;
}

// ---------------------------------------------------------------------------
// Package 6.1B — Digital Products Store & Tiered Creator Payouts
// ---------------------------------------------------------------------------
export async function uploadSpaceDigitalFile(pageId, file) {
  if (!pageId || !file) throw new Error('missing_file_or_page');
  const maxBytes = 200 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('file_too_large_max_200mb');
  }
  const safeExt = (file.name?.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const baseName = (file.name || 'asset')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || 'asset';
  const uniqueId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `${pageId}/${uniqueId}_${baseName}.${safeExt}`;

  const { error } = await supabase.storage
    .from('space-digital-products')
    .upload(storagePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'application/octet-stream',
    });

  if (error) throw error;

  return {
    storagePath,
    fileName: file.name || `${baseName}.${safeExt}`,
    fileSizeBytes: Number(file.size || 0),
  };
}

export async function getSignedDigitalFileUrl(storagePath, downloadFilename = null) {
  if (!storagePath) return null;
  const options = downloadFilename ? { download: downloadFilename } : undefined;
  const { data, error } = await supabase.storage
    .from('space-digital-products')
    .createSignedUrl(storagePath, 3600, options);
  if (error) throw error;
  return data?.signedUrl || null;
}

export async function listBusinessPageDigitalProducts(pageId) {
  if (!pageId) {
    return { salesCoinsTotal: 0, tier: { tier_id: 'rising', commission_pct: 20 }, canManage: false, products: [] };
  }
  const { data, error } = await supabase.rpc('list_business_page_digital_products', {
    p_page_id: pageId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_digital_products_failed');
  }
  return {
    salesCoinsTotal: Number(data?.sales_coins_total || 0),
    tier: data?.tier || { tier_id: 'rising', commission_pct: 20 },
    canManage: Boolean(data?.can_manage),
    products: Array.isArray(data?.products) ? data.products : [],
  };
}

export async function upsertBusinessPageDigitalProduct(pageId, payload) {
  const { data, error } = await supabase.rpc('upsert_business_page_digital_product', {
    p_page_id: pageId,
    p_payload: payload,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'upsert_digital_product_failed');
  }
  return data?.product
    ? { ...data.product, _published_post_id: data?.published_post_id || null }
    : data;
}

export async function deleteBusinessPageDigitalProduct(productId) {
  const { data, error } = await supabase.rpc('delete_business_page_digital_product', {
    p_product_id: productId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'delete_digital_product_failed');
  }
  return data;
}

export async function purchaseBusinessPageDigitalProduct(productId) {
  const { data, error } = await supabase.rpc('purchase_business_page_digital_product', {
    p_product_id: productId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    const err = new Error(data.error || 'purchase_failed');
    err.code = data.error;
    err.meta = data;
    throw err;
  }
  return data;
}

export async function listMyDigitalPurchases() {
  const { data, error } = await supabase.rpc('list_my_digital_purchases');
  if (error) throw error;
  return {
    purchases: Array.isArray(data?.purchases) ? data.purchases : [],
    customOffers: Array.isArray(data?.custom_offers) ? data.custom_offers : [],
  };
}

export async function searchBusinessSpaceUsers(query, limit = 12) {
  const q = String(query || '').trim();
  if (!q) return [];
  const { data, error } = await supabase.rpc('search_business_space_users', {
    p_query: q,
    p_limit: limit,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'user_search_failed');
  }
  return Array.isArray(data?.users) ? data.users : [];
}

export async function getBusinessPageBookingAvailability(pageId, date) {
  if (!pageId || !date) return null;
  const { data, error } = await supabase.rpc('get_business_page_booking_availability', {
    p_page_id: pageId,
    p_date: date,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'booking_availability_failed');
  }
  return data;
}

export async function saveBusinessPageCreatorPortfolio(pageId, portfolio = []) {
  const { data, error } = await supabase.rpc('save_business_page_creator_portfolio', {
    p_page_id: pageId,
    p_portfolio: Array.isArray(portfolio) ? portfolio : [],
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'save_portfolio_failed');
  }
  return data?.page || data;
}

export async function listAdvertisingAgenciesForCreators(search = '') {
  const { data, error } = await supabase.rpc('list_advertising_agencies_for_creators', {
    p_search: String(search || '').trim() || null,
  });
  if (error) throw error;
  return Array.isArray(data?.agencies) ? data.agencies : [];
}

export async function submitDigitalSellerApprovalRequest(
  pageId,
  { channel = 'admin', agencyId = null, note = '' } = {}
) {
  const { data, error } = await supabase.rpc('submit_digital_seller_approval_request', {
    p_page_id: pageId,
    p_channel: channel,
    p_agency_id: agencyId || null,
    p_note: String(note || '').trim() || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'submit_digital_approval_failed');
  }
  return data?.page || data;
}

export async function reviewDigitalSellerRequest(pageId, decision, note = '') {
  const { data, error } = await supabase.rpc('review_digital_seller_request', {
    p_page_id: pageId,
    p_decision: decision,
    p_note: String(note || '').trim() || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'review_digital_approval_failed');
  }
  return data?.page || data;
}

export async function listDigitalSellerRequests(agencyId = null) {
  const { data, error } = await supabase.rpc('list_digital_seller_requests', {
    p_agency_id: agencyId || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_digital_requests_failed');
  }
  return Array.isArray(data?.items) ? data.items : [];
}
