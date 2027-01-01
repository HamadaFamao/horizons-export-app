import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  FileText,
  Headphones,
  Loader2,
  Lock,
  MessageSquarePlus,
  Paperclip,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Ticket,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useMobileKeyboardViewport from '@/hooks/useMobileKeyboardViewport';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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
  COMMON_ISSUE_STATUS_META,
  SUPPORT_DEPARTMENTS,
  SUPPORT_STATUS_META,
  getDepartmentMeta,
} from '@/lib/supportDepartments';
import {
  escalateSupportToTicket,
  getSignedSupportAttachmentUrl,
  getSupportConversationDetail,
  listMySupportConversations,
  rateSupportTicket,
  sendAiSupportMessage,
  sendSupportUserMessage,
  startOrGetSupportConversation,
  uploadSupportAttachment,
} from '@/lib/supportCenterService';

const DEPT_ICONS = {
  ShieldCheck,
  Wallet,
  Building2,
  Radio,
  Store,
  AlertTriangle,
};

function AttachmentPreview({ path, name, isAr }) {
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

  if (!path) return null;
  if (!url) {
    return (
      <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-black/10 px-2.5 py-1 text-[11px]">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>{name || (isAr ? 'مرفق' : 'Attachment')}</span>
      </div>
    );
  }
  return isImage ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block mt-2">
      <img
        src={url}
        alt={name || 'attachment'}
        className="max-h-48 max-w-full rounded-xl border border-black/10 object-cover hover:opacity-90 transition"
      />
    </a>
  ) : (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-current/20 bg-black/10 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-black/15 transition"
    >
      <FileText className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate max-w-[180px]">{name || 'PDF Document'}</span>
    </a>
  );
}

