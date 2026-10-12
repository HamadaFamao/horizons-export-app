# FAMO — Competition Admin draft continuity
Date: 2026-10-12

## المشكلة والتغيير المحلي

تجديد access token كان يستبدل adapter ويفك محرر المسودة، فيضيع العمل غير المحفوظ. ما زال المحرر يُخفى أثناء فحص الجلسة الجديدة، لكن بيانات النموذج تُحفظ مؤقتًا في ذاكرة Competition provider، وتعود بعد فحص السيرفر لنفس المستخدم ونفس session_id ونفس صلاحيات Competition.

- لا localStorage أو sessionStorage أو autosave للمسودة. إعادة تحميل الصفحة بالكامل أو إغلاقها لا يحفظ العمل غير المحفوظ.
- المحتوى المستعاد يشمل العنوان والقواعد والبانر والتوقيت وGift pool وreward tiers ووضع Sender/Receiver والمعاينة وبيانات إنشاء الأسبوع.
- تغيير المستخدم أو endpoint أو جلسة الدخول، الخروج، 401/403، أو فقد view/manage يمسح النسخة. إعادة الصلاحية لاحقًا لا تعيد مسودة سبق مسحها.
- فشل اتصال مؤقت بخدمة الصلاحيات يخفي المحرر ويعطّل handle القديم؛ لا تعود البيانات إلا بعد فحص ناجح. لا يُعامل فشل الاتصال وحده كدليل إلغاء جلسة.
- callbacks القديمة لا تستطيع قراءة أو إعادة كتابة نسخة جلسة فعالة. نتائج workspace/save القديمة ما زالت تُرفض عند فك المحرر.
- تُحفظ original revision وexpectedPool بدون إعادة تأسيسها على أحدث snapshot. نجاح حفظ برد متأخر أو تعديل متزامن يؤدي إلى 409 عند إعادة المحاولة، وتظل تعديلات المستخدم أمامه؛ لا overwrite تلقائي.

## تغيير Security الذي شُرح قبل التنفيذ

إضافة session_id إلى رد GET /__competition_local/api/permissions من principal.sessionId المتحقق منه بالفعل. لا يؤخذ من body أو user_metadata، ولا نقرأه من JWT غير متحقق منه في الواجهة. Transport يشترط user_id المطابق وsession_id صالحًا مع أعلام الصلاحيات.

هذا تعديل DTO في المرشح المحلي فقط؛ لا تعديل AuthContext أو ProtectedRoute أو session-bridge أو Staff/Gift SQL أو ACL/RLS أو migrations. كل write ما زال يمر بحارس Staff وفحص الجلسة داخل transaction. session_id ليس صلاحية حفظ.

المبدأ متسق مع [عقد جلسات Supabase](https://supabase.com/docs/guides/auth/sessions): session_id يعرّف جلسة الدخول عبر تجديد التوكن. راجعنا كذلك [changelog](https://supabase.com/changelog)؛ لم تُرقَّ اعتماديات التطبيق.

## حدود الدليل

GoTrue وPostgreSQL وPostgREST محلية فقط بحسابات صناعية. profile/Family bootstrap ما زال schema اختبار منفصلًا؛ ليس اعتمادًا لمخطط Production أو Realtime. اختبارات fault injection تستخدم جلسات موقعة صناعيًا مع حارس Staff الحقيقي، ولا تستبدل Security بتقييم permissive.

لا وعد باكتشاف revoke لحظيًا: polling/visibility والطلب التالي يفحصان الصلاحيات وفق الجسر الحالي، ونافذة revoke بعد آخر فحص وقبل COMMIT لم تتغير. لا نكشف تغيرًا سُحب ثم أُعيد بالكامل بين فحصين دون evidence من السيرفر.

App endpoint ما زال null. لا Cloud أو deployment أو Gift sends أو grants. عقد VIP مغلق، وVIP grant adapter لم يُنفَّذ. مشكلة banner cropping ما زالت final polish item.

## ملاحظات التحقق أثناء التطوير

- أصلحنا محدد checkbox الهدية في الاختبار ليشمل الرمز بجانب الاسم.
- route.fetch في Playwright أسقط Fetch Metadata في مسار الرد المؤخر، فرفضه حارس المصدر بـ403. أصبحت طلبات الحقن تمرر Origin المحلي صراحة وتتحقق من 200 قبل تأخير الرد؛ الحارس نفسه لم يتغير.
- اختبار مقارنة كل الحقول كشف اختيار نوع الجائزة التالية الذي كان يعود إلى Coins؛ انتقلت هذه الحالة إلى snapshot المحرر أيضًا.
- انتظار إعادة تحميل الصفحة يتحمل فترة عدم تهيئة observer الخاص بالاختبار.
- حدث timeout واحد أثناء initdb المحلي؛ أُعيد التشغيل منفردًا مع نفس timeout وحارس runtime بدون تغيير.

## نتيجة الاختبارات

- **20/20** حالة عبر GoTrue v2.197.0 الحقيقي وPostgREST وPostgreSQL محليًا. منها تجديد يدوي وآلي والمسودة dirty، الاحتفاظ بكل حقول النموذج وReceiver VIP، جلسة جديدة لنفس الحساب، logout وتبديل الحساب، revoke/regrant، وتأخر رد حفظ نجح مع بقاء 409 عند retry.
- **15/15** سيناريو browser إضافي بجلسات موقعة صناعيًا وحارس Staff الحقيقي: outage واستعادة مشروطة، اختيار أسبوع/Gift override غير مكتمل، رد صلاحيات قديم ناجح يصل بعد سحب الصلاحية، تعارض pool مستقل عن revision، وتأخر workspace/save وتبديل المستخدم.
- **41/41** Node test entries: 6 حالات continuity، 14 HTTP entries (13 سلوكًا مع parent)، و21 اختبارًا للعرض/model.
- EN وAR عند 320 / 390 / 1280، بلا horizontal overflow. هذه viewport tests على Edge Desktop وليست أجهزة هواتف فعلية.
- أخطاء JavaScript وطلبات المتصفح الخارجية: صفر في مجموعتي المتصفح. grants: صفر في تشغيل GoTrue.

الأدلة:
- [Real Auth results](evidence/draft-refresh-2026-10-12/full-auth/results.json)
- [Fault injection browser results](evidence/draft-refresh-2026-10-12/regression/browser-results.json)
- [HTTP results](evidence/draft-refresh-2026-10-12/regression/http-results.json)
- [المسودة بعد التجديد اليدوي](evidence/draft-refresh-2026-10-12/full-auth/screenshots/dirty-after-manual-refresh.png)
- [التعارض مع الاحتفاظ بالتعديلات](evidence/draft-refresh-2026-10-12/full-auth/screenshots/retained-conflict.png)
- [Arabic 390](evidence/draft-refresh-2026-10-12/full-auth/screenshots/editor-ar-390.png)
- [Validation/build/scope](evidence/draft-refresh-2026-10-12/validation.json)
- [Exact files and SHA-256](evidence/draft-refresh-2026-10-12/manifest.json)

Branch: `codex/weekly-gift-continuation`. Base: `3aad114eb58901137521a5d4f1426388aa85b443`.
Checkpoint commit is identified by local tag `codex/competition-draft-refresh-local-20261012` (resolve with `git rev-parse codex/competition-draft-refresh-local-20261012`). No push/deploy.
