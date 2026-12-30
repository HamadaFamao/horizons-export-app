import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  History,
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
  const [viewMode, setViewMode] = useState('targets');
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
          ? `تم تنفيذ الحظر المؤقت (${clampedDuration}د) وإبلاغ الإدارة العليا`
          : `Temp ban (${clampedDuration}m) applied & escalated to HQ`,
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
      pending_hq_review: isAr ? 'قيد مراجعة الإدارة' : 'Pending HQ',
      upheld: isAr ? 'مؤيَّد' : 'Upheld',
      extended_by_hq: isAr ? 'ممدَّد' : 'Extended',
      lifted_by_hq: isAr ? 'تم رفعه' : 'Lifted',
      dismissed: isAr ? 'مغلق' : 'Dismissed',
    };
    return map[st] || st;
  };

  return (
    <div className="space-y-3">
      {/* Compact Header & View Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-2.5 dark:border-rose-800/70 dark:bg-rose-950/30">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            onClick={() => setViewMode('targets')}
            className={`h-8 text-xs font-bold gap-1.5 rounded-lg ${
              viewMode === 'targets'
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-white text-rose-700 border border-rose-300 hover:bg-rose-50 dark:bg-slate-900 dark:text-rose-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {isAr ? 'الأهداف' : 'Targets'}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setViewMode('history')}
            className={`h-8 text-xs font-bold gap-1.5 rounded-lg ${
              viewMode === 'history'
                ? 'bg-slate-800 text-white hover:bg-slate-900'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            {isAr ? 'السجل' : 'History'} ({actions.length})
          </Button>
        </div>
        <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 px-1">
          {isAr ? '5–60 دقيقة + تصعيد فوري' : '5–60m + HQ Alert'}
        </span>
      </div>

      {viewMode === 'targets' ? (
        <div className="space-y-3">
          {/* Colored target selector chips */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('users')}
              className={`rounded-xl border p-2 text-center transition flex flex-col items-center gap-0.5 ${
                subTab === 'users'
                  ? 'border-rose-600 bg-rose-600 text-white shadow-sm'
                  : 'border-rose-200 bg-rose-50/50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
              }`}
            >
              <User className="w-4 h-4" />
              <span className="text-[11px] font-bold">{isAr ? 'مستخدمون' : 'Users'} ({targets.affiliated_users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('voice_rooms')}
              className={`rounded-xl border p-2 text-center transition flex flex-col items-center gap-0.5 ${
                subTab === 'voice_rooms'
                  ? 'border-purple-600 bg-purple-600 text-white shadow-sm'
                  : 'border-purple-200 bg-purple-50/50 text-purple-800 dark:border-purple-900 dark:bg-purple-950/30 dark:text-purple-200'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span className="text-[11px] font-bold">{isAr ? 'غرف صوتية' : 'Rooms'} ({targets.active_voice_rooms.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('live_broadcasts')}
              className={`rounded-xl border p-2 text-center transition flex flex-col items-center gap-0.5 ${
                subTab === 'live_broadcasts'
                  ? 'border-orange-600 bg-orange-600 text-white shadow-sm'
                  : 'border-orange-200 bg-orange-50/50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-200'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span className="text-[11px] font-bold">{isAr ? 'بث مباشر' : 'Live'} ({targets.active_live_broadcasts.length})</span>
            </button>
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
              className="h-9 text-xs flex-1 dark:bg-slate-950"
            />
            <Button type="submit" size="sm" variant="outline" className="h-9 px-3">
              <Search className="w-3.5 h-3.5" />
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => loadTargets(search)} className="h-9 px-3">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </form>

          {loading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-rose-600" />
            </div>
          ) : subTab === 'users' ? (
            targets.affiliated_users.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-xs text-slate-500">
                {isAr ? 'لا يوجد مستخدمون مطابقون ضمن إدارتك.' : 'No matching division users.'}
              </div>
            ) : (
              <div className="space-y-2">
                {targets.affiliated_users.map((u) => (
                  <div key={u.id} className="rounded-xl border border-slate-200 bg-white p-2.5 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar className="w-8 h-8 shrink-0">
                        <AvatarImage src={u.avatar_url || ''} />
                        <AvatarFallback>{(u.name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{u.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          #{u.profile_id} • {u.affiliation}
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleOpenBan('user', u.id, `${u.name} (#${u.profile_id})`)}
                      className="h-7 px-2.5 text-[11px] bg-rose-600 hover:bg-rose-700 text-white gap-1 shrink-0"
                    >
                      <Clock className="w-3 h-3" />
                      {u.is_temp_banned ? (isAr ? 'موقوف' : 'Banned') : (isAr ? 'إيقاف' : 'Ban')}
                    </Button>
                  </div>
                ))}
              </div>
            )
          ) : subTab === 'voice_rooms' ? (
            targets.active_voice_rooms.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-xs text-slate-500">
                {isAr ? 'لا توجد غرف صوتية نشطة تابعة لإدارتك حالياً.' : 'No active voice rooms in your division.'}
              </div>
            ) : (
              <div className="space-y-2">
                {targets.active_voice_rooms.map((rm) => (
                  <div key={rm.id} className="rounded-xl border border-purple-200 bg-white p-2.5 flex items-center justify-between gap-2 dark:border-purple-900 dark:bg-slate-950">
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{rm.title} <span className="font-mono text-slate-400">#{rm.public_room_id}</span></div>
                      <div className="text-[11px] text-slate-500">{rm.owner_name} (#{rm.owner_profile_id})</div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleOpenBan('voice_room', rm.id, `${rm.title} (#${rm.public_room_id})`)}
                      className="h-7 px-2.5 text-[11px] bg-purple-600 hover:bg-purple-700 text-white gap-1 shrink-0"
                    >
                      <Clock className="w-3 h-3" />
                      {isAr ? 'إيقاف' : 'Suspend'}
                    </Button>
                  </div>
                ))}
              </div>
            )
          ) : targets.active_live_broadcasts.length === 0 ? (
            <div className="rounded-xl border border-dashed p-6 text-center text-xs text-slate-500">
              {isAr ? 'لا يوجد بث مباشر نشط تابع لإدارتك حالياً.' : 'No active live broadcasts in your division.'}
            </div>
          ) : (
            <div className="space-y-2">
              {targets.active_live_broadcasts.map((br) => (
                <div key={br.id} className="rounded-xl border border-orange-200 bg-white p-2.5 flex items-center justify-between gap-2 dark:border-orange-900 dark:bg-slate-950">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{br.title}</div>
                    <div className="text-[11px] text-slate-500">{br.host_name} (#{br.host_profile_id}) • {br.viewer_count || 0} viewers</div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleOpenBan('live_broadcast', br.id, `${br.title} (${br.host_name})`)}
                    className="h-7 px-2.5 text-[11px] bg-orange-600 hover:bg-orange-700 text-white gap-1 shrink-0"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    {isAr ? 'إيقاف' : 'End'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : actions.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-xs text-slate-500">
          {isAr ? 'لا توجد إجراءات مسجلة حتى الآن.' : 'No moderation actions recorded yet.'}
        </div>
      ) : (
        <>
          <div className="space-y-2 md:hidden">
            {actions.map((act) => (
              <div key={act.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{act.target_label || act.target_id}</div>
                    <div className="text-[11px] text-slate-400">{act.target_type} • {act.duration_minutes}m</div>
                  </div>
                  <Badge variant="outline" className={`text-[10px] shrink-0 ${HQ_STATUS_BADGE[act.hq_status] || ''}`}>
                    {hqStatusLabel(act.hq_status)}
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{act.reason}</p>
                {act.hq_note && <p className="text-[11px] text-indigo-600 dark:text-indigo-400">HQ: {act.hq_note}</p>}
              </div>
            ))}
          </div>

          <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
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
                {actions.map((act) => (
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
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {/* Temp Ban Dialog */}
      <Dialog open={banDialog.open} onOpenChange={(o) => !o && setBanDialog({ open: false, type: 'user', id: '', label: '' })}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-rose-700 dark:text-rose-400">
              <ShieldAlert className="w-5 h-5" />
              {isAr ? 'حظر مؤقت وإبلاغ الإدارة العليا' : 'Temp Ban & Escalate to HQ'}
            </DialogTitle>
            <DialogDescription className="text-xs">{banDialog.label}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleIssueBan} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'المدة (5 إلى 60 دقيقة)' : 'Duration (5–60 min)'}</Label>
              <div className="flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((m) => (
                  <Button
                    key={m}
                    type="button"
                    size="sm"
                    variant={Number(duration) === m ? 'default' : 'outline'}
                    onClick={() => setDuration(m)}
                    className={`h-7 px-2.5 text-xs ${Number(duration) === m ? 'bg-rose-600 text-white' : ''}`}
                  >
                    {m}m
                  </Button>
                ))}
              </div>
              <Input type="number" min={5} max={60} value={duration} onChange={(e) => setDuration(e.target.value)} className="h-9 text-xs dark:bg-slate-950" />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'تصنيف المخالفة' : 'Category'}</Label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950">
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>{isAr ? c.ar : c.en}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'سبب المخالفة (يصل للإدارة فوراً)' : 'Reason for HQ Admin'}</Label>
              <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required className="text-xs dark:bg-slate-950" />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setBanDialog({ open: false, type: 'user', id: '', label: '' })}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={submitting} className="bg-rose-600 hover:bg-rose-700 text-white font-bold">
                {submitting && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {isAr ? 'تنفيذ وإبلاغ' : 'Apply & Escalate'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
