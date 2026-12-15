import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, Building2, Check, Coins, ExternalLink, Loader2, Shield, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import {
  acceptBusinessPageTransferInvite,
  declineBusinessPageTransferInvite,
  listMyBusinessPageTransfers,
} from '@/lib/phase6Service';

export default function SpaceTransferInboxBanner({ pageId = null, isAr = false, onResolved }) {
  const { user } = useAuth();
  const { balance: walletCoins, fetchWalletData } = useCoins();
  const [incoming, setIncoming] = useState([]);
  const [selected, setSelected] = useState(null);
  const [keepMod, setKeepMod] = useState(true);
  const [modRole, setModRole] = useState('editor');
  const [perms, setPerms] = useState({
    canPublish: true,
    canReplyMessages: true,
    canViewAnalytics: true,
    canEditPage: true,
  });
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    if (!user?.id) {
      setIncoming([]);
      return;
    }
    try {
      const rows = await listMyBusinessPageTransfers(pageId);
      setIncoming(
        rows.filter((tr) => tr.status === 'pending' && String(tr.to_user_id) === String(user.id))
      );
    } catch {
      setIncoming([]);
    }
  }, [user?.id, pageId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user?.id || incoming.length === 0) return null;

  const handleDecline = async (tr) => {
    if (busyId) return;
    setBusyId(tr.id);
    try {
      await declineBusinessPageTransferInvite(tr.id);
      toast({ title: isAr ? 'تم رفض دعوة نقل الملكية' : 'Transfer invite declined' });
      await load();
      onResolved?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر رفض الدعوة' : 'Could not decline invite',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptConfirm = async () => {
    if (!selected || busyId) return;
    setBusyId(selected.id);
    try {
      await acceptBusinessPageTransferInvite({
        transferId: selected.id,
        keepPreviousOwner: keepMod,
        modRole,
        canPublish: perms.canPublish,
        canReplyMessages: perms.canReplyMessages,
        canViewAnalytics: perms.canViewAnalytics,
        canEditPage: perms.canEditPage,
      });
      toast({
        title: isAr ? 'تم استلام ملكية المساحة بنجاح!' : 'Space ownership transferred!',
        description: selected.price_coins > 0
          ? isAr
            ? `تم خصم ${Number(selected.price_coins).toLocaleString()} عملة وإضافة ${Number(selected.price_coins).toLocaleString()} جوهرة لمحفظة المصمم.`
            : `${Number(selected.price_coins).toLocaleString()} Coins paid → ${Number(selected.price_coins).toLocaleString()} Gems credited to designer (0% fee).`
          : undefined,
      });
      setSelected(null);
      await load();
      await fetchWalletData?.();
      onResolved?.();
    } catch (err) {
      const errCode = err?.code || err?.message;
      const isShort = errCode === 'insufficient_coins';
      const isLockedCreator = errCode === 'approved_creator_page_non_transferable';
      if (isLockedCreator) {
        setSelected(null);
        await load();
      }
      toast({
        title: isShort
          ? isAr ? 'رصيد عملات فامو غير كافٍ' : 'Insufficient Famo Coins'
          : isLockedCreator
          ? isAr ? 'لا يمكن نقل ملكية صفحة إبداعية معتمدة' : 'Approved Creator Space Is Non-Transferable'
          : isAr ? 'تعذر إتمام نقل الملكية' : 'Transfer failed',
        description: isShort
          ? isAr
            ? `المطلوب: ${Number(err.requiredCoins || selected.price_coins).toLocaleString()} عملة — المتاح: ${Number(err.currentCoins || 0).toLocaleString()} عملة.`
            : `Required: ${Number(err.requiredCoins || selected.price_coins).toLocaleString()} Coins — Available: ${Number(err.currentCoins || 0).toLocaleString()}.`
          : isLockedCreator
          ? isAr
            ? 'تم اعتماد هذه الصفحة كصفحة محتوى إبداعي، لذلك تم إلغاء طلب نقل الملكية.'
            : 'This page was approved as a Creative Space and can no longer be transferred.'
          : err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="space-y-2.5">
        {incoming.map((tr) => (
          <div
            key={tr.id}
            className="rounded-2xl border border-amber-400/70 bg-gradient-to-r from-amber-50 via-white to-orange-50 p-3.5 shadow-sm dark:border-amber-400/45 dark:from-amber-950/35 dark:via-[#111420] dark:to-orange-950/25"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="h-11 w-11 rounded-xl border border-amber-300/60 bg-white overflow-hidden shrink-0 flex items-center justify-center dark:bg-slate-900">
                  {tr.page?.logo_url ? (
                    <img src={tr.page.logo_url} alt={tr.page.name} className="h-full w-full object-cover" />
                  ) : (
                    <Building2 className="w-5 h-5 text-amber-500" />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:text-amber-200">
                      <ArrowRightLeft className="w-3 h-3" />
                      {isAr ? 'دعوة استلام ملكية مساحة' : 'Space Ownership Invite'}
                    </span>
                    <strong className="text-sm text-slate-900 dark:text-white truncate">{tr.page?.name}</strong>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-white/75">
                    {isAr
                      ? `من: ${tr.from_profile?.name || 'المالك'} — المقابل المطلوب: `
                      : `From: ${tr.from_profile?.name || 'Owner'} — Amount: `}
                    <strong className="text-amber-700 dark:text-amber-300">
                      {tr.price_coins > 0
                        ? `${Number(tr.price_coins).toLocaleString()} ${isAr ? 'كوينز ← يستلم المصمم جواهر (0% عمولة)' : 'Coins → Gems to designer (0% fee)'}`
                        : isAr ? 'نقل مجاني (0 عملة)' : 'Free (0 Coins)'}
                    </strong>
                  </p>
                  {tr.note && (
                    <p className="text-[11px] italic text-slate-500 dark:text-white/60">"{tr.note}"</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  to={`/business/${tr.page?.slug || tr.page_id}`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/20 dark:bg-white/10 dark:text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isAr ? 'معاينة الصفحة' : 'Preview Space'}</span>
                </Link>
                <Button
                  type="button"
                  size="sm"
                  disabled={busyId === tr.id}
                  onClick={() => {
                    void fetchWalletData?.();
                    setKeepMod(true);
                    setModRole('editor');
                    setPerms({
                      canPublish: true,
                      canReplyMessages: true,
                      canViewAnalytics: true,
                      canEditPage: true,
                    });
                    setSelected(tr);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                >
                  <Check className="w-3.5 h-3.5 me-1" />
                  {isAr ? 'مراجعة وقبول' : 'Review & Accept'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyId === tr.id}
                  onClick={() => handleDecline(tr)}
                  className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/30 text-xs"
                >
                  <X className="w-3.5 h-3.5 me-1" />
                  {isAr ? 'رفض' : 'Decline'}
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={Boolean(selected)} onOpenChange={(o) => { if (!o) setSelected(null); }}>
        <DialogContent
          dir={isAr ? 'rtl' : 'ltr'}
          className="max-w-md w-[95vw] bg-white border border-slate-200 text-slate-900 p-5 dark:bg-[#0f111a] dark:border-white/15 dark:text-white"
        >
          <DialogHeader className="rtl:ps-8 ltr:pe-8">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Coins className="w-5 h-5 text-amber-500" />
              <span>{isAr ? 'تأكيد استلام ملكية المساحة' : 'Confirm Ownership Transfer'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-white/65">
              {selected && (
                isAr
                  ? `المساحة: ${selected.page?.name} — المبلغ: ${selected.price_coins > 0 ? `${Number(selected.price_coins).toLocaleString()} عملة فامو` : 'مجاناً'}`
                  : `Space: ${selected.page?.name} — Amount: ${selected.price_coins > 0 ? `${Number(selected.price_coins).toLocaleString()} Famo Coins` : 'Free'}`
              )}
            </DialogDescription>
          </DialogHeader>

          {selected && (
            <div className="space-y-4 text-xs">
              {selected.price_coins > 0 && (
                <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 flex flex-wrap items-center justify-between gap-2 dark:border-amber-500/35 dark:bg-amber-950/20">
                  <div>
                    <div className="text-[11px] text-slate-600 dark:text-white/70">
                      {isAr ? 'رصيدك المتاح حالياً:' : 'Your Wallet Coins:'}
                    </div>
                    <div
                      className={`text-sm font-extrabold ${
                        Number(walletCoins || 0) >= Number(selected.price_coins || 0)
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {Number(walletCoins || 0).toLocaleString()} {isAr ? 'كوينز' : 'Coins'}
                    </div>
                  </div>
                  {Number(walletCoins || 0) < Number(selected.price_coins || 0) && (
                    <Link
                      to="/coins"
                      className="rounded-lg bg-amber-500 hover:bg-amber-600 px-3 py-1.5 text-[11px] font-extrabold text-slate-950"
                    >
                      {isAr ? 'شحن كوينز' : 'Top Up Coins'}
                    </Link>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-sky-500" />
                  <span>
                    {isAr
                      ? `وضع المصمم/المالك السابق (${selected.from_profile?.name || ''}) بعد النقل:`
                      : `Previous designer (${selected.from_profile?.name || ''}) access after transfer:`}
                  </span>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="keepPrevDesigner"
                    checked={keepMod}
                    onChange={() => setKeepMod(true)}
                    className="accent-amber-500"
                  />
                  <span>{isAr ? 'إبقاء المصمم كمشرف بالصلاحيات التالية' : 'Keep designer as a team member'}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="keepPrevDesigner"
                    checked={!keepMod}
                    onChange={() => setKeepMod(false)}
                    className="accent-amber-500"
                  />
                  <span className="text-rose-700 dark:text-rose-300 font-semibold">
                    {isAr ? 'إخراج المصمم تماماً بعد استلام الملكية' : 'Remove previous designer completely'}
                  </span>
                </label>

                {keepMod && (
                  <div className="pt-2 space-y-2 border-t border-slate-200 dark:border-white/10">
                    <select
                      value={modRole}
                      onChange={(e) => setModRole(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#171a26] dark:text-white"
                    >
                      <option value="editor">{isAr ? 'محرر (محتوى وتعديل)' : 'Editor'}</option>
                      <option value="moderator">{isAr ? 'مشرف' : 'Moderator'}</option>
                      <option value="admin">{isAr ? 'مدير كامل الصلاحيات' : 'Admin (Full)'}</option>
                    </select>
                    {modRole !== 'admin' && (
                      <div className="flex flex-wrap gap-3">
                        {[
                          { k: 'canPublish', label: isAr ? 'النشر' : 'Publish' },
                          { k: 'canReplyMessages', label: isAr ? 'الرسائل' : 'Messages' },
                          { k: 'canViewAnalytics', label: isAr ? 'الإحصائيات' : 'Analytics' },
                          { k: 'canEditPage', label: isAr ? 'التعديل' : 'Edit Page' },
                        ].map((opt) => (
                          <label key={opt.k} className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={perms[opt.k]}
                              onChange={(e) => setPerms((p) => ({ ...p, [opt.k]: e.target.checked }))}
                              className="accent-amber-500"
                            />
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelected(null)}
                  className="border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={handleAcceptConfirm}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  {busyId === selected.id && <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />}
                  {selected.price_coins > 0
                    ? isAr
                      ? `دفع ${Number(selected.price_coins).toLocaleString()} عملة ونقل الملكية`
                      : `Pay ${Number(selected.price_coins).toLocaleString()} Coins & Accept`
                    : isAr
                      ? 'تأكيد واستلام الملكية'
                      : 'Confirm Transfer'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
