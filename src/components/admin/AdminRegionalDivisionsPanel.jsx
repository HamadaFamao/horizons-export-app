import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Edit3,
  Globe,
  Loader2,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Store,
  Trophy,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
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
  adminAssignEntityToDivision,
  adminAwardDivisionCompetitionBonus,
  adminListRegionalDivisions,
  adminManageDivisionStaff,
  adminReverseDivisionEarning,
  adminUpsertRegionalDivision,
  computeDivisionCommissionPreview,
} from '@/lib/regionalDivisionService';

const COMPETITION_BONUS_TIERS = [
  { id: 'competition_daily', ratePct: 5, ar: 'بطولة يومية (5%)', en: 'Daily Championship (5%)' },
  { id: 'competition_weekly', ratePct: 10, ar: 'بطولة أسبوعية (10%)', en: 'Weekly Championship (10%)' },
  { id: 'competition_monthly', ratePct: 12, ar: 'بطولة شهرية (12%)', en: 'Monthly Championship (12%)' },
  { id: 'competition_yearly_seasonal', ratePct: 15, ar: 'سنوية / موسمية (15%)', en: 'Yearly / Seasonal (15%)' },
  { id: 'competition_pk_live', ratePct: 8, ar: 'PK / بث مباشر / غرف (8%)', en: 'PK / Live / Rooms (8%)' },
  { id: 'competition_arcade_templates', ratePct: 8, ar: 'أركيد / قوالب فيديو (8%)', en: 'Arcade / Video Templates (8%)' },
];

const formatAgencyTrackShort = (ag, isAr) => {
  const t = String(ag?.agency_type || '').toLowerCase();
  if (t === 'hybrid' || (ag?.supports_creator_management && ag?.supports_ad_agency)) {
    return isAr ? 'وكالة شاملة' : 'Full-Service';
  }
  if (t === 'ad_agency' || ag?.supports_ad_agency) {
    return isAr ? 'إعلان' : 'Ad';
  }
  return isAr ? 'مبدعون' : 'Creator';
};

const SOURCE_KIND_LABELS = {
  family_ad_volume: { ar: 'نشاط الوكالات والإعلانات', en: 'Family & Ad Volume' },
  recharge_wholesale: { ar: 'حجم الشحن بالجملة', en: 'Recharge Wholesale' },
  influencer_sponsorship: { ar: 'صفقات الرعاية', en: 'Influencer Sponsorship' },
  competition_daily: { ar: 'مكافأة بطولة يومية (5%)', en: 'Daily Championship Bonus (5%)' },
  competition_weekly: { ar: 'مكافأة بطولة أسبوعية (10%)', en: 'Weekly Championship Bonus (10%)' },
  competition_monthly: { ar: 'مكافأة بطولة شهرية (12%)', en: 'Monthly Championship Bonus (12%)' },
  competition_yearly_seasonal: { ar: 'مكافأة سنوية / موسمية (15%)', en: 'Yearly / Seasonal Bonus (15%)' },
  competition_pk_live: { ar: 'مكافأة PK / بث / غرف (8%)', en: 'PK / Live / Room Bonus (8%)' },
  competition_arcade_templates: { ar: 'مكافأة أركيد / قوالب فيديو (8%)', en: 'Arcade / Templates Bonus (8%)' },
};

const EMPTY_FORM = {
  id: '',
  name: '',
  slug: '',
  region_code: 'MENA',
  country_codes: '',
  director_profile_id: '',
  family_ad_rate_pct: '3',
  recharge_volume_rate_pct: '1.5',
  is_active: true,
  notes: '',
};

