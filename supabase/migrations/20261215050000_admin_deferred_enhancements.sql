-- ============================================================================
-- Admin Deferred Enhancements Registry & Seed ("تحسينات مؤجلة")
-- Tracks postponed platform upgrades (Cloudflare/Bunny Stream, AR Lenses,
-- Supabase maintenance SU-574384, Original Sounds contest, PK Leaderboard, etc.)
-- with trigger conditions, target timing, approval & deletion controls.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_deferred_enhancements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'general'
    CHECK (category IN ('infrastructure', 'live_broadcast', 'posts_media', 'competitions', 'growth', 'product', 'general')),
  priority text NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('high', 'medium', 'low')),
  status text NOT NULL DEFAULT 'deferred'
    CHECK (status IN ('deferred', 'in_progress', 'completed')),
  target_timing text NOT NULL DEFAULT '',
  trigger_conditions text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  estimated_cost text NOT NULL DEFAULT '',
  completion_note text NOT NULL DEFAULT '',
  completed_at timestamptz NULL,
  completed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_deferred_enhancements_status_prio
  ON public.admin_deferred_enhancements (status, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_deferred_enhancements_category
  ON public.admin_deferred_enhancements (category);

ALTER TABLE public.admin_deferred_enhancements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_deferred_enhancements_staff_all ON public.admin_deferred_enhancements;
CREATE POLICY admin_deferred_enhancements_staff_all
  ON public.admin_deferred_enhancements
  FOR ALL
  TO authenticated
  USING (
    famo_private.p4_is_staff()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.staff_role = 'super_admin'
    )
  )
  WITH CHECK (
    famo_private.p4_is_staff()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.staff_role = 'super_admin'
    )
  );

