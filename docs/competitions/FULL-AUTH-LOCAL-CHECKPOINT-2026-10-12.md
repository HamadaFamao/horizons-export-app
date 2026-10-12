# FAMO — Full local Supabase Auth / Competition Admin
Date: 2026-10-12

هذا checkpoint لاختبار دورة Email/Password وJWT والجلسة وتجديدها والخروج عبر **GoTrue حقيقي محليًا**، وربطها بواجهة Competition Admin وAuthContext وProtectedRoute الفعليين. لا يعني تشغيل كل خدمات Supabase أو اعتماد إعدادات Production.

## تعديلان وُضّحا قبل التنفيذ

1. **قراءة عائلة التجديد في جسر Security المحلي.** GoTrue v2.197.0 يرفض إعادة استخدام refresh token قديم، ويضع revoked=true لعائلته، لكنه يحتفظ بصف auth.sessions. الاختبار قبل التعديل أثبت أن فحص صف الجلسة وحده يرجع 200 للـaccess token الساري. أصبح الجسر يشترط وجود auth.refresh_tokens لنفس session_id مع revoked=false، بالإضافة للتوقيع والهوية ووقت انتهاء JWT وnot_after. الفحص في بداية transaction وقبل COMMIT؛ لا يقرأ قيمة refresh token ولا يعدّل Auth. [Counterexample](evidence/full-auth-2026-10-12/refresh-reuse-before-fix.json).

2. **ترتيب خروج AuthContext.** الكود كان يمسح sb-* من storage قبل supabase.auth.signOut(). الـSDK 2.43.1 يقرأ التوكن من storage لإرسال logout، لذلك خرج المستخدم من الواجهة دون وصول طلب الإلغاء إلى GoTrue؛ التوكن القديم ظل يرجع 200. انتقل تنظيف storage إلى ما بعد استدعاء SDK. [Counterexample](evidence/full-auth-2026-10-12/logout-before-fix.json).

النسختان محليتان للمراجعة. التغيير الثاني يمس AuthContext المشترك إذا دُمج مستقبلًا؛ لم يُنشر. لم تتغير دوال Gift/Staff أو ACL/RLS التشغيلية أو عقد VIP أو foundation migration. لم تتغير قيود loopback/competition_test ولم تُنتحل service_role.

## البيئة وحدود البيانات

- صورة GoTrue v2.197.0 الرسمية مقفلة بـSHA-256، وPostgREST v13.0.7 بصورة مقفلة كذلك؛ digests في results.json.
- PostgreSQL 17.11 Windows: cluster مؤقت جديد لكل تشغيل، يسمع على 127.0.0.1 فقط. Docker يتصل عبر host.docker.internal، وقد تحققنا أن inet_server_addr() داخل PostgreSQL يظل 127.0.0.1.
- GoTrue ينفذ 75 migration رسمية. الحسابات تُنشأ عبر /signup، والجلسات والتوكنات عبر GoTrue؛ لا إدخال يدوي لصفوف auth.users أو sessions أو refresh_tokens في هذه المجموعة.
- كلمات السر ومفتاح ES256 عشوائية لكل تشغيل؛ لا توكن أو private key يُحفظ في الدليل. منافذ الحاويات منشورة على 127.0.0.1 فقط.
- إعداد autoconfirm مفعل للحسابات المحلية فقط؛ لا SMTP أو OAuth خارجي. JWT=120 ثانية وreuse interval=1 ثانية لتسريع الحالات؛ ليست توصية لإعداد Production.
- تعريفات Security المؤرشفة وحارس Staff تُحمّل بفحوص predecessors المعتادة. يُحذف من نص fixture فقط bootstrap Auth المختصر، لأن GoTrue أنشأ المخطط الحقيقي بالفعل؛ دوال public/famo_private لا يعاد اختراعها.
- AuthContext وProtectedRoute وCompetitionAdminSessionBridge وAdminCompetitions الفعلية تعمل في browser entry منفصل. Supabase SDK الفعلي 2.30.0 / gotrue-js 2.43.1، دون ترقية اعتماديات التطبيق.
- حسابات الاختبار وملفاتها الشخصية والأدوار صناعية. profile/Family bootstrap له schema اختبار مستقل عبر PostgREST الحقيقي، SELECT فقط وRLS لصاحب الصف. ليس نسخة أو اعتمادًا لـv_user_profile_with_wallet في الهدف. لا يُستعمل هذا read model لمنح صلاحيات Competition؛ الحارس الحقيقي يقرأ public Staff authority.
- Realtime/Family delivery وOAuth/MFA وJWKS rotation ليست ضمن الدليل. لا استدعاء لأي مشروع Cloud أو بيانات/حساب حقيقي.

## الأدلة

النتيجة النهائية: **18/18 full-provider cases، و35/35 HTTP + presentation regressions، و11/11 synthetic browser regressions**. الستة layouts بلا overflow، ولا طلبات متصفح خارجية أو JavaScript runtime errors. Build وscoped lint نجحا. فشل Security التاريخي المنفصل موضح أدناه.

نتائج التشغيل النهائي والصور: [results.json](evidence/full-auth-2026-10-12/results.json) و[test-output.txt](evidence/full-auth-2026-10-12/test-output.txt).
الفحوص الإضافية والبناء وحماية الملفات: [validation.json](evidence/full-auth-2026-10-12/validation.json).
الملفات الدقيقة وSHA-256: [manifest.json](evidence/full-auth-2026-10-12/manifest.json).

