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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
  sent: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200',
  viewed: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200',
  submitted: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
  rejected: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200',
  expired: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  cancelled: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function DivisionRecruitPartnersTab({
  offers = [],
  divisionName = '',
  isAr = false,
  canRecruit = false,
  onCreated,
}) {
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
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
      submitted: isAr ? 'بانتظار الإدارة' : 'Pending HQ',
      approved: isAr ? 'معتمد ومربوط' : 'Approved',
      rejected: isAr ? 'مطلوب تعديل' : 'Revision',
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
              ? 'تم إرسال الرابط مباشرة للمرشح.'
              : 'Link sent directly to candidate.'
            : isAr
              ? 'شارك الرابط مع المرشح؛ عند اعتماده سيُلتحق بإدارتك.'
              : 'Share link; partner auto-links to your division on HQ approval.',
      });
      setRecipientProfileId('');
      setFoundCandidate(null);
      setLookupError('');
      setNote('');
      setCreateOpen(false);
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
    <div className="space-y-3">
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50/70 p-3 dark:border-violet-800/70 dark:bg-violet-950/30">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-violet-600 text-white shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-violet-950 dark:text-violet-100 truncate">
              {isAr ? 'استقطاب الوكالات ووكلاء الشحن' : 'Partner Recruitment'}
            </div>
            <div className="text-[11px] text-violet-700/80 dark:text-violet-300 truncate">
              {isAr ? `${offers.length} روابط مسجّلة` : `${offers.length} links created`}
            </div>
          </div>
        </div>

        {canRecruit && (
          <Button
            type="button"
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="h-9 bg-violet-600 hover:bg-violet-700 text-white font-bold gap-1.5 rounded-xl shadow-sm"
          >
            <Plus className="w-4 h-4" />
            {isAr ? 'رابط استقطاب جديد' : 'New Recruitment Link'}
          </Button>
        )}
      </div>

      {/* Latest link banner */}
      {lastLink && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200">
          <Link2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span className="font-mono truncate flex-1" dir="ltr">
            {lastLink}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => handleCopy(lastLink)}
            className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] gap-1 shrink-0"
          >
            <Copy className="w-3 h-3" />
            {isAr ? 'نسخ' : 'Copy'}
          </Button>
        </div>
      )}

      {/* Empty state */}
      {offers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-violet-300 dark:border-violet-800/70 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {isAr
            ? 'لم يتم إنشاء أي روابط استقطاب من هذه الإدارة بعد.'
            : 'No recruitment links created by this division yet.'}
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-2 md:hidden">
            {offers.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {o.entity_name || o.recipient_name || (isAr ? 'رابط مفتوح' : 'Open Link')}
                    </div>
                    <div className="text-[11px] text-violet-700 dark:text-violet-300 font-medium">
                      {typeLabel(o.partner_type)}
                      {o.recipient_profile_id ? ` • #${o.recipient_profile_id}` : ''}
                    </div>
                  </div>
                  <Badge variant="outline" className={`text-[10px] shrink-0 ${STATUS_BADGE[o.status] || ''}`}>
                    {o.status === 'approved' && <CheckCircle2 className="w-3 h-3 me-1" />}
                    {statusLabel(o.status)}
                  </Badge>
                </div>
                {o.admin_note && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{o.admin_note}</p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400">
                    {o.created_at ? new Date(o.created_at).toLocaleDateString() : '—'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy(o.invite_url)}
                      className="h-7 px-2.5 text-[11px] border-violet-300 text-violet-700 gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {isAr ? 'نسخ' : 'Copy'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(o.invite_url, '_blank', 'noopener,noreferrer')}
                      className="h-7 px-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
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
                {offers.map((o) => (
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
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {/* Dedicated Modal for Creating Recruitment Links */}
      <Dialog open={createOpen} onOpenChange={(o) => !creating && setCreateOpen(o)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <UserPlus className="w-5 h-5 text-violet-600" />
              {isAr ? 'إنشاء رابط استقطاب جديد' : 'Create Recruitment Link'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? `يُرسل الطلب للإدارة العليا للمراجعة، وفور الاعتماد يُربط تلقائياً بإدارة "${divisionName}".`
                : `Applications go to HQ Admin for approval and auto-link to "${divisionName}".`}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'نوع الشريك المطلوب' : 'Partner Type'}
              </Label>
              <select
                value={partnerType}
                onChange={(e) => setPartnerType(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {PARTNER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isAr ? opt.ar : opt.en}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {isAr ? 'طريقة الإرسال' : 'Invite Mode'}
                </Label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="open">{isAr ? 'رابط مفتوح' : 'Open Link'}</option>
                  <option value="direct">{isAr ? 'دعوة مباشرة (#ID)' : 'Direct (#ID)'}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {isAr ? 'لغة الوثيقة' : 'Language'}
                </Label>
                <select
                  value={offerLang}
                  onChange={(e) => setOfferLang(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </div>
            </div>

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
                    className="h-10 gap-1 shrink-0"
                  >
                    {lookupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    {isAr ? 'بحث' : 'Lookup'}
                  </Button>
                </div>
                {lookupError && <p className="text-[11px] text-rose-600">{lookupError}</p>}
                {foundCandidate && (
                  <div className="mt-1 inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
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

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'ملاحظة للإدارة العليا (اختياري)' : 'Note for HQ Admin (optional)'}
              </Label>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  isAr
                    ? 'نبذة مختصرة عن المرشح أو الدولة...'
                    : 'Short context about the candidate...'
                }
                className="text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" disabled={creating} onClick={() => setCreateOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={creating} className="bg-violet-600 hover:bg-violet-700 text-white font-bold gap-1.5">
                {creating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : mode === 'direct' ? (
                  <Send className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {mode === 'direct'
                  ? isAr
                    ? 'إنشاء وإرسال الدعوة'
                    : 'Send Invite'
                  : isAr
                    ? 'إنشاء الرابط'
                    : 'Generate Link'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