export default function AdminRegionalDivisionsPanel({
  agencies = [],
  rechargeAgents = [],
  onChanged = null,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { toast } = useToast();

  const [divisions, setDivisions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Create / Edit Division Modal
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedDirectorUser, setSelectedDirectorUser] = useState(null);
  const [savingDivision, setSavingDivision] = useState(false);

  // Per-division assignment inputs
  const [agencyPickByDiv, setAgencyPickByDiv] = useState({});
  const [agencyUuidByDiv, setAgencyUuidByDiv] = useState({});
  const [agentPickByDiv, setAgentPickByDiv] = useState({});
  const [agentIdByDiv, setAgentIdByDiv] = useState({});
  const [assigningKey, setAssigningKey] = useState('');

  // Staff Roster Drawer / Modal
  const [staffDivision, setStaffDivision] = useState(null);
  const [staffLookupUser, setStaffLookupUser] = useState(null);
  const [staffProfileId, setStaffProfileId] = useState('');
  const [staffRole, setStaffRole] = useState('coordinator');
  const [savingStaff, setSavingStaff] = useState(false);

  // Earnings Ledger expansion & Reverse Clawback
  const [expandedEarningsDivIds, setExpandedEarningsDivIds] = useState({});
  const [reversingEarning, setReversingEarning] = useState(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversingBusy, setReversingBusy] = useState(false);

  // Award Competition Bonus Modal
  const [bonusDivision, setBonusDivision] = useState(null);
  const [bonusKind, setBonusKind] = useState('competition_weekly');
  const [bonusBaseCoins, setBonusBaseCoins] = useState('100000');
  const [bonusRefLabel, setBonusRefLabel] = useState('');
  const [bonusAgencyId, setBonusAgencyId] = useState('');
  const [awardingBonus, setAwardingBonus] = useState(false);

  const loadDivisions = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminListRegionalDivisions();
      setDivisions(list);
      setStaffDivision((prev) =>
        prev ? list.find((d) => d.id === prev.id) || null : null
      );
    } catch (err) {
      toast({
        title: t('phase21.divisions.adminLoadFailed', {
          defaultValue: 'Failed to load regional divisions',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadDivisions();
  }, [loadDivisions]);

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setSelectedDirectorUser(null);
    setFormOpen(true);
  };

  const openEditModal = (div) => {
    setForm({
      id: div.id || '',
      name: div.name || '',
      slug: div.slug || '',
      region_code: div.region_code || 'MENA',
      country_codes: Array.isArray(div.country_codes) ? div.country_codes.join(', ') : '',
      director_profile_id: div.director?.profile_id ? String(div.director.profile_id) : '',
      family_ad_rate_pct: String(div.family_ad_rate_pct ?? 3),
      recharge_volume_rate_pct: String(div.recharge_volume_rate_pct ?? 1.5),
      is_active: div.is_active !== false,
      notes: div.notes || '',
    });
    setSelectedDirectorUser(
      div.director
        ? {
            id: div.director.id,
            profile_id: div.director.profile_id,
            name: div.director.name,
            avatar_url: div.director.avatar_url,
          }
        : null
    );
    setFormOpen(true);
  };

  const handleSaveDivision = async (e) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (cleanName.length < 2) {
      toast({
        title: t('phase21.divisions.invalidName', {
          defaultValue: 'Division name must be at least 2 characters.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const famRate = Number(form.family_ad_rate_pct);
    const rechRate = Number(form.recharge_volume_rate_pct);
    if (!Number.isFinite(famRate) || famRate < 0 || famRate > 15) {
      toast({
        title: t('phase21.divisions.invalidFamilyRate', {
          defaultValue: 'Family & Ad rate must be between 0% and 15%.',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (!Number.isFinite(rechRate) || rechRate < 0 || rechRate > 10) {
      toast({
        title: t('phase21.divisions.invalidRechargeRate', {
          defaultValue: 'Recharge wholesale rate must be between 0% and 10%.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const parsedCountryCodes = form.country_codes
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length >= 2)
      .map((s) => s.slice(0, 2));

    const payload = {
      name: cleanName,
      slug: form.slug.trim() || undefined,
      region_code: form.region_code.trim().toUpperCase() || 'MENA',
      country_codes: parsedCountryCodes,
      director_profile_id: form.director_profile_id.trim()
        ? Number(form.director_profile_id.trim())
        : null,
      family_ad_rate_pct: Number(famRate.toFixed(2)),
      recharge_volume_rate_pct: Number(rechRate.toFixed(2)),
      is_active: Boolean(form.is_active),
      notes: form.notes.trim() || null,
    };
    if (form.id) {
      payload.id = form.id;
    }

    setSavingDivision(true);
    try {
      await adminUpsertRegionalDivision(payload);
      toast({
        title: form.id
          ? t('phase21.divisions.updatedToast', { defaultValue: 'Regional division updated' })
          : t('phase21.divisions.createdToast', { defaultValue: 'Regional division created' }),
      });
      setFormOpen(false);
      await loadDivisions();
      onChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.divisions.saveFailed', { defaultValue: 'Failed to save division' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingDivision(false);
    }
  };

  const handleAssignEntity = async (divisionId, entityType, entityId) => {
    const cleanId = String(entityId || '').trim();
    if (!cleanId) {
      toast({
        title: t('phase21.divisions.selectEntityFirst', {
          defaultValue: 'Select or enter an entity ID first.',
        }),
        variant: 'destructive',
      });
      return;
    }
    const key = `${divisionId || 'unassign'}-${entityType}-${cleanId}`;
    setAssigningKey(key);
    try {
      await adminAssignEntityToDivision({
        divisionId,
        entityType,
        entityId: cleanId,
      });
      toast({
        title: divisionId
          ? t('phase21.divisions.assignedToast', { defaultValue: 'Assigned to division' })
          : t('phase21.divisions.unassignedToast', { defaultValue: 'Removed from division' }),
      });
      if (entityType === 'agency') {
        setAgencyPickByDiv((p) => ({ ...p, [divisionId]: '' }));
        setAgencyUuidByDiv((p) => ({ ...p, [divisionId]: '' }));
      } else {
        setAgentPickByDiv((p) => ({ ...p, [divisionId]: '' }));
        setAgentIdByDiv((p) => ({ ...p, [divisionId]: '' }));
      }
      await loadDivisions();
      onChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.divisions.assignFailed', { defaultValue: 'Assignment failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setAssigningKey('');
    }
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    if (!staffDivision || savingStaff) return;
    const pid = Number(staffProfileId.trim());
    if (!Number.isFinite(pid) || pid <= 0) {
      toast({
        title: t('phase21.divisions.invalidStaffProfileId', {
          defaultValue: 'Enter a valid Profile #ID.',
        }),
        variant: 'destructive',
      });
      return;
    }
    setSavingStaff(true);
    try {
      await adminManageDivisionStaff({
        divisionId: staffDivision.id,
        profileId: pid,
        role: staffRole,
        isActive: true,
      });
      toast({
        title: t('phase21.divisions.staffSavedToast', {
          defaultValue: 'Division staff member updated',
        }),
      });
      setStaffLookupUser(null);
      setStaffProfileId('');
      await loadDivisions();
      onChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.divisions.staffSaveFailed', {
          defaultValue: 'Failed to update division staff',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffActive = async (divisionId, member) => {
    if (!member?.profile_id || savingStaff) return;
    setSavingStaff(true);
    try {
      await adminManageDivisionStaff({
        divisionId,
        profileId: member.profile_id,
        role: member.role || 'coordinator',
        isActive: !member.is_active,
      });
      toast({
        title: t('phase21.divisions.staffToggledToast', {
          defaultValue: 'Staff access updated',
        }),
      });
      await loadDivisions();
      onChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.divisions.staffSaveFailed', {
          defaultValue: 'Failed to update division staff',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingStaff(false);
    }
  };

  const handleConfirmReverse = async (e) => {
    e.preventDefault();
    if (!reversingEarning || reversingBusy) return;
    setReversingBusy(true);
    try {
      const res = await adminReverseDivisionEarning(
        reversingEarning.id,
        reverseReason.trim() || null
      );
      toast({
        title: t('phase21.divisions.reverseSuccessToast', {
          defaultValue: 'Division earning reversed ({{coins}} Coins clawed back)',
          coins: Number(res?.debited_coins ?? 0).toLocaleString(locale),
        }),
      });
      setReversingEarning(null);
      setReverseReason('');
      await loadDivisions();
      onChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.divisions.reverseFailed', {
          defaultValue: 'Failed to reverse division earning',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setReversingBusy(false);
    }
  };

  const handleAwardCompetitionBonus = async (e) => {
    e.preventDefault();
    if (!bonusDivision || awardingBonus) return;
    const baseNum = Math.trunc(Number(bonusBaseCoins || 0));
    if (!Number.isFinite(baseNum) || baseNum <= 0) {
      toast({
        title: String(locale).toLowerCase().startsWith('ar')
          ? 'أدخل قيمة جائزة أساسية أكبر من صفر'
          : 'Enter a base prize amount greater than zero',
        variant: 'destructive',
      });
      return;
    }
    setAwardingBonus(true);
    try {
      const res = await adminAwardDivisionCompetitionBonus({
        divisionId: bonusDivision.id,
        sourceKind: bonusKind,
        baseCoins: baseNum,
        referenceLabel: bonusRefLabel.trim() || null,
        agencyId: bonusAgencyId || null,
      });
      toast({
        title: String(locale).toLowerCase().startsWith('ar')
          ? `تم صرف مكافأة البطولة (+${Number(res?.commission_coins || 0).toLocaleString('en-US')} عملة)`
          : `Competition bonus awarded (+${Number(res?.commission_coins || 0).toLocaleString('en-US')} Coins)`,
      });
      setBonusDivision(null);
      setBonusRefLabel('');
      setBonusAgencyId('');
      await loadDivisions();
      onChanged?.();
    } catch (err) {
      toast({
        title: String(locale).toLowerCase().startsWith('ar')
          ? 'تعذر صرف المكافأة'
          : 'Failed to award bonus',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setAwardingBonus(false);
    }
  };

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  return (
    <div dir={i18n.dir()} className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            {t('phase21.divisions.adminTitle', {
              defaultValue: 'Regional Divisions Control Center',
            })}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('phase21.divisions.adminSubtitle', {
              defaultValue:
                'Configure regional branches, assign directors & coordinators, link families/agencies & recharge agents, and audit division commissions.',
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadDivisions}
            disabled={loading}
            className="gap-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {t('phase21.divisions.refreshBtn', { defaultValue: 'Refresh' })}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openCreateModal}
            className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {t('phase21.divisions.createDivisionBtn', { defaultValue: 'Create Division' })}
          </Button>
        </div>
      </div>

      {/* Divisions List */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : divisions.length === 0 ? (
        <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardContent className="p-10 text-center space-y-3">
            <Globe className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {t('phase21.divisions.noDivisions', {
                defaultValue: 'No regional divisions configured yet.',
              })}
            </p>
            <Button
              type="button"
              size="sm"
              onClick={openCreateModal}
              className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {t('phase21.divisions.createDivisionBtn', { defaultValue: 'Create Division' })}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {divisions.map((div) => {
            const countries = Array.isArray(div.country_codes) ? div.country_codes : [];
            const staffList = Array.isArray(div.staff) ? div.staff : [];
            const recentEarnings = Array.isArray(div.recent_earnings) ? div.recent_earnings : [];
            const assignedAgencies = agencies.filter((a) => a.division_id === div.id);
            const assignedAgents = rechargeAgents.filter((ra) => ra.division_id === div.id);
            const isEarningsOpen = Boolean(expandedEarningsDivIds[div.id]);

            return (
              <Card
                key={div.id}
                className={`border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 ${
                  !div.is_active ? 'opacity-80' : ''
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base text-slate-900 dark:text-slate-100">
                          {div.name}
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className="text-[11px] font-bold border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
                        >
                          {div.region_code || 'MENA'}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={
                            div.is_active
                              ? 'text-[11px] border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'text-[11px] border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }
                        >
                          {div.is_active
                            ? t('phase21.divisions.statusActive', { defaultValue: 'Active' })
                            : t('phase21.divisions.statusInactive', { defaultValue: 'Inactive' })}
                        </Badge>
                        <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                          /{div.slug}
                        </span>
                        {assignedAgencies.length === 0 && assignedAgents.length === 0 && (
                          <Badge
                            variant="outline"
                            data-testid="division-empty-warning"
                            className="text-[11px] font-bold border-rose-300 bg-rose-50 text-rose-700 gap-1 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            {String(locale).toLowerCase().startsWith('ar')
                              ? 'لا توجد كيانات مرتبطة'
                              : 'No Entities Assigned'}
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <span>
                          {t('phase21.divisions.directorLabel', { defaultValue: 'Director' })}:{' '}
                          <strong className="text-slate-900 dark:text-slate-200">
                            {div.director?.name || '—'}
                          </strong>
                          {div.director?.profile_id ? ` (#${div.director.profile_id})` : ''}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">•</span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                          <Percent className="w-3 h-3" />
                          {t('phase21.divisions.familyAdRateShort', {
                            defaultValue: 'Family/Ad: {{rate}}%',
                            rate: div.family_ad_rate_pct ?? 3,
                          })}
                        </span>
                        <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 font-medium">
                          <Percent className="w-3 h-3" />
                          {t('phase21.divisions.rechargeRateShort', {
                            defaultValue: 'Recharge: {{rate}}%',
                            rate: div.recharge_volume_rate_pct ?? 1.5,
                          })}
                        </span>
                      </div>

                      {countries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {countries.map((cc) => (
                            <Badge
                              key={cc}
                              variant="outline"
                              className="text-[10px] font-mono px-1.5 py-0 border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {cc}
                            </Badge>
                          ))}
                        </div>
                      )}

                      {div.notes && (
                        <CardDescription className="text-xs dark:text-slate-400">
                          {div.notes}
                        </CardDescription>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        data-testid="award-division-bonus-btn"
                        onClick={() => {
                          setBonusDivision(div);
                          setBonusKind('competition_weekly');
                          setBonusBaseCoins('100000');
                          setBonusRefLabel('');
                          setBonusAgencyId('');
                        }}
                        className="gap-1.5 text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        {String(locale).toLowerCase().startsWith('ar')
                          ? 'صرف مكافأة بطولة'
                          : 'Award Bonus'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(div)}
                        className="gap-1.5 text-xs dark:border-slate-700 dark:text-slate-200"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {t('phase21.divisions.editBtn', { defaultValue: 'Edit' })}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setStaffDivision(div);
                          setStaffLookupUser(null);
                          setStaffProfileId('');
                          setStaffRole('coordinator');
                        }}
                        className="gap-1.5 text-xs dark:border-slate-700 dark:text-slate-200"
                      >
                        <Users className="w-3.5 h-3.5" />
                        {t('phase21.divisions.staffRosterBtn', {
                          defaultValue: 'Staff ({{count}})',
                          count: staffList.length,
                        })}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setExpandedEarningsDivIds((p) => ({ ...p, [div.id]: !p[div.id] }))
                        }
                        className="gap-1.5 text-xs dark:border-slate-700 dark:text-slate-200"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        {t('phase21.divisions.earningsBtn', {
                          defaultValue: 'Ledger ({{count}})',
                          count: recentEarnings.length,
                        })}
                        {isEarningsOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* KPIs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between dark:border-slate-800 dark:bg-slate-950/60">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('phase21.divisions.cardKpiAgencies', {
                            defaultValue: 'Assigned Agencies',
                          })}
                        </p>
                        <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                          {Number(div.agencies_count || 0).toLocaleString(locale)}
                        </p>
                      </div>
                      <Building2 className="w-4 h-4 text-indigo-500" />
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between dark:border-slate-800 dark:bg-slate-950/60">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('phase21.divisions.cardKpiAgents', {
                            defaultValue: 'Assigned Recharge Agents',
                          })}
                        </p>
                        <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                          {Number(div.recharge_agents_count || 0).toLocaleString(locale)}
                        </p>
                      </div>
                      <Store className="w-4 h-4 text-emerald-500" />
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 flex items-center justify-between dark:border-amber-800/70 dark:bg-amber-950/30">
                      <div>
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          {String(locale).toLowerCase().startsWith('ar')
                            ? 'محفظة الإدارة (عملات)'
                            : 'Division Wallet (Coins)'}
                        </p>
                        <p className="text-lg font-bold text-amber-700 dark:text-amber-200" dir="ltr">
                          {Number(div.earnings_coins_balance || 0).toLocaleString('en-US')}
                        </p>
                        {Number(div.earnings_coins_on_hold || 0) > 0 && (
                          <p className="text-[10px] text-amber-600/80" dir="ltr">
                            {String(locale).toLowerCase().startsWith('ar') ? 'معلّق:' : 'On hold:'}{' '}
                            {Number(div.earnings_coins_on_hold).toLocaleString('en-US')}
                          </p>
                        )}
                      </div>
                      <Coins className="w-4 h-4 text-amber-500" />
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between dark:border-slate-800 dark:bg-slate-950/60">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('phase21.divisions.cardKpiPaid', {
                            defaultValue: 'Total Commission Paid',
                          })}
                        </p>
                        <p className="text-lg font-bold text-emerald-600 dark:text-emerald-300">
                          {Number(div.total_commission_paid || 0).toLocaleString(locale)}
                        </p>
                      </div>
                      <Coins className="w-4 h-4 text-emerald-500" />
                    </div>
                  </div>

                  {/* Quick Entity Assignment */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                    {/* Assign Family / Agency */}
                    <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/30 p-3 space-y-2.5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                      <Label className="text-xs font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5" />
                        {t('phase21.divisions.assignAgencyLabel', {
                          defaultValue: 'Assign Family / Agency',
                        })}
                      </Label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        {agencies.length > 0 && (
                          <Select
                            value={agencyPickByDiv[div.id] || ''}
                            onValueChange={(val) =>
                              setAgencyPickByDiv((p) => ({ ...p, [div.id]: val }))
                            }
                          >
                            <SelectTrigger className="bg-white dark:bg-slate-950 dark:border-slate-700 text-xs flex-1">
                              <SelectValue
                                placeholder={t('phase21.divisions.pickAgencyPlaceholder', {
                                  defaultValue: 'Select from list...',
                                })}
                              />
                            </SelectTrigger>
                            <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                              {agencies.map((a) => (
                                <SelectItem key={a.id} value={a.id}>
                                  {a.name} ({a.agency_code || a.id.slice(0, 6)})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        <Input
                          value={agencyUuidByDiv[div.id] || ''}
                          onChange={(e) =>
                            setAgencyUuidByDiv((p) => ({ ...p, [div.id]: e.target.value }))
                          }
                          placeholder={t('phase21.divisions.agencyUuidPlaceholder', {
                            defaultValue: 'Or Agency UUID...',
                          })}
                          className="bg-white dark:bg-slate-950 dark:border-slate-700 text-xs flex-1"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={Boolean(assigningKey)}
                          onClick={() =>
                            handleAssignEntity(
                              div.id,
                              'agency',
                              agencyUuidByDiv[div.id]?.trim() || agencyPickByDiv[div.id]
                            )
                          }
                          className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs shrink-0"
                        >
                          {t('phase21.divisions.assignBtn', { defaultValue: 'Assign' })}
                        </Button>
                      </div>

                      {assignedAgencies.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {assignedAgencies.map((a) => (
                            <span
                              key={a.id}
                              className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-800 dark:border-indigo-800 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <span>{a.name}</span>
                              <span className="rounded bg-indigo-100 text-indigo-800 px-1.5 py-0 text-[9px] font-bold dark:bg-indigo-900/60 dark:text-indigo-200">
                                {formatAgencyTrackShort(a, String(locale).toLowerCase().startsWith('ar'))}
                              </span>
                              <button
                                type="button"
                                disabled={Boolean(assigningKey)}
                                onClick={() => handleAssignEntity(null, 'agency', a.id)}
                                aria-label={`Unassign ${a.name}`}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Assign Recharge Agent */}
                    <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/30 p-3 space-y-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                      <Label className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5" />
                        {t('phase21.divisions.assignAgentLabel', {
                          defaultValue: 'Assign Recharge Agent',
                        })}
                      </Label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        {rechargeAgents.length > 0 && (
                          <Select
                            value={agentPickByDiv[div.id] || ''}
                            onValueChange={(val) =>
                              setAgentPickByDiv((p) => ({ ...p, [div.id]: val }))
                            }
                          >
                            <SelectTrigger className="bg-white dark:bg-slate-950 dark:border-slate-700 text-xs flex-1">
                              <SelectValue
                                placeholder={t('phase21.divisions.pickAgentPlaceholder', {
                                  defaultValue: 'Select agent...',
                                })}
                              />
                            </SelectTrigger>
                            <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                              {rechargeAgents.map((ra) => (
                                <SelectItem key={ra.id} value={String(ra.id)}>
                                  {ra.name} (#{ra.profile_id || ra.id})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        <Input
                          type="number"
                          value={agentIdByDiv[div.id] || ''}
                          onChange={(e) =>
                            setAgentIdByDiv((p) => ({ ...p, [div.id]: e.target.value }))
                          }
                          placeholder={t('phase21.divisions.agentIdPlaceholder', {
                            defaultValue: 'Or Agent ID...',
                          })}
                          className="bg-white dark:bg-slate-950 dark:border-slate-700 text-xs flex-1"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={Boolean(assigningKey)}
                          onClick={() =>
                            handleAssignEntity(
                              div.id,
                              'recharge_agent',
                              agentIdByDiv[div.id]?.trim() || agentPickByDiv[div.id]
                            )
                          }
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs shrink-0"
                        >
                          {t('phase21.divisions.assignBtn', { defaultValue: 'Assign' })}
                        </Button>
                      </div>

                      {assignedAgents.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {assignedAgents.map((ra) => (
                            <span
                              key={ra.id}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <span>{ra.name}</span>
                              <button
                                type="button"
                                disabled={Boolean(assigningKey)}
                                onClick={() => handleAssignEntity(null, 'recharge_agent', ra.id)}
                                aria-label={`Unassign ${ra.name}`}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Recent Earnings Ledger */}
                  {isEarningsOpen && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="dark:border-slate-800">
                            <TableHead className="text-start">
                              {t('phase21.divisions.colSource', { defaultValue: 'Source' })}
                            </TableHead>
                            <TableHead className="text-start">
                              {t('phase21.divisions.colBaseCoins', { defaultValue: 'Base Coins' })}
                            </TableHead>
                            <TableHead className="text-start">
                              {t('phase21.divisions.colRate', { defaultValue: 'Rate %' })}
                            </TableHead>
                            <TableHead className="text-start">
                              {t('phase21.divisions.colCommission', { defaultValue: 'Commission' })}
                            </TableHead>
                            <TableHead className="text-start">
                              {t('phase21.divisions.colStatus', { defaultValue: 'Status' })}
                            </TableHead>
                            <TableHead className="text-start">
                              {t('phase21.divisions.colDate', { defaultValue: 'Date' })}
                            </TableHead>
                            <TableHead className="text-start">
                              {t('phase21.divisions.colAction', { defaultValue: 'Action' })}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {recentEarnings.length === 0 ? (
                            <TableRow>
                              <TableCell
                                colSpan={7}
                                className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                              >
                                {t('phase21.divisions.emptyEarnings', {
                                  defaultValue: 'No commission earnings recorded yet.',
                                })}
                              </TableCell>
                            </TableRow>
                          ) : (
                            recentEarnings.map((row) => (
                              <TableRow key={row.id} className="dark:border-slate-800">
                                <TableCell className="text-xs font-medium text-slate-800 dark:text-slate-200">
                                  {(() => {
                                    const entry = SOURCE_KIND_LABELS[String(row.source_kind || '').toLowerCase()];
                                    if (!entry) return row.source_kind;
                                    return String(locale).toLowerCase().startsWith('ar') ? entry.ar : entry.en;
                                  })()}
                                </TableCell>
                                <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                                  {Number(row.base_coins || 0).toLocaleString(locale)}
                                </TableCell>
                                <TableCell className="text-xs font-mono text-slate-700 dark:text-slate-300">
                                  {row.rate_pct}%
                                </TableCell>
                                <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                  +{Number(row.commission_coins || 0).toLocaleString(locale)}
                                </TableCell>
                                <TableCell className="text-xs">
                                  <Badge
                                    variant="outline"
                                    className={
                                      row.status === 'reversed'
                                        ? 'text-[10px] gap-1 border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                                        : 'text-[10px] gap-1 border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    }
                                  >
                                    {row.status === 'reversed' ? (
                                      <XCircle className="w-3 h-3" />
                                    ) : (
                                      <CheckCircle2 className="w-3 h-3" />
                                    )}
                                    {row.status}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                                  {formatDate(row.created_at)}
                                </TableCell>
                                <TableCell>
                                  {row.status === 'paid' ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setReversingEarning(row);
                                        setReverseReason('');
                                      }}
                                      className="h-7 text-[11px] gap-1 border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      {t('phase21.divisions.reverseClawbackBtn', {
                                        defaultValue: 'Reverse Clawback',
                                      })}
                                    </Button>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">
                                      {t('phase21.divisions.statusReversed', {
                                        defaultValue: 'Reversed',
                                      })}
                                    </span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Division Modal */}
      <Dialog open={formOpen} onOpenChange={(o) => !savingDivision && setFormOpen(o)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {form.id
                ? t('phase21.divisions.editModalTitle', { defaultValue: 'Edit Regional Division' })
                : t('phase21.divisions.createModalTitle', {
                    defaultValue: 'Create Regional Division',
                  })}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {t('phase21.divisions.modalDesc', {
                defaultValue:
                  'Configure territory scope, director identity, and regional volume commission rates.',
              })}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDivision} className="space-y-4 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('phase21.divisions.nameLabel', { defaultValue: 'Division Name' })}
                </Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. MENA & GCC Operations"
                  disabled={savingDivision}
                  required
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('phase21.divisions.slugLabel', { defaultValue: 'Slug (optional)' })}
                </Label>
                <Input
                  value={form.slug}
                  onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                  placeholder="mena-gcc"
                  disabled={savingDivision}
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('phase21.divisions.regionCodeLabel', { defaultValue: 'Region Code' })}
                </Label>
                <Input
                  value={form.region_code}
                  onChange={(e) => setForm((p) => ({ ...p, region_code: e.target.value }))}
                  placeholder="MENA"
                  maxLength={12}
                  disabled={savingDivision}
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('phase21.divisions.countryCodesLabel', {
                    defaultValue: 'Country Codes (comma-separated)',
                  })}
                </Label>
                <Input
                  value={form.country_codes}
                  onChange={(e) => setForm((p) => ({ ...p, country_codes: e.target.value }))}
                  placeholder="EG, SA, AE, KW"
                  disabled={savingDivision}
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </div>
            </div>

            <AdminUserLookupField
              label={t('phase21.divisions.directorLookupLabel', {
                defaultValue: 'Find Division Director (Name or #ID)',
              })}
              valueUser={selectedDirectorUser}
              disabled={savingDivision}
              onSelect={(u) => {
                setSelectedDirectorUser(u);
                if (u?.profile_id) {
                  setForm((p) => ({ ...p, director_profile_id: String(u.profile_id) }));
                }
              }}
            />

            <div className="space-y-1.5">
              <Label className="text-xs">
                {t('phase21.divisions.directorProfileIdLabel', {
                  defaultValue: 'Director Profile #ID',
                })}
              </Label>
              <Input
                type="number"
                value={form.director_profile_id}
                onChange={(e) =>
                  setForm((p) => ({ ...p, director_profile_id: e.target.value }))
                }
                placeholder="e.g. 200150"
                disabled={savingDivision}
                className="dark:bg-slate-950 dark:border-slate-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('phase21.divisions.familyRateLabel', {
                    defaultValue: 'Family & Ad Volume Rate % (0–15)',
                  })}
                </Label>
                <Input
                  type="number"
                  min={0}
                  max={15}
                  step="0.5"
                  value={form.family_ad_rate_pct}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, family_ad_rate_pct: e.target.value }))
                  }
                  disabled={savingDivision}
                  required
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.ratePreviewPer10k', {
                    defaultValue: 'Per 10,000 Coins: +{{coins}} Coins',
                    coins: computeDivisionCommissionPreview(
                      10000,
                      form.family_ad_rate_pct
                    ).toLocaleString(locale),
                  })}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('phase21.divisions.rechargeRateLabel', {
                    defaultValue: 'Recharge Wholesale Rate % (0–10)',
                  })}
                </Label>
                <Input
                  type="number"
                  min={0}
                  max={10}
                  step="0.5"
                  value={form.recharge_volume_rate_pct}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, recharge_volume_rate_pct: e.target.value }))
                  }
                  disabled={savingDivision}
                  required
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.ratePreviewPer10k', {
                    defaultValue: 'Per 10,000 Coins: +{{coins}} Coins',
                    coins: computeDivisionCommissionPreview(
                      10000,
                      form.recharge_volume_rate_pct
                    ).toLocaleString(locale),
                  })}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="space-y-0.5">
                <Label className="text-xs font-semibold">
                  {t('phase21.divisions.activeToggleLabel', {
                    defaultValue: 'Division Active',
                  })}
                </Label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.activeToggleHint', {
                    defaultValue: 'Enable portal access and automatic volume commissions.',
                  })}
                </p>
              </div>
              <Switch
                checked={form.is_active}
                onCheckedChange={(checked) =>
                  setForm((p) => ({ ...p, is_active: Boolean(checked) }))
                }
                disabled={savingDivision}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">
                {t('phase21.divisions.notesLabel', { defaultValue: 'Notes (optional)' })}
              </Label>
              <Textarea
                rows={2}
                maxLength={500}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                disabled={savingDivision}
                placeholder="Internal branch notes..."
                className="dark:bg-slate-950 dark:border-slate-700"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setFormOpen(false)}
                disabled={savingDivision}
              >
                {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button
                type="submit"
                disabled={savingDivision}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
              >
                {savingDivision ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {form.id
                  ? t('phase21.divisions.saveChangesBtn', { defaultValue: 'Save Changes' })
                  : t('phase21.divisions.createBtn', { defaultValue: 'Create Division' })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Staff Roster Modal */}
      <Dialog
        open={Boolean(staffDivision)}
        onOpenChange={(o) => !o && !savingStaff && setStaffDivision(null)}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {t('phase21.divisions.staffModalTitle', {
                defaultValue: 'Division Staff Roster',
              })}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {staffDivision?.name} ({staffDivision?.region_code})
            </DialogDescription>
          </DialogHeader>

          {staffDivision && (
            <div className="space-y-4">
              <form
                onSubmit={handleAddStaff}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  {t('phase21.divisions.addUpdateStaffTitle', {
                    defaultValue: 'Add or Update Staff Member',
                  })}
                </div>

                <AdminUserLookupField
                  label={t('phase21.divisions.staffLookupLabel', {
                    defaultValue: 'Search User (Name or #ID)',
                  })}
                  valueUser={staffLookupUser}
                  disabled={savingStaff}
                  onSelect={(u) => {
                    setStaffLookupUser(u);
                    if (u?.profile_id) setStaffProfileId(String(u.profile_id));
                  }}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {t('phase21.divisions.profileIdLabel', { defaultValue: 'Profile #ID' })}
                    </Label>
                    <Input
                      type="number"
                      value={staffProfileId}
                      onChange={(e) => setStaffProfileId(e.target.value)}
                      placeholder="e.g. 200163"
                      disabled={savingStaff}
                      className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {t('phase21.divisions.staffRoleLabel', { defaultValue: 'Role' })}
                    </Label>
                    <Select value={staffRole} onValueChange={setStaffRole} disabled={savingStaff}>
                      <SelectTrigger className="bg-white dark:bg-slate-900 dark:border-slate-700">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                        <SelectItem value="coordinator">
                          {t('phase21.divisions.roleCoordinator', { defaultValue: 'Coordinator' })}
                        </SelectItem>
                        <SelectItem value="director">
                          {t('phase21.divisions.roleDirector', { defaultValue: 'Director' })}
                        </SelectItem>
                        <SelectItem value="viewer">
                          {t('phase21.divisions.roleViewer', { defaultValue: 'Viewer' })}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingStaff}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  >
                    {savingStaff ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    {t('phase21.divisions.saveStaffBtn', { defaultValue: 'Save Staff Member' })}
                  </Button>
                </div>
              </form>

              <div className="space-y-2">
                {(staffDivision.staff || []).length === 0 ? (
                  <p className="text-xs text-center text-slate-500 dark:text-slate-400 py-4">
                    {t('phase21.divisions.noStaffYet', {
                      defaultValue: 'No division staff members added yet.',
                    })}
                  </p>
                ) : (
                  (staffDivision.staff || []).map((st) => (
                    <div
                      key={st.id || st.user_id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {st.name || '—'}
                        </div>
                        <div className="text-slate-400 font-mono" dir="ltr">
                          #{st.profile_id || '—'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge
                          variant="outline"
                          className="text-[11px] capitalize dark:border-slate-700 dark:text-slate-300"
                        >
                          {st.role}
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={savingStaff}
                          onClick={() => handleToggleStaffActive(staffDivision.id, st)}
                          className={
                            st.is_active
                              ? 'h-7 text-[11px] border-emerald-200 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                              : 'h-7 text-[11px] border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                          }
                        >
                          {st.is_active
                            ? t('phase21.divisions.statusActive', { defaultValue: 'Active' })
                            : t('phase21.divisions.statusInactive', { defaultValue: 'Inactive' })}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={savingStaff}
              onClick={() => setStaffDivision(null)}
            >
              {t('phase6.admin.close', { defaultValue: 'Close' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reverse Clawback Confirmation Dialog */}
      <Dialog
        open={Boolean(reversingEarning)}
        onOpenChange={(open) => {
          if (!open && !reversingBusy) {
            setReversingEarning(null);
            setReverseReason('');
          }
        }}
      >
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-5 h-5" />
              {t('phase21.divisions.reverseDialogTitle', {
                defaultValue: 'Confirm Division Commission Clawback',
              })}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {t('phase21.divisions.reverseDialogDesc', {
                defaultValue:
                  'This will mark the commission as reversed and debit up to {{coins}} Coins from the division director wallet.',
                coins: Number(reversingEarning?.commission_coins || 0).toLocaleString(locale),
              })}
            </DialogDescription>
          </DialogHeader>

          {reversingEarning && (
            <form onSubmit={handleConfirmReverse} className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('phase21.divisions.colSource', { defaultValue: 'Source' })}:
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {(() => {
                      const entry = SOURCE_KIND_LABELS[String(reversingEarning.source_kind || '').toLowerCase()];
                      if (!entry) return reversingEarning.source_kind;
                      return String(locale).toLowerCase().startsWith('ar') ? entry.ar : entry.en;
                    })()}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('phase21.divisions.colCommission', { defaultValue: 'Commission' })}:
                  </span>
                  <span className="font-bold text-rose-600 dark:text-rose-300">
                    {Number(reversingEarning.commission_coins || 0).toLocaleString(locale)} Coins
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-slate-700 dark:text-slate-300">
                  {t('phase21.divisions.reverseReasonLabel', {
                    defaultValue: 'Audit Reason (optional)',
                  })}
                </Label>
                <Textarea
                  rows={3}
                  maxLength={300}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="Chargeback, refund, or audit correction..."
                  disabled={reversingBusy}
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={reversingBusy}
                  onClick={() => {
                    setReversingEarning(null);
                    setReverseReason('');
                  }}
                >
                  {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={reversingBusy}
                  className="gap-1.5"
                >
                  {reversingBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RotateCcw className="w-4 h-4" />
                  )}
                  {t('phase21.divisions.confirmReverseBtn', {
                    defaultValue: 'Reverse & Claw Back',
                  })}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Award Competition Bonus Modal */}
      <Dialog open={Boolean(bonusDivision)} onOpenChange={(o) => !o && !awardingBonus && setBonusDivision(null)}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Trophy className="w-5 h-5 text-amber-500" />
              {String(locale).toLowerCase().startsWith('ar')
                ? `صرف مكافأة بطولة — ${bonusDivision?.name || ''}`
                : `Award Competition Bonus — ${bonusDivision?.name || ''}`}
            </DialogTitle>
            <DialogDescription className="text-xs dark:text-slate-400">
              {String(locale).toLowerCase().startsWith('ar')
                ? 'اختر نوع المسابقة وقيمة الجائزة الأساسية ليتم حساب وإيداع المكافأة في محفظة المدير الإقليمي.'
                : 'Select the competition tier and base prize Coins to credit the director wallet.'}
            </DialogDescription>
          </DialogHeader>

          {bonusDivision && (() => {
            const isArLocal = String(locale).toLowerCase().startsWith('ar');
            const tier = COMPETITION_BONUS_TIERS.find((x) => x.id === bonusKind) || COMPETITION_BONUS_TIERS[0];
            const previewCoins = computeDivisionCommissionPreview(bonusBaseCoins, tier.ratePct);
            const divAgencies = agencies.filter((a) => a.division_id === bonusDivision.id);
            return (
              <form onSubmit={handleAwardCompetitionBonus} className="space-y-3.5 text-xs py-1">
                <div className="space-y-1">
                  <Label className="text-xs">{isArLocal ? 'فئة البطولة / المسابقة' : 'Competition Tier'}</Label>
                  <select
                    value={bonusKind}
                    onChange={(e) => setBonusKind(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {COMPETITION_BONUS_TIERS.map((tItem) => (
                      <option key={tItem.id} value={tItem.id}>
                        {isArLocal ? tItem.ar : tItem.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">{isArLocal ? 'قيمة الجائزة الأساسية (Coins)' : 'Base Prize Coins'}</Label>
                  <Input
                    type="number"
                    min={1}
                    dir="ltr"
                    value={bonusBaseCoins}
                    onChange={(e) => setBonusBaseCoins(e.target.value)}
                    required
                    className="dark:bg-slate-950 dark:border-slate-700"
                  />
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                    {isArLocal
                      ? `المكافأة المُضافة للمدير (${tier.ratePct}%): +${previewCoins.toLocaleString('en-US')} عملة`
                      : `Bonus credited to Director (${tier.ratePct}%): +${previewCoins.toLocaleString('en-US')} Coins`}
                  </div>
                </div>

                {divAgencies.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-xs">{isArLocal ? 'الوكالة الفائزة (اختياري)' : 'Winning Agency (optional)'}</Label>
                    <select
                      value={bonusAgencyId}
                      onChange={(e) => setBonusAgencyId(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">{isArLocal ? '— غير محدد —' : '— None —'}</option>
                      {divAgencies.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <Label className="text-xs">{isArLocal ? 'اسم البطولة / مرجع الصرف (اختياري)' : 'Championship Label / Reference (optional)'}</Label>
                  <Input
                    maxLength={60}
                    value={bonusRefLabel}
                    onChange={(e) => setBonusRefLabel(e.target.value)}
                    placeholder={isArLocal ? 'مثال: بطولة الأسبوع الأول' : 'e.g. Week 1 Championship'}
                    className="dark:bg-slate-950 dark:border-slate-700"
                  />
                </div>

                <DialogFooter>
                  <Button type="button" variant="ghost" disabled={awardingBonus} onClick={() => setBonusDivision(null)}>
                    {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
                  </Button>
                  <Button type="submit" disabled={awardingBonus} className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold gap-1.5">
                    {awardingBonus ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trophy className="w-4 h-4" />}
                    {isArLocal ? 'تأكيد صرف المكافأة' : 'Confirm Award'}
                  </Button>
                </DialogFooter>
              </form>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