المصفوفة تشمل:
- كلمة مرور صحيحة وخاطئة؛ جلسة GoTrue فعلية؛ منع ترقية الصلاحية عبر user_metadata.
- refresh يدوي وآلي داخل المتصفح؛ بقاء session_id وتدوير refresh token؛ استعادة جلسة محفوظة بعد reload مع getUser جديد.
- تجاهل رد تجديد ناجح ثم retry للـparent؛ ليس قطع socket فعليًا، بل فقد الرد عند حد العميل.
- اكتشاف إعادة استخدام ancestor خارج grace، ورفض access في الجسر بعد إلغاء العائلة.
- logout عبر GoTrue وعبر زر AuthContext؛ رفض access القديم وتجديده بعد الإلغاء الناجح.
- logout أثناء قفل حفظ حقيقي: التعديل يرجع rollback قبل COMMIT.
- انتهاء JWT فعلي حسب ساعة النظام مع بقاء صف الجلسة؛ refresh يعيد وصولًا صالحًا.
- editor / viewer / ordinary؛ سحب Staff permission ثم refresh؛ منع write والاحتفاظ بالعرض فقط.
- Admin save حقيقي، وقياسات EN/AR عند 320/390/1280، ومنع طلبات المتصفح الخارجية.

صور:
- [English 390](evidence/full-auth-2026-10-12/screenshots/editor-en-390.png)
- [Arabic 390](evidence/full-auth-2026-10-12/screenshots/editor-ar-390.png)
- [Viewer 1280](evidence/full-auth-2026-10-12/screenshots/viewer-1280.png)

اختبار Security الأوسع tests/security-phase4/consumers.mjs توقف عند فحص LiveRoomPage: يحتوي v_user_profile_with_wallet. تحققنا أن الملف مطابق لـHEAD وأن المرجع موجود قبله؛ فشل سابق خارج هذا النطاق، ولم نعدّ المجموعة ناجحة أو نعدّل الملف.

## ما لا يزال يحتاج اعتماد Security قبل هدف حقيقي

- اعتماد قراءة محدودة لـauth.sessions(id,user_id,not_after) وauth.refresh_tokens(session_id,revoked)، ومطابقة هذا العقد مع إصدار Auth وسياساته في الهدف. لا يحتاج الجسر قراءة نصوص التوكنات.
- دور backend بأقل صلاحيات؛ competition_test مالك قاعدة اختبار فقط. لا صلاحية Auth table جديدة للعملاء.
- إعداد issuer/JWKS موثوق، ودوران المفاتيح، وسياسات MFA/OAuth/timebox/inactivity الفعلية. التحقق الحالي لا يدعي تنفيذها جميعًا.
- لا يوجد قفل يسلسل revoke حتى لحظة COMMIT: revoke بعد آخر فحص يظل نافذة معروفة؛ الطلب التالي يعيد التحقق.
- الخروج مع انقطاع الشبكة ما زال يستطيع تنظيف الجلسة محليًا دون ضمان إلغاء السيرفر؛ نجاح إلغاء GoTrue يحتاج ردًا ناجحًا. لم نخترع queue للإلغاء أو نعدّل السياسة العامة بصمت.
- السياسة المحافظة السابقة تعيد تحميل محرر Competition عند تبديل access token، وقد تمحو تعديلًا غير محفوظ. حفظ المسودة عبر التجديد ليس مثبتًا بهذا checkpoint ولا يُدّعى هنا.
- App endpoint ما زال null. واجهة Staff لتعديل الصلاحيات، الربط بالكتالوج الحقيقي، النشر، finalization، الجوائز وVIP adapter مستقلة.

FULL SUPABASE AUTH EMAIL/PASSWORD LIFECYCLE = LOCAL PROVIDER TESTED
PRODUCTION ENDPOINT = NOT CONNECTED
VIP COMPETITION REWARD CONTRACT = CLOSED
VIP GRANT ADAPTER = NOT IMPLEMENTED YET
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

## إعادة التشغيل والنسخة

اضبط COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER كما في tests/competitions/README.md. يجب أن يكون Docker Desktop شغالًا، والصورتان المقفلتان محملتين. ثم:

```powershell
node tests/competitions/full-auth-browser.mjs
```

البرنامج لا يقبل DATABASE_URL ولا مشروعًا مربوطًا؛ يغلق حاوياته وقاعدة بياناته ويحذف مسار runtime المملوك له بعد التشغيل. preview الموجود على 4178 لا يتغير.

Parent: 6f93dfb4dd529cbe086c2656dafb9689ec11f86e
Branch: codex/weekly-gift-continuation
Tag: codex/competition-full-auth-local-20261012
Commit: resolves through the tag; exact file list in manifest.json.
No deployment, push, Cloud migration, real Gift send, or reward grant.

مراجع: [Supabase sessions](https://supabase.com/docs/guides/auth/sessions)، [refreshSession](https://supabase.com/docs/reference/javascript/auth-refreshsession)، [GoTrue v2.197.0](https://github.com/supabase/auth/releases/tag/v2.197.0)، [pinned refresh-token model](https://github.com/supabase/auth/blob/v2.197.0/internal/models/refresh_token.go).
