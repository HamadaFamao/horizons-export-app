-- Sync pre-launch deferred enhancements, mark Live Broadcast AR Lenses completed,
-- and track AI APIs (Audio + Pro Video + Dash Quiz Google API), Snap/DeepAR go-live,
-- DNB/Payments, Mobile Apps (Android/iOS), Vercel storage, and Smoke Test.

UPDATE public.admin_deferred_enhancements
SET status = 'completed',
    completed_at = now(),
    updated_at = now(),
    completion_note = 'تم ربط Pro AR Studio (DeepAR 3D + @deepar/beauty + الخلفيات الافتراضية GPU + تجهيز Snap Camera Kit) في البث المباشر والاستوديو بالكامل مع صفحة إدارة /admin/ar-effects.'
WHERE id = '1b5764c9-f3f5-414b-9d02-1cd289845f58';

INSERT INTO public.admin_deferred_enhancements (
  slug,
  title,
  category,
  priority,
  status,
  target_timing,
  trigger_conditions,
  details,
  estimated_cost,
  updated_at
)
VALUES
  (
    'ai-media-apis-audio-video-quiz',
    'ربط مزودات AI الاحترافية: توليد الأصوات + توليد الفيديو الاحترافي + ترقية Dash Quiz إلى Google API',
    'posts_media',
    'high',
    'deferred',
    'قبل أو مع الإطلاق المفتوح',
    'اختيار مزودي AI المعتمدين وميزانية الاستهلاك الشهرية',
    'يشمل 3 ربط APIs أساسية: (1) ربط مزود توليد الأغاني والموسيقى بالذكاء الاصطناعي في صفحة مكتبة الأصوات (/admin/audio-library) عبر api/admin-ai-music.mjs؛ (2) ربط API احترافي لتوليد الفيديو بالذكاء الاصطناعي (مثل Google Veo / Runway / Kling) لاستوديو الفيديو والمنشورات؛ (3) استبدال مزود الأسئلة الحالي في مسابقة Dash Quiz بـ Google Gemini API أكثر دقة في المعلومات وتنوع الأسئلة وتقليل الأخطاء المعرفية.',
    'حسب الاستهلاك (Pay-as-you-go)',
    now()
  ),
  (
    'snap-camera-kit-production-switch',
    'تفعيل Snap Camera Kit على الإنتاج وترقية ترخيص DeepAR عند الإطلاق العام',
    'live_broadcast',
    'high',
    'in_progress',
    'فور وصول موافقة Snap Camera Kit (الرد على yousef.a79@gmail.com)',
    'تحول حالة Initial Version من In Review إلى Approved، أو تجاوز 10 مستخدمين شهرياً على DeepAR',
    'تطبيق FAMO قيد المراجعة حالياً في Snap Camera Kit ومجهّز بالكامل في الفيديو والبث المباشر؛ عند الموافقة نبدّل VITE_SNAP_CAMERA_KIT_API_TOKEN فقط إلى توكن الإنتاج. وبالتوازي نحدد الاعتماد الكامل على Snap أو ترقية باقة DeepAR لإزالة حد 10 MAU والعلامة المائية ومؤقت 3 دقائق في @deepar/beauty.',
    'Snap Camera Kit مجاني / باقة DeepAR التجارية حسب عدد MAU',
    now()
  ),
  (
    'bank-and-payment-gateways-go-live',
    'استكمال حساب البنك (DNB Bedrift) وتفعيل بوابات الدفع (Vipps / PayPal / Stripe)',
    'infrastructure',
    'high',
    'in_progress',
    'فور اعتماد حساب البنك التجاري DNB Bedrift',
    'اكتمال تفعيل الحساب البنكي والاختبار الفعلي للتحصيل',
    'جميع بوابات الدفع موقفة حالياً عمداً للتشغيل التجريبي المجاني. بعد جاهزية حساب DNB: إتمام ربط واختبار Vipps (للنرويج) وPayPal ومراجعة إعادة تفعيل Stripe والتحقق من عرض العملات المحلية والتحويل إلى USD قبل فتح الشحن الفعلي.',
    'عمولات بوابات الدفع المعتادة فقط',
    now()
  ),
  (
    'mobile-apps-android-ios-capacitor',
    'بناء وإطلاق تطبيق الموبايل (Android أولاً ثم iOS) عبر Capacitor + متطلبات المتاجر',
    'product',
    'high',
    'deferred',
    'بعد استقرار التشغيل التجريبي على الويب',
    'إغلاق نقاط ما قبل التشغيل التجريبي واعتماد واجهات الاستخدام',
    'تأسيس مشروع Capacitor (@capacitor/android ثم @capacitor/ios)، ضبط أذونات الكاميرا والمايك والإشعارات والروابط العميقة (Deep Links)، إنشاء صفحة معايير سلامة الأطفال /child-safety الإلزامية في Google Play، إعداد Push Notifications (FCM / APNs) وأيقونات وشاشات البداية، إضافة معرّفات Android (applicationId) وiOS (Bundle ID) داخل نفس مشروعي DeepAR وSnap، وربط الشراء داخل التطبيق (Google Play Billing / Apple IAP) للعملات واشتراكات VIP.',
    'Google Play $25 مرة واحدة + Apple Developer $99 سنوياً',
    now()
  ),
  (
    'vercel-deployment-storage-cleanup',
    'تنظيف مساحة تخزين النشرات في Vercel (تنبيه 75%) أو الترقية لباقة Pro',
    'infrastructure',
    'medium',
    'deferred',
    'قبل الإطلاق العام',
    'اقتراب مساحة Deployment Storage من الحد المجاني (10 GB)',
    'ورد تنبيه من Vercel بوصول فريق famomediaproduction-1558s-projects إلى 75% من مساحة تخزين النشرات (10 GB). تنظيف النشرات القديمة غير الضرورية أو الترقية إلى باقة Vercel Pro لضمان استمرارية النشر بدون قيود.',
    '$0 (تنظيف) أو $20/شهر لباقة Vercel Pro',
    now()
  ),
  (
    'prelaunch-seed-content-and-smoke-test',
    'استكمال المحتوى المجدول للحسابات التجريبية وإجراء اختبار شامل (Smoke Test) قبل دخول الجمهور',
    'product',
    'high',
    'deferred',
    'مباشرةً قبل دعوة المستخدمين الحقيقيين',
    'جاهزية سياسة الوكالات وتنظيف النقاط الحرجة',
    'إتمام جدولة المنشورات والفيديوهات للحسابات التجريبية لضمان واجهة نشطة عند أول دخول للزوار، ثم تنفيذ اختبار شامل لجميع المسارات (تسجيل الدخول، نشر فيديو/لحظة، البث المباشر + PK + الهدايا + مطر العملات، الشات وهدايا الشات، التعارف، الإشعارات، وحذف الحساب).',
    '$0',
    now()
  )
ON CONFLICT (slug) DO UPDATE
SET title = EXCLUDED.title,
    category = EXCLUDED.category,
    priority = EXCLUDED.priority,
    status = EXCLUDED.status,
    target_timing = EXCLUDED.target_timing,
    trigger_conditions = EXCLUDED.trigger_conditions,
    details = EXCLUDED.details,
    estimated_cost = EXCLUDED.estimated_cost,
    updated_at = now();