-- ---------------------------------------------------------------------------
-- Helper: ensure caller is staff / super_admin inside SECURITY DEFINER RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.assert_deferred_admin_staff()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ok boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;

  v_ok := famo_private.p4_is_staff() OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_uid AND p.staff_role = 'super_admin'
  );

  IF NOT v_ok THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC 1: List deferred enhancements
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_deferred_enhancements()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_items jsonb := '[]'::jsonb;
BEGIN
  PERFORM famo_private.assert_deferred_admin_staff();

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id,
    'slug', d.slug,
    'title', d.title,
    'category', d.category,
    'priority', d.priority,
    'status', d.status,
    'target_timing', d.target_timing,
    'trigger_conditions', d.trigger_conditions,
    'details', d.details,
    'estimated_cost', d.estimated_cost,
    'completion_note', d.completion_note,
    'completed_at', d.completed_at,
    'completed_by', d.completed_by,
    'completed_by_name', comp.name,
    'created_by', d.created_by,
    'created_by_name', cr.name,
    'updated_by', d.updated_by,
    'created_at', d.created_at,
    'updated_at', d.updated_at
  ) ORDER BY
    (d.status = 'completed') ASC,
    CASE d.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END ASC,
    d.created_at DESC
  ), '[]'::jsonb)
  INTO v_items
  FROM public.admin_deferred_enhancements d
  LEFT JOIN public.profiles comp ON comp.id = d.completed_by
  LEFT JOIN public.profiles cr ON cr.id = d.created_by;

  RETURN v_items;
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC 2: Create or update deferred enhancement
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_upsert_deferred_enhancement(
  p_id uuid DEFAULT NULL,
  p_title text DEFAULT '',
  p_category text DEFAULT 'general',
  p_priority text DEFAULT 'medium',
  p_status text DEFAULT 'deferred',
  p_target_timing text DEFAULT '',
  p_trigger_conditions text DEFAULT '',
  p_details text DEFAULT '',
  p_estimated_cost text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_category text := CASE
    WHEN p_category IN ('infrastructure', 'live_broadcast', 'posts_media', 'competitions', 'growth', 'product', 'general')
      THEN p_category
    ELSE 'general'
  END;
  v_priority text := CASE
    WHEN p_priority IN ('high', 'medium', 'low') THEN p_priority
    ELSE 'medium'
  END;
  v_status text := CASE
    WHEN p_status IN ('deferred', 'in_progress', 'completed') THEN p_status
    ELSE 'deferred'
  END;
  v_row public.admin_deferred_enhancements%ROWTYPE;
BEGIN
  PERFORM famo_private.assert_deferred_admin_staff();

  IF v_title = '' THEN
    RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.admin_deferred_enhancements (
      title,
      category,
      priority,
      status,
      target_timing,
      trigger_conditions,
      details,
      estimated_cost,
      completed_at,
      completed_by,
      created_by,
      updated_by
    )
    VALUES (
      v_title,
      v_category,
      v_priority,
      v_status,
      coalesce(p_target_timing, ''),
      coalesce(p_trigger_conditions, ''),
      coalesce(p_details, ''),
      coalesce(p_estimated_cost, ''),
      CASE WHEN v_status = 'completed' THEN now() ELSE NULL END,
      CASE WHEN v_status = 'completed' THEN v_uid ELSE NULL END,
      v_uid,
      v_uid
    )
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.admin_deferred_enhancements
    SET
      title = v_title,
      category = v_category,
      priority = v_priority,
      status = v_status,
      target_timing = coalesce(p_target_timing, ''),
      trigger_conditions = coalesce(p_trigger_conditions, ''),
      details = coalesce(p_details, ''),
      estimated_cost = coalesce(p_estimated_cost, ''),
      completed_at = CASE
        WHEN v_status = 'completed' THEN coalesce(completed_at, now())
        ELSE NULL
      END,
      completed_by = CASE
        WHEN v_status = 'completed' THEN coalesce(completed_by, v_uid)
        ELSE NULL
      END,
      updated_by = v_uid,
      updated_at = now()
    WHERE id = p_id
    RETURNING * INTO v_row;

    IF v_row.id IS NULL THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC 3: Approve completed / set status
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_deferred_enhancement_status(
  p_id uuid,
  p_status text,
  p_completion_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := CASE
    WHEN p_status IN ('deferred', 'in_progress', 'completed') THEN p_status
    ELSE NULL
  END;
  v_row public.admin_deferred_enhancements%ROWTYPE;
BEGIN
  PERFORM famo_private.assert_deferred_admin_staff();

  IF v_status IS NULL THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;

  UPDATE public.admin_deferred_enhancements
  SET
    status = v_status,
    completion_note = coalesce(p_completion_note, ''),
    completed_at = CASE WHEN v_status = 'completed' THEN now() ELSE NULL END,
    completed_by = CASE WHEN v_status = 'completed' THEN v_uid ELSE NULL END,
    updated_by = v_uid,
    updated_at = now()
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

-- ---------------------------------------------------------------------------
-- RPC 4: Delete deferred enhancement
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_deferred_enhancement(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
BEGIN
  PERFORM famo_private.assert_deferred_admin_staff();

  DELETE FROM public.admin_deferred_enhancements WHERE id = p_id;

  RETURN jsonb_build_object('ok', true, 'id', p_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_deferred_enhancements() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_deferred_enhancement(uuid, text, text, text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_deferred_enhancement_status(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_deferred_enhancement(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Idempotent Seed Data: All Deferred FAMO Decisions & Comparisons
-- ---------------------------------------------------------------------------
INSERT INTO public.admin_deferred_enhancements (
  slug,
  title,
  category,
  priority,
  status,
  target_timing,
  trigger_conditions,
  estimated_cost,
  details
)
VALUES
(
  'video-streaming-cdn-upgrade',
  'الانتقال لخدمة بث فيديو متخصصة (Bunny Stream / Cloudflare Stream) للحلقات الطويلة والريلز',
  'infrastructure',
  'high',
  'deferred',
  'عند اقتراب ترافيك Supabase Storage من 250 GB/شهر أو بدء رفع حلقات طويلة بانتظام',
  '- اقتراب استهلاك Egress في Supabase Storage من 250 GB شهريًا (تكلفة الزيادة ~ $0.09/GB).' || E'\n' ||
  '- زيادة الحلقات الطويلة والريلز والحاجة لتحويل تلقائي لجودات متعددة (HLS 360p/480p/720p/1080p) لتقليل التقطيع لأصحاب الإنترنت الضعيف.' || E'\n' ||
  '- الحاجة لحرق العلامة المائية من السيرفر مباشرة (Server-side Watermark) بدون استهلاك جهاز المستخدم.',
  'Bunny Volume: $6–$110/شهر | Cloudflare Stream: $55–$1,100/شهر',
  '### أولًا: جدول مقارنة الأسعار الأساسية' || E'\n' ||
  '| البند | Cloudflare Stream | Bunny Stream |' || E'\n' ||
  '| --- | --- | --- |' || E'\n' ||
  '| التحويل لجودات متعددة (HLS Encoding) | مجاني (ضمن التكلفة) | مجاني ($0) |' || E'\n' ||
  '| التخزين (Storage) | $5 لكل 1,000 دقيقة مخزنة / شهريًا | من $0.01 لكل GB / شهريًا (+$0.01/GB لكل نسخة جغرافية إضافية) |' || E'\n' ||
  '| المشاهدة / الترافيك (Delivery) | $1 لكل 1,000 دقيقة مشاهدة (موحد عالميًا لكل الدول والجودات) | شبكة Standard: أوروبا وأمريكا $0.01/GB · آسيا $0.03/GB · الشرق الأوسط وأفريقيا $0.06/GB — شبكة Volume (للفيديو VOD): $0.005/GB موحد عالميًا |' || E'\n' ||
  '| الحد الأدنى الشهري | $5 / شهر (أول 1,000 دقيقة تخزين) | $1 / شهر (+ 14 يوم تجربة مجانية) |' || E'\n' ||
  '| العلامة المائية والحماية | يدعم Watermark تلقائي على الفيديو من السيرفر + Signed URLs | يدعم Watermark/مشغل مخصص + Token Auth + MP4 Fallback للتحميل |' || E'\n\n' ||
  '### ثانيًا: التكلفة العملية المتوقعة على سيناريوهات فامو' || E'\n' ||
  '| المرحلة | حجم الاستخدام الشهري | Cloudflare Stream | Bunny Stream (Volume) | Bunny Stream (Standard الشرق الأوسط) |' || E'\n' ||
  '| --- | --- | --- | --- | --- |' || E'\n' ||
  '| مرحلة البداية | 500 دقيقة مخزنة + 50,000 دقيقة مشاهدة (~1 TB ترافيك) | ~$55 / شهر | ~$6 / شهر | ~$61 / شهر (~$11 في أوروبا) |' || E'\n' ||
  '| مرحلة النمو المتوسط | 5,000 دقيقة مخزنة + 300,000 دقيقة مشاهدة (~6 TB ترافيك) | ~$325 / شهر | ~$33 / شهر | ~$363 / شهر |' || E'\n' ||
  '| مرحلة التوسع الكبير | 20,000 دقيقة مخزنة + 1,000,000 دقيقة مشاهدة (~20 TB ترافيك) | ~$1,100 / شهر | ~$110 / شهر | ~$1,210 / شهر |' || E'\n\n' ||
  '### ثالثًا: خلاصة التوصية لـ FAMO' || E'\n' ||
  '- حاليًا وضعنا في Supabase Storage + الرفع المستأنف TUS (حتى 500 MB) كافٍ لمرحلة الإطلاق والتجربة بدون فواتير إضافية.' || E'\n' ||
  '- في الشرق الأوسط وأفريقيا شبكة Standard في Bunny ($0.06/GB) قريبة أو أغلى قليلًا من Cloudflare Stream، بينما شبكة Volume ($0.005/GB) أرخص بنحو 8 إلى 10 أضعاف وممتازة اقتصاديًا للحلقات الطويلة (مع فارق بسيط جدًا في بدء التشغيل).' || E'\n' ||
  '- الترشيح العملي عند التفعيل: البدء بـ Bunny Stream (Volume Network) للحلقات الطويلة والريلز ($5–$30 شهريًا مبدئيًا)، أو اختيار Cloudflare Stream إذا كانت الأولوية الأولى سرعة التشغيل الفوري في الشرق الأوسط وحرق العلامة المائية من السيرفر.'
),
(
  'live-ar-lenses-api',
  'ربط API العدسات والفلاتر الحية (AR Lenses / Beauty Filters) للبث المباشر',
  'live_broadcast',
  'high',
  'deferred',
  'عند اعتماد الميزانية والتعاقد مع مزود العدسات (Snap Camera Kit / Banuba / DeepAR)',
  '- اختيار مزود العدسات المناسب وتحديد باقة المستخدمين النشطين شهريًا (MAU).' || E'\n' ||
  '- التأكد من اختبار استهلاك البطارية وحرارة الأجهزة أثناء البث المباشر وجولات PK قبل الإطلاق العام.',
  'حسب باقة مزود الـ AR (Snap Camera Kit / Banuba / DeepAR)',
  '### التفاصيل والتجهيزات المطلوبة' || E'\n' ||
  '- فصلنا هذا البند عن مرحلة البث المباشر الأساسية حتى تكتمل استقرارية البث وجولات 1vs1 وTeam PK ووضع البودكاست (مذيع + 5 ضيوف).' || E'\n' ||
  '- عند التفعيل يتم ربط SDK العدسات داخل مسار الكاميرا في صفحة البث المباشر مع زر تشغيل/إيقاف ومؤشر لحماية حرارة الجهاز.'
),
(
  'supabase-pgnet-maintenance-su-574384',
  'صيانة وترقية قاعدة بيانات Supabase (بناء 17.12.0.002 + تحديث pg_net إلى 0.20.4)',
  'infrastructure',
  'high',
  'deferred',
  'في نافذة صيانة منخفضة الحركة (مثل 03:05–03:30 UTC) بعد تأكيد شروط المراجعة النهائية',
  '- تذكرة المتابعة: SU-574384.' || E'\n' ||
  '- تعافي Disk IO Balance واستقراره فوق عتبة 70% خلال آخر 7 أيام وعدم هبوطه تحت 40% أو ظهور تحذير استنزاف.' || E'\n' ||
  '- التأكد من إتمام النسخة الاحتياطية اليومية قبل البدء، وعدم تعارض النافذة مع اختبارات Live PK.' || E'\n' ||
  '- فحص collation_reindex_required وتجهيز خطة الاستعادة ومقارنة أخطاء الكرون.',
  'ضمن اشتراك Supabase الحالي (يتطلب توقف مؤقت قصير للخدمة أثناء الترقية)',
  '### خطوات التنفيذ المعتمدة (Runbook)' || E'\n' ||
  '- تخطي VACUUM FULL نهائيًا (جدول net._http_response انخفض إلى 64.3 MiB ولا يبرر قفل الجدول).' || E'\n' ||
  '- ترتيب التفريغ: منع إنشاء أعمال/بثوث جديدة أولًا، إبقاء العمال النشطين حتى فراغ الطابور وانتهاء المهام الجارية، ثم إيقاف باقي المهام مؤقتًا (بدون حذف الجداول الزمنية).' || E'\n' ||
  '- تنفيذ ترقية صورة المنصة إلى 17.12.0.002 ثم تحديث pg_net يدويًا إلى 0.20.4 والتحقق من أن العامل الحي (running worker) يعمل على 0.20.4.' || E'\n' ||
  '- اختبار الدخان (بث خاص + غرفة صوتية) وإعادة الحالات الأصلية ومراقبة الجدول بعد 6–24 ساعة.'
),
(
  'original-sounds-competition',
  'تفعيل مسابقة الأصوات الأصلية الأكثر تداولًا (Original Sound Competition)',
  'competitions',
  'medium',
  'deferred',
  'بعد الإطلاق العام وتراكم مقاطع صوتية مقتبسة ومتداولة من صناع المحتوى',
  '- وجود حجم تفاعل ومقاطع مقتبسة حقيقية عبر خاصية «اقتباس الصوت».' || E'\n' ||
  '- اعتماد لائحة الجوائز وشروط الأهلية (مستخدمون حقيقيون فقط مع استبعاد الحسابات الإدارية).',
  'حسب جوائز المسابقة المعتمدة',
  '### الجاهزية الحالية بالمنصة' || E'\n' ||
  '- البنية الأساسية جاهزة في قاعدة البيانات (`original_creator_id`, `source_post_id`, `usage_count`) وتُحدَّث تلقائيًا مع كل استخدام للصوت عبر تريجر حي.' || E'\n' ||
  '- المتبقي فقط عند القرار: بناء شاشة لوحة المتصدرين للموسم/الأسبوع وآلية توزيع الجوائز على أصحاب المقاطع الأصلية.'
),
(
  'pk-dedicated-leaderboard',
  'إنشاء لوحة متصدرين مخصصة لجولات PK (للمستخدمين فقط)',
  'live_broadcast',
  'medium',
  'deferred',
  'بعد استقرار اختبارات PK 1vs1 وTeam PK وبدء المنافسات الحقيقية للمذيعين',
  '- تفعيل منافسات PK الفعلية بين المستخدمين واعتماد نظام احتساب النقاط والمكافآت.' || E'\n' ||
  '- الالتزام الصارم باستبعاد الحسابات الإدارية من الظهور في أي ليدربورد أو الحصول على أي مكافآت.',
  'ضمن موارد المنصة الحالية',
  '### سياسة التشغيل المتفق عليها' || E'\n' ||
  '- الحسابات الإدارية قادرة على تجربة كافة مزايا المنصة وPK والهدايا داخليًا، لكنها ممنوعة من دخول قوائم المنافسات والمسابقات والحصول على المكافآت.' || E'\n' ||
  '- يتم احتساب نقاط PK للمضاعفة والتحدي داخل الجولة، بينما نقاط التفاعل اليومي للمذيعين تعتمد على الهدايا الفعلية تجنبًا للجولات الوهمية.'
),
(
  'unified-referrals-agencies-families',
  'توسيع روابط الإحالة الموحدة لتشمل الوكلاء والعائلات',
  'growth',
  'medium',
  'deferred',
  'بعد قياس نتائج روابط الإحالة الحالية في نبض فامو والبروفايل مع مستخدمين حقيقيين',
  '- التأكد من توازن الاقتصاد مع عمولة 5% جواهر دائمة على شحن المستخدم المدعو (مثال: شحن 100 كوينز = 5 جوهرة عمولة).' || E'\n' ||
  '- تحديد صلاحيات ولوحات متابعة وكالات الإعلان والعائلات.',
  'عمولة 5% جواهر من قيمة الشحن (قابلة للمراجعة الاقتصادية)',
  '### الجاهزية الحالية بالمنصة' || E'\n' ||
  '- نظام رابط الإحالة يمرر كود الإحالة حسب الصفحة المرسل منها (نبض فامو / البروفايل)، مما يسمح بتوسيعه مباشرة للوكلاء والعائلات بدون إعادة بناء صلاحيات جديدة.'
),
(
  'famo-pulse-real-user-evaluation',
  'تقييم وتحسين تجربة «نبض فامو» (Famo Pulse) بناءً على تفاعل المستخدمين الحقيقيين',
  'product',
  'medium',
  'deferred',
  'بعد دخول شريحة مستخدمين حقيقيين وتجربة الرسائل المجانية والإعجاب المتبادل',
  '- تحليل معدلات الإعجاب المتبادل الحقيقي، استخدام الـ 3 رسائل المجانية مع السماح بقراءة الردود، ومؤشرات المتواجدين الآن وآخر ظهور.',
  'بدون تكلفة إضافية',
  '### ما تم إنجازه وتأجيل تقييمه' || E'\n' ||
  '- تم ضبط زر الإعجاب والانتقال المباشر بدون نوافذ تطابق وهمية، وعرض الحالة الحقيقية (نشط الآن / آخر ظهور)، والتحكم بعدد الحسابات التجريبية أونلاين وإيقافها من الإدارة.' || E'\n' ||
  '- المؤجل: مراجعة التحليلات الفعلية لضبط ترتيب الاقتراحات ومعدل التحويل.'
),
(
  'compute-and-media-cdn-scale',
  'التوسّع المستقبلي لموارد قاعدة البيانات (Medium Compute) وCDN للصور والهدايا',
  'infrastructure',
  'low',
  'deferred',
  'عند تجاوز سعة خطة Supabase Small الحالية مع نمو المستخدمين المتزامنين',
  '- ارتفاع استهلاك الذاكرة/المعالج باستمرار على خطة Small أو زيادة أزمنة الاستجابة في أوقات الذروة.' || E'\n' ||
  '- تزايد تحميل أصول الهدايا والصور والفيديو بشكل يبرر الترقية إلى Medium Compute وتفعيل طبقة كاش مخصصة.',
  '~$60+/شهر حسب ترقية Compute وترافيك الـ CDN',
  '### ملاحظات التدرج' || E'\n' ||
  '- تمت الترقية سابقًا من Micro إلى Small لحل بطء التحميل ومشاكل الاتصال أثناء البث وPK.' || E'\n' ||
  '- ننتظر قياس الحمل الفعلي مع الجمهور قبل القفز إلى Medium Compute تجنبًا لتكاليف غير ضرورية.'
)
ON CONFLICT (slug) DO NOTHING;
