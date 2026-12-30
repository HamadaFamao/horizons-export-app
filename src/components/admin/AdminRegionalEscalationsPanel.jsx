import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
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
  adminListRegionalModerationActions,
  adminReviewRegionalModerationAction,
} from '@/lib/regionalDivisionService';

const HQ_BADGE = {
  pending_hq_review: 'border-amber-300 bg-amber-50 text-amber-800',
  upheld: 'border-indigo-300 bg-indigo-50 text-indigo-800',
  extended_by_hq: 'border-rose-300 bg-rose-50 text-rose-700',
  lifted_by_hq: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  dismissed: 'border-slate-300 bg-slate-100 text-slate-600',
};

export default function AdminRegionalEscalationsPanel({ onPendingCountChange = null }) {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const [dialog, setDialog] = useState({ open: false, row: null, decision: 'upheld' });
  const [extendHours, setExtendHours] = useState('24');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminListRegionalModerationActions('all');
      setRows(list);
      onPendingCountChange?.(list.filter((r) => r.hq_status === 'pending_hq_review').length);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Failed to load regional escalations',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange, toast]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const filtered = rows.filter((r) => statusFilter === 'all' || r.hq_status === statusFilter);

  const submitDecision = async (e) => {
    e.preventDefault();
    if (!dialog.row || submitting) return;
    setSubmitting(true);
    try {
      await adminReviewRegionalModerationAction({
        actionId: dialog.row.id,
        decision: dialog.decision,
        extendHours: dialog.decision === 'extended_by_hq' ? Number(extendHours) : null,
        note: note.trim() || null,
      });
      toast({ title: `Final decision recorded: ${dialog.decision}` });
      setDialog({ open: false, row: null, decision: 'upheld' });
      setNote('');
      await loadRows();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Failed to save decision',
        description: err?.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {['all', 'pending_hq_review', 'upheld', 'extended_by_hq', 'lifted_by_hq', 'dismissed'].map((st) => (
            <Button
              key={st}
              type="button"
              size="sm"
              variant={statusFilter === st ? 'default' : 'outline'}
              onClick={() => setStatusFilter(st)}
              className="h-7 px-2.5 text-xs"
            >
              {st.replace(/_/g, ' ')}
            </Button>
          ))}
        </div>
        <Button type="button" size="sm" variant="outline" onClick={loadRows} disabled={loading} className="h-8 gap-1.5 text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="rounded-lg border bg-white overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Division / Actor</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>HQ Status</TableHead>
              <TableHead>Final Decision</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto text-indigo-600" />
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-xs text-slate-500">
                  No regional temporary ban escalations yet.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs">
                    <div className="font-bold">{r.division_name} ({r.region_code})</div>
                    <div className="text-[11px] text-slate-500">{r.actor_name} (#{r.actor_profile_id})</div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-semibold">{r.target_label || r.target_id}</div>
                    <div className="text-[11px] text-slate-400">{r.target_type}</div>
                  </TableCell>
                  <TableCell className="text-xs font-mono">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-rose-500" />
                      {r.duration_minutes}m
                    </span>
                  </TableCell>
                  <TableCell className="text-xs max-w-[260px]">
                    <div className="font-medium text-slate-700">{r.category}</div>
                    <div className="text-slate-500 break-words">{r.reason}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[10px] ${HQ_BADGE[r.hq_status] || ''}`}>
                      {r.hq_status.replace(/_/g, ' ')}
                    </Badge>
                    {r.hq_note && <div className="text-[11px] text-slate-500 mt-0.5 max-w-[160px] truncate">{r.hq_note}</div>}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => setDialog({ open: true, row: r, decision: 'upheld' })}>
                        Uphold
                      </Button>
                      <Button type="button" size="sm" className="h-7 px-2 text-[11px] bg-rose-600 text-white" onClick={() => setDialog({ open: true, row: r, decision: 'extended_by_hq' })}>
                        Extend
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px] border-emerald-300 text-emerald-700" onClick={() => setDialog({ open: true, row: r, decision: 'lifted_by_hq' })}>
                        Lift
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-[11px]" onClick={() => setDialog({ open: true, row: r, decision: 'dismissed' })}>
                        Dismiss
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialog.open} onOpenChange={(o) => !o && setDialog({ open: false, row: null, decision: 'upheld' })}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              Final HQ Decision: {dialog.decision.replace(/_/g, ' ')}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {dialog.row && `${dialog.row.division_name} • ${dialog.row.target_label || dialog.row.target_id}`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitDecision} className="space-y-3">
            {dialog.decision === 'extended_by_hq' && (
              <div className="space-y-1.5">
                <Label className="text-xs">Extend Suspension Duration (Hours, 1–720)</Label>
                <Input
                  type="number"
                  min={1}
                  max={720}
                  value={extendHours}
                  onChange={(e) => setExtendHours(e.target.value)}
                  className="text-xs"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs">HQ Review Note (sent to Regional Director)</Label>
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="text-xs" />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setDialog({ open: false, row: null, decision: 'upheld' })}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-indigo-600 text-white">
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                Save Final Decision
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
