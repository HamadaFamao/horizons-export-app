import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/components/ui/use-toast';
import {
  DEFERRED_CATEGORIES,
  DEFERRED_PRIORITIES,
  DEFERRED_STATUSES,
  deleteDeferredEnhancement,
  filterDeferredEnhancements,
  listDeferredEnhancements,
  saveDeferredEnhancement,
  setDeferredEnhancementStatus,
  summarizeDeferredEnhancements,
} from '@/lib/deferredEnhancementsClient';

const CATEGORY_MAP = Object.fromEntries(DEFERRED_CATEGORIES.map((c) => [c.value, c]));
const PRIORITY_MAP = Object.fromEntries(DEFERRED_PRIORITIES.map((p) => [p.value, p]));
const STATUS_MAP = Object.fromEntries(DEFERRED_STATUSES.map((s) => [s.value, s]));

const EMPTY_FORM = {
  id: null,
  title: '',
  category: 'infrastructure',
  priority: 'high',
  status: 'deferred',
  target_timing: '',
  estimated_cost: '',
  trigger_conditions: '',
  details: '',
};

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 16);
  }
}

function isMarkdownDividerRow(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function parsePipeRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * Renders structured notes/comparisons containing `### headings`, `- bullet lists`,
 * and pipe-delimited Markdown comparison tables cleanly without needing external deps.
 */
function StructuredDetailsRenderer({ text }) {
  const blocks = useMemo(() => {
    const lines = String(text || '').replaceAll('\r', '').split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        i += 1;
        continue;
      }

      if (trimmed.startsWith('### ')) {
        out.push({ type: 'heading', content: trimmed.slice(4).trim() });
        i += 1;
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
        const tableLines = [];
        while (i < lines.length) {
          const tLine = lines[i].trim();
          if (tLine.startsWith('|') && tLine.includes('|', 1)) {
            tableLines.push(tLine);
            i += 1;
          } else {
            break;
          }
        }
        const parsedRows = tableLines.map(parsePipeRow);
        const header = parsedRows[0] || [];
        const bodyStart = parsedRows[1] && isMarkdownDividerRow(parsedRows[1]) ? 2 : 1;
        const body = parsedRows.slice(bodyStart).filter((r) => !isMarkdownDividerRow(r));
        out.push({ type: 'table', header, body });
        continue;
      }

      if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
        const items = [];
        while (i < lines.length) {
          const bLine = lines[i].trim();
          if (bLine.startsWith('- ') || bLine.startsWith('• ')) {
            items.push(bLine.slice(2).trim());
            i += 1;
          } else {
            break;
          }
        }
        out.push({ type: 'list', items });
        continue;
      }

      const paraLines = [];
      while (i < lines.length) {
        const pLine = lines[i].trim();
        if (
          !pLine ||
          pLine.startsWith('### ') ||
          pLine.startsWith('- ') ||
          pLine.startsWith('• ') ||
          (pLine.startsWith('|') && pLine.includes('|', 1))
        ) {
          break;
        }
        paraLines.push(pLine);
        i += 1;
      }
      out.push({ type: 'paragraph', content: paraLines.join(' ') });
    }

    return out;
  }, [text]);

  if (blocks.length === 0) return null;

  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <h4
              key={idx}
              className="text-xs sm:text-sm font-bold text-slate-900 dark:text-cyan-300 pt-1 flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <span>{block.content}</span>
            </h4>
          );
        }

        if (block.type === 'list') {
          return (
            <ul key={idx} className="space-y-1.5 pr-4 list-disc marker:text-cyan-500 text-xs sm:text-sm">
              {block.items.map((item, li) => (
                <li key={li}>{item}</li>
              ))}
            </ul>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={idx}
              className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60"
            >
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100">
                    {block.header.map((cell, ci) => (
                      <th
                        key={ci}
                        className="px-3 py-2 font-bold border-b border-slate-200 dark:border-slate-700 whitespace-nowrap"
                      >
                        {cell}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.body.map((row, ri) => (
                    <tr
                      key={ri}
                      className="border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/70 hover:bg-slate-100/60 dark:hover:bg-slate-800/40"
                    >
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-3 py-2 align-top ${
                            ci === 0
                              ? 'font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <p key={idx} className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
            {block.content}
          </p>
        );
      })}
    </div>
  );
}

export default function AdminDeferredEnhancements() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState({});
  const [didInitExpand, setDidInitExpand] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);

  const [approveTarget, setApproveTarget] = useState(null);
  const [completionNote, setCompletionNote] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listDeferredEnhancements();
      setItems(list);
      if (!didInitExpand && list.length > 0) {
        const highlight =
          list.find((x) => x.slug === 'video-streaming-cdn-upgrade') || list[0];
        if (highlight?.id) {
          setExpandedIds({ [highlight.id]: true });
        }
        setDidInitExpand(true);
      }
    } catch (err) {
      toast({
        title: 'تعذر تحميل قائمة التحسينات المؤجلة',
        description: err?.message || 'حاول مرة أخرى',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [didInitExpand]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => summarizeDeferredEnhancements(items), [items]);
  const filteredItems = useMemo(
    () =>
      filterDeferredEnhancements(items, {
        status: statusFilter,
        category: categoryFilter,
        search,
      }),
    [items, statusFilter, categoryFilter, search]
  );

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openCreateModal = () => {
    setForm({ ...EMPTY_FORM });
    setEditorOpen(true);
  };

  const openEditModal = (item) => {
    setForm({
      id: item.id,
      title: item.title || '',
      category: item.category || 'general',
      priority: item.priority || 'medium',
      status: item.status || 'deferred',
      target_timing: item.target_timing || '',
      estimated_cost: item.estimated_cost || '',
      trigger_conditions: item.trigger_conditions || '',
      details: item.details || '',
    });
    setEditorOpen(true);
  };

  const handleSaveForm = async (e) => {
    e.preventDefault();
    if (!String(form.title || '').trim()) {
      toast({ title: 'اكتب عنوان البند أولًا', variant: 'destructive' });
      return;
    }
    setSavingForm(true);
    try {
      const saved = await saveDeferredEnhancement(form);
      toast({
        title: form.id ? 'تم تحديث البند بنجاح' : 'تمت إضافة التحسين المؤجل بنجاح',
      });
      setEditorOpen(false);
      if (saved?.id) {
        setExpandedIds((prev) => ({ ...prev, [saved.id]: true }));
      }
      await load();
    } catch (err) {
      toast({
        title: 'تعذر حفظ البند',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingForm(false);
    }
  };

  const handleStatusChange = async (item, nextStatus, note = '') => {
    if (!item?.id || busyId) return;
    setBusyId(item.id);
    try {
      await setDeferredEnhancementStatus(item.id, nextStatus, note);
      toast({
        title:
          nextStatus === 'completed'
            ? 'تم اعتماد البند كـ «تم التنفيذ»'
            : nextStatus === 'in_progress'
            ? 'تم تحويل البند إلى «قيد التجهيز»'
            : 'تمت إعادة البند إلى «مؤجل»',
      });
      setApproveTarget(null);
      setCompletionNote('');
      await load();
    } catch (err) {
      toast({
        title: 'تعذر تغيير الحالة',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id || busyId) return;
    const idToDelete = deleteTarget.id;
    setBusyId(idToDelete);
    try {
      await deleteDeferredEnhancement(idToDelete);
      toast({ title: 'تم حذف البند من القائمة نهائيًا' });
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast({
        title: 'تعذر حذف البند',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const priorityBadgeClass = (priority) => {
    if (priority === 'high') {
      return 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30';
    }
    if (priority === 'medium') {
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    }
    return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
  };

  const statusBadgeClass = (status) => {
    if (status === 'completed') {
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    }
    if (status === 'in_progress') {
      return 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30';
    }
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  };

  return (
    <div dir="rtl" className="p-4 sm:p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-500" />
            <span>تحسينات مؤجلة</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            سجل مركزي للقرارات والمزايا المؤجلة، مقارنات التكلفة، وشروط وتوقيت تنفيذ كل خطوة مع الاعتماد والحذف.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={load}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="add-deferred-btn"
            onClick={openCreateModal}
            className="gap-1.5 bg-cyan-600 hover:bg-cyan-700 text-white"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة تحسين مؤجل</span>
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">إجمالي البنود</div>
          <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
            {summary.total}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 p-3">
          <div className="text-[11px] text-amber-700 dark:text-amber-300">مؤجل حاليًا</div>
          <div className="text-xl font-extrabold text-amber-700 dark:text-amber-300 mt-0.5">
            {summary.deferred}
          </div>
        </div>
        <div className="rounded-xl border border-cyan-200 dark:border-cyan-900/50 bg-cyan-50/50 dark:bg-cyan-950/20 p-3">
          <div className="text-[11px] text-cyan-700 dark:text-cyan-300">قيد التجهيز</div>
          <div className="text-xl font-extrabold text-cyan-700 dark:text-cyan-300 mt-0.5">
            {summary.inProgress}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
          <div className="text-[11px] text-emerald-700 dark:text-emerald-300">معتمد تم التنفيذ</div>
          <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
            {summary.completed}
          </div>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 p-3 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-rose-700 dark:text-rose-300">أولوية عالية مفتوحة</div>
          <div className="text-xl font-extrabold text-rose-700 dark:text-rose-300 mt-0.5">
            {summary.highPriorityOpen}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `الكل (${summary.total})` },
            { id: 'deferred', label: `مؤجل (${summary.deferred})` },
            { id: 'in_progress', label: `قيد التجهيز (${summary.inProgress})` },
            { id: 'completed', label: `تم التنفيذ (${summary.completed})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                statusFilter === tab.id
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-800 dark:text-slate-100"
        >
          <option value="all">كل الأقسام</option>
          {DEFERRED_CATEGORIES.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.labelAr}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في العنوان، التوقيت، الشروط أو التكلفة..."
            className="pr-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Items List */}
      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin ml-2" />
          <span>جاري تحميل التحسينات المؤجلة...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
          <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            لا توجد بنود مطابقة للتصفية الحالية
          </p>
          <p className="text-xs text-slate-500">
            جرّب تغيير الفلتر أو أضف تحسينًا مؤجلًا جديدًا ليتم حفظه في لوحة الإدارة.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isExpanded = Boolean(expandedIds[item.id]);
            const isBusy = busyId === item.id;
            const catMeta = CATEGORY_MAP[item.category] || { labelAr: item.category };
            const prioMeta = PRIORITY_MAP[item.priority] || { labelAr: item.priority };
            const statusMeta = STATUS_MAP[item.status] || { labelAr: item.status };

            return (
              <div
                key={item.id}
                data-testid={`deferred-card-${item.slug || item.id}`}
                className={`rounded-2xl border transition ${
                  item.status === 'completed'
                    ? 'border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/20 dark:bg-slate-900/70'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                } p-4 space-y-3 shadow-sm`}
              >
                {/* Top row: Badges & Title */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 flex-1 min-w-[240px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className={`text-[11px] ${statusBadgeClass(item.status)}`}>
                        {statusMeta.labelAr}
                      </Badge>
                      <Badge variant="outline" className={`text-[11px] ${priorityBadgeClass(item.priority)}`}>
                        {prioMeta.labelAr}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      >
                        {catMeta.labelAr}
                      </Badge>
                      {item.estimated_cost && (
                        <Badge
                          variant="outline"
                          className="text-[11px] bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30 gap-1"
                        >
                          <DollarSign className="w-3 h-3" />
                          <span>{item.estimated_cost}</span>
                        </Badge>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {item.title}
                    </h2>

                    {item.target_timing && (
                      <div className="text-xs text-cyan-700 dark:text-cyan-300 flex items-start gap-1.5 pt-0.5">
                        <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>
                          <strong>التوقيت المناسب:</strong> {item.target_timing}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {item.status !== 'completed' ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          data-testid="approve-completed-btn"
                          disabled={isBusy}
                          onClick={() => {
                            setApproveTarget(item);
                            setCompletionNote(item.completion_note || '');
                          }}
                          className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>اعتماد تم التنفيذ</span>
                        </Button>
                        {item.status === 'deferred' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(item, 'in_progress')}
                            className="h-8 text-xs gap-1 border-cyan-500/40 text-cyan-700 dark:text-cyan-300"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>بدء التجهيز</span>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(item, 'deferred')}
                            className="h-8 text-xs gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>إعادة للتأجيل</span>
                          </Button>
                        )}
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(item, 'deferred', '')}
                        className="h-8 text-xs gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>إعادة للتأجيل</span>
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="edit-deferred-btn"
                      disabled={isBusy}
                      onClick={() => openEditModal(item)}
                      className="h-8 text-xs gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="delete-deferred-btn"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(item)}
                      className="h-8 text-xs gap-1 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </Button>
                  </div>
                </div>

                {/* Trigger conditions box */}
                {item.trigger_conditions && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3 py-2.5 space-y-1">
                    <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      الشروط المنتظر تحققها للتنفيذ:
                    </div>
                    <StructuredDetailsRenderer text={item.trigger_conditions} />
                  </div>
                )}

                {/* Completion metadata if approved */}
                {item.status === 'completed' && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>
                        تم الاعتماد والتنفيذ
                        {item.completed_by_name ? ` بواسطة ${item.completed_by_name}` : ''}
                        {item.completed_at ? ` • ${formatDate(item.completed_at)}` : ''}
                      </span>
                    </div>
                    {item.completion_note && (
                      <span className="font-medium">ملاحظة: {item.completion_note}</span>
                    )}
                  </div>
                )}

                {/* Expandable Detailed Comparison / Technical Notes */}
                {item.details && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => toggleExpand(item.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          <span>إخفاء التفاصيل والمقارنة</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          <span>عرض التفاصيل والمقارنة كاملة</span>
                        </>
                      )}
                    </button>

                    {isExpanded && (
                      <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                        <StructuredDetailsRenderer text={item.details} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent dir="rtl" className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {form.id ? 'تعديل بند التحسين المؤجل' : 'إضافة تحسين أو قرار مؤجل جديد'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveForm} className="space-y-3.5 text-sm">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                عنوان التحسين / القرار *
              </label>
              <Input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="مثال: تفعيل خدمة بث الفيديو أو ربط ميزة جديدة..."
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  القسم
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                >
                  {DEFERRED_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.labelAr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  الأولوية
                </label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  className="w-full h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                >
                  {DEFERRED_PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.labelAr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  الحالة
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="w-full h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                >
                  {DEFERRED_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  التوقيت المناسب للتنفيذ
                </label>
                <Input
                  value={form.target_timing}
                  onChange={(e) => setForm((f) => ({ ...f, target_timing: e.target.value }))}
                  placeholder="مثال: عند الوصول إلى 250 GB ترافيك شهري"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  التكلفة التقديرية
                </label>
                <Input
                  value={form.estimated_cost}
                  onChange={(e) => setForm((f) => ({ ...f, estimated_cost: e.target.value }))}
                  placeholder="مثال: $6–$30 شهريًا"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                الشروط المنتظر تحققها قبل البدء (كل شرط في سطر يبدأ بـ -)
              </label>
              <textarea
                rows={3}
                value={form.trigger_conditions}
                onChange={(e) =>
                  setForm((f) => ({ ...f, trigger_conditions: e.target.value }))
                }
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs leading-relaxed"
                placeholder="- الشرط الأول...&#10;- الشرط الثاني..."
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                التفاصيل والمقارنات (يدعم ### للعناوين و| الجداول | و- النقاط)
              </label>
              <textarea
                rows={6}
                value={form.details}
                onChange={(e) => setForm((f) => ({ ...f, details: e.target.value }))}
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs leading-relaxed font-mono"
                placeholder="### التفاصيل&#10;- ..."
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                disabled={savingForm}
              >
                إلغاء
              </Button>
              <Button
                type="submit"
                disabled={savingForm}
                className="bg-cyan-600 hover:bg-cyan-700 text-white"
              >
                {savingForm ? 'جاري الحفظ...' : form.id ? 'حفظ التعديلات' : 'إضافة للقائمة'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Approve Completed Modal */}
      <Dialog
        open={Boolean(approveTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setApproveTarget(null);
            setCompletionNote('');
          }
        }}
      >
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
              <span>اعتماد «تم التنفيذ»</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            <p className="text-slate-700 dark:text-slate-300 text-xs leading-relaxed">
              سيتم تعليم البند التالي كمنفذ ومعتمد مع تسجيل التاريخ واسم المسؤول:
            </p>
            <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white">
              {approveTarget?.title}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                ملاحظة الاعتماد (اختياري)
              </label>
              <Input
                value={completionNote}
                onChange={(e) => setCompletionNote(e.target.value)}
                placeholder="مثال: تم التفعيل عبر Bunny Volume واختباره..."
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setApproveTarget(null);
                setCompletionNote('');
              }}
            >
              إلغاء
            </Button>
            <Button
              type="button"
              disabled={busyId === approveTarget?.id}
              onClick={() => handleStatusChange(approveTarget, 'completed', completionNote)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              تأكيد واعتماد التنفيذ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد حذف البند المؤجل</AlertDialogTitle>
            <AlertDialogDescription>
              هل أنت متأكد من حذف «{deleteTarget?.title}» نهائيًا من سجل التحسينات المؤجلة؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              حذف نهائي
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
