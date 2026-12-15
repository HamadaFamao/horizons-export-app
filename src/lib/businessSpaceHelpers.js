export const CUSTOMIZABLE_MODULE_LABEL_KEYS = [
  {
    key: 'catalog',
    settingAr: 'زر وتبويب الكتالوج / القائمة',
    settingEn: 'Catalog / Menu Button Label',
    placeholderAr: 'مثال: المنيو، المنتجات، الباقات، العقارات...',
    placeholderEn: 'e.g. Menu, Products, Services, Packages...',
  },
  {
    key: 'booking',
    settingAr: 'زر وتبويب الحجوزات والمواعيد',
    settingEn: 'Booking / Appointments Button Label',
    placeholderAr: 'مثال: احجز جلسة، حجز معاينة، حجز طاولة...',
    placeholderEn: 'e.g. Book Session, Reserve Table, Visit...',
  },
  {
    key: 'digital_store',
    settingAr: 'زر وتبويب المتجر الرقمي / المعرض',
    settingEn: 'Digital Store / Portfolio Label',
    placeholderAr: 'مثال: أعمالي ومنتجاتي الرقمية، القوالب الجاهزة...',
    placeholderEn: 'e.g. Digital Store, Templates, Shop...',
  },
  {
    key: 'events',
    settingAr: 'زر وتبويب الفعاليات والعروض',
    settingEn: 'Events Tab Label',
    placeholderAr: 'مثال: الفعاليات، الافتتاح، ورش العمل...',
    placeholderEn: 'e.g. Events, Workshops...',
  },
  {
    key: 'coupons',
    settingAr: 'زر وتبويب الكوبونات والعروض',
    settingEn: 'Coupons Tab Label',
    placeholderAr: 'مثال: خصومات المتابعين، أكواد الخصم...',
    placeholderEn: 'e.g. Coupons, Offers...',
  },
  {
    key: 'reviews',
    settingAr: 'زر وتبويب التقييمات',
    settingEn: 'Reviews Tab Label',
    placeholderAr: 'مثال: آراء العملاء، التقييمات...',
    placeholderEn: 'e.g. Reviews, Testimonials...',
  },
  {
    key: 'directions',
    settingAr: 'زر الاتجاهات (Google Maps)',
    settingEn: 'Google Maps Directions Button Label',
    placeholderAr: 'مثال: موقعنا على الخريطة، الوصول للفرع...',
    placeholderEn: 'e.g. Get Directions, Visit Branch...',
  },
  {
    key: 'external_menu',
    settingAr: 'زر الرابط الخارجي للكتالوج / المنيو',
    settingEn: 'External Catalog / Menu Link Label',
    placeholderAr: 'مثال: تصفح الموقع، المنيو الخارجي PDF...',
    placeholderEn: 'e.g. View External Menu, PDF Catalog...',
  },
  {
    key: 'external_booking',
    settingAr: 'زر رابط أو رقم الحجز الخارجي',
    settingEn: 'External Booking / Phone Link Label',
    placeholderAr: 'مثال: اتصال للحجز، حجز واتساب...',
    placeholderEn: 'e.g. Call to Book, External Booking...',
  },
];

export const BOOKING_DAY_DEFS = [
  { key: 'sat', labelAr: 'السبت', labelEn: 'Saturday' },
  { key: 'sun', labelAr: 'الأحد', labelEn: 'Sunday' },
  { key: 'mon', labelAr: 'الإثنين', labelEn: 'Monday' },
  { key: 'tue', labelAr: 'الثلاثاء', labelEn: 'Tuesday' },
  { key: 'wed', labelAr: 'الأربعاء', labelEn: 'Wednesday' },
  { key: 'thu', labelAr: 'الخميس', labelEn: 'Thursday' },
  { key: 'fri', labelAr: 'الجمعة', labelEn: 'Friday' },
];

export const DEFAULT_BOOKING_SCHEDULE = Object.fromEntries(
  BOOKING_DAY_DEFS.map((d) => [d.key, { closed: false, open: '09:00', close: '21:00' }])
);

export const BOOKING_SLOT_DURATIONS = [15, 30, 45, 60, 90, 120];

