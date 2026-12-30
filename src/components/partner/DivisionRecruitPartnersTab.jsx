import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  Search,
  Send,
  UserPlus,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { supabase } from '@/lib/supabaseClient';
import { regionalDivisionCreatePartnerOffer } from '@/lib/regionalDivisionService';

const PARTNER_OPTIONS = [
  { value: 'creator_management', en: 'Creator Family Agency', ar: 'وكالة مبدعين (عائلة)' },
  { value: 'ad_agency', en: 'Certified Ad Agency', ar: 'وكالة إعلانات معتمدة' },
  { value: 'hybrid', en: 'Full-Service Agency', ar: 'وكالة شاملة' },
  { value: 'recharge_agent', en: 'Certified Recharge Agent', ar: 'وكيل شحن معتمد' },
];

const STATUS_BADGE = {
  sent: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
  viewed: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200',
  submitted: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
  expired: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function DivisionRecruitPartnersTab({
  offers = [],
  divisionName = '',
  isAr = false,
  canRecruit = false,
  onCreated,
}) {
  const { toast } = useToast();
  const [partnerType, setPartnerType] = useState('creator_management');
  const [mode, setMode] = useState('open');
  const [recipientProfileId, setRecipientProfileId] = useState('');
  const [offerLang, setOfferLang] = useState('en');
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [lastLink, setLastLink] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [foundCandidate, setFoundCandidate] = useState(null);
  const [lookupError, setLookupError] = useState('');

  const handleLookupCandidate = async () => {
    const pid = Number(String(recipientProfileId || '').replace(/[^0-9]/g, ''));
    if (!Number.isInteger(pid) || pid <= 0) {
      setFoundCandidate(null);
      setLookupError(isAr ? 'أدخل رقم معرّف (#ID) صحيح' : 'Enter a valid numeric #ID');
      return;
    }
    setLookupLoading(true);
    setLookupError('');
    setFoundCandidate(null);
    try {
      const { data, error } = await supabase
        .from('v_user_profile_public')
        .select('id, profile_id, name, avatar_url, verified')
        .eq('profile_id', pid)
        .maybeSingle();
      if (error || !data) {
        setLookupError(isAr ? 'لم يتم العثور على مستخدم بهذا الرقم' : 'No user found with that #ID');
      } else {
        setFoundCandidate(data);
      }
    } catch {
      setLookupError(isAr ? 'تعذر البحث عن المرشح' : 'Failed to look up candidate');
    } finally {
      setLookupLoading(false);
    }
  };

  const typeLabel = (val) => {
    const found = PARTNER_OPTIONS.find((o) => o.value === val);
    return found ? (isAr ? found.ar : found.en) : val;
  };

  const statusLabel = (st) => {
    const map = {
      sent: isAr ? 'مُرسل' : 'Sent',
      viewed: isAr ? 'تم الفتح' : 'Viewed',
      submitted: isAr ? 'بانتظار الإدارة العليا' : 'Pending HQ Review',
      approved: isAr ? 'معتمد ومربوط تلقائياً' : 'Approved & Auto-Linked',
      rejected: isAr ? 'مطلوب تعديل' : 'Revision Requested',
      expired: isAr ? 'منتهي' : 'Expired',
      cancelled: isAr ? 'ملغى' : 'Cancelled',
    };
    return map[st] || st;
  };

  const handleCopy = async (url) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: isAr ? 'تم نسخ الرابط' : 'Link copied to clipboard' });
    } catch {
      toast({ title: isAr ? 'تعذر النسخ التلقائي' : 'Copy failed', description: url });
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!canRecruit || creating) return;
    if (mode === 'direct' && !String(recipientProfileId || '').replace(/[^0-9]/g, '')) {
      toast({
        variant: 'destructive',
        title: isAr ? 'أدخل رقم المعرّف (#ID)' : 'Recipient #ID is required',
      });
      return;
    }

    setCreating(true);
    try {
      const res = await regionalDivisionCreatePartnerOffer({
        partner_type: partnerType,
        recipient_profile_id:
          mode === 'direct' ? String(recipientProfileId).replace(/[^0-9]/g, '') : null,
        offer_language: offerLang,
        expires_days: 30,
        send_dm: mode === 'direct',
        note: note.trim() || null,
      });
      setLastLink(res?.invite_url || '');
      toast({
        title: isAr ? 'تم إنشاء رابط الاستقطاب بنجاح' : 'Recruitment link created',
        description:
          mode === 'direct'
            ? isAr
              ? 'تم إرسال الرابط مباشرة للمرشح. عند اعتماد الإدارة العليا سيُلتحق تلقائياً بإدارتك.'
              : 'Link sent to candidate. Once HQ approves, the partner auto-links to your division.'
            : isAr
              ? 'شارك الرابط مع المرشح؛ عند تعبئته واعتماد الإدارة سيُلتحق تلقائياً بإدارتك.'
              : 'Share this link; once submitted and approved by HQ, the partner auto-links to your division.',
      });
      setRecipientProfileId('');
      setFoundCandidate(null);
      setLookupError('');
      setNote('');
      await onCreated?.();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر إنشاء الرابط' : 'Failed to create recruitment link',
        description: err?.message,
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      {canRecruit && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/60 via-white to-white p-4 sm:p-5 space-y-4 dark:border-indigo-900/60 dark:from-indigo-950/30 dark:via-slate-900 dark:to-slate-900"
        >
          <div className="space-y-0.5 pb-3 border-b border-indigo-100 dark:border-indigo-900/40">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              {isAr
                ? 'استقطاب وكالة أو وكيل شحن جديد'
                : 'Recruit New Agency or Recharge Agent'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isAr
                ? `يتم إرسال الطلب مباشرة إلى الإدارة العليا للمراجعة والاعتماد، وفور القبول يُربط تلقائياً بإدارة "${divisionName}".`
                : `Applications go straight to HQ Admin for review & KYC approval, then auto-link to "${divisionName}" on approval.`}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'نوع الشريك المطلوب' : 'Partner Type'}
              </Label>
              <select
                value={partnerType}
                onChange={(e) => setPartnerType(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {PARTNER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isAr ? opt.ar : opt.en}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'طريقة الإرسال' : 'Invite Mode'}
              </Label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="open">
                  {isAr ? 'رابط مفتوح للمشاركة' : 'Shareable Open Link'}
                </option>
                <option value="direct">
                  {isAr ? 'إرسال مباشر لمستخدم (#ID)' : 'Direct Invite by User #ID'}
                </option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'لغة الوثيقة' : 'Document Language'}
              </Label>
              <select
                value={offerLang}
                onChange={(e) => setOfferLang(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {mode === 'direct' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {isAr ? 'رقم معرّف المرشح (#ID)' : 'Candidate Profile #ID'}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={recipientProfileId}
                    onChange={(e) => {
                      setRecipientProfileId(e.target.value.replace(/[^0-9]/g, ''));
                      setFoundCandidate(null);
                      setLookupError('');
                    }}
                    placeholder="200155"
                    className="h-10 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={lookupLoading}
                    onClick={handleLookupCandidate}
                    className="h-10 gap-1.5 shrink-0 dark:border-slate-700"
                  >
                    {lookupLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    {isAr ? 'بحث' : 'Lookup'}
                  </Button>
                </div>
                {lookupError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">{lookupError}</p>
                )}
                {foundCandidate && (
                  <div className="mt-1 inline-flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
                    <Avatar className="w-8 h-8 border border-emerald-300 shrink-0">
                      <AvatarImage src={foundCandidate.avatar_url || ''} alt={foundCandidate.name || ''} />
                      <AvatarFallback className="text-[10px]">
                        {(foundCandidate.name || 'U').slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                        <span className="truncate">{foundCandidate.name}</span>
                        <VerifiedCheckBadge verified={Boolean(foundCandidate.verified)} size="sm" />
                      </div>
                      <div className="font-mono text-[11px] text-slate-500" dir="ltr">
                        #{foundCandidate.profile_id}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className={`space-y-1.5 ${mode === 'open' ? 'md:col-span-2' : ''}`}>
              <Label className="text-xs font-semibold">
                {isAr ? 'ملاحظة للإدارة العليا (اختياري)' : 'Note for HQ Admin (optional)'}
              </Label>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  isAr
                    ? 'نبذة عن المرشح وخبرته أو الدولة المستهدفة...'
                    : 'Short context about the candidate, region, or track record...'
                }
                className="text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {lastLink ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 max-w-full overflow-hidden">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono truncate" dir="ltr">
                  {lastLink}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => handleCopy(lastLink)}
                  className="h-6 px-2 text-emerald-800 dark:text-emerald-200"
                >
                  <Copy className="w-3 h-3" />
                </Button>
              </div>
            ) : (
              <span />
            )}

            <Button
              type="submit"
              disabled={creating}
              className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === 'direct' ? <Send className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {mode === 'direct'
                ? isAr
                  ? 'إنشاء وإرسال الدعوة'
                  : 'Create & Send Invite'
                : isAr
                  ? 'إنشاء رابط استقطاب'
                  : 'Generate Recruitment Link'}
            </Button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="dark:border-slate-800">
              <TableHead className="text-start">{isAr ? 'نوع الشريك' : 'Partner Type'}</TableHead>
              <TableHead className="text-start">{isAr ? 'المرشح / الكيان' : 'Candidate / Entity'}</TableHead>
              <TableHead className="text-start">{isAr ? 'الحالة' : 'Status'}</TableHead>
              <TableHead className="text-start">{isAr ? 'الرابط' : 'Link'}</TableHead>
              <TableHead className="text-start">{isAr ? 'التاريخ' : 'Created'}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {offers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'لم يتم إنشاء أي روابط استقطاب من هذه الإدارة بعد.'
                    : 'No recruitment links created by this division yet.'}
                </TableCell>
              </TableRow>
            ) : (
              offers.map((o) => (
                <TableRow key={o.id} className="dark:border-slate-800">
                  <TableCell className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {typeLabel(o.partner_type)}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {o.entity_name || o.recipient_name || (isAr ? 'رابط مفتوح' : 'Open Link')}
                    </div>
                    {o.recipient_profile_id && (
                      <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                        #{o.recipient_profile_id}
                      </div>
                    )}
                    {o.admin_note && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[240px] truncate">
                        {o.admin_note}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[11px] inline-flex items-center gap-1 ${STATUS_BADGE[o.status] || ''}`}
                    >
                      {o.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                      {statusLabel(o.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleCopy(o.invite_url)}
                        className="h-7 px-2 text-[11px] gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        {isAr ? 'نسخ' : 'Copy'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => window.open(o.invite_url, '_blank', 'noopener,noreferrer')}
                        className="h-7 px-2"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                    {o.created_at ? new Date(o.created_at).toLocaleDateString() : '—'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
