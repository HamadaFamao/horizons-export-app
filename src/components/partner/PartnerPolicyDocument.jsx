import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileCheck2,
  Globe,
  Layers,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  PARTNER_OFFER_TYPES,
  getPartnerPolicySpec,
  isArabicLocale,
} from '@/lib/agencyPoliciesRegistry';

const ACCENT_MAP = {
  indigo: {
    header: 'from-indigo-600 via-indigo-700 to-slate-900',
    badge: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200',
    card: 'border-indigo-200/80 bg-indigo-50/50 dark:border-indigo-900/70 dark:bg-indigo-950/30',
    text: 'text-indigo-700 dark:text-indigo-300',
    icon: Users,
  },
  amber: {
    header: 'from-amber-600 via-orange-600 to-slate-900',
    badge: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    card: 'border-amber-200/80 bg-amber-50/50 dark:border-amber-900/70 dark:bg-amber-950/30',
    text: 'text-amber-700 dark:text-amber-300',
    icon: Megaphone,
  },
  purple: {
    header: 'from-purple-600 via-fuchsia-700 to-slate-900',
    badge: 'border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-200',
    card: 'border-purple-200/80 bg-purple-50/50 dark:border-purple-900/70 dark:bg-purple-950/30',
    text: 'text-purple-700 dark:text-purple-300',
    icon: Layers,
  },
  emerald: {
    header: 'from-emerald-600 via-teal-700 to-slate-900',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
    card: 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/70 dark:bg-emerald-950/30',
    text: 'text-emerald-700 dark:text-emerald-300',
    icon: Store,
  },
  sky: {
    header: 'from-sky-600 via-cyan-700 to-slate-900',
    badge: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
    card: 'border-sky-200/80 bg-sky-50/50 dark:border-sky-900/70 dark:bg-sky-950/30',
    text: 'text-sky-700 dark:text-sky-300',
    icon: Globe,
  },
};

export function PartnerTypeBadge({ partnerType, locale = 'en', short = false }) {
  const spec = getPartnerPolicySpec(partnerType, { locale });
  const accent = ACCENT_MAP[spec.color] || ACCENT_MAP.indigo;
  const Icon = accent.icon || Building2;
  return (
    <Badge variant="outline" className={`gap-1 text-[11px] font-semibold ${accent.badge}`}>
      <Icon className="w-3 h-3" />
      {short ? spec.shortLabel : spec.label}
    </Badge>
  );
}

