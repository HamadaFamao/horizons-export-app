import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  CheckCircle2,
  FileText,
  Headphones,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import {
  BUILTIN_CANNED_REPLIES,
  COMMON_ISSUE_STATUS_META,
  PRIORITY_META,
  SUPPORT_DEPARTMENTS,
  SUPPORT_STATUS_META,
  getDepartmentMeta,
} from '@/lib/supportDepartments';
import {
  adminClaimSupportTicket,
  adminGetSupportStaffMetrics,
  adminListCommonIssues,
  adminListSupportCannedReplies,
  adminListSupportTickets,
  adminReplySupportTicket,
  adminSaveSupportCannedReply,
  adminTransferSupportTicket,
  adminUpdateCommonIssue,
  adminUpdateSupportTicketMeta,
  getSignedSupportAttachmentUrl,
  getSupportConversationDetail,
  uploadSupportAttachment,
} from '@/lib/supportCenterService';

function SignedAttachment({ path, name }) {
  const [url, setUrl] = useState(null);
  const isImage = /\.(png|jpe?g|webp|gif)$/i.test(name || path || '');
  useEffect(() => {
    let active = true;
    getSignedSupportAttachmentUrl(path).then((u) => {
      if (active) setUrl(u);
    });
    return () => {
      active = false;
    };
  }, [path]);
  if (!path || !url) return null;
  return isImage ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block mt-2">
      <img src={url} alt={name || 'attachment'} className="max-h-44 rounded-xl border border-black/10 object-cover" />
    </a>
  ) : (
    <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold underline">
      <FileText className="w-3.5 h-3.5" />
      {name || 'PDF'}
    </a>
  );
}

const notifyBadge = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('famo-admin-support-badge-refresh'));
  }
};

