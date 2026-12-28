import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  clientRespondDelegation,
  getDelegationInvitePreview,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';

export default function InlineDelegationActionCard({ inviteToken, onActionDone = null }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let active = true;
    if (!inviteToken) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    setLoadError('');
    getDelegationInvitePreview(inviteToken)
      .then((res) => {
        if (!active) return;
        setPreview(res?.delegation || res || null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || '');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [inviteToken]);

  const scopeLabel = (key) => {
    if (key === 'manage_campaigns') return isAr ? 'إدارة الحملات' : 'Manage Campaigns';
    if (key === 'publish_posts') return isAr ? 'نشر منشورات الصفحة' : 'Publish Posts';
    if (key === 'view_analytics') return isAr ? 'عرض التحليلات' : 'View Analytics';
    return key;
  };

  const handleDecision = async (decision) => {
    setBusy(decision);
    try {
      await clientRespondDelegation({ inviteToken, decision });
      setPreview((prev) => ({
        ...(prev || {}),
        status: decision === 'accept' ? 'active' : 'declined',
      }));
      toast({
        title:
          decision === 'accept'
            ? isAr
              ? 'تم قبول التفويض بنجاح'
              : 'Delegation approved'
            : isAr
            ? 'تم رفض طلب التفويض'
            : 'Delegation declined',
      });
      onActionDone?.(decision);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusy('');
    }
  };

  if (!inviteToken) return null;

  if (loading) {
    return (
      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-800 flex items-center gap-2">
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span>{isAr ? 'جارٍ تحميل تفاصيل طلب التفويض...' : 'Loading delegation request...'}</span>
      </div>
    );
  }

  if (loadError || !preview) {
    return (
      <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-600">
          {isAr ? 'افتح مركز الإعلانات لمراجعة طلب التفويض.' : 'Open Ads Center to review this delegation request.'}
        </span>
        <Link
          to={`/ads?tab=delegations&delegate=${encodeURIComponent(inviteToken)}`}
          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
        >
          <ExternalLink className="w-3 h-3" />
          {isAr ? 'مراجعة الطلب' : 'Review Request'}
        </Link>
      </div>
    );
  }

  const agencyName = preview?.agency?.name || preview?.agency_name || (isAr ? 'وكالة إعلانات' : 'Ad Agency');
  const status = String(preview?.status || 'pending').toLowerCase();
  const scopes = preview?.scopes || {};
  const enabledScopes = Object.entries(scopes).filter(([, val]) => Boolean(val));

  return (
    <div
      dir={i18n.dir()}
      className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50/80 p-3 space-y-2.5 dark:border-amber-500/40 dark:bg-amber-950/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950 dark:text-amber-100">
          <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{agencyName}</span>
        </div>
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
            status === 'active'
              ? 'bg-emerald-100 text-emerald-800'
              : status === 'declined' || status === 'revoked'
              ? 'bg-rose-100 text-rose-800'
              : 'bg-amber-200/80 text-amber-950'
          }`}
        >
          {status === 'active'
            ? isAr ? 'مقبول' : 'Approved'
            : status === 'declined'
            ? isAr ? 'مرفوض' : 'Declined'
            : status === 'revoked'
            ? isAr ? 'ملغي' : 'Cancelled'
            : isAr ? 'بانتظار ردك' : 'Pending'}
        </span>
      </div>

      {enabledScopes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {enabledScopes.map(([key]) => (
            <span
              key={key}
              className="inline-flex rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:border-amber-700/40 dark:bg-slate-900 dark:text-amber-200"
            >
              {scopeLabel(key)}
            </span>
          ))}
        </div>
      )}

      {preview?.note && (
        <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
          {preview.note}
        </p>
      )}

      {status === 'pending' ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            disabled={Boolean(busy)}
            onClick={() => handleDecision('accept')}
            className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
          >
            {busy === 'accept' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 me-1" />
            )}
            {isAr ? 'قبول التفويض' : 'Accept Delegation'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(busy)}
            onClick={() => handleDecision('decline')}
            className="h-8 border-rose-200 text-rose-600 hover:bg-rose-50 text-xs bg-white"
          >
            {busy === 'decline' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
            ) : (
              <XCircle className="w-3.5 h-3.5 me-1" />
            )}
            {isAr ? 'رفض' : 'Decline'}
          </Button>
          <Link
            to={`/ads?tab=delegations&delegate=${encodeURIComponent(inviteToken)}`}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 hover:underline ms-auto"
          >
            <ExternalLink className="w-3 h-3" />
            {isAr ? 'تخصيص الصلاحيات' : 'Customize in Ads Center'}
          </Link>
        </div>
      ) : status === 'active' ? (
        <Link
          to="/ads?tab=delegations"
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
        >
          <ExternalLink className="w-3 h-3" />
          {isAr ? 'إدارة التفويض وبطاقات الترويج في مركز الإعلانات' : 'Manage delegation & Promo Cards in Ads Center'}
        </Link>
      ) : null}
    </div>
  );
}
