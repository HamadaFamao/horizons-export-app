import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  Filter,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import {
  PROJECT_NOTE_PRIORITIES,
  PROJECT_NOTE_PRIORITY_MAP,
  PROJECT_NOTE_SECTIONS,
  PROJECT_NOTE_SECTION_MAP,
  PROJECT_NOTE_STATUSES,
  PROJECT_NOTE_STATUS_MAP,
  PROJECT_NOTE_TYPES,
  PROJECT_NOTE_TYPE_MAP,
} from '@/lib/projectNotesRegistry';
import {
  fetchProjectNotesStaffDirectory,
  listProjectNotes,
} from '@/lib/projectNotesService';
import NoteCreateModal from '@/components/admin/project-notes/NoteCreateModal';
import NoteDetailDrawer from '@/components/admin/project-notes/NoteDetailDrawer';
import QuickApproveModal from '@/components/admin/project-notes/QuickApproveModal';
import CopyBatchModal from '@/components/admin/project-notes/CopyBatchModal';

function formatShortDate(iso, locale) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(locale || 'en', {
      dateStyle: 'medium',
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10);
  }
}

function toBoundaryIso(dateStr, endOfDay = false) {
  if (!dateStr) return null;
  const suffix = endOfDay ? 'T23:59:59.999' : 'T00:00:00.000';
  const parsed = new Date(`${dateStr}${suffix}`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

const DEFAULT_FILTERS = {
  search: '',
  section: '',
  statusMode: 'open', // 'open' | 'all' | 'closed' | 'trash' | <8 status values>
  priority: '',
  noteType: '',
  assignedTo: '',
  createdBy: '',
  dateFrom: '',
  dateTo: '',
};

export default function AdminProjectNotes() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth() || {};
  const adminPerms = useAdminPermissions() || {};

  const [serverIsManager, setServerIsManager] = useState(null);
  const clientIsManager = Boolean(
    adminPerms.isTopManager === true ||
      adminPerms.staffRole === 'manager' ||
      adminPerms.staffRole === 'super_admin' ||
      user?.isadmin === true
  );
  const isTopManager = Boolean(clientIsManager || serverIsManager);

  const [staffDirectory, setStaffDirectory] = useState([]);
  const [notes, setNotes] = useState([]);
  const [notesById, setNotesById] = useState({});
  const [stats, setStats] = useState({
    open_count: 0,
    new_count: 0,
    in_progress_count: 0,
    ready_for_review_count: 0,
    completed_count: 0,
    deferred_count: 0,
    rejected_count: 0,
    duplicate_count: 0,
    archived_count: 0,
    deleted_count: 0,
    by_section: {},
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'grouped'
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // Collapsed state per section id in grouped view (false/undefined = expanded)
  const [collapsedSections, setCollapsedSections] = useState({});

  // Multi-select for manual CopyBatchModal
  const [selectedIds, setSelectedIds] = useState([]);

  // Modals & Drawer state
  const [createOpen, setCreateOpen] = useState(false);
  const [createInitialSection, setCreateInitialSection] = useState('');
  const [activeNoteId, setActiveNoteId] = useState(null);
  const [drawerRefreshToken, setDrawerRefreshToken] = useState(0);
  const [quickApproveNote, setQuickApproveNote] = useState(null);
  const [copyBatchOpen, setCopyBatchOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.search]);

  // If non-manager ever holds trash mode, revert immediately
  useEffect(() => {
    if (!isTopManager && filters.statusMode === 'trash') {
      setFilters((prev) => ({ ...prev, statusMode: 'open' }));
    }
  }, [isTopManager, filters.statusMode]);

  const loadStaffDirectory = useCallback(async () => {
    try {
      const rows = await fetchProjectNotesStaffDirectory();
      setStaffDirectory(Array.isArray(rows) ? rows : []);
    } catch {
      setStaffDirectory([]);
    }
  }, []);

  useEffect(() => {
    loadStaffDirectory();
  }, [loadStaffDirectory]);

  const loadNotes = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const mode = filters.statusMode || 'open';
        const isTrash = mode === 'trash' && isTopManager;
        let pView = 'open';
        let pStatus = null;

        if (isTrash) {
          pView = 'trash';
        } else if (mode === 'open') {
          pView = 'open';
        } else if (mode === 'all') {
          pView = 'all';
        } else if (mode === 'closed') {
          pView = 'closed';
          pStatus = 'closed';
        } else {
          pView = 'all';
          pStatus = mode;
        }

        const res = await listProjectNotes({
          section: filters.section || null,
          status: pStatus,
          priority: filters.priority || null,
          noteType: filters.noteType || null,
          assignedTo: filters.assignedTo || null,
          createdBy: filters.createdBy || null,
          search: debouncedSearch || null,
          dateFrom: toBoundaryIso(filters.dateFrom, false),
          dateTo: toBoundaryIso(filters.dateTo, true),
          view: pView,
          includeDeleted: isTrash,
          limit: 200,
          offset: 0,
        });

        const nextItems = Array.isArray(res?.items) ? res.items : [];
        setNotes(nextItems);
        setNotesById((prev) => {
          const copy = { ...prev };
          nextItems.forEach((item) => {
            if (item?.id) copy[item.id] = item;
          });
          return copy;
        });
        if (res?.stats) setStats(res.stats);
        if (typeof res?.is_manager === 'boolean') {
          setServerIsManager(res.is_manager);
        }
      } catch (err) {
        const code = err?.message || 'generic';
        toast({
          title: t('common.error', { defaultValue: 'Error' }),
          description: t(`adminProjectNotes.errors.${code}`, {
            defaultValue: err?.message || 'Failed to load project notes.',
          }),
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      debouncedSearch,
      filters.assignedTo,
      filters.createdBy,
      filters.dateFrom,
      filters.dateTo,
      filters.noteType,
      filters.priority,
      filters.section,
      filters.statusMode,
      isTopManager,
      t,
      toast,
    ]
  );

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const activeAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (filters.priority) count += 1;
    if (filters.noteType) count += 1;
    if (filters.assignedTo) count += 1;
    if (filters.createdBy) count += 1;
    if (filters.dateFrom) count += 1;
    if (filters.dateTo) count += 1;
    return count;
  }, [filters]);

  const hasAnyActiveFilter = useMemo(
    () =>
      Boolean(
        filters.search ||
          filters.section ||
          filters.statusMode !== 'open' ||
          activeAdvancedFilterCount > 0
      ),
    [filters.search, filters.section, filters.statusMode, activeAdvancedFilterCount]
  );

  const handleClearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setDebouncedSearch('');
  };

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedNotesList = useMemo(
    () => selectedIds.map((id) => notesById[id]).filter(Boolean),
    [selectedIds, notesById]
  );

  const toggleSelectId = (noteId) => {
    setSelectedIds((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId]
    );
  };

  const handleSelectAllVisible = () => {
    const visibleIds = notes.map((n) => n.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedIdSet.has(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleToggleSectionSelection = (sectionNotes) => {
    const secIds = sectionNotes.map((n) => n.id);
    if (secIds.length === 0) return;
    const allSelected = secIds.every((id) => selectedIdSet.has(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !secIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...secIds])));
    }
  };

  const handleOpenCreateInSection = (sectionId = '') => {
    setCreateInitialSection(sectionId);
    setCreateOpen(true);
  };

  const handleNoteMutated = useCallback(
    (updatedNote) => {
      if (updatedNote?.id) {
        setNotesById((prev) => ({ ...prev, [updatedNote.id]: updatedNote }));
      }
      setDrawerRefreshToken((n) => n + 1);
      loadNotes({ silent: true });
    },
    [loadNotes]
  );

  const handleNoteDeleted = useCallback(
    (deletedId) => {
      setSelectedIds((prev) => prev.filter((id) => id !== deletedId));
      loadNotes({ silent: true });
    },
    [loadNotes]
  );

  const notesBySection = useMemo(() => {
    const map = {};
    PROJECT_NOTE_SECTIONS.forEach((sec) => {
      map[sec.id] = [];
    });
    notes.forEach((n) => {
      if (map[n.section]) {
        map[n.section].push(n);
      } else {
        map.general_other.push(n);
      }
    });
    return map;
  }, [notes]);

  const closedOtherCount =
    (stats.rejected_count || 0) + (stats.duplicate_count || 0) + (stats.archived_count || 0);

  const kpiItems = useMemo(() => {
    const base = [
      {
        id: 'open',
        label: t('adminProjectNotes.kpi.open', { defaultValue: 'Open' }),
        count: stats.open_count || 0,
        active: filters.statusMode === 'open',
        onClick: () => setFilters((p) => ({ ...p, statusMode: 'open' })),
        pillClass:
          'border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100',
      },
      {
        id: 'ready_for_review',
        label: t('adminProjectNotes.kpi.readyForReview', { defaultValue: 'Ready for Review' }),
        count: stats.ready_for_review_count || 0,
        active: filters.statusMode === 'ready_for_review',
        onClick: () => setFilters((p) => ({ ...p, statusMode: 'ready_for_review' })),
        pillClass:
          'border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100',
      },
      {
        id: 'in_progress',
        label: t('adminProjectNotes.kpi.inProgress', { defaultValue: 'In Progress' }),
        count: stats.in_progress_count || 0,
        active: filters.statusMode === 'in_progress',
        onClick: () => setFilters((p) => ({ ...p, statusMode: 'in_progress' })),
        pillClass:
          'border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-100',
      },
      {
        id: 'completed',
        label: t('adminProjectNotes.kpi.completed', { defaultValue: 'Completed ✅' }),
        count: stats.completed_count || 0,
        active: filters.statusMode === 'completed',
        onClick: () => setFilters((p) => ({ ...p, statusMode: 'completed' })),
        pillClass:
          'border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100',
      },
      {
        id: 'deferred',
        label: t('adminProjectNotes.kpi.deferred', { defaultValue: 'Deferred' }),
        count: stats.deferred_count || 0,
        active: filters.statusMode === 'deferred',
        onClick: () => setFilters((p) => ({ ...p, statusMode: 'deferred' })),
        pillClass:
          'border-purple-200 dark:border-purple-800 bg-purple-50/80 dark:bg-purple-950/40 text-purple-900 dark:text-purple-100',
      },
      {
        id: 'closed',
        label: t('adminProjectNotes.kpi.closedOther', {
          defaultValue: 'Rejected / Duplicate / Archived',
        }),
        count: closedOtherCount,
        active: filters.statusMode === 'closed',
        onClick: () => setFilters((p) => ({ ...p, statusMode: 'closed' })),
        pillClass:
          'border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200',
      },
    ];

    if (isTopManager) {
      base.push({
        id: 'trash',
        label: t('adminProjectNotes.kpi.trash', { defaultValue: 'Trash' }),
        count: stats.deleted_count || 0,
        active: filters.statusMode === 'trash',
        onClick: () => setFilters((p) => ({ ...p, statusMode: 'trash' })),
        pillClass:
          'border-rose-200 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100',
      });
    }

    return base;
  }, [closedOtherCount, filters.statusMode, isTopManager, stats, t]);

  const renderNoteCard = (note) => {
    const secMeta = PROJECT_NOTE_SECTION_MAP[note.section];
    const typeMeta = PROJECT_NOTE_TYPE_MAP[note.note_type];
    const priorityMeta = PROJECT_NOTE_PRIORITY_MAP[note.priority];
    const statusMeta = PROJECT_NOTE_STATUS_MAP[note.status];
    const isChecked = selectedIdSet.has(note.id);
    const canQuickApprove = Boolean(
      isTopManager && !note.deleted_at && note.status !== 'completed'
    );

    return (
      <article
        key={note.id}
        onClick={() => setActiveNoteId(note.id)}
        className={`group rounded-xl border p-3.5 sm:p-4 transition-all cursor-pointer bg-white dark:bg-slate-900 hover:shadow-md ${
          isChecked
            ? 'border-sky-400 dark:border-sky-600 ring-1 ring-sky-400/50 dark:ring-sky-600/50'
            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div className="flex items-start gap-3">
          {/* Batch selection checkbox */}
          <div
            className="pt-1 shrink-0"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <Checkbox
              checked={isChecked}
              onCheckedChange={() => toggleSelectId(note.id)}
              aria-label={note.code || note.title}
              className="border-slate-400 dark:border-slate-600"
            />
          </div>

          {/* Main content */}
          <div className="min-w-0 flex-1 space-y-2">
            {/* Top row: badges + quick approve */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className="font-mono text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700"
                >
                  {note.code}
                </Badge>

                {secMeta && (
                  <Badge variant="outline" className={`text-[11px] ${secMeta.badgeClass}`}>
                    <span>{secMeta.emoji}</span>
                    <span className="ms-1">
                      {t(secMeta.labelKey, { defaultValue: secMeta.defaultLabel })}
                    </span>
                  </Badge>
                )}

                {typeMeta && (
                  <Badge variant="outline" className={`text-[11px] ${typeMeta.badgeClass}`}>
                    <span>{typeMeta.emoji}</span>
                    <span className="ms-1">
                      {t(typeMeta.labelKey, { defaultValue: typeMeta.defaultLabel })}
                    </span>
                  </Badge>
                )}

                {priorityMeta && (
                  <Badge variant="outline" className={`text-[11px] ${priorityMeta.badgeClass}`}>
                    <span className={`w-1.5 h-1.5 rounded-full me-1.5 ${priorityMeta.dotClass}`} />
                    {t(priorityMeta.labelKey, { defaultValue: priorityMeta.defaultLabel })}
                  </Badge>
                )}

                {statusMeta && (
                  <Badge
                    variant="outline"
                    className={`text-[11px] ${
                      note.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-700'
                        : statusMeta.badgeClass
                    }`}
                  >
                    <span>{statusMeta.emoji}</span>
                    <span className="ms-1">
                      {t(statusMeta.labelKey, { defaultValue: statusMeta.defaultLabel })}
                    </span>
                  </Badge>
                )}

                {note.duplicate_of_code && (
                  <Badge
                    variant="outline"
                    className="text-[11px] font-mono bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 border-orange-200 dark:border-orange-800"
                  >
                    <Link2 className="w-3 h-3 me-1" />
                    {note.duplicate_of_code}
                  </Badge>
                )}
              </div>

              {canQuickApprove && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    setQuickApproveNote(note);
                  }}
                  title={t('adminProjectNotes.actions.quickApprove', {
                    defaultValue: 'Quick Approve',
                  })}
                  className="h-7 px-2.5 text-xs font-semibold border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 me-1 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {t('adminProjectNotes.actions.quickApprove', {
                      defaultValue: 'Quick Approve',
                    })}
                  </span>
                </Button>
              )}
            </div>

            {/* Title & Description preview */}
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors break-words">
                {note.title}
              </h3>
              {note.description && (
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 line-clamp-2 break-words">
                  {note.description}
                </p>
              )}
            </div>

            {/* 4-Actor summary + counters + date */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('adminProjectNotes.actors.createdBy', { defaultValue: 'Created By' })}:
                  </span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {note.created_by_profile?.name || '—'}
                  </span>
                </span>

                <span className="inline-flex items-center gap-1">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('adminProjectNotes.actors.assignedTo', { defaultValue: 'Assigned To' })}:
                  </span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {note.assigned_to_profile?.name ||
                      t('adminProjectNotes.actors.unassigned', { defaultValue: 'Unassigned' })}
                  </span>
                </span>

                {note.completed_by_profile?.name && (
                  <span className="inline-flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span className="text-slate-500 dark:text-slate-400">
                      {t('adminProjectNotes.actors.completedBy', { defaultValue: 'Completed By' })}:
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {note.completed_by_profile.name}
                    </span>
                  </span>
                )}

                {note.approved_by_profile?.name && (
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-slate-500 dark:text-slate-400">
                      {t('adminProjectNotes.actors.approvedBy', { defaultValue: 'Approved By' })}:
                    </span>
                    <span className="font-medium text-emerald-700 dark:text-emerald-300">
                      {note.approved_by_profile.name}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5" />
                  {Number(note.comment_count || 0)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Paperclip className="w-3.5 h-3.5" />
                  {Number(note.attachment_count || 0)}
                </span>
                <span>{formatShortDate(note.created_at, i18n.language)}</span>
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div
      dir={i18n.dir()}
      className="max-w-7xl mx-auto space-y-4 sm:space-y-5 text-slate-900 dark:text-slate-100"
    >
      {/* Header Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 truncate">
              {t('adminProjectNotes.title', { defaultValue: 'Project Notes & Tasks' })}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {t('adminProjectNotes.subtitle', {
              defaultValue:
                'Track bugs, tasks, features, and manager approvals across all Famo sections',
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>{t('adminProjectNotes.actions.listView', { defaultValue: 'List' })}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'grouped'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>
                {t('adminProjectNotes.actions.groupedView', { defaultValue: 'By Section' })}
              </span>
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadNotes({ silent: true })}
            disabled={refreshing || loading}
            className="h-9 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-4 h-4 me-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{t('adminProjectNotes.actions.refresh', { defaultValue: 'Refresh' })}</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => handleOpenCreateInSection(filters.section || '')}
            className="h-9 bg-rose-600 hover:bg-rose-700 text-white font-semibold"
          >
            <Plus className="w-4 h-4 me-1.5" />
            <span>{t('adminProjectNotes.actions.newNote', { defaultValue: 'New Note' })}</span>
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {kpiItems.map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={pill.onClick}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
              pill.pillClass
            } ${
              pill.active
                ? 'ring-2 ring-rose-500 dark:ring-rose-400 shadow-sm'
                : 'opacity-85 hover:opacity-100'
            }`}
          >
            <span>{pill.label}</span>
            <span className="px-1.5 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/80 text-[11px] font-bold">
              {pill.count}
            </span>
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          {/* Search */}
          <div className="relative md:col-span-5">
            <Search className="w-4 h-4 text-slate-400 absolute top-3 start-3" />
            <Input
              value={filters.search}
              onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
              placeholder={t('adminProjectNotes.filters.searchPlaceholder', {
                defaultValue: 'Search FAMO-XXXXXX, title, description, or reference...',
              })}
              className="ps-9 pe-8 bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            {filters.search && (
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, search: '' }))}
                aria-label={t('adminProjectNotes.actions.clearFilters', { defaultValue: 'Clear' })}
                className="absolute top-2.5 end-2.5 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Section filter */}
          <div className="md:col-span-3">
            <select
              aria-label={t('adminProjectNotes.filters.section', { defaultValue: 'Section' })}
              value={filters.section}
              onChange={(e) => setFilters((p) => ({ ...p, section: e.target.value }))}
              className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">
                {t('adminProjectNotes.filters.allSections', { defaultValue: 'All Sections (17)' })}
              </option>
              {PROJECT_NOTE_SECTIONS.map((sec) => (
                <option key={sec.id} value={sec.value}>
                  {sec.emoji} {t(sec.labelKey, { defaultValue: sec.defaultLabel })}
                </option>
              ))}
            </select>
          </div>

          {/* Status filter */}
          <div className="md:col-span-2">
            <select
              aria-label={t('adminProjectNotes.filters.status', { defaultValue: 'Status' })}
              value={filters.statusMode}
              onChange={(e) => setFilters((p) => ({ ...p, statusMode: e.target.value }))}
              className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="open">
                {t('adminProjectNotes.views.open', { defaultValue: 'Open & Actionable' })}
              </option>
              <option value="all">
                {t('adminProjectNotes.views.all', { defaultValue: 'All Notes' })}
              </option>
              {PROJECT_NOTE_STATUSES.map((st) => (
                <option key={st.id} value={st.value}>
                  {st.emoji} {t(st.labelKey, { defaultValue: st.defaultLabel })}
                </option>
              ))}
              <option value="closed">
                {t('adminProjectNotes.views.closed', {
                  defaultValue: 'Rejected / Duplicate / Archived',
                })}
              </option>
              {isTopManager && (
                <option value="trash">
                  🗑️ {t('adminProjectNotes.views.trash', { defaultValue: 'Trash (Deleted)' })}
                </option>
              )}
            </select>
          </div>

          {/* More filters toggle + Clear */}
          <div className="md:col-span-2 flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowMoreFilters((v) => !v)}
              className="flex-1 h-10 text-xs border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <Filter className="w-3.5 h-3.5 me-1.5" />
              <span>
                {showMoreFilters
                  ? t('adminProjectNotes.actions.hideFilters', { defaultValue: 'Hide Filters' })
                  : t('adminProjectNotes.actions.viewFilters', { defaultValue: 'More Filters' })}
              </span>
              {activeAdvancedFilterCount > 0 && (
                <span className="ms-1.5 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px]">
                  {activeAdvancedFilterCount}
                </span>
              )}
            </Button>

            {hasAnyActiveFilter && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleClearFilters}
                title={t('adminProjectNotes.actions.clearFilters', {
                  defaultValue: 'Clear Filters',
                })}
                aria-label={t('adminProjectNotes.actions.clearFilters', {
                  defaultValue: 'Clear Filters',
                })}
                className="h-10 w-10 shrink-0 text-slate-500 hover:text-rose-600 dark:text-slate-400"
              >
                <RotateCcw className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Advanced filter row */}
        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t('adminProjectNotes.filters.priority', { defaultValue: 'Priority' })}
              </label>
              <select
                value={filters.priority}
                onChange={(e) => setFilters((p) => ({ ...p, priority: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">
                  {t('adminProjectNotes.filters.allPriorities', { defaultValue: 'All Priorities' })}
                </option>
                {PROJECT_NOTE_PRIORITIES.map((pr) => (
                  <option key={pr.id} value={pr.value}>
                    {t(pr.labelKey, { defaultValue: pr.defaultLabel })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t('adminProjectNotes.filters.type', { defaultValue: 'Type' })}
              </label>
              <select
                value={filters.noteType}
                onChange={(e) => setFilters((p) => ({ ...p, noteType: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">
                  {t('adminProjectNotes.filters.allTypes', { defaultValue: 'All Types' })}
                </option>
                {PROJECT_NOTE_TYPES.map((tp) => (
                  <option key={tp.id} value={tp.value}>
                    {tp.emoji} {t(tp.labelKey, { defaultValue: tp.defaultLabel })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t('adminProjectNotes.filters.assignee', { defaultValue: 'Assignee' })}
              </label>
              <select
                value={filters.assignedTo}
                onChange={(e) => setFilters((p) => ({ ...p, assignedTo: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">
                  {t('adminProjectNotes.filters.allAssignees', { defaultValue: 'All Assignees' })}
                </option>
                {staffDirectory.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.profile_id || m.id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t('adminProjectNotes.filters.author', { defaultValue: 'Created By' })}
              </label>
              <select
                value={filters.createdBy}
                onChange={(e) => setFilters((p) => ({ ...p, createdBy: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">
                  {t('adminProjectNotes.filters.allAuthors', { defaultValue: 'All Authors' })}
                </option>
                {staffDirectory.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.profile_id || m.id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t('adminProjectNotes.filters.dateFrom', { defaultValue: 'Date From' })}
              </label>
              <Input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value }))}
                className="h-9 text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t('adminProjectNotes.filters.dateTo', { defaultValue: 'Date To' })}
              </label>
              <Input
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value }))}
                className="h-9 text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
              />
            </div>
          </div>
        )}
      </div>

      {/* Batch Selection Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          {notes.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSelectAllVisible}
              className="h-8 text-xs border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {notes.every((n) => selectedIdSet.has(n.id))
                ? t('adminProjectNotes.actions.deselectAllVisible', {
                    defaultValue: 'Deselect Visible',
                  })
                : t('adminProjectNotes.actions.selectAllVisible', {
                    defaultValue: 'Select All Visible',
                  })}
            </Button>
          )}
          {viewMode === 'grouped' && (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setCollapsedSections({})}
                className="h-8 text-xs"
              >
                {t('adminProjectNotes.actions.expandAll', { defaultValue: 'Expand All' })}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setCollapsedSections(
                    Object.fromEntries(PROJECT_NOTE_SECTIONS.map((s) => [s.id, true]))
                  )
                }
                className="h-8 text-xs"
              >
                {t('adminProjectNotes.actions.collapseAll', { defaultValue: 'Collapse All' })}
              </Button>
            </div>
          )}
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 px-3 py-1.5">
            <span className="text-xs font-semibold text-sky-900 dark:text-sky-100">
              {t('adminProjectNotes.actions.selectedCount', {
                defaultValue: '{{count}} selected',
                count: selectedIds.length,
              })}
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => setCopyBatchOpen(true)}
              className="h-7 text-xs bg-sky-600 hover:bg-sky-700 text-white"
            >
              <Copy className="w-3.5 h-3.5 me-1.5" />
              {t('adminProjectNotes.actions.copySelected', {
                defaultValue: 'Copy Selected Brief ({{count}})',
                count: selectedIds.length,
              })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSelectedIds([])}
              className="h-7 px-2 text-xs text-sky-800 dark:text-sky-200"
            >
              {t('adminProjectNotes.actions.clearSelection', { defaultValue: 'Clear' })}
            </Button>
          </div>
        )}
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-20 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
        </div>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-3">
          {PROJECT_NOTE_SECTIONS.filter((sec) => !filters.section || filters.section === sec.id).map(
            (sec) => {
              const secStats = stats.by_section?.[sec.id] || {};
              const secNotes = notesBySection[sec.id] || [];
              const isCollapsed = Boolean(collapsedSections[sec.id]);
              const allSecSelected =
                secNotes.length > 0 && secNotes.every((n) => selectedIdSet.has(n.id));

              return (
                <section
                  key={sec.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setCollapsedSections((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setCollapsedSections((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }));
                      }
                    }}
                    className="px-4 py-3 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <span className="text-base">{sec.emoji}</span>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                        {t(sec.labelKey, { defaultValue: sec.defaultLabel })}
                      </h2>
                      <Badge
                        variant="outline"
                        className="text-[11px] bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800"
                      >
                        {t('adminProjectNotes.grouped.openCount', {
                          defaultValue: '{{count}} open',
                          count: Number(secStats.open_count || 0),
                        })}
                      </Badge>
                      {Number(secStats.ready_for_review_count || 0) > 0 && (
                        <Badge
                          variant="outline"
                          className="text-[11px] bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800"
                        >
                          {t('adminProjectNotes.grouped.reviewCount', {
                            defaultValue: '{{count}} ready for review',
                            count: Number(secStats.ready_for_review_count || 0),
                          })}
                        </Badge>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={secNotes.length === 0}
                        onClick={() => handleToggleSectionSelection(secNotes)}
                        className="h-7 px-2.5 text-xs border-slate-300 dark:border-slate-700"
                      >
                        {allSecSelected
                          ? t('adminProjectNotes.actions.deselectSection', {
                              defaultValue: 'Deselect Section',
                            })
                          : t('adminProjectNotes.actions.selectSection', {
                              defaultValue: 'Select Section',
                            })}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenCreateInSection(sec.id)}
                        className="h-7 px-2.5 text-xs border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Plus className="w-3.5 h-3.5 me-1" />
                        {t('adminProjectNotes.actions.addInSection', {
                          defaultValue: 'Add in Section',
                        })}
                      </Button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="p-3 sm:p-4 space-y-2.5">
                      {secNotes.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                          {t('adminProjectNotes.empty.sectionEmpty', {
                            defaultValue: 'No notes in this section matching the current filters.',
                          })}
                        </p>
                      ) : (
                        secNotes.map(renderNoteCard)
                      )}
                    </div>
                  )}
                </section>
              );
            }
          )}
        </div>
      ) : notes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-14 px-6 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center">
            {filters.statusMode === 'trash' ? (
              <Trash2 className="w-6 h-6" />
            ) : (
              <ClipboardList className="w-6 h-6" />
            )}
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {filters.statusMode === 'trash'
              ? t('adminProjectNotes.empty.trashEmpty', { defaultValue: 'Trash is empty' })
              : t('adminProjectNotes.empty.title', { defaultValue: 'No notes match your filters' })}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {t('adminProjectNotes.empty.subtitle', {
              defaultValue:
                'Try adjusting your search or filters, or create a new project note.',
            })}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {hasAnyActiveFilter && (
              <Button type="button" variant="outline" size="sm" onClick={handleClearFilters}>
                {t('adminProjectNotes.actions.clearFilters', { defaultValue: 'Clear Filters' })}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => handleOpenCreateInSection(filters.section || '')}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              <Plus className="w-4 h-4 me-1.5" />
              {t('adminProjectNotes.actions.newNote', { defaultValue: 'New Note' })}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">{notes.map(renderNoteCard)}</div>
      )}

      {/* Create Note Modal */}
      <NoteCreateModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialSection={createInitialSection}
        staffDirectory={staffDirectory}
        onCreated={(created) => {
          handleNoteMutated(created);
          if (created?.id) {
            setActiveNoteId(created.id);
          }
        }}
        onOpenExistingNote={(existingId) => {
          setActiveNoteId(existingId);
        }}
      />

      {/* Detail Slide-over Drawer */}
      <NoteDetailDrawer
        noteId={activeNoteId}
        open={Boolean(activeNoteId)}
        onClose={() => setActiveNoteId(null)}
        staffDirectory={staffDirectory}
        isTopManager={isTopManager}
        refreshToken={drawerRefreshToken}
        onNoteUpdated={handleNoteMutated}
        onNoteDeleted={handleNoteDeleted}
        onSelectNote={(targetId) => setActiveNoteId(targetId)}
        onRequestQuickApprove={(targetNote) => setQuickApproveNote(targetNote)}
      />

      {/* Manager Quick Approve Modal */}
      <QuickApproveModal
        open={Boolean(quickApproveNote)}
        onOpenChange={(next) => !next && setQuickApproveNote(null)}
        note={quickApproveNote}
        staffDirectory={staffDirectory}
        isTopManager={isTopManager}
        onApproved={(updated) => {
          setQuickApproveNote(null);
          handleNoteMutated(updated);
        }}
      />

      {/* Copy Selected Brief Modal */}
      <CopyBatchModal
        open={copyBatchOpen}
        onOpenChange={setCopyBatchOpen}
        notes={selectedNotesList}
        onClearSelection={() => setSelectedIds([])}
      />
    </div>
  );
}
