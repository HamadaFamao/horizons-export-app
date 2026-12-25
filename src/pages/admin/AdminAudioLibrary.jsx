import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  Film,
  Loader2,
  Music2,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  AUDIO_CATEGORIES,
  AUDIO_FILE_ACCEPT,
  LICENSE_TYPE_LABELS,
  adminDeletePublicAudioTrack,
  adminListAudioModeration,
  adminListPublicAudioTracks,
  adminResolveAudioCopyrightReport,
  adminReviewAudioTrack,
  adminUpdatePublicAudioTrack,
  adminUploadAndAddPublicAudioTrack,
  categoryLabel,
  deriveTitleFromFileName,
  detectAudioFileDuration,
  formatFileSizeMb,
  formatTrackDuration,
  licenseLabel,
} from '@/lib/audioLibraryClient';
import {
  AI_MUSIC_DURATION_OPTIONS,
  AI_MUSIC_MOOD_PRESETS,
  AI_MUSIC_PROVIDERS,
  AI_MUSIC_STYLE_PRESETS,
  getAiMusicProviderStatus,
  requestAiSongGeneration,
} from '@/lib/aiMusicProvider';

const PUBLIC_TRACK_KINDS = [
  { id: 'music', label: 'Music', labelAr: 'موسيقى / أغنية' },
  { id: 'sfx', label: 'Sound Effect (SFX)', labelAr: 'مؤثر صوتي' },
  { id: 'voice', label: 'Voice / Ambience', labelAr: 'صوت / خلفية' },
];

const PUBLIC_LICENSE_OPTIONS = [
  'platform_original',
  'royalty_free',
  'commercial_licensed',
  'cc0',
  'cc_by',
];

const DEFAULT_UPLOAD_FORM = {
  title: '',
  artistName: 'FAMO Official',
  category: 'upbeat',
  trackKind: 'music',
  licenseType: 'platform_original',
  copyrightHolder: 'FAMO',
  externalUrl: '',
  allowedInRooms: true,
  allowedInPosts: true,
  allowedForCommercial: true,
};

const DEFAULT_AI_FORM = {
  provider: 'custom_http',
  title: '',
  prompt: '',
  style: 'pop',
  mood: 'energetic',
  category: 'upbeat',
  duration_sec: 30,
  instrumental: true,
  lyrics: '',
};

