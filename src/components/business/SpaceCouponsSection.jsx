import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Lock, Plus, Ticket, Trash2, UserPlus, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  deleteBusinessPageCoupon,
  listBusinessPageCoupons,
  upsertBusinessPageCoupon,
} from '@/lib/phase6Service';

const EMPTY_COUPON = {
  id: '',
  title: '',
  discount_label: '',
  code: '',
  description: '',
  expires_at: '',
  followers_only: true,
};

export default function SpaceCouponsSection({
  page,
  canManage = false,
  isAr = false,
  onFollowToUnlock,
}) {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_COUPON);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const load = useCallback(async () => {
    if (!page?.id) return;
    setLoading(true);
    try {
      const rows = await listBusinessPageCoupons(page.id);
      setCoupons(rows);
    } catch {
      setCoupons([]);
    } finally {
      setLoading(false);
    }
  }, [page?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!page?.id || form.title.trim().length < 2 || form.code.trim().length < 2) return;
    setSaving(true);
    try {
      await upsertBusinessPageCoupon(page.id, {
        id: form.id || undefined,
        title: form.title.trim(),
        discount_label: form.discount_label.trim() || null,
        code: form.code.trim().toUpperCase(),
        description: form.description.trim() || null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        followers_only: Boolean(form.followers_only),
        is_active: true,
      });
      toast({ title: isAr ? 'تم حفظ الكوبون' : 'Coupon saved' });
      setFormOpen(false);
      setForm(EMPTY_COUPON);
      await load();
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحفظ' : 'Save failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!id || busyId) return;
    setBusyId(id);
    try {
      await deleteBusinessPageCoupon(id);
      toast({ title: isAr ? 'تم حذف الكوبون' : 'Coupon removed' });
      await load();
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحذف' : 'Delete failed', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const copyCode = async (c) => {
    if (!c?.code) return;
    try {
      await navigator.clipboard.writeText(c.code);
      setCopiedId(c.id);
      toast({ title: isAr ? 'تم نسخ كود الخصم' : 'Coupon code copied' });
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Ticket className="w-4 h-4 text-fuchsia-500" />
            <span>{isAr ? 'العروض وكوبونات المتابعين' : 'Follower Perks & Coupons'}</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-white/55">
            {isAr ? 'خصومات ومزايا حصرية لمتابعي المساحة.' : 'Exclusive discounts unlocked for Space followers.'}
          </p>
        </div>

        {canManage && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setForm(EMPTY_COUPON);
              setFormOpen((v) => !v);
            }}
            className="bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-bold text-xs"
          >
            <Plus className="w-3.5 h-3.5 me-1" />
            {isAr ? 'إضافة كوبون' : 'Add Coupon'}
          </Button>
        )}
      </div>

      {canManage && formOpen && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-fuchsia-300/70 bg-fuchsia-50/40 p-3.5 space-y-2.5 text-xs dark:border-fuchsia-500/30 dark:bg-fuchsia-950/15"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              required
              minLength={2}
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder={isAr ? 'عنوان العرض (مثال: خصم القهوة) *' : 'Offer Title *'}
              className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
            />
            <Input
              value={form.discount_label}
              onChange={(e) => setForm((p) => ({ ...p, discount_label: e.target.value }))}
              placeholder={isAr ? 'قيمة الخصم (مثال: 20% أو مجاني)' : 'Discount (e.g. 20% OFF)'}
              className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
            />
            <Input
              required
              minLength={2}
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
              dir="ltr"
              placeholder={isAr ? 'كود الخصم (FAMO20) *' : 'CODE (FAMO20) *'}
              className="bg-white border-slate-200 font-mono uppercase dark:bg-white/5 dark:border-white/15"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
            <input
              type="date"
              value={form.expires_at}
              onChange={(e) => setForm((p) => ({ ...p, expires_at: e.target.value }))}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#171a26] dark:text-white"
            />
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.followers_only}
                onChange={(e) => setForm((p) => ({ ...p, followers_only: e.target.checked }))}
                className="accent-fuchsia-600"
              />
              <span>{isAr ? 'يُكشف الكود للمتابعين فقط' : 'Unlock code for followers only'}</span>
            </label>
          </div>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder={isAr ? 'شروط أو تفاصيل العرض...' : 'Terms or offer details...'}
            className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs outline-none focus:border-fuchsia-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setFormOpen(false)}>
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" size="sm" disabled={saving} className="bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-bold">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />}
              {isAr ? 'حفظ الكوبون' : 'Save Coupon'}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-fuchsia-500" />
        </div>
      ) : coupons.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/55">
          {isAr ? 'لا توجد كوبونات مفعّلة حالياً.' : 'No active coupons available right now.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {coupons.map((c) => (
            <article
              key={c.id}
              className="rounded-2xl border border-dashed border-fuchsia-300 bg-gradient-to-br from-fuchsia-50/60 via-white to-amber-50/50 p-3.5 space-y-2.5 dark:border-fuchsia-500/35 dark:from-fuchsia-950/20 dark:via-[#141724] dark:to-amber-950/15"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  {c.discount_label && (
                    <span className="inline-block rounded-full bg-fuchsia-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white mb-1">
                      {c.discount_label}
                    </span>
                  )}
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">{c.title}</h4>
                </div>
                {canManage && (
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => handleDelete(c.id)}
                    className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                    title={isAr ? 'حذف' : 'Delete'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {c.description && <p className="text-xs text-slate-600 dark:text-white/75">{c.description}</p>}

              {c.is_unlocked && c.code ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-fuchsia-300 bg-white px-3 py-2 dark:border-fuchsia-500/40 dark:bg-black/30">
                  <code className="font-mono font-extrabold text-xs tracking-wider text-fuchsia-700 dark:text-fuchsia-300" dir="ltr">
                    {c.code}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyCode(c)}
                    className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-500/15 px-2.5 py-1 text-[11px] font-bold text-fuchsia-700 hover:bg-fuchsia-500/25 dark:text-fuchsia-200"
                  >
                    {copiedId === c.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === c.id ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ' : 'Copy')}</span>
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={async () => {
                    await onFollowToUnlock?.();
                    await load();
                  }}
                  className="w-full bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-bold text-xs"
                >
                  <Lock className="w-3.5 h-3.5 me-1.5" />
                  <UserPlus className="w-3.5 h-3.5 me-1" />
                  <span>{isAr ? 'تابع المساحة لكشف الكود' : 'Follow Space to Unlock Code'}</span>
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
