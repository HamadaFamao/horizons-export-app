import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  Edit3,
  ExternalLink,
  Eye,
  Loader2,
  MapPin,
  MousePointerClick,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import CountrySelect from '@/components/CountrySelect';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import {
  BUSINESS_CATEGORIES,
  adminListBusinessPagesModeration,
  adminModerateBusinessPage,
} from '@/lib/phase6Service';

const CTA_TYPES = [
  { id: 'chat', labelKey: 'phase6.cta.chat', defaultLabel: 'Chat on Famo' },
  { id: 'website', labelKey: 'phase6.cta.website', defaultLabel: 'Visit Website' },
  { id: 'store', labelKey: 'phase6.cta.store', defaultLabel: 'Browse Store' },
  { id: 'phone', labelKey: 'phase6.cta.phone', defaultLabel: 'Call Phone' },
  { id: 'email', labelKey: 'phase6.cta.email', defaultLabel: 'Send Email' },
];

export default function AdminBusinessPages() {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'suspended'

  const [editPage, setEditPage] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    category: 'restaurant_cafe',
    tagline: '',
    bio: '',
    country_code: 'SA',
    city: '',
    address: '',
    working_hours: '',
    website_url: '',
    phone: '',
    email: '',
    cta_type: 'chat',
    cta_label: '',
    cta_value: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const loadPages = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await adminListBusinessPagesModeration();
      setPages(Array.isArray(rows) ? rows : []);
    } catch (err) {
      toast({
        title: t('phase6.admin.bp_load_failed', { defaultValue: 'Failed to load business pages' }),
        description: err?.message || 'Unknown error',
        variant: 'destructive',
      });
      setPages([]);
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadPages();
  }, [loadPages]);

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pages.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter === 'active' && !p.is_active) return false;
      if (statusFilter === 'suspended' && p.is_active) return false;
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.slug || '').toLowerCase().includes(q) ||
        String(p.city || '').toLowerCase().includes(q) ||
        String(p.owner?.name || '').toLowerCase().includes(q) ||
        String(p.owner?.profile_id || '').toLowerCase().includes(q)
      );
    });
  }, [pages, search, categoryFilter, statusFilter]);

  const activeCount = useMemo(() => pages.filter((p) => p.is_active).length, [pages]);
  const suspendedCount = useMemo(() => pages.filter((p) => !p.is_active).length, [pages]);

  const handleToggleActive = async (page) => {
    setBusyId(page.id);
    try {
      await adminModerateBusinessPage(page.id, { is_active: !page.is_active });
      toast({
        title: !page.is_active
          ? t('phase6.admin.bp_activated', { defaultValue: 'Business page activated' })
          : t('phase6.admin.bp_suspended', { defaultValue: 'Business page suspended' }),
      });
      await loadPages();
    } catch (err) {
      toast({
        title: t('phase6.admin.bp_update_failed', { defaultValue: 'Failed to update business page' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId('');
    }
  };

  const openEditDialog = (page) => {
    setEditPage(page);
    setEditForm({
      name: page.name || '',
      category: page.category || 'restaurant_cafe',
      tagline: page.tagline || '',
      bio: page.bio || '',
      country_code: page.country_code || 'SA',
      city: page.city || '',
      address: page.address || '',
      working_hours: page.working_hours || '',
      website_url: page.website_url || '',
      phone: page.phone || '',
      email: page.email || '',
      cta_type: page.cta_type || 'chat',
      cta_label: page.cta_label || '',
      cta_value: page.cta_value || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editPage || editForm.name.trim().length < 2) {
      toast({
        title: t('phase6.admin.bp_name_required', { defaultValue: 'Business page name must be at least 2 characters' }),
        variant: 'destructive',
      });
      return;
    }
    setSavingEdit(true);
    try {
      await adminModerateBusinessPage(editPage.id, {
        name: editForm.name.trim(),
        category: editForm.category,
        tagline: editForm.tagline,
        bio: editForm.bio,
        country_code: editForm.country_code || 'SA',
        city: editForm.city,
        address: editForm.address,
        working_hours: editForm.working_hours,
        website_url: editForm.website_url,
        phone: editForm.phone,
        email: editForm.email,
        cta_type: editForm.cta_type,
        cta_label: editForm.cta_label,
        cta_value: editForm.cta_value,
      });
      toast({ title: t('phase6.admin.bp_saved', { defaultValue: 'Business page details saved' }) });
      setEditPage(null);
      await loadPages();
    } catch (err) {
      toast({
        title: t('phase6.admin.bp_save_failed', { defaultValue: 'Failed to save changes' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-amber-600" />
            {t('phase6.admin.bp_title', { defaultValue: 'Business Pages Management' })}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t('phase6.admin.bp_subtitle', {
              defaultValue: 'Moderate storefronts, edit page metadata, and suspend or reactivate listings. Official verification badges are managed separately in Ads & Verification.',
            })}
          </p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={loadPages} disabled={loading}>
          <RefreshCw className={`w-4 h-4 me-1.5 ${loading ? 'animate-spin' : ''}`} />
          {t('phase6.admin.refresh', { defaultValue: 'Refresh' })}
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">{t('phase6.admin.bp_total', { defaultValue: 'Total Business Pages' })}</div>
              <div className="text-2xl font-bold text-slate-900">{pages.length}</div>
            </div>
            <Building2 className="w-7 h-7 text-amber-500 opacity-75" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">{t('phase6.admin.bp_active_count', { defaultValue: 'Active Pages' })}</div>
              <div className="text-2xl font-bold text-emerald-700">{activeCount}</div>
            </div>
            <PlayCircle className="w-7 h-7 text-emerald-500 opacity-75" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">{t('phase6.admin.bp_suspended_count', { defaultValue: 'Suspended Pages' })}</div>
              <div className="text-2xl font-bold text-rose-700">{suspendedCount}</div>
            </div>
            <ShieldAlert className="w-7 h-7 text-rose-500 opacity-75" />
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('phase6.admin.bp_search_placeholder', { defaultValue: 'Search page name, slug, owner or #ID...' })}
              className="ps-9"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
          >
            <option value="all">{t('phase6.admin.all_categories', { defaultValue: 'All Categories' })}</option>
            {BUSINESS_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.labelEn}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
          >
            <option value="all">{t('phase6.admin.all_statuses', { defaultValue: 'All Statuses' })}</option>
            <option value="active">{t('phase6.admin.status_active', { defaultValue: 'Active Only' })}</option>
            <option value="suspended">{t('phase6.admin.status_suspended', { defaultValue: 'Suspended Only' })}</option>
          </select>
        </CardContent>
      </Card>

      {/* Pages Grid */}
      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-amber-600" />
        </div>
      ) : filteredPages.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center text-sm text-slate-500">
            {t('phase6.admin.bp_empty', { defaultValue: 'No business pages match your current filter.' })}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPages.map((p) => (
            <Card key={p.id} className={!p.is_active ? 'border-rose-200 bg-rose-50/40' : ''}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                      {p.logo_url ? (
                        <img src={p.logo_url} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Building2 className="w-6 h-6 text-amber-600" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <CardTitle className="text-base flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{p.name}</span>
                        <VerifiedCheckBadge verified={p.is_verified} size="sm" />
                      </CardTitle>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <BusinessCategoryChip category={p.category} compact />
                        <Badge
                          variant="outline"
                          className={p.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}
                        >
                          {p.is_active
                            ? t('phase6.admin.active', { defaultValue: 'Active' })
                            : t('phase6.admin.suspended', { defaultValue: 'Suspended' })}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        {t('phase6.admin.owner_label', { defaultValue: 'Owner' })}: {p.owner?.name || 'Unknown'} (#{p.owner?.profile_id || '—'})
                      </CardDescription>
                    </div>
                  </div>

                  <Link
                    to={`/business/${p.slug || p.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {t('phase6.admin.open', { defaultValue: 'View' })}
                  </Link>
                </div>
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                {p.tagline && <p className="text-slate-700 font-medium line-clamp-1">{p.tagline}</p>}

                <div className="flex flex-wrap items-center gap-3 text-slate-500">
                  {(p.city || p.country_code) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-rose-500" />
                      {[p.city, p.country_code].filter(Boolean).join(', ')}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-fuchsia-500" />
                    {Number(p.followers_count || 0).toLocaleString()} {t('phase6.admin.followers', { defaultValue: 'followers' })}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 text-sky-500" />
                    {Number(p.views_count || 0).toLocaleString()}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MousePointerClick className="w-3.5 h-3.5 text-amber-600" />
                    {Number(p.clicks_count || 0).toLocaleString()}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-400">
                    {t('phase6.admin.bp_badge_readonly_hint', {
                      defaultValue: 'Verification badges are managed in Ads & Verification.',
                    })}
                  </span>

                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => openEditDialog(p)}>
                      <Edit3 className="w-3.5 h-3.5 me-1" />
                      {t('phase6.admin.edit_details', { defaultValue: 'Edit Details' })}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={p.is_active ? 'destructive' : 'default'}
                      disabled={busyId === p.id}
                      onClick={() => handleToggleActive(p)}
                    >
                      {busyId === p.id ? (
                        <Loader2 className="w-3.5 h-3.5 me-1 animate-spin" />
                      ) : p.is_active ? (
                        <PauseCircle className="w-3.5 h-3.5 me-1" />
                      ) : (
                        <PlayCircle className="w-3.5 h-3.5 me-1" />
                      )}
                      {p.is_active
                        ? t('phase6.admin.suspend', { defaultValue: 'Suspend' })
                        : t('phase6.admin.activate', { defaultValue: 'Activate' })}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Edit Details Modal */}
      <Dialog open={Boolean(editPage)} onOpenChange={(o) => !o && setEditPage(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.bp_edit_modal_title', { defaultValue: 'Edit Business Page Details' })}</DialogTitle>
            <DialogDescription>
              {t('phase6.admin.bp_edit_modal_desc', {
                defaultValue: 'Update storefront details, category, country, contact channels, and primary CTA button.',
              })}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="space-y-4 py-1 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>{t('phase6.admin.bp_field_name', { defaultValue: 'Page Name *' })}</Label>
                <Input
                  value={editForm.name}
                  onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div>
                <Label>{t('phase6.admin.bp_field_category', { defaultValue: 'Activity Category' })}</Label>
                <select
                  value={editForm.category}
                  onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
                >
                  {BUSINESS_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label>{t('phase6.admin.bp_field_tagline', { defaultValue: 'Tagline' })}</Label>
              <Input
                value={editForm.tagline}
                onChange={(e) => setEditForm((p) => ({ ...p, tagline: e.target.value }))}
              />
            </div>

            <div>
              <Label>{t('phase6.admin.bp_field_bio', { defaultValue: 'Description / Bio' })}</Label>
              <Textarea
                rows={3}
                value={editForm.bio}
                onChange={(e) => setEditForm((p) => ({ ...p, bio: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <CountrySelect
                  label={t('phase6.admin.bp_field_country', { defaultValue: 'Country' })}
                  value={editForm.country_code}
                  onChange={(code) => setEditForm((p) => ({ ...p, country_code: code || 'SA' }))}
                />
              </div>
              <div>
                <Label>{t('phase6.admin.bp_field_city', { defaultValue: 'City' })}</Label>
                <Input
                  value={editForm.city}
                  onChange={(e) => setEditForm((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
              <div>
                <Label>{t('phase6.admin.bp_field_hours', { defaultValue: 'Working Hours' })}</Label>
                <Input
                  value={editForm.working_hours}
                  onChange={(e) => setEditForm((p) => ({ ...p, working_hours: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <Label>{t('phase6.admin.bp_field_address', { defaultValue: 'Address' })}</Label>
              <Input
                value={editForm.address}
                onChange={(e) => setEditForm((p) => ({ ...p, address: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label>{t('phase6.admin.bp_field_phone', { defaultValue: 'Phone / WhatsApp' })}</Label>
                <Input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                  dir="ltr"
                />
              </div>
              <div>
                <Label>{t('phase6.admin.bp_field_email', { defaultValue: 'Email' })}</Label>
                <Input
                  value={editForm.email}
                  onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                  dir="ltr"
                />
              </div>
              <div>
                <Label>{t('phase6.admin.bp_field_website', { defaultValue: 'Website URL' })}</Label>
                <Input
                  value={editForm.website_url}
                  onChange={(e) => setEditForm((p) => ({ ...p, website_url: e.target.value }))}
                  dir="ltr"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <div>
                <Label>{t('phase6.admin.bp_field_cta_type', { defaultValue: 'Primary CTA Type' })}</Label>
                <select
                  value={editForm.cta_type}
                  onChange={(e) => setEditForm((p) => ({ ...p, cta_type: e.target.value }))}
                  className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
                >
                  {CTA_TYPES.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {t(opt.labelKey, { defaultValue: opt.defaultLabel })}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label>{t('phase6.admin.bp_field_cta_label', { defaultValue: 'CTA Button Label' })}</Label>
                <Input
                  value={editForm.cta_label}
                  onChange={(e) => setEditForm((p) => ({ ...p, cta_label: e.target.value }))}
                />
              </div>
              <div>
                <Label>{t('phase6.admin.bp_field_cta_value', { defaultValue: 'CTA Target / Value' })}</Label>
                <Input
                  value={editForm.cta_value}
                  onChange={(e) => setEditForm((p) => ({ ...p, cta_value: e.target.value }))}
                  dir="ltr"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setEditPage(null)} disabled={savingEdit}>
                {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? <Loader2 className="w-4 h-4 me-1.5 animate-spin" /> : null}
                {t('phase6.admin.save_changes', { defaultValue: 'Save Changes' })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