export function resolveSpaceModuleLabel(page, moduleKey, isAr = false) {
  const custom = page?.module_labels && typeof page.module_labels === 'object'
    ? String(page.module_labels[moduleKey] || '').trim()
    : '';
  if (custom) return custom;

  const category = page?.category || '';
  if (moduleKey === 'catalog') {
    if (category === 'restaurant_cafe') return isAr ? 'قائمة الطعام' : 'Menu';
    if (['store', 'fashion', 'beauty'].includes(category)) return isAr ? 'المنتجات' : 'Products';
    if (['services', 'education', 'tech', 'real_estate'].includes(category)) {
      return isAr ? 'الخدمات والباقات' : 'Services';
    }
    return isAr ? 'الكتالوج' : 'Catalog';
  }

  if (moduleKey === 'booking') {
    const explicitMode = page?.booking_config?.mode;
    const mode =
      explicitMode && explicitMode !== 'auto'
        ? explicitMode
        : category === 'restaurant_cafe'
          ? 'table'
          : ['beauty', 'services', 'education', 'tech'].includes(category)
            ? 'appointment'
            : 'visit';
    if (mode === 'table') return isAr ? 'حجز طاولة' : 'Book Table';
    if (mode === 'appointment') return isAr ? 'حجز موعد' : 'Book Appointment';
    return isAr ? 'حجز زيارة' : 'Book Visit';
  }

  if (moduleKey === 'digital_store') {
    if (page?.digital_seller_status !== 'approved' && category === 'creative_content') {
      return isAr ? 'معرض الأعمال والاعتماد' : 'Portfolio & Approval';
    }
    return isAr ? 'المتجر الرقمي' : 'Digital Store';
  }

  if (moduleKey === 'events') return isAr ? 'الفعاليات' : 'Events';
  if (moduleKey === 'coupons') return isAr ? 'العروض' : 'Coupons';
  if (moduleKey === 'reviews') return isAr ? 'التقييمات' : 'Reviews';
  if (moduleKey === 'directions') return isAr ? 'الاتجاهات' : 'Directions';
  if (moduleKey === 'external_menu') return isAr ? 'رابط الكتالوج / القائمة' : 'External Catalog';
  if (moduleKey === 'external_booking') return isAr ? 'حجز سريع' : 'Quick Booking';
  return moduleKey;
}

export function getEffectiveModuleState(page, moduleKey) {
  const mods = page?.enabled_modules || {};
  if (Boolean(mods[moduleKey])) return 'active';
  if (moduleKey === 'catalog' && String(page?.menu_url || '').trim()) return 'external_only';
  if (moduleKey === 'booking' && String(page?.booking_url || '').trim()) return 'external_only';
  return 'inactive';
}

export function isApprovedDigitalSeller(page) {
  return page?.digital_seller_status === 'approved';
}

function parseHHMMToMinutes(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

function formatMinutesToHHMM(totalMinutes) {
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function generateBookingTimeSlots(dayConfig, slotDurationMin = 60) {
  if (!dayConfig || dayConfig.closed) return [];
  const step = Math.max(15, Math.min(180, Number(slotDurationMin) || 60));
  const openMin = parseHHMMToMinutes(dayConfig.open || '09:00');
  const closeMin = parseHHMMToMinutes(dayConfig.close || '21:00');
  if (openMin == null || closeMin == null || closeMin <= openMin) return [];

  const slots = [];
  for (let m = openMin; m + step <= closeMin && slots.length < 48; m += step) {
    slots.push(formatMinutesToHHMM(m));
  }
  return slots;
}

export function buildPrivateSpacePreviewUrl(origin, slugOrId, accessToken) {
  const safeOrigin = String(origin || 'https://getfamo.com').replace(/\/+$/, '');
  const idPart = encodeURIComponent(String(slugOrId || '').trim());
  const token = String(accessToken || '').trim();
  if (!idPart) return safeOrigin;
  if (!token) return `${safeOrigin}/business/${idPart}`;
  return `${safeOrigin}/business/${idPart}?access=${encodeURIComponent(token)}`;
}
