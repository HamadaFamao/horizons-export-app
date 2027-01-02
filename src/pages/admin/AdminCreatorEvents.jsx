import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  CheckCircle2,
  Coins,
  Gift,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { supabase } from '@/lib/supabaseClient';
import EventReviewAssetsGallery from '@/components/events/EventReviewAssetsGallery';
import CreateCreatorEventModal from '@/components/events/CreateCreatorEventModal';
import { EVENT_FORMATS, EVENT_LANGUAGES } from '@/lib/creatorEventsTemplates';
import {
  adminAssignCreatorEvent,
  adminGrantCreatorEventPass,
  adminListCreatorEventsQueue,
  adminRevokeCreatorEventPass,
  adminUpdateCreatorEventSettings,
  reviewCreatorEvent,
} from '@/lib/creatorEventsService';

const STATUS_BADGES = {
  pending_review: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  live_now: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  rejected: 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300',
  cancelled: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const FUNDING_BADGES = {
  coins: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  admin_gift: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  admin_official: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200',
};

export default function AdminCreatorEvents() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const dir = i18n.dir() || (isAr ? 'rtl' : 'ltr');
  const { toast } = useToast();

  const [tab, setTab] = useState('queue'); // 'queue' | 'passes' | 'official' | 'pricing'
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    is_hq_reviewer: true,
    events: [],
    counts: {},
    divisions: [],
    staff_members: [],
    settings: { card_daily_coins: 500, card_strip_daily_coins: 1500, hero_banner_daily_coins: 2500 },
    gift_passes: [],
  });

  // Filters
  const [statusFilter, setStatusFilter] = useState('pending_review');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [staffFilter, setStaffFilter] = useState('');
  const [langFilter, setLangFilter] = useState('');

  // Assign / Route Modal
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignDivisionId, setAssignDivisionId] = useState('');
  const [assignStaffId, setAssignStaffId] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [busyAssign, setBusyAssign] = useState(false);

  // Reject / Stop Modal
  const [decisionTarget, setDecisionTarget] = useState(null); // { event, decision }
  const [decisionNote, setDecisionNote] = useState('');
  const [busyReviewId, setBusyReviewId] = useState('');

  // Gift pass form
  const [passLookup, setPassLookup] = useState('');
  const [passUser, setPassUser] = useState(null);
  const [lookingUpUser, setLookingUpUser] = useState(false);
  const [passFormat, setPassFormat] = useState('hero_banner');
  const [passDays, setPassDays] = useState(3);
  const [passReason, setPassReason] = useState('');
  const [grantingPass, setGrantingPass] = useState(false);

  // Pricing & AI settings form
  const [priceCard, setPriceCard] = useState('500');
  const [priceStrip, setPriceStrip] = useState('1500');
  const [priceHero, setPriceHero] = useState('2500');
  const [aiArtworkEnabled, setAiArtworkEnabled] = useState(false);
  const [savingPrices, setSavingPrices] = useState(false);

  // Official Event Modal
  const [officialModalOpen, setOfficialModalOpen] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminListCreatorEventsQueue({
        status: statusFilter,
        divisionId: divisionFilter || null,
        staffId: staffFilter || null,
        language: langFilter || null,
      });
      setData({
        is_hq_reviewer: Boolean(res?.is_hq_reviewer),
        events: res?.events || [],
        counts: res?.counts || {},
        divisions: res?.divisions || [],
        staff_members: res?.staff_members || [],
        settings: res?.settings || { card_daily_coins: 500, card_strip_daily_coins: 1500, hero_banner_daily_coins: 2500 },
        gift_passes: res?.gift_passes || [],
      });
      if (res?.settings) {
        setPriceCard(String(res.settings.card_daily_coins ?? 500));
        setPriceStrip(String(res.settings.card_strip_daily_coins ?? 1500));
        setPriceHero(String(res.settings.hero_banner_daily_coins ?? 2500));
        setAiArtworkEnabled(Boolean(res.settings.ai_artwork_enabled));
      }
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, divisionFilter, staffFilter, langFilter, toast]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleOpenAssign = (ev) => {
    setAssignTarget(ev);
    setAssignDivisionId(ev.assigned_division_id || '');
    setAssignStaffId(ev.assigned_staff_id || '');
    setAssignNote(ev.assignment_note || '');
  };

  const handleSaveAssign = async () => {
    if (!assignTarget || busyAssign) return;
    setBusyAssign(true);
    try {
      await adminAssignCreatorEvent({
        eventId: assignTarget.id,
        divisionId: assignDivisionId || null,
        staffId: assignStaffId || null,
        note: assignNote,
      });
      toast({ title: isAr ? 'تمت إحالة الفعالية وإرسال إشعار للمختص' : 'Event routed and reviewer notified' });
      setAssignTarget(null);
      await loadQueue();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyAssign(false);
    }
  };

  const handleQuickApprove = async (ev) => {
    setBusyReviewId(ev.id);
    try {
      await reviewCreatorEvent({ eventId: ev.id, decision: 'approve' });
      toast({ title: isAr ? 'تم اعتماد ونشر الفعالية' : 'Event approved and published' });
      await loadQueue();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyReviewId('');
    }
  };

  const handleConfirmDecision = async () => {
    if (!decisionTarget || busyReviewId) return;
    setBusyReviewId(decisionTarget.event.id);
    try {
      await reviewCreatorEvent({
        eventId: decisionTarget.event.id,
        decision: decisionTarget.decision,
        note: decisionNote,
      });
      toast({
        title:
          decisionTarget.decision === 'reject'
            ? isAr ? 'تم الرفض وإعادة العملات/القسيمة تلقائياً' : 'Rejected with automatic refund/restore'
            : isAr ? 'تم إيقاف الفعالية' : 'Event stopped',
      });
      setDecisionTarget(null);
      setDecisionNote('');
      await loadQueue();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyReviewId('');
    }
  };

  const handleLookupPassUser = async () => {
    const clean = passLookup.trim();
    if (!clean) return;
    setLookingUpUser(true);
    setPassUser(null);
    try {
      const pid = Number(clean.replace(/[^0-9]/g, ''));
      if (Number.isInteger(pid) && pid > 0 && /^\d+$/.test(clean.replace(/^#/, ''))) {
        const { data: u } = await supabase
          .from('v_user_profile_public')
          .select('id, profile_id, name, avatar_url')
          .eq('profile_id', pid)
          .maybeSingle();
        if (u) setPassUser(u);
        else toast({ variant: 'destructive', title: isAr ? 'المستخدم غير موجود' : 'User not found' });
      } else {
        const { data: u } = await supabase
          .from('v_user_profile_public')
          .select('id, profile_id, name, avatar_url')
          .ilike('name', `%${clean}%`)
          .limit(1)
          .maybeSingle();
        if (u) setPassUser(u);
        else toast({ variant: 'destructive', title: isAr ? 'المستخدم غير موجود' : 'User not found' });
      }
    } finally {
      setLookingUpUser(false);
    }
  };

  const handleGrantPass = async (e) => {
    e.preventDefault();
    const target = passUser?.profile_id ? String(passUser.profile_id) : passLookup.trim();
    if (!target) {
      toast({ variant: 'destructive', title: isAr ? 'اختر المستخدم أو أدخل ID' : 'Select a user or enter #ID' });
      return;
    }
    setGrantingPass(true);
    try {
      const res = await adminGrantCreatorEventPass({
        recipientLookup: target,
        displayFormat: passFormat,
        durationDays: Number(passDays || 3),
        reason: passReason,
      });
      toast({
        title: isAr ? 'تم إرسال القسيمة بنجاح' : 'Gift pass granted',
        description: res?.recipient_name ? `→ ${res.recipient_name}` : undefined,
      });
      setPassLookup('');
      setPassUser(null);
      setPassReason('');
      await loadQueue();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setGrantingPass(false);
    }
  };

  const handleRevokePass = async (passId) => {
    try {
      await adminRevokeCreatorEventPass(passId);
      toast({ title: isAr ? 'تم إلغاء القسيمة' : 'Pass revoked' });
      await loadQueue();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    }
  };

  const handleSavePricing = async (e) => {
    e.preventDefault();
    setSavingPrices(true);
    try {
      await adminUpdateCreatorEventSettings({
        cardDaily: Number(priceCard),
        stripDaily: Number(priceStrip),
        heroDaily: Number(priceHero),
        aiArtworkEnabled,
      });
      toast({ title: isAr ? 'تم حفظ الأسعار الجديدة' : 'Pricing updated' });
      await loadQueue();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setSavingPrices(false);
    }
  };

  return (
    <div dir={dir} className="space-y-5 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-extrabold">
            <CalendarDays className="w-6 h-6 text-indigo-500" />
            <span>{isAr ? 'إدارة ومراجعة الفعاليات' : 'Creator Events Management'}</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'مراجعة واعتماد الفعاليات، إحالتها للإدارات الإقليمية والموظفين، إهداء قسائم مجانية، وتعديل الأسعار.'
              : 'Review & approve events, route to Regional Divisions or staff by language/region, grant complimentary passes, and adjust Coin rates.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {data.is_hq_reviewer && (
            <Button
              type="button"
              size="sm"
              onClick={() => setOfficialModalOpen(true)}
              className="gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'فعالية رسمية' : 'Official Event'}</span>
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => void loadQueue()} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'queue', label: isAr ? 'قائمة المراجعة والإحالة' : 'Review & Routing', badge: data.counts?.pending_review || 0, icon: ShieldCheck },
          ...(data.is_hq_reviewer
            ? [
                { id: 'passes', label: isAr ? 'إهداء قسائم للنشطاء' : 'Gift Event Passes', badge: 0, icon: Gift },
                { id: 'pricing', label: isAr ? 'أسعار العرض' : 'Coin Pricing', badge: 0, icon: Coins },
              ]
            : []),
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                active
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Review & Routing Queue */}
      {tab === 'queue' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="pending_review">{isAr ? 'قيد المراجعة' : 'Pending Review'} ({data.counts?.pending_review || 0})</option>
              <option value="approved">{isAr ? 'معتمد' : 'Approved'} ({data.counts?.approved || 0})</option>
              <option value="live_now">{isAr ? 'مباشر الآن' : 'Live Now'} ({data.counts?.live_now || 0})</option>
              <option value="rejected">{isAr ? 'مرفوض' : 'Rejected'} ({data.counts?.rejected || 0})</option>
              <option value="all">{isAr ? 'الكل' : 'All'} ({data.counts?.all || 0})</option>
            </select>

            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">{isAr ? 'كل اللغات' : 'All Languages'}</option>
              {EVENT_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>

            {data.is_hq_reviewer && (
              <>
                <select
                  value={divisionFilter}
                  onChange={(e) => setDivisionFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">{isAr ? 'كل الإدارات الإقليمية' : 'All Divisions'}</option>
                  {data.divisions.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>

                <select
                  value={staffFilter}
                  onChange={(e) => setStaffFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">{isAr ? 'كل الموظفين' : 'All Staff'}</option>
                  {data.staff_members.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.staff_role})</option>
                  ))}
                </select>
              </>
            )}
          </div>

          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-indigo-500" /></div>
          ) : data.events.length === 0 ? (
            <Card><CardContent className="py-10 text-center text-xs text-slate-500">{isAr ? 'لا توجد فعاليات في هذا التصنيف حالياً.' : 'No events in this queue.'}</CardContent></Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {data.events.map((ev) => (
                <Card key={ev.id} className="overflow-hidden dark:bg-slate-900 dark:border-slate-800">
                  <CardContent className="p-3 sm:p-4 space-y-3">
                    <div className="space-y-3">
                      <EventReviewAssetsGallery event={ev} isAr={isAr} locale={locale} />

                      <div className="flex flex-col gap-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className={`text-[10px] ${STATUS_BADGES[ev.status] || ''}`}>
                            {ev.status.replace('_', ' ')}
                          </Badge>
                          <Badge variant="outline" className={`text-[10px] ${FUNDING_BADGES[ev.funding_source] || ''}`}>
                            {ev.funding_source === 'admin_gift'
                              ? isAr ? 'قسيمة مهداة (داخلي)' : 'Admin Gift (Internal)'
                              : ev.funding_source === 'admin_official'
                                ? isAr ? 'فعالية رسمية' : 'Official'
                                : `${Number(ev.total_cost_coins || 0).toLocaleString()} Coins`}
                          </Badge>
                          <Badge variant="outline" className="text-[10px] uppercase">
                            <Globe className="w-2.5 h-2.5 me-1" />
                            {ev.event_language}{ev.region_country ? ` · ${ev.region_country}` : ''}
                          </Badge>
                        </div>

                        <h3 className="text-sm font-extrabold line-clamp-2">{ev.title}</h3>
                        {ev.subtitle && <p className="text-xs text-slate-500 line-clamp-2">{ev.subtitle}</p>}

                        <div className="flex items-center gap-2 text-xs">
                          <Avatar className="h-6 w-6">
                            <AvatarImage src={ev.creator?.avatar_url || '/default-avatar.svg'} />
                            <AvatarFallback>{(ev.creator?.name || 'C').slice(0, 1)}</AvatarFallback>
                          </Avatar>
                          <span className="truncate font-semibold">{ev.creator?.name}</span>
                          {ev.creator?.profile_id && (
                            <span className="font-mono text-[10px] text-slate-400" dir="ltr">#{ev.creator.profile_id}</span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-500 space-y-0.5">
                          <div>{ev.display_format.replace('_', ' ')} · {ev.duration_days}d · {new Date(ev.starts_at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                          {ev.assigned_division_name && (
                            <div className="text-indigo-600 dark:text-indigo-300 font-semibold">
                              {isAr ? 'الإدارة المحالة:' : 'Division:'} {ev.assigned_division_name}
                            </div>
                          )}
                          {ev.assigned_staff_name && (
                            <div className="text-teal-600 dark:text-teal-300 font-semibold">
                              {isAr ? 'الموظف المكلف:' : 'Staff:'} {ev.assigned_staff_name}
                            </div>
                          )}
                        </div>

                        {ev.review_note && (
                          <div className="rounded-lg bg-slate-100 p-2 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {ev.review_note}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      {data.is_hq_reviewer && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenAssign(ev)}
                          className="h-8 gap-1 text-xs"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>{isAr ? 'إحالة لإدارة / موظف' : 'Route / Assign'}</span>
                        </Button>
                      )}

                      {ev.status === 'pending_review' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyReviewId === ev.id}
                            onClick={() => void handleQuickApprove(ev)}
                            className="h-8 gap-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isAr ? 'اعتماد ونشر' : 'Approve'}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={busyReviewId === ev.id}
                            onClick={() => { setDecisionTarget({ event: ev, decision: 'reject' }); setDecisionNote(''); }}
                            className="h-8 gap-1 text-xs"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{isAr ? 'رفض واسترداد' : 'Reject & Refund'}</span>
                          </Button>
                        </>
                      )}

                      {(ev.status === 'approved' || ev.status === 'live_now') && data.is_hq_reviewer && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyReviewId === ev.id}
                          onClick={() => { setDecisionTarget({ event: ev, decision: 'stop' }); setDecisionNote(''); }}
                          className="h-8 gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{isAr ? 'إيقاف الفعالية' : 'Stop Event'}</span>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Gift Complimentary Event Passes */}
      {tab === 'passes' && data.is_hq_reviewer && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-5 dark:bg-slate-900 dark:border-slate-800">
            <CardContent className="p-4 space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-extrabold">
                <Gift className="w-4 h-4 text-emerald-500" />
                <span>{isAr ? 'إهداء قسيمة فعالية لمبدع نشيط' : 'Grant Complimentary Event Pass'}</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                {isAr
                  ? 'القسيمة تظهر للمبدع فقط داخل استوديو الإنشاء، وبعد الاعتماد تظهر فعاليته بشكل مماثل تماماً للفعاليات المدفوعة دون أي تمييز.'
                  : 'Passes remain private inside the creator studio. Once approved, the event renders identically to paid events with zero public distinction.'}
              </p>

              <form onSubmit={handleGrantPass} className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold">{isAr ? 'المستخدم (#ID أو الاسم)' : 'Creator (#ID or Name)'}</Label>
                  <div className="flex gap-2">
                    <Input
                      value={passLookup}
                      onChange={(e) => setPassLookup(e.target.value)}
                      placeholder="e.g. 200151"
                    />
                    <Button type="button" variant="outline" size="sm" onClick={handleLookupPassUser} disabled={lookingUpUser}>
                      {lookingUpUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                    </Button>
                  </div>
                  {passUser && (
                    <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
                      <Avatar className="h-7 w-7">
                        <AvatarImage src={passUser.avatar_url || '/default-avatar.svg'} />
                        <AvatarFallback>{(passUser.name || 'U').slice(0, 1)}</AvatarFallback>
                      </Avatar>
                      <span className="font-bold">{passUser.name}</span>
                      <span className="font-mono text-[11px] text-slate-500" dir="ltr">#{passUser.profile_id}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold">{isAr ? 'الصيغة' : 'Format'}</Label>
                    <select
                      value={passFormat}
                      onChange={(e) => setPassFormat(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {EVENT_FORMATS.map((f) => (
                        <option key={f.id} value={f.id}>{isAr ? f.labelAr : f.labelEn}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-bold">{isAr ? 'المدة (أيام)' : 'Duration (days)'}</Label>
                    <Input type="number" min={1} max={30} value={passDays} onChange={(e) => setPassDays(e.target.value)} />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">{isAr ? 'السبب الداخلي (اختياري)' : 'Internal Reason (optional)'}</Label>
                  <Input
                    value={passReason}
                    onChange={(e) => setPassReason(e.target.value)}
                    placeholder={isAr ? 'مثال: مكافأة نشاط أسبوعي' : 'e.g., Top active creator reward'}
                  />
                </div>

                <Button type="submit" disabled={grantingPass} className="w-full gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white">
                  {grantingPass ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{isAr ? 'إرسال القسيمة' : 'Send Gift Pass'}</span>
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7 dark:bg-slate-900 dark:border-slate-800">
            <CardContent className="p-4 space-y-3">
              <h2 className="text-sm font-extrabold">{isAr ? 'سجل القسائم الممنوحة' : 'Recent Gift Passes'}</h2>
              {data.gift_passes.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">{isAr ? 'لم يتم منح أي قسائم بعد.' : 'No gift passes granted yet.'}</p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {data.gift_passes.map((g) => (
                    <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={g.recipient_avatar_url || '/default-avatar.svg'} />
                          <AvatarFallback>{(g.recipient_name || 'U').slice(0, 1)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="font-bold truncate">
                            {g.recipient_name} <span className="font-mono text-[10px] text-slate-400" dir="ltr">#{g.recipient_profile_id}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {g.display_format.replace('_', ' ')} · {g.duration_days}d {g.reason ? `· ${g.reason}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">{g.status}</Badge>
                        {g.status === 'available' && (
                          <button
                            type="button"
                            onClick={() => void handleRevokePass(g.id)}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                            aria-label="Revoke pass"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 3: Coin Pricing Settings */}
      {tab === 'pricing' && data.is_hq_reviewer && (
        <Card className="max-w-lg dark:bg-slate-900 dark:border-slate-800">
          <CardContent className="p-5 space-y-4">
            <h2 className="flex items-center gap-2 text-sm font-extrabold">
              <Coins className="w-4 h-4 text-amber-500" />
              <span>{isAr ? 'أسعار العرض اليومية (بالعملات)' : 'Daily Placement Rates (Coins)'}</span>
            </h2>
            <form onSubmit={handleSavePricing} className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'كارت فعالية تفاعلي (يومياً)' : 'Interactive Card (per day)'}</Label>
                <Input type="number" min={0} value={priceCard} onChange={(e) => setPriceCard(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'شريط كروت تفاعلي (يومياً)' : 'Interactive Card Strip (per day)'}</Label>
                <Input type="number" min={0} value={priceStrip} onChange={(e) => setPriceStrip(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'بانر عريض في الصدارة (يومياً)' : 'Hero Wide Banner (per day)'}</Label>
                <Input type="number" min={0} value={priceHero} onChange={(e) => setPriceHero(e.target.value)} />
              </div>

              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-1.5 dark:border-indigo-900 dark:bg-indigo-950/30">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-extrabold text-indigo-950 dark:text-indigo-200">
                      {isAr ? 'تفعيل توليد الخلفيات والبوسترات بالذكاء الاصطناعي' : 'Enable AI Background & Poster Generation'}
                    </div>
                    <p className="text-[11px] text-indigo-900/75 dark:text-indigo-300/80">
                      {isAr
                        ? 'يتم تبديل المزوّد من إعدادات الخادم السرية (AI_IMAGE_PROVIDER / AI_IMAGE_API_KEY) دون أي تعديل على الواجهة.'
                        : 'Providers are swapped exclusively via backend secrets (AI_IMAGE_PROVIDER / AI_IMAGE_API_KEY) with zero UI changes.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={aiArtworkEnabled}
                    onChange={(e) => setAiArtworkEnabled(e.target.checked)}
                    className="h-4 w-4 accent-indigo-600 shrink-0"
                  />
                </label>
              </div>

              <Button type="submit" disabled={savingPrices} className="bg-indigo-600 hover:bg-indigo-500 text-white">
                {savingPrices && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {isAr ? 'حفظ الأسعار' : 'Save Pricing'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Assign / Route Modal */}
      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent dir={dir} className="max-w-md dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold">
              {isAr ? 'إحالة الفعالية للمراجعة' : 'Route Event for Review'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {assignTarget?.title} ({assignTarget?.event_language?.toUpperCase()}{assignTarget?.region_country ? ` · ${assignTarget.region_country}` : ''})
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">{isAr ? 'الإدارة الإقليمية' : 'Regional Division'}</Label>
              <select
                value={assignDivisionId}
                onChange={(e) => setAssignDivisionId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">{isAr ? '-- بدون إدارة إقليمية --' : '-- No division --'}</option>
                {data.divisions.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.region_code})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">{isAr ? 'أو موظف مختص (حسب اللغة)' : 'Or Specific Staff Member'}</Label>
              <select
                value={assignStaffId}
                onChange={(e) => setAssignStaffId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">{isAr ? '-- بدون موظف محدد --' : '-- No specific staff --'}</option>
                {data.staff_members.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.staff_role})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">{isAr ? 'ملاحظة للمراجع' : 'Note to Reviewer'}</Label>
              <Textarea rows={2} value={assignNote} onChange={(e) => setAssignNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
            <Button type="button" onClick={handleSaveAssign} disabled={busyAssign} className="bg-indigo-600 text-white">
              {busyAssign && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
              {isAr ? 'تأكيد الإحالة' : 'Route Event'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject / Stop Modal */}
      <Dialog open={Boolean(decisionTarget)} onOpenChange={(o) => !o && setDecisionTarget(null)}>
        <DialogContent dir={dir} className="max-w-md dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold">
              {decisionTarget?.decision === 'reject'
                ? isAr ? 'رفض الفعالية مع استرداد تلقائي' : 'Reject Event (Auto Refund/Restore)'
                : isAr ? 'إيقاف الفعالية المنشورة' : 'Stop Published Event'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {decisionTarget?.event?.title}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label className="text-xs font-bold">{isAr ? 'السبب / الملاحظة' : 'Reason / Note'}</Label>
            <Textarea
              rows={3}
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              placeholder={isAr ? 'اكتب سبب الرفض ليظهر للمبدع...' : 'Explain the reason so the creator can revise...'}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDecisionTarget(null)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
            <Button type="button" variant="destructive" onClick={handleConfirmDecision} disabled={Boolean(busyReviewId)}>
              {busyReviewId && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
              {isAr ? 'تأكيد' : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Official Event Creation Studio */}
      <CreateCreatorEventModal
        open={officialModalOpen}
        onOpenChange={setOfficialModalOpen}
        isAr={isAr}
        officialMode={true}
        settings={data.settings}
        onSuccess={() => void loadQueue()}
      />
    </div>
  );
}
