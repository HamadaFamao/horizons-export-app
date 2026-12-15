export const DEFERRED_CATEGORIES = [
  { value: 'infrastructure', labelAr: 'البنية التحتية والخوادم', labelEn: 'Infrastructure' },
  { value: 'live_broadcast', labelAr: 'البث المباشر و PK', labelEn: 'Live & PK' },
  { value: 'posts_media', labelAr: 'المنشورات والفيديو والصوتيات', labelEn: 'Posts & Media' },
  { value: 'competitions', labelAr: 'المسابقات والترتيب', labelEn: 'Competitions' },
  { value: 'growth', labelAr: 'النمو والإحالات', labelEn: 'Growth & Referrals' },
  { value: 'product', labelAr: 'تجربة المنتج', labelEn: 'Product UX' },
  { value: 'general', labelAr: 'عام', labelEn: 'General' },
];

export const DEFERRED_PRIORITIES = [
  { value: 'high', labelAr: 'أولوية عالية', labelEn: 'High' },
  { value: 'medium', labelAr: 'أولوية متوسطة', labelEn: 'Medium' },
  { value: 'low', labelAr: 'أولوية منخفضة', labelEn: 'Low' },
];

export const DEFERRED_STATUSES = [
  { value: 'deferred', labelAr: 'مؤجل', labelEn: 'Deferred' },
  { value: 'in_progress', labelAr: 'قيد التجهيز', labelEn: 'In Progress' },
  { value: 'completed', labelAr: 'تم التنفيذ', labelEn: 'Completed' },
];

export function filterDeferredEnhancements(
  items = [],
  { status = 'all', category = 'all', search = '' } = {}
) {
  const list = Array.isArray(items) ? items : [];
  const q = String(search || '').trim().toLowerCase();

  return list.filter((item) => {
    if (!item) return false;
    if (status && status !== 'all' && item.status !== status) {
      return false;
    }
    if (category && category !== 'all' && item.category !== category) {
      return false;
    }
    if (q) {
      const haystack = [
        item.title,
        item.target_timing,
        item.trigger_conditions,
        item.details,
        item.estimated_cost,
        item.completion_note,
        item.slug,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function summarizeDeferredEnhancements(items = []) {
  const list = Array.isArray(items) ? items : [];
  let deferred = 0;
  let inProgress = 0;
  let completed = 0;
  let highPriorityOpen = 0;

  for (const item of list) {
    if (!item) continue;
    if (item.status === 'completed') {
      completed += 1;
    } else {
      if (item.status === 'in_progress') {
        inProgress += 1;
      } else {
        deferred += 1;
      }
      if (item.priority === 'high') {
        highPriorityOpen += 1;
      }
    }
  }

  return {
    total: list.length,
    deferred,
    inProgress,
    completed,
    highPriorityOpen,
  };
}