export default function AdminAudioLibrary() {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [tab, setTab] = useState('catalog'); // 'catalog' | 'pending' | 'reports' | 'leaderboard'
  const [loadingMod, setLoadingMod] = useState(true);
  const [modData, setModData] = useState({
    pending_tracks: [],
    reports: [],
    top_original_sounds: [],
  });
  const [noteById, setNoteById] = useState({});
  const [busyId, setBusyId] = useState(null);

  // Public Catalog state
  const [catalogItems, setCatalogItems] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');

  // Upload form state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState(DEFAULT_UPLOAD_FORM);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState(null);
  const [uploadDuration, setUploadDuration] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef(null);

  // AI Song Generator modal state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiStatus, setAiStatus] = useState({ loading: false, configured: false, provider: 'custom_http' });
  const [aiForm, setAiForm] = useState(DEFAULT_AI_FORM);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [savingAiTrack, setSavingAiTrack] = useState(false);

  // Delete confirmation state
  const [confirmDeleteTrack, setConfirmDeleteTrack] = useState(null);

  useEffect(() => {
    return () => {
      if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
    };
  }, [uploadPreviewUrl]);

  const loadModeration = useCallback(async () => {
    setLoadingMod(true);
    try {
      const res = await adminListAudioModeration();
      setModData({
        pending_tracks: Array.isArray(res?.pending_tracks) ? res.pending_tracks : [],
        reports: Array.isArray(res?.reports) ? res.reports : [],
        top_original_sounds: Array.isArray(res?.top_original_sounds)
          ? res.top_original_sounds
          : [],
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل مراجعة الصوتيات' : 'Failed to load audio moderation',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoadingMod(false);
    }
  }, [isAr]);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const res = await adminListPublicAudioTracks({
        search,
        category: filterCategory,
        includeInactive: true,
        limit: 150,
      });
      setCatalogItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل مكتبة الأصوات العامة' : 'Failed to load public audio library',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoadingCatalog(false);
    }
  }, [search, filterCategory, isAr]);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const openAiGenerator = async () => {
    setAiOpen(true);
    setAiResult(null);
    setAiStatus((s) => ({ ...s, loading: true }));
    try {
      const status = await getAiMusicProviderStatus();
      setAiStatus({
        loading: false,
        configured: Boolean(status?.configured),
        provider: status?.provider || 'custom_http',
        model: status?.model || null,
      });
      setAiForm((f) => ({ ...f, provider: status?.provider || f.provider }));
    } catch {
      setAiStatus({ loading: false, configured: false, provider: 'custom_http' });
    }
  };

  const handleSelectUploadFile = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
    setUploadFile(file);
    setUploadPreviewUrl(URL.createObjectURL(file));
    setUploadForm((f) => ({
      ...f,
      title: f.title || deriveTitleFromFileName(file.name),
      externalUrl: '',
    }));
    const dur = await detectAudioFileDuration(file, 30);
    setUploadDuration(dur);
  };

  const resetUploadForm = () => {
    if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
    setUploadPreviewUrl(null);
    setUploadFile(null);
    setUploadDuration(0);
    setUploadProgress(0);
    setUploadForm(DEFAULT_UPLOAD_FORM);
  };

  const handleAddTrackSubmit = async (ev) => {
    ev.preventDefault();
    if (uploading) return;
    if (!uploadFile && !uploadForm.externalUrl.trim()) {
      toast({
        title: isAr ? 'اختر ملف صوت أو أدخل رابطاً مباشراً' : 'Select an audio file or paste a direct URL',
        variant: 'destructive',
      });
      return;
    }
    if (!uploadForm.title.trim()) {
      toast({
        title: isAr ? 'أدخل عنوان المقطع الصوتي' : 'Enter a track title',
        variant: 'destructive',
      });
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      const res = await adminUploadAndAddPublicAudioTrack({
        file: uploadFile,
        audioUrl: uploadForm.externalUrl.trim() || null,
        title: uploadForm.title.trim(),
        artistName: uploadForm.artistName.trim() || 'FAMO Official',
        category: uploadForm.category,
        trackKind: uploadForm.trackKind,
        licenseType: uploadForm.licenseType,
        copyrightHolder: uploadForm.copyrightHolder.trim() || 'FAMO',
        durationSec: uploadDuration || 0,
        allowedInRooms: uploadForm.allowedInRooms,
        allowedInPosts: uploadForm.allowedInPosts,
        allowedForCommercial: uploadForm.allowedForCommercial,
        onProgress: setUploadProgress,
      });
      if (!res?.success) throw new Error(res?.error || 'failed');

      toast({
        title: isAr ? 'تمت إضافة المقطع إلى المكتبة العامة ✅' : 'Track added to public library ✅',
      });
      resetUploadForm();
      setUploadOpen(false);
      await loadCatalog();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إضافة المقطع الصوتي' : 'Failed to add audio track',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleToggleFlag = async (track, field) => {
    setBusyId(track.id);
    const nextVal = !track[field];
    try {
      const res = await adminUpdatePublicAudioTrack(track.id, { [field]: nextVal });
      if (!res?.success) throw new Error(res?.error || 'failed');
      setCatalogItems((prev) =>
        prev.map((item) => (item.id === track.id ? { ...item, [field]: nextVal } : item))
      );
      toast({
        title: isAr ? 'تم تحديث حالة المقطع' : 'Track settings updated',
      });
    } catch (err) {
      toast({
        title: isAr ? 'فشل تحديث الإعداد' : 'Update failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteTrack = async () => {
    const target = confirmDeleteTrack;
    if (!target) return;
    setBusyId(target.id);
    try {
      const res = await adminDeletePublicAudioTrack(target.id);
      if (!res?.success) throw new Error(res?.error || 'failed');
      setCatalogItems((prev) => prev.filter((item) => item.id !== target.id));
      toast({
        title: isAr ? 'تم حذف المقطع من المكتبة العامة' : 'Track deleted from public library',
      });
      setConfirmDeleteTrack(null);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حذف المقطع' : 'Failed to delete track',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateAiSong = async (ev) => {
    ev.preventDefault();
    if (aiGenerating) return;
    if (aiForm.prompt.trim().length < 3) {
      toast({
        title: isAr ? 'اكتب وصف الأغنية المطلوب توليدها' : 'Describe the song you want to generate',
        variant: 'destructive',
      });
      return;
    }

    setAiGenerating(true);
    setAiResult(null);
    try {
      const res = await requestAiSongGeneration({
        ...aiForm,
        language: isAr ? 'ar' : 'en',
      });
      setAiResult(res);
      if (res?.status === 'generated' && res?.track?.audio_url) {
        toast({
          title: isAr ? 'تم توليد الأغنية بنجاح ✨' : 'AI song generated ✨',
        });
      }
    } catch (err) {
      toast({
        title: isAr ? 'تعذر التواصل مع خدمة توليد الأغاني' : 'AI song generation request failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveGeneratedAiTrack = async () => {
    if (!aiResult?.track?.audio_url || savingAiTrack) return;
    setSavingAiTrack(true);
    try {
      const res = await adminUploadAndAddPublicAudioTrack({
        audioUrl: aiResult.track.audio_url,
        title: aiResult.track.title || aiForm.title || aiForm.prompt.slice(0, 60),
        artistName: `FAMO AI (${aiResult.track.provider || aiForm.provider})`,
        category: aiForm.category,
        trackKind: 'music',
        licenseType: 'platform_original',
        copyrightHolder: 'FAMO AI',
        originalSource: `AI:${aiResult.track.provider || aiForm.provider}`,
        durationSec: Math.round(Number(aiResult.track.duration_sec || aiForm.duration_sec || 30)),
        allowedInRooms: true,
        allowedInPosts: true,
        allowedForCommercial: true,
      });
      if (!res?.success) throw new Error(res?.error || 'failed');
      toast({
        title: isAr ? 'تم حفظ الأغنية في المكتبة العامة ✅' : 'AI song saved to public library ✅',
      });
      setAiOpen(false);
      setAiResult(null);
      setAiForm(DEFAULT_AI_FORM);
      await loadCatalog();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حفظ الأغنية' : 'Failed to save AI song',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingAiTrack(false);
    }
  };

  const handleReviewTrack = async (trackId, action) => {
    if (!trackId || busyId) return;
    setBusyId(trackId);
    try {
      await adminReviewAudioTrack(trackId, action, noteById[trackId] || '');
      toast({
        title:
          action === 'approve'
            ? isAr ? 'تم اعتماد الصوت ونشره في المكتبة العامة' : 'Track approved & published globally'
            : isAr ? 'تم رفض نشر الصوت في المكتبة العامة' : 'Track submission rejected',
      });
      await Promise.all([loadModeration(), loadCatalog()]);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ القرار' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (reportId, action) => {
    if (!reportId || busyId) return;
    setBusyId(reportId);
    try {
      await adminResolveAudioCopyrightReport(reportId, action, noteById[reportId] || '');
      toast({
        title:
          action === 'confirm_dmca'
            ? isAr ? 'تم تأكيد البلاغ وإيقاف المقطع نهائياً' : 'DMCA confirmed & track disabled'
            : isAr ? 'تم إغلاق البلاغ وإعادة تفعيل الصوت' : 'Report dismissed & audio restored',
      });
      await Promise.all([loadModeration(), loadCatalog()]);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر معالجة البلاغ' : 'Failed to resolve report',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = modData.pending_tracks.filter((t) => t.global_review_status === 'pending').length;
  const openReportCount = modData.reports.filter((r) => r.status === 'pending').length;

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="p-4 sm:p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Music2 className="w-5 h-5 text-amber-500" />
            <span>
              {isAr ? 'إدارة مكتبة الأصوات العامة' : 'Public Audio Library Management'}
            </span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-white/65 mt-0.5">
            {isAr
              ? 'إضافة وحذف المقاطع العامة، توليد الأغاني بالذكاء الاصطناعي (جاهز لربط API)، ومراجعة حقوق الملكية.'
              : 'Add or remove public tracks, generate AI songs (API-ready), and moderate copyright reports.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => void openAiGenerator()}
            className="bg-gradient-to-r from-fuchsia-600 via-purple-600 to-indigo-600 text-white font-bold hover:opacity-95"
          >
            <Wand2 className="w-3.5 h-3.5 me-1.5" />
            <span>{isAr ? 'توليد أغنية AI' : 'Generate AI Song'}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setTab('catalog');
              setUploadOpen((v) => !v);
            }}
            className="bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
          >
            <Plus className="w-3.5 h-3.5 me-1.5" />
            <span>{isAr ? 'إضافة مقطع صوتي' : 'Add Audio Track'}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void loadCatalog();
              void loadModeration();
            }}
            disabled={loadingCatalog || loadingMod}
          >
            <RefreshCw className={`w-3.5 h-3.5 me-1.5 ${loadingCatalog || loadingMod ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            id: 'catalog',
            label: isAr
              ? `المكتبة العامة (${catalogItems.length})`
              : `Public Library (${catalogItems.length})`,
            Icon: Music2,
          },
          {
            id: 'pending',
            label: isAr
              ? `طلبات مراجعة الأعمال (${pendingCount})`
              : `Full-Track Requests (${pendingCount})`,
            Icon: ShieldCheck,
          },
          {
            id: 'reports',
            label: isAr
              ? `بلاغات حقوق النشر (${openReportCount})`
              : `Copyright Reports (${openReportCount})`,
            Icon: Flag,
          },
          {
            id: 'leaderboard',
            label: isAr
              ? `الأكثر تداولاً (${modData.top_original_sounds.length})`
              : `Top Quoted Sounds (${modData.top_original_sounds.length})`,
            Icon: Trophy,
          },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
              tab === id
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white/80'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* PUBLIC CATALOG TAB */}
      {tab === 'catalog' && (
        <div className="space-y-4">
          {/* Collapsible Add/Upload Track Form */}
          {uploadOpen && (
            <form
              onSubmit={handleAddTrackSubmit}
              className="rounded-2xl border border-amber-300/70 bg-amber-50/40 p-4 space-y-3 dark:border-amber-500/30 dark:bg-amber-950/20"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
                  <Upload className="w-4 h-4 text-amber-600" />
                  <span>{isAr ? 'إضافة مقطع جديد إلى المكتبة العامة' : 'Add Track to Public Library'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    resetUploadForm();
                    setUploadOpen(false);
                  }}
                  className="rounded-full p-1 text-slate-500 hover:bg-white/70 dark:hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold block">
                    {isAr ? 'ملف الصوت (MP3 / WAV / M4A / OGG)' : 'Audio File (MP3 / WAV / M4A / OGG)'}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="w-3.5 h-3.5 me-1.5" />
                      <span>{uploadFile ? (isAr ? 'تغيير الملف' : 'Change File') : (isAr ? 'اختيار ملف صوت' : 'Choose Audio File')}</span>
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={AUDIO_FILE_ACCEPT}
                      className="hidden"
                      onChange={handleSelectUploadFile}
                    />
                    {uploadFile && (
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-white/75 truncate max-w-[220px]">
                        {uploadFile.name} · {formatFileSizeMb(uploadFile.size)}
                        {uploadDuration > 0 ? ` · ${formatTrackDuration(uploadDuration)}` : ''}
                      </span>
                    )}
                  </div>
                  {uploadPreviewUrl && (
                    <audio controls src={uploadPreviewUrl} className="w-full h-9 mt-1" />
                  )}
                </div>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-bold block">
                    {isAr ? 'أو رابط صوت مباشر (اختياري)' : 'Or Direct Audio URL (optional)'}
                  </span>
                  <Input
                    value={uploadForm.externalUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUploadForm((f) => ({ ...f, externalUrl: val }));
                      if (val && uploadFile) {
                        setUploadFile(null);
                        if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
                        setUploadPreviewUrl(null);
                      }
                    }}
                    placeholder="https://example.com/track.mp3"
                    className="text-xs h-9"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'اسم المقطع *' : 'Track Title *'}</span>
                  <Input
                    value={uploadForm.title}
                    onChange={(e) => setUploadForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder={isAr ? 'مثال: نبض الصيف' : 'e.g. Summer Pulse'}
                    maxLength={120}
                    className="text-xs h-9"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'اسم الفنان / المصدر' : 'Artist / Source'}</span>
                  <Input
                    value={uploadForm.artistName}
                    onChange={(e) => setUploadForm((f) => ({ ...f, artistName: e.target.value }))}
                    maxLength={100}
                    className="text-xs h-9"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'التصنيف' : 'Category'}</span>
                  <select
                    value={uploadForm.category}
                    onChange={(e) => setUploadForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-slate-900"
                  >
                    {AUDIO_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {categoryLabel(c.id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'نوع المقطع' : 'Track Kind'}</span>
                  <select
                    value={uploadForm.trackKind}
                    onChange={(e) => setUploadForm((f) => ({ ...f, trackKind: e.target.value }))}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-slate-900"
                  >
                    {PUBLIC_TRACK_KINDS.map((k) => (
                      <option key={k.id} value={k.id}>
                        {isAr ? k.labelAr : k.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                  <select
                    value={uploadForm.licenseType}
                    onChange={(e) => setUploadForm((f) => ({ ...f, licenseType: e.target.value }))}
                    className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-slate-900"
                  >
                    {PUBLIC_LICENSE_OPTIONS.map((lt) => (
                      <option key={lt} value={lt}>
                        {LICENSE_TYPE_LABELS[lt] ? licenseLabel(lt) : lt}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uploadForm.allowedInRooms}
                      onChange={(e) => setUploadForm((f) => ({ ...f, allowedInRooms: e.target.checked }))}
                    />
                    <span>{isAr ? 'متاح في الغرف' : 'Voice Rooms'}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uploadForm.allowedInPosts}
                      onChange={(e) => setUploadForm((f) => ({ ...f, allowedInPosts: e.target.checked }))}
                    />
                    <span>{isAr ? 'متاح في المنشورات والقوالب' : 'Posts & Templates'}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uploadForm.allowedForCommercial}
                      onChange={(e) => setUploadForm((f) => ({ ...f, allowedForCommercial: e.target.checked }))}
                    />
                    <span>{isAr ? 'استخدام تجاري' : 'Commercial'}</span>
                  </label>
                </div>

                <Button
                  type="submit"
                  disabled={uploading}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
                      <span>{Math.round(uploadProgress * 100)}%</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 me-1.5" />
                      <span>{isAr ? 'نشر في المكتبة العامة' : 'Publish to Public Library'}</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'ابحث باسم المقطع أو الفنان...' : 'Search by title or artist...'}
                className="ps-8 h-9 text-xs"
              />
            </div>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold dark:border-white/15 dark:bg-slate-900"
            >
              <option value="all">{isAr ? 'كل التصنيفات' : 'All Categories'}</option>
              {AUDIO_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryLabel(c.id)}
                </option>
              ))}
            </select>
          </div>

          {loadingCatalog ? (
            <div className="py-14 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
            </div>
          ) : catalogItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500 dark:border-white/15 dark:bg-white/[0.02] dark:text-white/60">
              {isAr ? 'لا توجد مقاطع مطابقة في المكتبة العامة.' : 'No matching tracks in the public audio library.'}
            </div>
          ) : (
            <div className="grid gap-3">
              {catalogItems.map((tr) => (
                <div
                  key={tr.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-xs dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-sm text-slate-900 dark:text-white truncate">
                          {(isAr && tr.title_ar) || tr.title}
                        </strong>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-white/80">
                          {categoryLabel(tr.category)}
                        </span>
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          {formatTrackDuration(tr.duration_sec)} · {licenseLabel(tr.license_type)}
                        </span>
                        {!tr.is_active && (
                          <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                            {isAr ? 'مخفي' : 'Hidden'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-white/60 flex flex-wrap items-center gap-2">
                        <span>{tr.artist_name}</span>
                        <span>·</span>
                        <span>{Number(tr.usage_count || 0)} {isAr ? 'استخدام' : 'uses'}</span>
                        <span>·</span>
                        <span>{Number(tr.play_count || 0)} {isAr ? 'تشغيل' : 'plays'}</span>
                        {tr.uploader_name && (
                          <>
                            <span>·</span>
                            <span>{tr.uploader_name}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === tr.id}
                        onClick={() => handleToggleFlag(tr, 'is_active')}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                          tr.is_active
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-white/60'
                        }`}
                      >
                        {tr.is_active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{tr.is_active ? (isAr ? 'نشط' : 'Active') : (isAr ? 'مخفي' : 'Hidden')}</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === tr.id}
                        onClick={() => handleToggleFlag(tr, 'allowed_in_rooms')}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                          tr.allowed_in_rooms
                            ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-300'
                            : 'border-slate-200 bg-white text-slate-500 dark:border-white/15 dark:bg-transparent'
                        }`}
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>{isAr ? 'الغرف' : 'Rooms'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === tr.id}
                        onClick={() => handleToggleFlag(tr, 'allowed_in_posts')}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                          tr.allowed_in_posts
                            ? 'border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-500/40 dark:bg-purple-950/40 dark:text-purple-300'
                            : 'border-slate-200 bg-white text-slate-500 dark:border-white/15 dark:bg-transparent'
                        }`}
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>{isAr ? 'المنشورات' : 'Posts'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === tr.id}
                        onClick={() => setConfirmDeleteTrack(tr)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isAr ? 'حذف' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>

                  {tr.audio_url && (
                    <audio controls preload="none" src={tr.audio_url} className="w-full h-9 rounded-lg" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PENDING MODERATION TAB */}
      {tab === 'pending' && (
        <div className="space-y-3">
          {loadingMod ? (
            <div className="py-16 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
            </div>
          ) : modData.pending_tracks.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
              {isAr ? 'لا توجد طلبات مراجعة ملكية حالياً.' : 'No pending full-track ownership reviews.'}
            </div>
          ) : (
            modData.pending_tracks.map((tr) => (
              <div
                key={tr.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-sm text-slate-900 dark:text-white">{tr.title}</strong>
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                        {formatTrackDuration(tr.duration_sec)} • {licenseLabel(tr.license_type)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          tr.global_review_status === 'pending'
                            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {tr.global_review_status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-white/65">
                      {tr.uploader_name || 'User'} (#{tr.uploader_profile_id}) ·{' '}
                      {tr.original_source || tr.artist_name}
                    </div>
                  </div>
                </div>

                {tr.audio_url && (
                  <audio controls preload="metadata" src={tr.audio_url} className="w-full h-9 rounded-lg" />
                )}

                {tr.ownership_declaration && (
                  <p className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 dark:bg-black/25 dark:border-white/10 dark:text-white/80">
                    {tr.ownership_declaration}
                  </p>
                )}

                {tr.ownership_proof_url && (
                  <a
                    href={tr.ownership_proof_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'فتح مستند / رابط إثبات الملكية' : 'Open Ownership Proof'}</span>
                  </a>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    value={noteById[tr.id] || ''}
                    onChange={(e) => setNoteById((p) => ({ ...p, [tr.id]: e.target.value }))}
                    placeholder={isAr ? 'ملاحظة الإدارة (اختياري)...' : 'Admin note (optional)...'}
                    className="flex-1 min-w-[200px] h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === tr.id}
                    onClick={() => handleReviewTrack(tr.id, 'approve')}
                    className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5 me-1" />
                    <span>{isAr ? 'اعتماد ونشر عام' : 'Approve & Publish'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === tr.id}
                    onClick={() => handleReviewTrack(tr.id, 'reject')}
                    className="h-8 border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 text-xs font-bold"
                  >
                    <X className="w-3.5 h-3.5 me-1" />
                    <span>{isAr ? 'رفض' : 'Reject'}</span>
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* COPYRIGHT REPORTS TAB */}
      {tab === 'reports' && (
        <div className="space-y-3">
          {loadingMod ? (
            <div className="py-16 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
            </div>
          ) : modData.reports.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
              {isAr ? 'لا توجد بلاغات حقوق نشر مسجلة.' : 'No copyright reports recorded.'}
            </div>
          ) : (
            modData.reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldAlert className="w-4 h-4 text-rose-500" />
                    <span>{rep.track_title || (isAr ? 'بلاغ مقطع صوتي' : 'Audio Report')}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-white/10">
                      {rep.status}
                    </span>
                  </div>
                  <span className="text-slate-500 dark:text-white/55">
                    {isAr ? 'صاحب الحق:' : 'Rights Holder:'} {rep.rights_holder_name}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-white/80">{rep.claim_details}</p>
                {rep.evidence_url && (
                  <a
                    href={rep.evidence_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-600 hover:underline font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رابط الدليل' : 'Evidence URL'}</span>
                  </a>
                )}
                {rep.track_audio_url && (
                  <audio controls preload="metadata" src={rep.track_audio_url} className="w-full h-9 rounded-lg" />
                )}
                {rep.status === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Input
                      value={noteById[rep.id] || ''}
                      onChange={(e) => setNoteById((p) => ({ ...p, [rep.id]: e.target.value }))}
                      placeholder={isAr ? 'ملاحظة القرار...' : 'Resolution note...'}
                      className="flex-1 min-w-[180px] h-8 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === rep.id}
                      onClick={() => handleResolveReport(rep.id, 'confirm_dmca')}
                      className="h-8 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      {isAr ? 'تأكيد المخالفة وحذف المقطع' : 'Confirm DMCA Takedown'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === rep.id}
                      onClick={() => handleResolveReport(rep.id, 'dismiss')}
                      className="h-8 text-xs font-bold"
                    >
                      {isAr ? 'رفض البلاغ واستعادة الصوت' : 'Dismiss & Restore'}
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TOP QUOTED LEADERBOARD TAB */}
      {tab === 'leaderboard' && (
        <div className="space-y-2.5">
          {modData.top_original_sounds.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
              {isAr
                ? 'لم تُقتبس أصوات أصلية بعد.'
                : 'No quoted original sounds yet.'}
            </div>
          ) : (
            modData.top_original_sounds.map((row, idx) => (
              <div
                key={row.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="h-8 w-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 font-black flex items-center justify-center shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900 dark:text-white truncate">{row.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-white/60">
                      {row.original_creator_name || 'Creator'} (#{row.original_creator_profile_id}) ·{' '}
                      {formatTrackDuration(row.duration_sec)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/15 px-2.5 py-1 font-extrabold text-fuchsia-700 dark:text-fuchsia-300">
                    <Trophy className="w-3.5 h-3.5" />
                    {Number(row.usage_count || 0).toLocaleString()} {isAr ? 'استخدام' : 'uses'}
                  </span>
                  {row.source_post_id && (
                    <Link
                      to={`/post/${row.source_post_id}`}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/10"
                    >
                      {isAr ? 'الفيديو الأصلي' : 'Source Post'}
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* AI SONG GENERATOR MODAL */}
      {aiOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 dark:border-white/15 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-600 via-purple-600 to-indigo-600 text-white shadow">
                  <Sparkles className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {isAr ? 'توليد أغنية بالذكاء الاصطناعي' : 'AI Song Generator'}
                  </h2>
                  <div className="text-[11px] flex items-center gap-1.5 mt-0.5">
                    {aiStatus.loading ? (
                      <span className="text-slate-500">{isAr ? 'جاري التحقق من الربط...' : 'Checking API status...'}</span>
                    ) : aiStatus.configured ? (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                        {isAr ? `متصل (${aiStatus.provider})` : `Connected (${aiStatus.provider})`}
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 font-bold">
                        {isAr ? 'جاهز للربط بأي مزود API' : 'Ready to connect any API provider'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateAiSong} className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'المزود المستهدف' : 'Target Provider'}</span>
                  <select
                    value={aiForm.provider}
                    onChange={(e) => setAiForm((f) => ({ ...f, provider: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-slate-950"
                  >
                    {AI_MUSIC_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'اسم الأغنية (اختياري)' : 'Track Title (optional)'}</span>
                  <Input
                    value={aiForm.title}
                    onChange={(e) => setAiForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder={isAr ? 'مثال: إيقاع النصر' : 'e.g. Victory Beat'}
                    className="h-9 text-xs"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-xs font-bold">{isAr ? 'وصف الأغنية / البرومبت *' : 'Song Prompt / Description *'}</span>
                <textarea
                  value={aiForm.prompt}
                  onChange={(e) => setAiForm((f) => ({ ...f, prompt: e.target.value }))}
                  rows={3}
                  maxLength={1000}
                  placeholder={
                    isAr
                      ? 'مثال: موسيقى حماسية حديثة بإيقاع سريع مناسبة لمقاطع الاحتفالات والسفر...'
                      : 'e.g. Upbeat modern pop instrumental with energetic drums for celebration reels...'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-purple-400 focus:outline-none dark:border-white/15 dark:bg-slate-950"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'الستايل' : 'Style'}</span>
                  <select
                    value={aiForm.style}
                    onChange={(e) => setAiForm((f) => ({ ...f, style: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-slate-950"
                  >
                    {AI_MUSIC_STYLE_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {isAr ? s.labelAr : s.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'المزاج' : 'Mood'}</span>
                  <select
                    value={aiForm.mood}
                    onChange={(e) => setAiForm((f) => ({ ...f, mood: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-slate-950"
                  >
                    {AI_MUSIC_MOOD_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {isAr ? m.labelAr : m.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'المدة' : 'Duration'}</span>
                  <select
                    value={String(aiForm.duration_sec)}
                    onChange={(e) => setAiForm((f) => ({ ...f, duration_sec: Number(e.target.value) }))}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-slate-950"
                  >
                    {AI_MUSIC_DURATION_OPTIONS.map((sec) => (
                      <option key={sec} value={String(sec)}>
                        {sec}s
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiForm.instrumental}
                  onChange={(e) => setAiForm((f) => ({ ...f, instrumental: e.target.checked }))}
                />
                <span>{isAr ? 'موسيقى فقط (بدون كلمات / Instrumental)' : 'Instrumental only (no vocals)'}</span>
              </label>

              {!aiForm.instrumental && (
                <label className="space-y-1 block">
                  <span className="text-xs font-bold">{isAr ? 'الكلمات (اختياري)' : 'Lyrics (optional)'}</span>
                  <textarea
                    value={aiForm.lyrics}
                    onChange={(e) => setAiForm((f) => ({ ...f, lyrics: e.target.value }))}
                    rows={3}
                    maxLength={2000}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-slate-950"
                  />
                </label>
              )}

              <Button
                type="submit"
                disabled={aiGenerating}
                className="w-full bg-gradient-to-r from-fuchsia-600 via-purple-600 to-indigo-600 text-white font-extrabold hover:opacity-95"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
                    <span>{isAr ? 'جاري التوليد...' : 'Generating...'}</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4 me-1.5" />
                    <span>{isAr ? 'توليد الأغنية الآن' : 'Generate Song Now'}</span>
                  </>
                )}
              </Button>
            </form>

            {/* Result Panel */}
            {aiResult?.status === 'generated' && aiResult?.track?.audio_url && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2.5 dark:border-emerald-500/40 dark:bg-emerald-950/30">
                <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                  {isAr ? 'الأغنية جاهزة للمعاينة والحفظ ✨' : 'Generated track ready to preview & save ✨'}
                </div>
                <audio controls src={aiResult.track.audio_url} className="w-full h-9" />
                <Button
                  type="button"
                  disabled={savingAiTrack}
                  onClick={handleSaveGeneratedAiTrack}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  {savingAiTrack ? <Loader2 className="w-4 h-4 me-1.5 animate-spin" /> : <Check className="w-4 h-4 me-1.5" />}
                  <span>{isAr ? 'حفظ في المكتبة العامة' : 'Save to Public Library'}</span>
                </Button>
              </div>
            )}

            {aiResult?.status === 'provider_not_configured' && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 space-y-2 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100">
                <div className="font-extrabold">
                  {isAr
                    ? 'الواجهة ونقطة الربط (/api/admin-ai-music) جاهزة — يتبقى فقط إضافة مفاتيح المزود على Vercel:'
                    : 'Endpoint (/api/admin-ai-music) is live & ready — just add these 3 Vercel env vars:'}
                </div>
                <ul className="list-disc ps-5 font-mono text-[11px] space-y-0.5" dir="ltr">
                  <li>AI_MUSIC_PROVIDER</li>
                  <li>AI_MUSIC_API_URL</li>
                  <li>AI_MUSIC_API_KEY</li>
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    setAiOpen(false);
                    setTab('catalog');
                    setUploadOpen(true);
                    setUploadForm((f) => ({
                      ...f,
                      title: aiForm.title || f.title,
                      category: aiForm.category || f.category,
                    }));
                  }}
                  className="font-bold text-purple-700 hover:underline dark:text-purple-300"
                >
                  {isAr ? 'أو الصق رابط أغنية خارجية الآن →' : 'Or paste an external audio URL right now →'}
                </button>
              </div>
            )}

            {aiResult && !['generated', 'provider_not_configured'].includes(aiResult.status) && (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
                {aiResult.error || aiResult.status}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {confirmDeleteTrack && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3 dark:border-white/15 dark:bg-slate-900">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              {isAr ? 'تأكيد حذف المقطع الصوتي' : 'Confirm Delete Track'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-white/75">
              {isAr
                ? `هل تريد حذف "${confirmDeleteTrack.title}" من المكتبة العامة نهائياً؟`
                : `Permanently delete "${confirmDeleteTrack.title}" from the public audio library?`}
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyId === confirmDeleteTrack.id}
                onClick={() => setConfirmDeleteTrack(null)}
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busyId === confirmDeleteTrack.id}
                onClick={handleConfirmDeleteTrack}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
              >
                {busyId === confirmDeleteTrack.id ? (
                  <Loader2 className="w-3.5 h-3.5 me-1 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5 me-1" />
                )}
                <span>{isAr ? 'حذف نهائي' : 'Delete'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
