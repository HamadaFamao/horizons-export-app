import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Globe,
  Loader2,
  RefreshCw,
  XCircle,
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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import EventArtworkSurface from '@/components/events/EventArtworkSurface';
import {
  regionalDivisionListAssignedEvents,
  reviewCreatorEvent,
} from '@/lib/creatorEventsService';

const STATUS_STYLE = {
  pending_review: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  live_now: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  rejected: 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300',
};

export default function DivisionEventsReviewTab({ isAr = false, locale = 'en', onPendingCountChange }) {
  const { toast } = useToast();
  const [status, setStatus] = useState('pending_review');
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [busyId, setBusyId] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectNote, setRejectNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await regionalDivisionListAssignedEvents(status);
      setEvents(res?.events || []);
      const pc = Number(res?.pending_count || 0);
      setPendingCount(pc);
      onPendingCountChange?.(pc);
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setLoading(false);
    }
  }, [status, onPendingCountChange, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleApprove = async (ev) => {
    setBusyId(ev.id);
    try {
      await reviewCreatorEvent({ eventId: ev.id, decision: 'approve' });
      toast({ title: isAr ? 'تم اعتماد الفعالية ونشرها' : 'Event approved and published' });
      await load();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyId('');
    }
  };

  const handleReject = async () => {
    if (!rejectTarget || busyId) return;
    setBusyId(rejectTarget.id);
    try {
      await reviewCreatorEvent({
        eventId: rejectTarget.id,
        decision: 'reject',
        note: rejectNote,
      });
      toast({ title: isAr ? 'تم الرفض وإعادة العملات/القسيمة تلقائياً' : 'Rejected with automatic refund/restore' });
      setRejectTarget(null);
      setRejectNote('');
      await load();
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-fuchsia-500" />
          <h3 className="text-sm font-extrabold">
            {isAr ? 'مراجعة الفعاليات المحالة لإدارتك' : 'Assigned Events Review'}
          </h3>
          {pendingCount > 0 && (
            <Badge className="bg-rose-500 text-white text-[10px]">{pendingCount}</Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="pending_review">{isAr ? 'قيد المراجعة' : 'Pending Review'}</option>
            <option value="approved">{isAr ? 'معتمد' : 'Approved'}</option>
            <option value="rejected">{isAr ? 'مرفوض' : 'Rejected'}</option>
            <option value="all">{isAr ? 'الكل' : 'All'}</option>
          </select>
          <Button type="button" size="sm" variant="outline" onClick={() => void load()} className="h-8 w-8 p-0">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-fuchsia-500" /></div>
      ) : events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700">
          {isAr ? 'لا توجد فعاليات محالة في هذا التصنيف حالياً.' : 'No assigned events in this filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {events.map((ev) => (
            <div key={ev.id} className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <EventArtworkSurface
                    event={ev}
                    variant={ev.display_format === 'hero_banner' ? 'hero' : 'card'}
                    isAr={isAr}
                    className={ev.display_format === 'hero_banner' ? '!aspect-[16/10]' : '!aspect-[4/5]'}
                  />
                </div>
                <div className="sm:col-span-7 space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="outline" className={`text-[10px] ${STATUS_STYLE[ev.status] || ''}`}>
                      {ev.status.replace('_', ' ')}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] uppercase">
                      <Globe className="w-2.5 h-2.5 me-1" />
                      {ev.event_language}{ev.region_country ? ` · ${ev.region_country}` : ''}
                    </Badge>
                  </div>
                  <div className="text-sm font-bold line-clamp-2">{ev.title}</div>
                  {ev.subtitle && <p className="text-xs text-slate-500 line-clamp-2">{ev.subtitle}</p>}
                  <div className="flex items-center gap-1.5 text-xs">
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={ev.creator?.avatar_url || '/default-avatar.svg'} />
                      <AvatarFallback>{(ev.creator?.name || 'C').slice(0, 1)}</AvatarFallback>
                    </Avatar>
                    <span className="truncate font-medium">{ev.creator?.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {ev.display_format.replace('_', ' ')} · {ev.duration_days}d · {new Date(ev.starts_at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </div>
                  {ev.assignment_note && (
                    <div className="rounded bg-indigo-50 px-2 py-1 text-[11px] text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
                      {ev.assignment_note}
                    </div>
                  )}
                </div>
              </div>

              {ev.status === 'pending_review' && (
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === ev.id}
                    onClick={() => void handleApprove(ev)}
                    className="h-8 gap-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isAr ? 'اعتماد ونشر' : 'Approve'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busyId === ev.id}
                    onClick={() => { setRejectTarget(ev); setRejectNote(''); }}
                    className="h-8 gap-1 text-xs"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رفض' : 'Reject'}</span>
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={Boolean(rejectTarget)} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent dir={isAr ? 'rtl' : 'ltr'} className="max-w-md dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold">
              {isAr ? 'رفض الفعالية' : 'Reject Event'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {rejectTarget?.title}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold">{isAr ? 'السبب' : 'Reason'}</Label>
            <Textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder={isAr ? 'اكتب سبب الرفض للمبدع...' : 'Reason sent to creator...'}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
            <Button type="button" variant="destructive" onClick={handleReject} disabled={Boolean(busyId)}>
              {busyId && <Loader2 className="w-4 h-4 animate-spin me-1" />}
              {isAr ? 'تأكيد الرفض' : 'Confirm Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
