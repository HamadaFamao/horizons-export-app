import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Loader2,
  Mic,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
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
import {
  regionalDivisionIssueTempBan,
  regionalDivisionListModerationTargets,
} from '@/lib/regionalDivisionService';

const DURATION_PRESETS = [5, 10, 15, 30, 45, 60];

const CATEGORY_OPTIONS = [
  { value: 'local_law_violation', en: 'Local Law Violation', ar: 'مخالفة قانون محلي' },
  { value: 'inappropriate_content', en: 'Inappropriate Content', ar: 'محتوى غير لائق' },
  { value: 'harassment', en: 'Harassment / Hate Speech', ar: 'تحرش / خطاب كراهية' },
  { value: 'scam', en: 'Fraud / Scam', ar: 'احتيال / نصب' },
  { value: 'violence', en: 'Violence / Threats', ar: 'عنف / تهديد' },
  { value: 'spam', en: 'Spam', ar: 'سبام / إزعاج' },
  { value: 'other', en: 'Other', ar: 'أخرى' },
];

const HQ_STATUS_BADGE = {
  pending_hq_review: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200',
  upheld: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200',
  extended_by_hq: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200',
  lifted_by_hq: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200',
  dismissed: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function DivisionModerationTab({
  actions = [],
  isAr = false,
  onChanged,
}) {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState('users');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [targets, setTargets] = useState({
    affiliated_users: [],
    active_voice_rooms: [],
    active_live_broadcasts: [],
  });

  const [banDialog, setBanDialog] = useState({ open: false, type: 'user', id: '', label: '' });
  const [duration, setDuration] = useState(15);
  const [category, setCategory] = useState('local_law_violation');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTargets = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const res = await regionalDivisionListModerationTargets(q);
      setTargets({
        affiliated_users: Array.isArray(res?.affiliated_users) ? res.affiliated_users : [],
        active_voice_rooms: Array.isArray(res?.active_voice_rooms) ? res.active_voice_rooms : [],
        active_live_broadcasts: Array.isArray(res?.active_live_broadcasts) ? res.active_live_broadcasts : [],
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر تحميل الأهداف التابعة لإدارتك' : 'Failed to load division targets',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [isAr, toast]);

  useEffect(() => {
    loadTargets('');
  }, [loadTargets]);

  const handleOpenBan = (type, id, label) => {
    setBanDialog({ open: true, type, id, label });
    setDuration(15);
    setCategory('local_law_violation');
    setReason('');
  };

  const handleIssueBan = async (e) => {
    e.preventDefault();
    if (submitting || !banDialog.id) return;
    if (reason.trim().length < 5) {
      toast({
        variant: 'destructive',
        title: isAr ? 'يرجى توضيح سبب المخالفة (5 أحرف على الأقل)' : 'Please describe the violation (min 5 chars)',
      });
      return;
    }
    const clampedDuration = Math.min(60, Math.max(5, Math.trunc(Number(duration) || 15)));
    setSubmitting(true);
    try {
      await regionalDivisionIssueTempBan({
        targetType: banDialog.type,
        targetId: banDialog.id,
        durationMinutes: clampedDuration,
        category,
        reason: reason.trim(),
      });
      toast({
        title: isAr
          ? `تم تنفيذ الحظر المؤقت (${clampedDuration} دقيقة) وإرسال إبلاغ للإدارة العليا`
          : `Temp ban (${clampedDuration}m) applied & escalated to HQ Admin`,
      });
      setBanDialog({ open: false, type: 'user', id: '', label: '' });
      await Promise.all([loadTargets(search), onChanged?.()]);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر تنفيذ الحظر المؤقت' : 'Failed to apply temp ban',
        description: err?.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const hqStatusLabel = (st) => {
    const map = {
      pending_hq_review: isAr ? 'بانتظار قرار الإدارة العليا' : 'Pending HQ Review',
      upheld: isAr ? 'مؤيَّد من الإدارة' : 'Upheld by HQ',
      extended_by_hq: isAr ? 'ممدَّد من الإدارة' : 'Extended by HQ',
      lifted_by_hq: isAr ? 'تم رفعه من الإدارة' : 'Lifted by HQ',
      dismissed: isAr ? 'مغلق / مرفوض' : 'Dismissed',
    };
    return map[st] || st;
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 flex items-start gap-2.5 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
        <p className="leading-relaxed">
          {isAr
            ? 'صلاحية الإيقاف المؤقت محصورة في المستخدمين والغرف الصوتية والبث المباشر التابعين لإدارتك فقط (من 5 إلى 60 دقيقة). يتم إرسال إبلاغ فوري تلقائياً إلى الإدارة العليا لمراجعة القرار وإصدار الحكم النهائي.'
            : 'Temporary moderation applies strictly to users, voice rooms, and live broadcasts affiliated with your division (5–60 minutes). Every action immediately notifies HQ Admin for final review.'}
        </p>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={subTab === 'users' ? 'default' : 'outline'}
            onClick={() => setSubTab('users')}
            className="h-8 text-xs gap-1"
          >
            <User className="w-3.5 h-3.5" />
            {isAr ? 'مستخدمو الإدارة' : 'Users'} ({targets.affiliated_users.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={subTab === 'voice_rooms' ? 'default' : 'outline'}
            onClick={() => setSubTab('voice_rooms')}
            className="h-8 text-xs gap-1"
          >
            <Mic className="w-3.5 h-3.5" />
            {isAr ? 'الغرف الصوتية' : 'Voice Rooms'} ({targets.active_voice_rooms.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={subTab === 'live_broadcasts' ? 'default' : 'outline'}
            onClick={() => setSubTab('live_broadcasts')}
            className="h-8 text-xs gap-1"
          >
            <Radio className="w-3.5 h-3.5" />
            {isAr ? 'البث المباشر' : 'Live Broadcasts'} ({targets.active_live_broadcasts.length})
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadTargets(search);
          }}
          className="flex items-center gap-1.5"
        >
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? 'بحث بالاسم أو #ID...' : 'Search name or #ID...'}
            className="h-8 text-xs w-48 dark:bg-slate-950"
          />
          <Button type="submit" size="sm" variant="outline" className="h-8 px-2.5">
            <Search className="w-3.5 h-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => loadTargets(search)} className="h-8 px-2.5">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </form>
      </div>

      {/* Targets List */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {loading ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          </div>
        ) : subTab === 'users' ? (
          <Table>
            <TableHeader>
              <TableRow className="dark:border-slate-800">
                <TableHead className="text-start">{isAr ? 'المستخدم' : 'User'}</TableHead>
                <TableHead className="text-start">{isAr ? 'الانتماء' : 'Affiliation'}</TableHead>
                <TableHead className="text-start">{isAr ? 'الحالة' : 'Status'}</TableHead>
                <TableHead className="text-start">{isAr ? 'إجراء' : 'Action'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {targets.affiliated_users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-xs text-slate-500">
                    {isAr ? 'لا يوجد مستخدمون مطابقون ضمن إدارتك.' : 'No matching division users.'}
                  </TableCell>
                </TableRow>
              ) : (
                targets.affiliated_users.map((u) => (
                  <TableRow key={u.id} className="dark:border-slate-800">
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-2">
                        <Avatar className="w-7 h-7">
                          <AvatarImage src={u.avatar_url || ''} />
                          <AvatarFallback>{(u.name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{u.name}</div>
                          <div className="font-mono text-[11px] text-slate-400" dir="ltr">#{u.profile_id}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600 dark:text-slate-400">{u.affiliation}</TableCell>
                    <TableCell className="text-xs">
                      {u.is_temp_banned ? (
                        <Badge variant="outline" className="border-rose-300 bg-rose-50 text-rose-700 text-[10px]">
                          {isAr ? 'موقوف مؤقتاً' : 'Temp Banned'}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]">
                          {isAr ? 'نشط' : 'Active'}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenBan('user', u.id, `${u.name} (#${u.profile_id})`)}
                        className="h-7 px-2.5 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 gap-1 dark:border-rose-800 dark:text-rose-300"
                      >
                        <Clock className="w-3 h-3" />
                        {isAr ? 'حظر مؤقت (5–60د)' : 'Temp Ban (5–60m)'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        ) : subTab === 'voice_rooms' ? (
          <Table>
            <TableHeader>
              <TableRow className="dark:border-slate-800">
                <TableHead className="text-start">{isAr ? 'الغرفة الصوتية' : 'Voice Room'}</TableHead>
                <TableHead className="text-start">{isAr ? 'المالك' : 'Owner'}</TableHead>
                <TableHead className="text-start">{isAr ? 'إجراء' : 'Action'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {targets.active_voice_rooms.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد غرف صوتية نشطة تابعة لإدارتك حالياً.' : 'No active voice rooms in your division.'}
                  </TableCell>
                </TableRow>
              ) : (
                targets.active_voice_rooms.map((rm) => (
                  <TableRow key={rm.id} className="dark:border-slate-800">
                    <TableCell className="text-xs font-semibold">
                      {rm.title} <span className="font-mono text-slate-400" dir="ltr">#{rm.public_room_id}</span>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600 dark:text-slate-400">
                      {rm.owner_name} (#{rm.owner_profile_id})
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenBan('voice_room', rm.id, `${rm.title} (#${rm.public_room_id})`)}
                        className="h-7 px-2.5 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 gap-1 dark:border-rose-800 dark:text-rose-300"
                      >
                        <Clock className="w-3 h-3" />
                        {isAr ? 'إيقاف الغرفة مؤقتاً' : 'Suspend Room'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="dark:border-slate-800">
                <TableHead className="text-start">{isAr ? 'البث المباشر' : 'Live Broadcast'}</TableHead>
                <TableHead className="text-start">{isAr ? 'المذيع' : 'Host'}</TableHead>
                <TableHead className="text-start">{isAr ? 'المشاهدون' : 'Viewers'}</TableHead>
                <TableHead className="text-start">{isAr ? 'إجراء' : 'Action'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {targets.active_live_broadcasts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-xs text-slate-500">
                    {isAr ? 'لا يوجد بث مباشر نشط تابع لإدارتك حالياً.' : 'No active live broadcasts in your division.'}
                  </TableCell>
                </TableRow>
              ) : (
                targets.active_live_broadcasts.map((br) => (
                  <TableRow key={br.id} className="dark:border-slate-800">
                    <TableCell className="text-xs font-semibold">{br.title}</TableCell>
                    <TableCell className="text-xs text-slate-600 dark:text-slate-400">
                      {br.host_name} (#{br.host_profile_id})
                    </TableCell>
                    <TableCell className="text-xs font-mono">{br.viewer_count || 0}</TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenBan('live_broadcast', br.id, `${br.title} (${br.host_name})`)}
                        className="h-7 px-2.5 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 gap-1 dark:border-rose-800 dark:text-rose-300"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {isAr ? 'إيقاف البث وإبلاغ' : 'End & Escalate'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Audit Log */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
          {isAr ? 'سجل قرارات الإيقاف المؤقت ومراجعة الإدارة العليا' : 'Temporary Moderation & HQ Escalation History'}
        </h4>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="dark:border-slate-800">
                <TableHead className="text-start">{isAr ? 'الهدف' : 'Target'}</TableHead>
                <TableHead className="text-start">{isAr ? 'المدة' : 'Duration'}</TableHead>
                <TableHead className="text-start">{isAr ? 'السبب' : 'Reason'}</TableHead>
                <TableHead className="text-start">{isAr ? 'قرار الإدارة العليا' : 'HQ Status'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {actions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد إجراءات مسجلة حتى الآن.' : 'No moderation actions recorded yet.'}
                  </TableCell>
                </TableRow>
              ) : (
                actions.map((act) => (
                  <TableRow key={act.id} className="dark:border-slate-800">
                    <TableCell className="text-xs">
                      <div className="font-semibold">{act.target_label || act.target_id}</div>
                      <div className="text-[11px] text-slate-400">{act.target_type}</div>
                    </TableCell>
                    <TableCell className="text-xs font-mono" dir="ltr">{act.duration_minutes}m</TableCell>
                    <TableCell className="text-xs max-w-[240px]">
                      <div className="truncate">{act.reason}</div>
                      {act.hq_note && (
                        <div className="text-[11px] text-indigo-600 dark:text-indigo-400 truncate">
                          HQ: {act.hq_note}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <Badge variant="outline" className={`text-[10px] ${HQ_STATUS_BADGE[act.hq_status] || ''}`}>
                        {hqStatusLabel(act.hq_status)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Temp Ban Dialog */}
      <Dialog open={banDialog.open} onOpenChange={(o) => !o && setBanDialog({ open: false, type: 'user', id: '', label: '' })}>
        <DialogContent className="sm:max-w-md dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-rose-700 dark:text-rose-400">
              <ShieldAlert className="w-5 h-5" />
              {isAr ? 'تنفيذ حظر مؤقت وإبلاغ الإدارة العليا' : 'Issue Temp Ban & Escalate to HQ'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {banDialog.label}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleIssueBan} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'المدة (5 إلى 60 دقيقة)' : 'Duration (5 to 60 minutes)'}
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((m) => (
                  <Button
                    key={m}
                    type="button"
                    size="sm"
                    variant={Number(duration) === m ? 'default' : 'outline'}
                    onClick={() => setDuration(m)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {m}m
                  </Button>
                ))}
              </div>
              <Input
                type="number"
                min={5}
                max={60}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="h-9 text-xs dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'تصنيف المخالفة' : 'Violation Category'}
              </Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {isAr ? c.ar : c.en}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'توضيح المخالفة (يصل للإدارة العليا فوراً)' : 'Reason / Context for HQ Admin (Required)'}
              </Label>
              <Textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                placeholder={
                  isAr
                    ? 'اشرح سبب المخالفة والقانون المحلي المنتهك باللغة الواضحة للمراجعة...'
                    : 'Explain the violation or local-law concern clearly for HQ review...'
                }
                className="text-xs dark:bg-slate-950"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setBanDialog({ open: false, type: 'user', id: '', label: '' })}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={submitting} className="bg-rose-600 hover:bg-rose-700 text-white">
                {submitting && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {isAr ? 'تنفيذ وإبلاغ الإدارة' : 'Apply & Escalate'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