export default function AdminSupportDesk() {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const { toast } = useToast();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const dir = isAr ? 'rtl' : 'ltr';

  const [tab, setTab] = useState('tickets'); // tickets | common | staff
  const [staffList, setStaffList] = useState([]);

  // Tickets state
  const [counts, setCounts] = useState({ received: 0, in_review: 0, replied: 0, transferred: 0, resolved: 0, total: 0 });
  const [tickets, setTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [filterDept, setFilterDept] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAssigned, setFilterAssigned] = useState('all');
  const [search, setSearch] = useState('');

  // Selected ticket detail
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Reply composer
  const [replyMode, setReplyMode] = useState('public'); // public | internal
  const [replyText, setReplyText] = useState('');
  const [pendingFile, setPendingFile] = useState(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [showCanned, setShowCanned] = useState(false);
  const [customCanned, setCustomCanned] = useState([]);
  const [newCannedTitle, setNewCannedTitle] = useState('');
  const [savingCanned, setSavingCanned] = useState(false);

  // Transfer modal
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferStaffId, setTransferStaffId] = useState('');
  const [transferDept, setTransferDept] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferring, setTransferring] = useState(false);

  // Common issues state
  const [commonIssues, setCommonIssues] = useState([]);
  const [loadingCommon, setLoadingCommon] = useState(false);
  const [commonDeptFilter, setCommonDeptFilter] = useState('all');
  const [commonStatusFilter, setCommonStatusFilter] = useState('all');

  // Staff metrics state
  const [metricsPeriod, setMetricsPeriod] = useState('week');
  const [metrics, setMetrics] = useState([]);
  const [loadingMetrics, setLoadingMetrics] = useState(false);

  const loadStaffList = useCallback(async () => {
    const { data } = await supabase
      .from('v_staff_users')
      .select('id, name, avatar_url, staff_role, profile_id, can_manage_support');
    setStaffList((data || []).filter((s) => s.can_manage_support));
  }, []);

  const loadTickets = useCallback(async () => {
    setLoadingTickets(true);
    try {
      const res = await adminListSupportTickets({
        department: filterDept,
        status: filterStatus,
        assignedTo: filterAssigned,
        search,
      });
      setCounts(res.counts || {});
      setTickets(Array.isArray(res.tickets) ? res.tickets : []);
      notifyBadge();
    } catch (err) {
      toast({ title: isAr ? 'تعذر تحميل التذاكر' : 'Failed to load tickets', description: err?.message, variant: 'destructive' });
    } finally {
      setLoadingTickets(false);
    }
  }, [filterDept, filterStatus, filterAssigned, search, isAr, toast]);

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    setSelectedId(id);
    setLoadingDetail(true);
    try {
      const res = await getSupportConversationDetail(id);
      setDetail(res);
      setTransferDept(res.conversation.department);
      notifyBadge();
    } catch (err) {
      toast({ title: isAr ? 'تعذر فتح التذكرة' : 'Failed to open ticket', description: err?.message, variant: 'destructive' });
    } finally {
      setLoadingDetail(false);
    }
  }, [isAr, toast]);

  const loadCommon = useCallback(async () => {
    setLoadingCommon(true);
    try {
      const rows = await adminListCommonIssues({ department: commonDeptFilter, status: commonStatusFilter });
      setCommonIssues(rows);
    } catch (err) {
      toast({ title: isAr ? 'تعذر تحميل الشكاوى العامة' : 'Failed to load issues', description: err?.message, variant: 'destructive' });
    } finally {
      setLoadingCommon(false);
    }
  }, [commonDeptFilter, commonStatusFilter, isAr, toast]);

  const loadMetrics = useCallback(async () => {
    setLoadingMetrics(true);
    try {
      const rows = await adminGetSupportStaffMetrics(metricsPeriod);
      setMetrics(rows);
    } catch (err) {
      toast({ title: isAr ? 'تعذر تحميل سجل الموظفين' : 'Failed to load metrics', description: err?.message, variant: 'destructive' });
    } finally {
      setLoadingMetrics(false);
    }
  }, [metricsPeriod, isAr, toast]);

  const loadCanned = useCallback(async () => {
    try {
      const rows = await adminListSupportCannedReplies('all');
      setCustomCanned(rows);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadStaffList();
    void loadCanned();
  }, [loadStaffList, loadCanned]);

  useEffect(() => {
    if (tab === 'tickets') void loadTickets();
    if (tab === 'common') void loadCommon();
    if (tab === 'staff') void loadMetrics();
  }, [tab, loadTickets, loadCommon, loadMetrics]);

  const availableCanned = useMemo(() => {
    const dept = detail?.conversation?.department || 'all';
    const builtins = BUILTIN_CANNED_REPLIES.filter(
      (r) => r.department === 'all' || r.department === dept
    ).map((r) => ({
      id: r.id,
      title: isAr ? r.ar.title : r.en.title,
      body: isAr ? r.ar.body : r.en.body,
      custom: false,
    }));
    const customs = customCanned
      .filter((r) => r.department === 'all' || r.department === dept)
      .map((r) => ({ id: r.id, title: r.title, body: r.body, custom: true }));
    return [...customs, ...builtins];
  }, [customCanned, detail?.conversation?.department, isAr]);

  const handleClaim = async () => {
    if (!selectedId) return;
    try {
      await adminClaimSupportTicket(selectedId);
      toast({ title: isAr ? 'تم استلام التذكرة بنجاح' : 'Ticket claimed' });
      await Promise.all([loadDetail(selectedId), loadTickets()]);
    } catch (err) {
      toast({ title: isAr ? 'فشل الاستلام' : 'Claim failed', description: err?.message, variant: 'destructive' });
    }
  };

  const handleSendReply = async (markResolved = false) => {
    if (!selectedId || (!replyText.trim() && !pendingFile) || sendingReply) return;
    setSendingReply(true);
    try {
      let attachmentPath = null;
      let attachmentName = null;
      if (pendingFile) {
        const up = await uploadSupportAttachment(pendingFile, user.id);
        attachmentPath = up.path;
        attachmentName = up.name;
        setPendingFile(null);
      }
      await adminReplySupportTicket({
        conversationId: selectedId,
        body: replyText.trim(),
        isInternal: replyMode === 'internal',
        attachmentPath,
        attachmentName,
        markResolved: replyMode === 'public' && markResolved,
      });
      setReplyText('');
      toast({
        title:
          replyMode === 'internal'
            ? isAr ? 'تم حفظ الملاحظة الداخلية' : 'Internal note added'
            : markResolved
              ? isAr ? 'تم الرد وإنهاء التذكرة' : 'Replied & resolved'
              : isAr ? 'تم إرسال الرد' : 'Reply sent',
      });
      await Promise.all([loadDetail(selectedId), loadTickets()]);
    } catch (err) {
      toast({ title: isAr ? 'فشل الإرسال' : 'Failed to send', description: err?.message, variant: 'destructive' });
    } finally {
      setSendingReply(false);
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!selectedId || !transferStaffId || transferring) return;
    setTransferring(true);
    try {
      await adminTransferSupportTicket({
        conversationId: selectedId,
        toStaffId: transferStaffId,
        note: transferNote.trim() || null,
        newDepartment: transferDept || null,
      });
      setTransferOpen(false);
      setTransferNote('');
      setTransferStaffId('');
      toast({ title: isAr ? 'تمت إحالة التذكرة للزميل بنجاح' : 'Ticket transferred' });
      await Promise.all([loadDetail(selectedId), loadTickets()]);
    } catch (err) {
      toast({ title: isAr ? 'فشلت الإحالة' : 'Transfer failed', description: err?.message, variant: 'destructive' });
    } finally {
      setTransferring(false);
    }
  };

  const handleUpdateMeta = async (patch) => {
    if (!selectedId) return;
    try {
      await adminUpdateSupportTicketMeta({ conversationId: selectedId, ...patch });
      await Promise.all([loadDetail(selectedId), loadTickets()]);
    } catch (err) {
      toast({ title: isAr ? 'فشل التحديث' : 'Update failed', description: err?.message, variant: 'destructive' });
    }
  };

  const handleSaveCustomCanned = async () => {
    if (!newCannedTitle.trim() || !replyText.trim() || savingCanned) return;
    setSavingCanned(true);
    try {
      await adminSaveSupportCannedReply({
        department: detail?.conversation?.department || 'all',
        title: newCannedTitle.trim(),
        body: replyText.trim(),
      });
      setNewCannedTitle('');
      await loadCanned();
      toast({ title: isAr ? 'تم حفظ القالب السريع' : 'Template saved' });
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحفظ' : 'Save failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingCanned(false);
    }
  };

  const handleCommonUpdate = async (issueId, patch) => {
    try {
      await adminUpdateCommonIssue({ issueId, ...patch });
      toast({ title: isAr ? 'تم تحديث الشكوى العامة' : 'Common issue updated' });
      await loadCommon();
    } catch (err) {
      toast({ title: isAr ? 'فشل التحديث' : 'Update failed', description: err?.message, variant: 'destructive' });
    }
  };

  const kpiCards = [
    { key: 'received', label: isAr ? 'تم الاستلام' : 'Received', color: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200' },
    { key: 'in_review', label: isAr ? 'قيد المراجعة' : 'In Review', color: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200' },
    { key: 'replied', label: isAr ? 'تم الرد' : 'Replied', color: 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200' },
    { key: 'transferred', label: isAr ? 'مُحالة لزميل' : 'Transferred', color: 'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200' },
    { key: 'resolved', label: isAr ? 'تم الإنهاء' : 'Resolved', color: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' },
  ];

  return (
    <div dir={dir} className="space-y-4">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center shadow-md">
            <Headphones className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white leading-tight">
              {isAr ? 'إدارة الدعم الذكي والتذاكر' : 'Support Desk & AI Triage'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'تذاكر المستخدمين · الشكاوى المتكررة · سجل أداء الموظفين' : 'Tickets · Deduplicated Common Issues · Staff Performance'}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 shadow-sm">
          {[
            { id: 'tickets', label: isAr ? 'التذاكر' : 'Tickets', Icon: MessageSquare },
            { id: 'common', label: isAr ? 'الشكاوى المتكررة' : 'Common Issues', Icon: AlertTriangle },
            { id: 'staff', label: isAr ? 'سجل الموظفين' : 'Staff Metrics', Icon: BarChart3 },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`admin-support-tab-${id}`}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: TICKETS */}
      {tab === 'tickets' && (
        <div className="space-y-4">
          {/* 5-KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {kpiCards.map((k) => {
              const active = filterStatus === k.key;
              return (
                <button
                  key={k.key}
                  type="button"
                  onClick={() => setFilterStatus(active ? 'all' : k.key)}
                  className={`rounded-xl border p-3 text-start transition ${k.color} ${active ? 'ring-2 ring-indigo-500' : 'hover:opacity-90'}`}
                >
                  <div className="text-2xl font-black leading-none">{counts[k.key] || 0}</div>
                  <div className="text-[11px] font-bold mt-1">{k.label}</div>
                </button>
              );
            })}
          </div>

          {/* Filter Bar */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'بحث برقم التذكرة أو الاسم أو #ID...' : 'Search #SUP, name or #ID...'}
                className="h-9 ps-8 text-xs"
              />
            </div>
            <select
              value={filterDept}
              onChange={(e) => setFilterDept(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold"
            >
              <option value="all">{isAr ? 'جميع الأقسام' : 'All Departments'}</option>
              {SUPPORT_DEPARTMENTS.map((d) => (
                <option key={d.id} value={d.id}>{isAr ? d.ar.short : d.en.short}</option>
              ))}
            </select>
            <select
              value={filterAssigned}
              onChange={(e) => setFilterAssigned(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold"
            >
              <option value="all">{isAr ? 'جميع الموظفين' : 'All Staff'}</option>
              <option value="unassigned">{isAr ? 'غير مستلَمة' : 'Unassigned'}</option>
              <option value="mine">{isAr ? 'تذاكري' : 'Assigned to Me'}</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadTickets()} className="h-9 gap-1.5 text-xs">
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTickets ? 'animate-spin' : ''}`} />
              {isAr ? 'تحديث' : 'Refresh'}
            </Button>
          </div>

          {/* Master-Detail Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Ticket List */}
            <div className="lg:col-span-5 space-y-2 max-h-[72vh] overflow-y-auto pe-1">
              {loadingTickets ? (
                <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
              ) : tickets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                  {isAr ? 'لا توجد تذاكر مطابقة للفلتر.' : 'No tickets match your filter.'}
                </div>
              ) : (
                tickets.map((tk) => {
                  const dm = getDepartmentMeta(tk.department, isAr);
                  const sm = SUPPORT_STATUS_META[tk.status] || SUPPORT_STATUS_META.received;
                  const pm = PRIORITY_META[tk.priority] || PRIORITY_META.normal;
                  const active = selectedId === tk.id;
                  return (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => void loadDetail(tk.id)}
                      className={`w-full text-start rounded-2xl border p-3 transition shadow-sm space-y-1.5 ${
                        active
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-500'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[11px] font-black text-indigo-700 dark:text-indigo-300">{tk.ticket_number}</span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${sm.className}`}>{isAr ? sm.ar : sm.en}</span>
                          {tk.priority !== 'normal' && (
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${pm.className}`}>{isAr ? pm.ar : pm.en}</span>
                          )}
                        </div>
                        {Number(tk.staff_unread_count || 0) > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">
                            {tk.staff_unread_count}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{tk.subject || dm.label}</div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate font-semibold">{tk.user_name || 'User'} (#{tk.user_profile_id || '—'})</span>
                        <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded border ${dm.badgeClass}`}>{dm.short}</span>
                      </div>
                      <div className="text-[10.5px] font-bold pt-0.5">
                        {tk.assigned_staff_name ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {isAr ? `المكلف: ${tk.assigned_staff_name}` : `Assigned: ${tk.assigned_staff_name}`}
                          </span>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400">
                            {isAr ? 'غير مستلَمة بعد' : 'Unassigned'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Ticket Detail Pane */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col min-h-[520px] max-h-[75vh]">
              {!selectedId ? (
                <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400 gap-2">
                  <Headphones className="w-10 h-10 opacity-40" />
                  <p className="text-sm font-bold">{isAr ? 'اختر تذكرة لعرض التفاصيل والرد' : 'Select a ticket to view details & reply'}</p>
                </div>
              ) : loadingDetail || !detail ? (
                <div className="flex-1 flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
              ) : (
                <>
                  {/* Detail Header */}
                  <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={detail.user?.avatar_url || '/branding/famo-mark-approved-transparent.png'}
                          alt=""
                          className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/user/${detail.user?.id}`}
                            className="text-sm font-black text-slate-900 dark:text-white hover:underline truncate block"
                          >
                            {detail.user?.name || 'User'} <span className="font-mono text-xs text-slate-500">#{detail.user?.profile_id || '—'}</span>
                          </Link>
                          <div className="text-[11px] text-slate-500 truncate">
                            {detail.conversation.ticket_number} · {detail.conversation.subject}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button type="button" size="sm" variant="outline" onClick={handleClaim} className="h-8 text-[11px] font-bold gap-1">
                          <UserCheck className="w-3.5 h-3.5" />
                          {isAr ? 'استلام' : 'Claim'}
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => setTransferOpen(true)} className="h-8 text-[11px] font-bold gap-1 border-orange-300 text-orange-800 dark:text-orange-300">
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          {isAr ? 'إحالة لزميل' : 'Transfer'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleUpdateMeta({ status: 'resolved' })}
                          className="h-8 text-[11px] font-bold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isAr ? 'إنهاء' : 'Resolve'}
                        </Button>
                      </div>
                    </div>

                    {/* Meta selectors */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <select
                        value={detail.conversation.department}
                        onChange={(e) => void handleUpdateMeta({ department: e.target.value })}
                        className="h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-semibold"
                      >
                        {SUPPORT_DEPARTMENTS.map((d) => (
                          <option key={d.id} value={d.id}>{isAr ? d.ar.short : d.en.short}</option>
                        ))}
                      </select>
                      <select
                        value={detail.conversation.status}
                        onChange={(e) => void handleUpdateMeta({ status: e.target.value })}
                        className="h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-semibold"
                      >
                        {['received', 'in_review', 'replied', 'transferred', 'resolved'].map((st) => (
                          <option key={st} value={st}>{isAr ? SUPPORT_STATUS_META[st].ar : SUPPORT_STATUS_META[st].en}</option>
                        ))}
                      </select>
                      <select
                        value={detail.conversation.priority}
                        onChange={(e) => void handleUpdateMeta({ priority: e.target.value })}
                        className="h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-semibold"
                      >
                        {['normal', 'high', 'urgent'].map((pr) => (
                          <option key={pr} value={pr}>{isAr ? PRIORITY_META[pr].ar : PRIORITY_META[pr].en}</option>
                        ))}
                      </select>
                      {detail.assigned_staff && (
                        <Badge variant="outline" className="text-[10px] font-bold">
                          {isAr ? `المكلف: ${detail.assigned_staff.name}` : `Owner: ${detail.assigned_staff.name}`}
                        </Badge>
                      )}
                    </div>

                    {detail.conversation.ai_summary && (
                      <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 px-3 py-2 text-[11px] text-indigo-900 dark:text-indigo-200 flex items-start gap-2">
                        <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                        <div><strong>{isAr ? 'ملخص الذكاء الاصطناعي:' : 'AI Triage Summary:'}</strong> {detail.conversation.ai_summary}</div>
                      </div>
                    )}
                  </div>

                  {/* Conversation Stream */}
                  <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                    {(detail.messages || []).map((m) => {
                      const isInternal = Boolean(m.is_internal);
                      const isUser = m.sender_type === 'user';
                      const isAi = m.sender_type === 'ai';
                      const isSys = m.sender_type === 'system';
                      if (isSys) {
                        return (
                          <div key={m.id} className="text-center text-[11px] font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 rounded-lg py-1.5 px-3">
                            {m.body}
                          </div>
                        );
                      }
                      return (
                        <div key={m.id} className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                              isInternal
                                ? 'bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100'
                                : isUser
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                                  : isAi
                                    ? 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-950 dark:text-indigo-100'
                                    : 'bg-emerald-600 text-white'
                            }`}
                          >
                            <div className="text-[10px] font-black mb-0.5 flex items-center gap-1 opacity-80">
                              {isInternal && <Lock className="w-3 h-3" />}
                              <span>
                                {isInternal
                                  ? `${isAr ? 'ملاحظة داخلية' : 'Internal Note'} · ${m.sender_name || 'Staff'}`
                                  : isUser
                                    ? detail.user?.name || 'User'
                                    : isAi
                                      ? 'FAMO AI'
                                      : m.sender_name || 'Support'}
                              </span>
                            </div>
                            {m.body}
                            {m.attachment_path && <SignedAttachment path={m.attachment_path} name={m.attachment_name} />}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Reply Composer */}
                  <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-lg bg-slate-200/80 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setReplyMode('public')}
                          className={`px-2.5 py-1 rounded-md transition ${replyMode === 'public' ? 'bg-white dark:bg-slate-900 text-emerald-700 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
                        >
                          {isAr ? 'رد للمستخدم' : 'Public Reply'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyMode('internal')}
                          className={`px-2.5 py-1 rounded-md transition ${replyMode === 'internal' ? 'bg-amber-200 dark:bg-amber-900 text-amber-950 dark:text-amber-100 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
                        >
                          {isAr ? 'ملاحظة داخلية' : 'Internal Note'}
                        </button>
                      </div>

                      <Button type="button" size="sm" variant="outline" onClick={() => setShowCanned((v) => !v)} className="h-7 text-[11px] font-bold gap-1">
                        <Plus className="w-3 h-3" />
                        {isAr ? 'ردود سريعة' : 'Canned Replies'}
                      </Button>
                    </div>

                    {showCanned && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 space-y-2 max-h-40 overflow-y-auto">
                        <div className="flex flex-wrap gap-1.5">
                          {availableCanned.map((r) => (
                            <span key={r.id} className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px]">
                              <button
                                type="button"
                                className="font-bold hover:text-indigo-600"
                                onClick={() => {
                                  setReplyText(r.body);
                                  setShowCanned(false);
                                }}
                              >
                                {r.title}
                              </button>
                              {r.custom && (
                                <button
                                  type="button"
                                  className="text-rose-500"
                                  onClick={async () => {
                                    await adminSaveSupportCannedReply({ id: r.id, remove: true });
                                    await loadCanned();
                                  }}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <Input
                            value={newCannedTitle}
                            onChange={(e) => setNewCannedTitle(e.target.value)}
                            placeholder={isAr ? 'عنوان قالب جديد من النص الحالي...' : 'Save current reply as template...'}
                            className="h-7 text-[11px]"
                          />
                          <Button type="button" size="sm" disabled={savingCanned || !newCannedTitle.trim() || !replyText.trim()} onClick={handleSaveCustomCanned} className="h-7 text-[11px]">
                            {isAr ? 'حفظ' : 'Save'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {pendingFile && (
                      <div className="flex items-center justify-between text-xs bg-white dark:bg-slate-900 border rounded-lg px-2.5 py-1">
                        <span className="truncate">{pendingFile.name}</span>
                        <button type="button" onClick={() => setPendingFile(null)}><X className="w-3.5 h-3.5" /></button>
                      </div>
                    )}

                    <Textarea
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        replyMode === 'internal'
                          ? isAr ? 'اكتب ملاحظة داخلية تظهر للموظفين فقط...' : 'Write a private staff-only note...'
                          : isAr ? 'اكتب ردك للمستخدم...' : 'Write your reply to the user...'
                      }
                      className={`text-xs ${replyMode === 'internal' ? 'border-amber-300 bg-amber-50/50 dark:bg-amber-950/30' : ''}`}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer hover:text-indigo-600">
                        <Paperclip className="w-4 h-4" />
                        <span>{isAr ? 'إرفاق ملف' : 'Attach'}</span>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) setPendingFile(f);
                          }}
                        />
                      </label>
                      <div className="flex items-center gap-1.5">
                        {replyMode === 'public' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={sendingReply || (!replyText.trim() && !pendingFile)}
                            onClick={() => void handleSendReply(true)}
                            className="h-8 text-xs font-bold border-emerald-300 text-emerald-700"
                          >
                            {isAr ? 'رد وإنهاء' : 'Reply & Resolve'}
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={sendingReply || (!replyText.trim() && !pendingFile)}
                          onClick={() => void handleSendReply(false)}
                          className={`h-8 text-xs font-bold gap-1 text-white ${replyMode === 'internal' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}
                        >
                          {sendingReply ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className={`w-3.5 h-3.5 ${isAr ? '-scale-x-100' : ''}`} />}
                          {replyMode === 'internal' ? (isAr ? 'حفظ الملاحظة' : 'Add Note') : (isAr ? 'إرسال الرد' : 'Send')}
                        </Button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEDUPLICATED COMMON ISSUES */}
      {tab === 'common' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center gap-2">
            <select
              value={commonDeptFilter}
              onChange={(e) => setCommonDeptFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold"
            >
              <option value="all">{isAr ? 'جميع الأقسام' : 'All Departments'}</option>
              {SUPPORT_DEPARTMENTS.map((d) => (
                <option key={d.id} value={d.id}>{isAr ? d.ar.short : d.en.short}</option>
              ))}
            </select>
            <select
              value={commonStatusFilter}
              onChange={(e) => setCommonStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold"
            >
              <option value="all">{isAr ? 'جميع الحالات' : 'All Statuses'}</option>
              {Object.entries(COMMON_ISSUE_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>{isAr ? v.ar : v.en}</option>
              ))}
            </select>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadCommon()} className="h-9 gap-1.5 text-xs">
              <RefreshCw className={`w-3.5 h-3.5 ${loadingCommon ? 'animate-spin' : ''}`} />
              {isAr ? 'تحديث' : 'Refresh'}
            </Button>
          </div>

          {loadingCommon ? (
            <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
          ) : commonIssues.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center text-xs text-slate-500">
              {isAr ? 'لم يتم تسجيل شكاوى عامة متكررة بعد.' : 'No recurring general complaints logged yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {commonIssues.map((ci) => {
                const dm = getDepartmentMeta(ci.department, isAr);
                const sm = COMMON_ISSUE_STATUS_META[ci.status] || COMMON_ISSUE_STATUS_META.tracking;
                return (
                  <div key={ci.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${dm.badgeClass}`}>{dm.short}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sm.className}`}>{isAr ? sm.ar : sm.en}</span>
                        </div>
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">{ci.title}</h3>
                        <div className="font-mono text-[10px] text-slate-400">{ci.issue_key}</div>
                      </div>
                      <div className="shrink-0 rounded-xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 px-3 py-1.5 text-center">
                        <div className="text-lg font-black text-amber-900 dark:text-amber-200 leading-none">{ci.report_count}</div>
                        <div className="text-[9.5px] font-bold text-amber-700 dark:text-amber-300">{isAr ? 'مرات' : 'reports'}</div>
                      </div>
                    </div>
                    {ci.description && <p className="text-xs text-slate-600 dark:text-slate-300">{ci.description}</p>}
                    {Array.isArray(ci.recent_excerpts) && ci.recent_excerpts.length > 0 && (
                      <div className="space-y-1">
                        {ci.recent_excerpts.map((ex, i) => (
                          <div key={i} className="text-[11px] bg-slate-50 dark:bg-slate-950 rounded-lg px-2.5 py-1.5 text-slate-600 dark:text-slate-300 border border-slate-100 dark:border-slate-800">
                            “{ex}”
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        value={ci.status}
                        onChange={(e) => void handleCommonUpdate(ci.id, { status: e.target.value })}
                        className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-semibold"
                      >
                        {Object.entries(COMMON_ISSUE_STATUS_META).map(([k, v]) => (
                          <option key={k} value={k}>{isAr ? v.ar : v.en}</option>
                        ))}
                      </select>
                      <select
                        value={ci.assigned_staff_id || ''}
                        onChange={(e) => void handleCommonUpdate(ci.id, { assignedStaffId: e.target.value || null })}
                        className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-semibold"
                      >
                        <option value="">{isAr ? 'تعيين مسؤول...' : 'Assign owner...'}</option>
                        {staffList.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STAFF PERFORMANCE METRICS */}
      {tab === 'staff' && (
        <div className="space-y-3">
          <div className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1">
            {[
              { id: 'week', en: 'This Week', ar: 'هذا الأسبوع' },
              { id: 'prev_week', en: 'Last Week', ar: 'الأسبوع الماضي' },
              { id: 'month', en: 'This Month', ar: 'هذا الشهر' },
              { id: 'all', en: 'All Time', ar: 'الكل' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setMetricsPeriod(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  metricsPeriod === p.id ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isAr ? p.ar : p.en}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-sm">
            {loadingMetrics ? (
              <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-start p-3 font-extrabold">{isAr ? 'الموظف' : 'Staff Member'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'المستلَمة' : 'Claimed'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'الردود' : 'Replied'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'محالة لزميل' : 'Transferred Out'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'واردة من زميل' : 'Transferred In'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'المُنتهية' : 'Resolved'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'مفتوحة الآن' : 'Open Now'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'متوسط أول رد' : 'Avg 1st Reply'}</th>
                    <th className="p-3 font-extrabold">{isAr ? 'التقييم' : 'CSAT'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {metrics.map((m) => (
                    <tr key={m.staff_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <img src={m.avatar_url || '/branding/famo-mark-approved-transparent.png'} alt="" className="w-8 h-8 rounded-full object-cover border" />
                          <div>
                            <div className="font-black text-slate-900 dark:text-white">{m.name}</div>
                            <div className="text-[10px] text-slate-500 uppercase">{m.staff_role} · #{m.profile_id}</div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-center font-black">{m.claimed_count}</td>
                      <td className="p-3 text-center font-bold text-indigo-700 dark:text-indigo-300">{m.replied_count}</td>
                      <td className="p-3 text-center font-bold text-orange-600">{m.transferred_out_count}</td>
                      <td className="p-3 text-center font-bold text-sky-600">{m.transferred_in_count}</td>
                      <td className="p-3 text-center font-black text-emerald-700 dark:text-emerald-400">{m.resolved_count}</td>
                      <td className="p-3 text-center font-bold">{m.active_assigned_count}</td>
                      <td className="p-3 text-center" dir="ltr">{m.avg_first_response_minutes != null ? `${m.avg_first_response_minutes}m` : '—'}</td>
                      <td className="p-3 text-center">
                        {m.avg_csat_rating != null ? (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {m.avg_csat_rating} ({m.rated_count})
                          </span>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                  {metrics.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-500">
                        {isAr ? 'لا يوجد موظفون بصلاحية الدعم حالياً.' : 'No staff members currently have Support Desk permission.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent dir={dir} className="sm:max-w-md">
          <DialogHeader className="text-start">
            <DialogTitle>{isAr ? 'إحالة التذكرة إلى زميل' : 'Transfer Ticket to Colleague'}</DialogTitle>
            <DialogDescription>
              {isAr ? 'اختر الموظف المستلم وأضف ملاحظة داخلية توضح سبب الإحالة.' : 'Select the target staff member and add a private handoff note.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransfer} className="space-y-3">
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {staffList.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setTransferStaffId(s.id)}
                  className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-start transition ${
                    transferStaffId === s.id
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <img src={s.avatar_url || '/branding/famo-mark-approved-transparent.png'} alt="" className="w-8 h-8 rounded-full object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black truncate">{s.name}</div>
                    <div className="text-[10px] text-slate-500 uppercase">{s.staff_role} · #{s.profile_id}</div>
                  </div>
                </button>
              ))}
            </div>
            <div>
              <label className="text-xs font-bold block mb-1">{isAr ? 'تعديل القسم (اختياري)' : 'Department (optional)'}</label>
              <select
                value={transferDept}
                onChange={(e) => setTransferDept(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold"
              >
                {SUPPORT_DEPARTMENTS.map((d) => (
                  <option key={d.id} value={d.id}>{isAr ? d.ar.label : d.en.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold block mb-1">{isAr ? 'سبب الإحالة (داخلي لا يراه المستخدم)' : 'Handoff Note (internal)'}</label>
              <Textarea
                rows={2}
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder={isAr ? 'مثال: يحتاج مراجعة إيصال الدفع من قسم المالية...' : 'e.g. Needs finance verification of payment receipt...'}
                className="text-xs"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
              <Button type="submit" disabled={!transferStaffId || transferring} className="bg-orange-600 hover:bg-orange-700 text-white">
                {transferring && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {isAr ? 'تأكيد الإحالة' : 'Transfer Ticket'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