export default function SupportCenterPage() {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { containerStyle } = useMobileKeyboardViewport(true);

  const lang = String(i18n.resolvedLanguage || i18n.language || 'en').toLowerCase();
  const isAr = lang.startsWith('ar');
  const dir = isAr ? 'rtl' : 'ltr';

  const [view, setView] = useState(() =>
    searchParams.get('tab') === 'tickets' ? 'tickets' : 'ai'
  );
  const [activeDept, setActiveDept] = useState(() => {
    const d = searchParams.get('dept');
    return SUPPORT_DEPARTMENTS.some((x) => x.id === d) ? d : 'account_kyc';
  });

  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [assignedStaff, setAssignedStaff] = useState(null);
  const [commonIssue, setCommonIssue] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingConv, setLoadingConv] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [pendingFile, setPendingFile] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escalateSubject, setEscalateSubject] = useState('');
  const [escalating, setEscalating] = useState(false);

  const [ratingHover, setRatingHover] = useState(0);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  const endRef = useRef(null);
  const fileInputRef = useRef(null);

  const unreadTicketsCount = useMemo(
    () => conversations.reduce((sum, c) => sum + Number(c.user_unread_count || 0), 0),
    [conversations]
  );

  const loadList = useCallback(async () => {
    try {
      const rows = await listMySupportConversations();
      setConversations(rows);
    } catch {
      // ignore transient error
    }
  }, []);

  const loadDetail = useCallback(async (convId) => {
    if (!convId) return;
    setLoadingConv(true);
    try {
      const detail = await getSupportConversationDetail(convId);
      setActiveConv(detail.conversation);
      setActiveDept(detail.conversation.department);
      setAssignedStaff(detail.assigned_staff || null);
      setCommonIssue(detail.common_issue || null);
      setMessages(Array.isArray(detail.messages) ? detail.messages : []);
      setRatingValue(Number(detail.conversation.csat_rating || 0));
      void loadList();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل المحادثة' : 'Could not load conversation',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoadingConv(false);
    }
  }, [isAr, loadList, toast]);

  const openDepartment = useCallback(
    async (deptId, forceNew = false) => {
      setActiveDept(deptId);
      setView('ai');
      setLoadingConv(true);
      try {
        const res = await startOrGetSupportConversation(deptId, forceNew);
        setActiveConv(res.conversation);
        await loadDetail(res.conversation.id);
      } catch (err) {
        toast({
          title: isAr ? 'تعذر فتح المحادثة' : 'Could not start chat',
          description: err?.message,
          variant: 'destructive',
        });
        setLoadingConv(false);
      }
    },
    [isAr, loadDetail, toast]
  );

  useEffect(() => {
    if (!user?.id) return;
    void loadList();
    const ticketId = searchParams.get('id');
    if (ticketId) {
      setView('ai');
      void loadDetail(ticketId);
    } else if (searchParams.get('tab') !== 'tickets') {
      void openDepartment(activeDept, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const canOpenHumanTicket = Boolean(
    activeConv &&
      activeConv.mode === 'ai' &&
      (Number(activeConv.ai_turns || 0) >= 1 || activeConv.ai_escalation_suggested)
  );

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: isAr ? 'حجم الملف كبير جداً' : 'File too large',
        description: isAr ? 'الحد الأقصى 5 ميجابايت.' : 'Maximum file size is 5 MB.',
        variant: 'destructive',
      });
      return;
    }
    setPendingFile(file);
  };

  const handleSend = async (customText = null) => {
    const text = (customText !== null ? customText : draft).trim();
    if ((!text && !pendingFile) || !activeConv || sending) return;

    setSending(true);
    let attachmentPath = null;
    let attachmentName = null;
    try {
      if (pendingFile) {
        setUploadingFile(true);
        const uploaded = await uploadSupportAttachment(pendingFile, user.id);
        attachmentPath = uploaded.path;
        attachmentName = uploaded.name;
        setPendingFile(null);
        setUploadingFile(false);
      }

      if (customText === null) setDraft('');

      // Optimistic user bubble
      const tempId = `tmp-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          sender_type: 'user',
          sender_id: user.id,
          body: text,
          attachment_path: attachmentPath,
          attachment_name: attachmentName,
          created_at: new Date().toISOString(),
        },
      ]);

      if (activeConv.mode === 'ai') {
        const res = await sendAiSupportMessage({
          conversationId: activeConv.id,
          message: text,
          language: lang,
          attachmentPath,
          attachmentName,
        });
        await loadDetail(activeConv.id);
        if (res?.ticket_number) {
          toast({
            title: isAr ? `تم فتح التذكرة ${res.ticket_number}` : `Ticket ${res.ticket_number} Opened`,
            description: isAr
              ? 'تم تحويل طلبك مباشرة إلى فريق الدعم البشري.'
              : 'Your request has been routed directly to our support team.',
          });
        } else if (res?.common_issue) {
          toast({
            title: isAr ? 'تم تسجيل البلاغ ضمن الشكاوى المتكررة' : 'Added to Shared Issue Tracker',
            description: isAr
              ? `إجمالي البلاغات المسجلة: ${res.common_issue.report_count}`
              : `Total reports logged: ${res.common_issue.report_count}`,
          });
        }
      } else {
        await sendSupportUserMessage({
          conversationId: activeConv.id,
          body: text,
          attachmentPath,
          attachmentName,
        });
        await loadDetail(activeConv.id);
      }
    } catch (err) {
      toast({
        title: isAr ? 'فشل إرسال الرسالة' : 'Failed to send message',
        description: err?.message,
        variant: 'destructive',
      });
      await loadDetail(activeConv.id);
    } finally {
      setUploadingFile(false);
      setSending(false);
    }
  };

  const handleEscalate = async (e) => {
    e.preventDefault();
    if (!activeConv || escalating) return;
    setEscalating(true);
    try {
      const res = await escalateSupportToTicket({
        conversationId: activeConv.id,
        subject: escalateSubject.trim() || null,
        aiSummary: activeConv.ai_summary || null,
      });
      setEscalateOpen(false);
      setEscalateSubject('');
      await loadDetail(activeConv.id);
      toast({
        title: isAr ? `تم فتح التذكرة ${res.ticket_number}` : `Ticket ${res.ticket_number} Created`,
        description: isAr
          ? 'سيقوم أحد موظفي الدعم بمراجعة محادثتك والرد عليك قريباً.'
          : 'A support specialist will review your chat and reply shortly.',
      });
    } catch (err) {
      toast({
        title: isAr ? 'يجب التحدث مع المساعد الذكي أولاً' : 'Please chat with AI first',
        description:
          err?.message === 'ai_discussion_required'
            ? isAr
              ? 'أرسل استفسارك للمساعد الذكي أولاً ليحاول حلّه تلقائياً قبل فتح تذكرة.'
              : 'Describe your issue to FAMO AI first so it can try to guide you before opening a ticket.'
            : err?.message,
        variant: 'destructive',
      });
    } finally {
      setEscalating(false);
    }
  };

  const handleRate = async () => {
    if (!activeConv || ratingValue < 1 || submittingRating) return;
    setSubmittingRating(true);
    try {
      await rateSupportTicket(activeConv.id, ratingValue, ratingComment.trim() || null);
      await loadDetail(activeConv.id);
      toast({
        title: isAr ? 'شكراً لتقييمك!' : 'Thank you for rating!',
        description: isAr ? 'تقييمك يساعدنا على تطوير خدمة الدعم.' : 'Your feedback helps us improve support quality.',
      });
    } catch (err) {
      toast({ title: isAr ? 'تعذر حفظ التقييم' : 'Rating failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSubmittingRating(false);
    }
  };

  const deptMeta = getDepartmentMeta(activeDept, isAr);
  const statusMeta = activeConv ? SUPPORT_STATUS_META[activeConv.status] || SUPPORT_STATUS_META.ai_active : null;

  return (
    <div
      dir={dir}
      style={containerStyle}
      className="fixed inset-0 z-[55] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden"
    >
      <Helmet>
        <title>{isAr ? 'مركز الدعم الذكي — فامو' : 'FAMO AI Support Center'}</title>
      </Helmet>

      {/* Top Header */}
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => navigate(-1)}
              className="h-9 w-9 shrink-0 rounded-xl"
              aria-label={isAr ? 'رجوع' : 'Back'}
            >
              <ArrowLeft className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
            </Button>
            <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Headphones className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black truncate leading-tight">
                {isAr ? 'مركز الدعم والمساعدة الذكي' : 'FAMO AI Support Center'}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                {isAr ? 'مساعد ذكي فوري 24/7 + فريق الدعم' : '24/7 AI Assistant + Human Support Desk'}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 shrink-0">
            <button
              type="button"
              data-testid="support-tab-ai"
              onClick={() => {
                setView('ai');
                setSearchParams({}, { replace: true });
                if (!activeConv) void openDepartment(activeDept, false);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] sm:text-xs font-bold transition ${
                view === 'ai'
                  ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAr ? 'مساعد AI' : 'AI Support'}</span>
            </button>
            <button
              type="button"
              data-testid="support-tab-tickets"
              onClick={() => {
                setView('tickets');
                setSearchParams({ tab: 'tickets' }, { replace: true });
                void loadList();
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] sm:text-xs font-bold transition ${
                view === 'tickets'
                  ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>{isAr ? 'تذاكري' : 'My Tickets'}</span>
              {unreadTicketsCount > 0 && (
                <span className="inline-flex min-w-[18px] h-[18px] px-1 items-center justify-center rounded-full bg-red-600 text-[10px] font-black text-white">
                  {unreadTicketsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {view === 'tickets' ? (
        <main className="flex-1 overflow-y-auto px-3 sm:px-5 py-4">
          <div className="mx-auto max-w-4xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                {isAr ? 'جميع التذاكر والمحادثات السابقة' : 'All Support Tickets & Chats'}
              </h2>
              <Button
                type="button"
                size="sm"
                onClick={() => openDepartment(activeDept, true)}
                className="h-8 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>{isAr ? 'محادثة جديدة' : 'New AI Chat'}</span>
              </Button>
            </div>

            {conversations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
                <Headphones className="w-10 h-10 mx-auto text-indigo-400" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {isAr ? 'لا توجد تذاكر أو محادثات بعد' : 'No support tickets or chats yet'}
                </p>
                <Button
                  type="button"
                  onClick={() => openDepartment('account_kyc', true)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  {isAr ? 'ابدأ محادثة مع مساعد فامو الذكي' : 'Start chatting with FAMO AI'}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5">
                {conversations.map((c) => {
                  const dm = getDepartmentMeta(c.department, isAr);
                  const sm = SUPPORT_STATUS_META[c.status] || SUPPORT_STATUS_META.ai_active;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setView('ai');
                        void loadDetail(c.id);
                      }}
                      className="w-full text-start rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 hover:border-indigo-400 dark:hover:border-indigo-500 transition shadow-sm flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          {c.ticket_number ? (
                            <span className="font-mono text-[11px] font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800">
                              {c.ticket_number}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                              {isAr ? 'محادثة AI' : 'AI Chat'}
                            </span>
                          )}
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${dm.badgeClass}`}>
                            {dm.short}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sm.className}`}>
                            {isAr ? sm.ar : sm.en}
                          </span>
                        </div>
                        {Number(c.user_unread_count || 0) > 0 && (
                          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-black text-white">
                            {c.user_unread_count}
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                        {c.subject || c.last_message_preview || dm.label}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {c.assigned_staff_name
                            ? `${isAr ? 'الموظف المكلف:' : 'Assigned:'} ${c.assigned_staff_name}`
                            : c.mode === 'ticket'
                              ? isAr ? 'بانتظار استلام موظف' : 'Waiting for specialist'
                              : isAr ? 'مساعد فامو الذكي' : 'FAMO AI Assistant'}
                        </span>
                        <span dir="ltr">
                          {new Date(c.last_message_at).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col mx-auto w-full max-w-5xl">
          {/* 6 Department Specialty Tabs */}
          <div className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 sm:px-4 py-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {SUPPORT_DEPARTMENTS.map((dept) => {
                const Icon = DEPT_ICONS[dept.icon] || Sparkles;
                const active = activeDept === dept.id;
                const meta = isAr ? dept.ar : dept.en;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    data-testid={`support-dept-${dept.id}`}
                    onClick={() => openDepartment(dept.id, false)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                      active
                        ? `${dept.ringClass} text-slate-900 dark:text-white shadow-sm`
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{meta.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Ticket / AI Status Banner */}
          {activeConv && (
            <div className="shrink-0 px-3 sm:px-4 py-2 bg-slate-100/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {activeConv.ticket_number && (
                  <span className="font-mono text-[11px] font-black bg-white dark:bg-slate-950 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-md">
                    {activeConv.ticket_number}
                  </span>
                )}
                {statusMeta && (
                  <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusMeta.className}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                    {isAr ? statusMeta.ar : statusMeta.en}
                  </span>
                )}
                {assignedStaff && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <User className="w-3.5 h-3.5 text-emerald-600" />
                    {assignedStaff.name}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeConv.mode === 'ticket' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openDepartment(activeDept, true)}
                    className="h-7 px-2.5 text-[11px] font-bold gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isAr ? 'محادثة AI جديدة' : 'New AI Chat'}</span>
                  </Button>
                )}

                {canOpenHumanTicket && (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="support-escalate-btn"
                    onClick={() => {
                      setEscalateSubject(activeConv.subject || '');
                      setEscalateOpen(true);
                    }}
                    className="h-7 px-2.5 text-[11px] font-bold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                  >
                    <Headphones className="w-3.5 h-3.5" />
                    <span>{isAr ? 'التحدث مع موظف / فتح تذكرة' : 'Talk to Staff / Open Ticket'}</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Chat Messages Stream */}
          <main className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 space-y-3">
            {loadingConv ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              </div>
            ) : (
              <>
                {/* Welcome Department Card when conversation is brand new */}
                {messages.length === 0 && (
                  <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-sm max-w-2xl mx-auto">
                    <div className="flex items-start gap-3">
                      <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${deptMeta.color} text-white flex items-center justify-center shrink-0 shadow-md`}>
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                          {deptMeta.label}
                        </h2>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {deptMeta.desc}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/70 p-3 flex items-start gap-2 text-[11.5px] text-indigo-900 dark:text-indigo-200">
                      <Lock className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                      <span>
                        {isAr
                          ? 'ابدأ بمناقشة مشكلتك مع مساعد فامو الذكي ليحاول إرشادك وحلّها فوراً. إذا احتاج الأمر تدخل موظف أو كانت شكوى عامة متكررة، سيظهر خيار فتح التذكرة أو تسجيلها تلقائياً.'
                          : 'Start by chatting with FAMO AI so it can guide you and resolve your issue right away. If human assistance is needed, the option to open a ticket unlocks immediately after your first AI exchange.'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {isAr ? 'أسئلة شائعة سريعة:' : 'Quick questions:'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {deptMeta.starters.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void handleSend(q)}
                            className="rounded-full border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition text-start"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {messages.map((m) => {
                  const isUser = m.sender_type === 'user';
                  const isAi = m.sender_type === 'ai';
                  const isStaff = m.sender_type === 'staff';
                  const isSystem = m.sender_type === 'system';

                  if (isSystem) {
                    const meta = m.metadata || {};
                    const isCommon = meta.kind === 'common_issue_logged';
                    const ciStatus = isCommon
                      ? COMMON_ISSUE_STATUS_META[meta.status] || COMMON_ISSUE_STATUS_META.tracking
                      : null;
                    return (
                      <div key={m.id} className="flex justify-center">
                        <div
                          data-testid={isCommon ? 'support-common-issue-card' : 'support-system-card'}
                          className={`max-w-md w-full rounded-2xl border px-3.5 py-2.5 text-xs text-center space-y-1 ${
                            isCommon
                              ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-100'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-700/70 dark:bg-emerald-950/40 dark:text-emerald-100'
                          }`}
                        >
                          <div className="font-bold flex items-center justify-center gap-1.5">
                            {isCommon ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            <span>{m.body}</span>
                          </div>
                          {isCommon && (
                            <div className="flex items-center justify-center gap-2 pt-0.5 text-[10.5px]">
                              <span className="font-black bg-amber-200/80 dark:bg-amber-900 px-2 py-0.5 rounded-full">
                                {isAr ? `عدد البلاغات: ${meta.report_count || 1}` : `Reports: ${meta.report_count || 1}`}
                              </span>
                              {ciStatus && (
                                <span className={`font-bold px-2 py-0.5 rounded-full border ${ciStatus.className}`}>
                                  {isAr ? ciStatus.ar : ciStatus.en}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 shadow-sm text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          isUser
                            ? 'bg-gradient-to-br from-indigo-600 to-sky-600 text-white rounded-ee-md'
                            : isStaff
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-slate-900 dark:text-slate-100 rounded-es-md'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-es-md'
                        }`}
                      >
                        {(isAi || isStaff) && (
                          <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-extrabold">
                            {isAi ? (
                              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                                <Sparkles className="w-3 h-3" />
                                {isAr ? 'مساعد فامو الذكي' : 'FAMO AI Assistant'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                                <Headphones className="w-3 h-3" />
                                {m.sender_name || (isAr ? 'فريق دعم فامو' : 'FAMO Support Staff')}
                              </span>
                            )}
                          </div>
                        )}
                        {m.body && <div>{m.body}</div>}
                        {m.attachment_path && (
                          <AttachmentPreview path={m.attachment_path} name={m.attachment_name} isAr={isAr} />
                        )}
                        <div className={`mt-1 text-[9.5px] ${isUser ? 'text-white/75 text-end' : 'text-slate-400 text-end'}`} dir="ltr">
                          {new Date(m.created_at).toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {sending && activeConv?.mode === 'ai' && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs text-slate-500 inline-flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                      <span>{isAr ? 'مساعد فامو يكتب الرد...' : 'FAMO AI is thinking...'}</span>
                    </div>
                  </div>
                )}

                {/* Linked Common Issue Summary Pill */}
                {commonIssue && activeConv?.mode === 'ai' && (
                  <div className="max-w-md mx-auto rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                    <span className="font-bold truncate">{commonIssue.title}</span>
                    <span className="shrink-0 font-black">
                      {isAr ? `${commonIssue.report_count} بلاغ` : `${commonIssue.report_count} reports`}
                    </span>
                  </div>
                )}

                {/* CSAT Star Rating Card once ticket is resolved */}
                {activeConv?.mode === 'ticket' && activeConv.status === 'resolved' && (
                  <div
                    data-testid="support-csat-card"
                    className="max-w-md mx-auto rounded-2xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 p-4 space-y-3 text-center shadow-sm"
                  >
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      {activeConv.csat_rating
                        ? isAr ? 'شكراً لتقييمك خدمة الدعم!' : 'Thanks for rating your experience!'
                        : isAr ? 'كيف تقيّم تعامل فريق الدعم معك؟' : 'Rate your support experience'}
                    </div>
                    <div className="flex items-center justify-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          disabled={Boolean(activeConv.csat_rating)}
                          onMouseEnter={() => setRatingHover(star)}
                          onMouseLeave={() => setRatingHover(0)}
                          onClick={() => setRatingValue(star)}
                          className="p-1 transition hover:scale-110 disabled:cursor-default"
                        >
                          <Star
                            className={`w-7 h-7 ${
                              star <= (ratingHover || ratingValue)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    {!activeConv.csat_rating && (
                      <>
                        <Input
                          value={ratingComment}
                          onChange={(e) => setRatingComment(e.target.value)}
                          placeholder={isAr ? 'ملاحظة اختيارية...' : 'Optional feedback note...'}
                          className="text-xs h-9"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={ratingValue < 1 || submittingRating}
                          onClick={handleRate}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                        >
                          {submittingRating && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                          {isAr ? 'إرسال التقييم' : 'Submit Rating'}
                        </Button>
                      </>
                    )}
                  </div>
                )}

                <div ref={endRef} />
              </>
            )}
          </main>

          {/* Bottom Composer */}
          <footer className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 sm:p-3 space-y-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            {pendingFile && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs">
                <span className="truncate font-semibold">{pendingFile.name}</span>
                <button type="button" onClick={() => setPendingFile(null)} className="text-slate-500 hover:text-red-500">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Gate hint when AI turns === 0 */}
            {activeConv?.mode === 'ai' && !canOpenHumanTicket && (
              <div
                data-testid="support-ai-first-gate"
                className="text-[11px] text-center text-slate-500 dark:text-slate-400"
              >
                {isAr
                  ? 'اشرح مشكلتك للمساعد الذكي أولاً ليحاول حلّها، وبعدها يتفعّل زر تحويل الطلب لموظف.'
                  : 'Chat with FAMO AI first — the option to open a human ticket unlocks right after the AI responds.'}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-end gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={sending || uploadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="h-10 w-10 shrink-0 rounded-xl"
                title={isAr ? 'إرفاق صورة أو PDF' : 'Attach image or PDF'}
              >
                <Paperclip className="w-4 h-4" />
              </Button>
              <Textarea
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  activeConv?.mode === 'ticket'
                    ? isAr ? 'اكتب رسالتك لفريق الدعم...' : 'Reply to support staff...'
                    : isAr ? 'اسأل مساعد فامو الذكي...' : 'Ask FAMO AI anything...'
                }
                className="min-h-[40px] max-h-28 resize-none rounded-xl text-sm py-2"
              />
              <Button
                type="submit"
                size="icon"
                disabled={sending || (!draft.trim() && !pendingFile)}
                className="h-10 w-10 shrink-0 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white"
                aria-label={isAr ? 'إرسال' : 'Send'}
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className={`w-4 h-4 ${isAr ? '-scale-x-100' : ''}`} />}
              </Button>
            </form>
          </footer>
        </div>
      )}

      {/* Confirm Open Human Ticket Dialog */}
      <Dialog open={escalateOpen} onOpenChange={setEscalateOpen}>
        <DialogContent dir={dir} className="sm:max-w-md">
          <DialogHeader className="text-start">
            <DialogTitle>{isAr ? 'تحويل المحادثة إلى موظف دعم' : 'Open Support Ticket'}</DialogTitle>
            <DialogDescription>
              {isAr
                ? 'سيصل كامل سياق محادثتك مع الذكاء الاصطناعي وملخصها مباشرة لموظف الدعم المختص.'
                : 'Your full AI chat history and summary will be forwarded to a support specialist.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEscalate} className="space-y-3">
            <div>
              <label className="text-xs font-bold block mb-1">
                {isAr ? 'عنوان مختصر للطلب (اختياري)' : 'Short Subject (optional)'}
              </label>
              <Input
                value={escalateSubject}
                onChange={(e) => setEscalateSubject(e.target.value)}
                maxLength={140}
                placeholder={isAr ? 'مثال: شحنة عملات لم تصل بعد الدفع' : 'e.g. Missing coin recharge after payment'}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setEscalateOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={escalating} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {escalating && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {isAr ? 'فتح التذكرة الآن' : 'Open Ticket'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