export default function PartnerPolicyDocument({
  partnerType = PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT,
  locale = 'en',
  liveConfig = {},
  payoutTiers = [],
  customTerms = {},
  offerTitle = null,
  recipientName = null,
  expiresAt = null,
  offerMode = 'new',
}) {
  const { t, i18n } = useTranslation();
  const ar = isArabicLocale(locale);
  const isEn = String(locale || 'en').toLowerCase().startsWith('en');
  const dir = typeof i18n.dir === 'function' ? i18n.dir(locale) : ar ? 'rtl' : 'ltr';
  const spec = getPartnerPolicySpec(partnerType, {
    locale,
    liveConfig,
    payoutTiers,
    customTerms,
  });
  const accent = ACCENT_MAP[spec.color] || ACCENT_MAP.indigo;
  const Icon = accent.icon || Building2;
  const customNote =
    customTerms && typeof customTerms === 'object' ? String(customTerms.note || '').trim() : '';
  const customRegion =
    customTerms && typeof customTerms === 'object' ? String(customTerms.region_code || '').trim() : '';
  const customCountries =
    customTerms && Array.isArray(customTerms.country_codes)
      ? customTerms.country_codes.filter(Boolean).join(', ')
      : '';

  return (
    <article
      dir={dir}
      className="w-full max-w-full min-w-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:shadow-none print:border-slate-300"
    >
      {/* Branded Brochure Header */}
      <div className={`min-w-0 bg-gradient-to-br ${accent.header} text-white p-4 sm:p-6 md:p-8`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/branding/famo-mark-approved-transparent.png"
              alt="FAMO"
              className="w-12 h-12 rounded-xl bg-white/10 p-1.5 object-contain border border-white/20"
            />
            <div>
              <div className="text-[11px] uppercase tracking-wider font-semibold text-white/80">
                {t('partnerOffer.docOfficialHeader', 'FAMO OFFICIAL PARTNER POLICY')}
              </div>
              <div className="text-sm font-medium text-white/90">{spec.badge}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-xs font-semibold">
            <Icon className="w-4 h-4" />
            <span>{spec.shortLabel}</span>
          </div>
        </div>

        <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold mt-5 leading-tight break-words">
          {offerTitle || t(`partnerOffer.type_${partnerType}`, spec.label)}
        </h1>
        <p className="text-sm md:text-base text-white/85 mt-2 max-w-3xl leading-relaxed break-words">
          {spec.subtitle}
        </p>

        {(recipientName || expiresAt || customRegion || customCountries) && (
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            {recipientName && (
              <span className="rounded-lg bg-white/15 px-3 py-1.5 border border-white/20">
                {t('partnerOffer.docPreparedFor', {
                  name: recipientName,
                  defaultValue: `Prepared for: ${recipientName}`,
                })}
              </span>
            )}
            {customRegion && (
              <span className="rounded-lg bg-white/15 px-3 py-1.5 border border-white/20">
                {t('partnerOffer.docRegion', {
                  region: customRegion,
                  defaultValue: `Region: ${customRegion}`,
                })}
              </span>
            )}
            {customCountries && (
              <span className="rounded-lg bg-white/15 px-3 py-1.5 border border-white/20" dir="ltr">
                {t('partnerOffer.docCountries', {
                  countries: customCountries,
                  defaultValue: `Countries: ${customCountries}`,
                })}
              </span>
            )}
            {expiresAt && (
              <span className="rounded-lg bg-white/15 px-3 py-1.5 border border-white/20">
                {t('partnerOffer.docValidUntil', {
                  date: new Date(expiresAt).toLocaleDateString(locale || 'en-US'),
                  defaultValue: `Valid until: ${new Date(expiresAt).toLocaleDateString('en-US')}`,
                })}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-7">
        {!ar && !isEn && (
          <div className="print:hidden rounded-lg border border-sky-200 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/30 px-3.5 py-2 text-xs text-sky-900 dark:text-sky-200">
            {t(
              'partnerOffer.docLegalEnglishNote',
              'Official policy clauses are presented in English for legal consistency. Use the language switcher above to translate the interface and form.'
            )}
          </div>
        )}
        {/* Executive Summary */}
        <section className={`min-w-0 rounded-xl border p-4 md:p-5 ${accent.card}`}>
          <p className="text-sm md:text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed break-words">
            {spec.summary}
          </p>
        </section>

        {/* Custom Admin Note (if included in offer) */}
        {customNote && (
          <section className="min-w-0 rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-800/80 dark:bg-amber-950/40 p-4 space-y-1">
            <h2 className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="min-w-0 break-words">{ar ? 'ملاحظات وشروط خاصة بهذا العرض' : 'Special Offer Notes & Custom Terms'}</span>
            </h2>
            <p className="text-sm text-amber-950 dark:text-amber-100 whitespace-pre-wrap leading-relaxed break-words">
              {customNote}
            </p>
          </section>
        )}

        {/* Commission Highlights */}
        <section className="min-w-0 space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 break-words">
            {t('partnerOffer.docCommissionsHeading', 'Commission & Financial Highlights')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 min-w-0">
            {spec.commissionHighlights.map((item, idx) => (
              <div
                key={idx}
                className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 break-words min-w-0">
                    {item.label}
                  </span>
                  {item.isCustom && (
                    <Badge
                      variant="outline"
                      className="text-[10px] border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-200 shrink-0"
                    >
                      {ar ? 'عرض خاص' : 'Custom'}
                    </Badge>
                  )}
                </div>
                <div className={`text-xl sm:text-2xl font-extrabold break-words ${accent.text}`}>
                  <bdi>{item.value}</bdi>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 break-words">{item.detail}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Tables (Payout Tiers / Daily Ad Rates / Bulk Tiers / Regional Overrides) */}
        {spec.tables.map((tbl, tIdx) => (
          <section key={tIdx} className="min-w-0 space-y-2.5 break-inside-avoid">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 break-words">{tbl.title}</h3>
            {tbl.rows.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                {ar
                  ? 'تُحدَّد الشرائح وفق الإعدادات الحية للمنصة عند التفعيل.'
                  : 'Tiers follow live platform configuration upon activation.'}
              </p>
            ) : (
              <>
                {/* Mobile stacked key-value cards */}
                <div className="sm:hidden print:hidden space-y-2.5 min-w-0">
                  {tbl.rows.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3 space-y-1.5"
                    >
                      {row.map((cell, cellIdx) => (
                        <div key={cellIdx} className="flex items-start justify-between gap-3 text-xs min-w-0">
                          <span className="text-slate-500 dark:text-slate-400 font-semibold shrink-0 max-w-[46%] break-words">
                            {tbl.columns[cellIdx]}
                          </span>
                          <span className="text-slate-900 dark:text-slate-100 font-bold text-end min-w-0 break-words">
                            <bdi>{cell}</bdi>
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                {/* Tablet / Desktop / Print table */}
                <div className="hidden sm:block print:block w-full max-w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200">
                      <tr>
                        {tbl.columns.map((col, cIdx) => (
                          <th
                            key={cIdx}
                            className="px-4 py-2.5 font-semibold text-start border-b border-slate-200 dark:border-slate-700"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {tbl.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="odd:bg-white even:bg-slate-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-950/40"
                        >
                          {row.map((cell, cellIdx) => (
                            <td
                              key={cellIdx}
                              className="px-4 py-2 text-slate-800 dark:text-slate-200 font-medium break-words"
                            >
                              <bdi>{cell}</bdi>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        ))}

        {/* Responsibilities & Terms */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 min-w-0">
          <section className="min-w-0 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 break-inside-avoid">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 min-w-0">
              <ShieldCheck className={`w-4 h-4 shrink-0 ${accent.text}`} />
              <span className="min-w-0 break-words">
                {t('partnerOffer.docResponsibilitiesHeading', 'Partner Responsibilities')}
              </span>
            </h3>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 min-w-0">
              {spec.responsibilities.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="min-w-0 flex-1 break-words leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="min-w-0 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 break-inside-avoid">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 min-w-0">
              <FileCheck2 className={`w-4 h-4 shrink-0 ${accent.text}`} />
              <span className="min-w-0 break-words">
                {t('partnerOffer.docTermsHeading', 'Terms & Conditions')}
              </span>
            </h3>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 min-w-0">
              {spec.termsAndConditions.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 shrink-0 mt-2" />
                  <span className="min-w-0 flex-1 break-words leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Prohibited Actions */}
        <section className="min-w-0 space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/40 dark:border-amber-900/70 dark:bg-amber-950/20 p-4 sm:p-5 break-inside-avoid">
          <h3 className="text-sm sm:text-base font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="min-w-0 break-words">
              {t('partnerOffer.docComplianceHeading', 'Compliance & Prohibited Actions')}
            </span>
          </h3>
          <ul className="space-y-1.5 text-sm text-amber-950/90 dark:text-amber-100/90 list-disc ps-5 min-w-0">
            {spec.prohibitedActions.map((item, idx) => (
              <li key={idx} className="break-words leading-relaxed">{item}</li>
            ))}
          </ul>
        </section>

        {/* Required Verification Documents */}
        <section className="min-w-0 space-y-2.5 break-inside-avoid">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
            {t('partnerOffer.docRequiredDocsHeading', 'Required Verification Documents')}
          </h3>
          {String(offerMode || 'new') === 'upgrade' ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/35 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">
                {ar
                  ? 'الهوية موثقة مسبقاً — لا حاجة لإعادة رفع صورة الهوية أو السيلفي المباشر لطلب الترقية / الدمج.'
                  : 'Identity Already Verified — No ID or Live Selfie Re-Upload Required for Upgrade / Merge.'}
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              {spec.requiredDocuments.map((doc) => (
                <div
                  key={doc.key}
                  className="min-w-0 flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs bg-slate-50/60 dark:bg-slate-950/40"
                >
                  <span className="min-w-0 flex-1 text-slate-800 dark:text-slate-200 font-medium break-words">{doc.label}</span>
                  <Badge
                    variant="outline"
                    className={
                      doc.required
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 shrink-0'
                        : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400 shrink-0'
                    }
                  >
                    {doc.required ? (ar ? 'إلزامي' : 'Required') : ar ? 'اختياري' : 'Optional'}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </section>

        <footer className="min-w-0 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 break-words">
          <span className="break-all">FAMO DIGITAL TALENT · https://getfamo.com</span>
          <span className="break-words">
            {ar
              ? 'وثيقة سياسات شراكة رسمية صادرة عن إدارة فامو'
              : 'Official Partner Policy Brochure issued by FAMO Administration'}
          </span>
        </footer>
      </div>
    </article>
  );
}
