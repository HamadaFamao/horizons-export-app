import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  Check,
  Clock,
  ExternalLink,
  Gift,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import {
  adminDistributeArcadeWeeklyRewards,
  adminSaveArcadeRewardSettings,
  fetchArcadeHonorAndRewards,
  fetchGamesArcadeLeaderboard,
} from '@/lib/gamesArcadeService';

const RANK_LIST = [1, 2, 3];

function normalizeRankRewards(rawList) {
  const list = Array.isArray(rawList) ? rawList : [];
  return RANK_LIST.map((rankNum) => {
    const existing = list.find((item) => Number(item?.rank) === rankNum) || {};
    return {
      rank: rankNum,
      badge_item_code: existing.badge_item_code || '',
      badge_days: Math.max(1, Math.min(30, Number(existing.badge_days || (rankNum === 1 ? 7 : rankNum === 2 ? 5 : 3)))),
      gift_id: existing.gift_id ? Number(existing.gift_id) : '',
      gift_qty: Math.max(1, Math.min(100, Number(existing.gift_qty || 1))),
    };
  });
}

export default function AdminGamesPage() {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [distributing, setDistributing] = useState(false);
  const [confirmDistribute, setConfirmDistribute] = useState(false);

  const [bannerTitleAr, setBannerTitleAr] = useState('');
  const [bannerTitleEn, setBannerTitleEn] = useState('');
  const [rankRewards, setRankRewards] = useState(() => normalizeRankRewards([]));
  const [honorPodium, setHonorPodium] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [badgesCatalog, setBadgesCatalog] = useState([]);
  const [giftsCatalog, setGiftsCatalog] = useState([]);
  const [distributions, setDistributions] = useState([]);
  const [distNote, setDistNote] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [honorRes, lbRes, badgesRes, giftsRes, distRes] = await Promise.all([
        fetchArcadeHonorAndRewards(),
        fetchGamesArcadeLeaderboard('7d', 15),
        supabase
          .from('store_catalog_items')
          .select('item_code, name_en, name_ar, image_url')
          .eq('subtype', 'badge')
          .eq('is_active', true)
          .order('name_en'),
        supabase
          .from('gift_catalog')
          .select('id, code, name_en, name_ar, cost, icon_url')
          .eq('is_active', true)
          .order('cost', { ascending: true }),
        supabase
          .from('arcade_reward_distributions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      setBannerTitleAr(honorRes?.settings?.banner_title_ar || '');
      setBannerTitleEn(honorRes?.settings?.banner_title_en || '');
      setRankRewards(normalizeRankRewards(honorRes?.settings?.rank_rewards));
      setHonorPodium(Array.isArray(honorRes?.honor_podium) ? honorRes.honor_podium : []);
      setLeaderboard(Array.isArray(lbRes) ? lbRes : []);
      setBadgesCatalog(Array.isArray(badgesRes?.data) ? badgesRes.data : []);
      setGiftsCatalog(Array.isArray(giftsRes?.data) ? giftsRes.data : []);
      setDistributions(Array.isArray(distRes?.data) ? distRes.data : []);
    } catch (err) {
      toast({
        title: t('phase10.admin.loadError', { defaultValue: 'Failed to load games arcade settings' }),
        description: err?.message || '',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const updateTier = (rankNum, patch) => {
    setRankRewards((prev) =>
      prev.map((row) => (row.rank === rankNum ? { ...row, ...patch } : row))
    );
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const sanitized = rankRewards.map((row) => ({
        rank: Number(row.rank),
        badge_item_code: row.badge_item_code || null,
        badge_days: Math.max(1, Math.min(30, Number(row.badge_days || 7))),
        gift_id: row.gift_id ? Number(row.gift_id) : null,
        gift_qty: Math.max(1, Math.min(100, Number(row.gift_qty || 1))),
      }));

      await adminSaveArcadeRewardSettings({
        rankRewards: sanitized,
        bannerTitleAr: bannerTitleAr.trim() || null,
        bannerTitleEn: bannerTitleEn.trim() || null,
      });

      toast({
        title: t('phase10.admin.savedSuccess', { defaultValue: 'Arcade honor rewards updated' }),
        className: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      });
      await loadAll();
    } catch (err) {
      toast({
        title: t('phase10.admin.saveError', { defaultValue: 'Could not save reward settings' }),
        description: err?.message || '',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDistribute = async () => {
    if (distributing) return;
    setDistributing(true);
    try {
      const res = await adminDistributeArcadeWeeklyRewards(distNote.trim());
      const grantedCount = Array.isArray(res?.winners) ? res.winners.length : 0;
      toast({
        title: t('phase10.admin.distributeSuccess', {
          count: grantedCount,
          defaultValue: 'Weekly honor rewards distributed to {{count}} top players',
        }),
        className: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      });
      setConfirmDistribute(false);
      setDistNote('');
      await loadAll();
    } catch (err) {
      toast({
        title: t('phase10.admin.distributeError', { defaultValue: 'Failed to distribute rewards' }),
        description: err?.message || '',
        variant: 'destructive',
      });
    } finally {
      setDistributing(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="admin-games-page">
      {/* Header & Quick Shortcuts */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 flex items-center justify-center border border-amber-400/40 shrink-0">
            <SpinWheelIcon size={34} />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">
              {t('phase10.admin.title', { defaultValue: 'Games Arcade & Honor Rewards' })}
            </h1>
            <p className="text-sm text-slate-500">
              {t('phase10.admin.subtitle', {
                defaultValue: 'Configure weekly Top 3 temporary badges, gift bag rewards, podium banners, and distribute awards.',
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh', { defaultValue: 'Refresh' })}
          </button>

          <Link
            to="/admin/visual-content"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-2 text-xs font-bold text-indigo-800"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            {t('phase10.admin.manageBannersBtn', { defaultValue: 'Visual Banners (games.arcade.banner & home.explore)' })}
          </Link>

          <Link
            to="/games"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {t('phase10.admin.openArcadeBtn', { defaultValue: 'Open /games' })}
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
        </div>
      ) : (
        <>
          {/* Banner Titles & Rank 1-3 Rewards Configurator */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500" />
                <h2 className="text-base font-black text-slate-900">
                  {t('phase10.admin.configSectionTitle', {
                    defaultValue: 'Weekly Honor Podium Banner & Top 3 Rewards',
                  })}
                </h2>
              </div>

              <button
                type="button"
                data-testid="admin-save-arcade-rewards"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-xs font-black text-white shadow-sm"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {t('phase10.admin.saveSettingsBtn', { defaultValue: 'Save Settings' })}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('phase10.admin.bannerTitleArLabel', { defaultValue: 'Honor Banner Title (Arabic)' })}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={bannerTitleAr}
                  onChange={(e) => setBannerTitleAr(e.target.value)}
                  placeholder="جوائز لوحة الشرف المؤقتة لأبطال الألعاب"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('phase10.admin.bannerTitleEnLabel', { defaultValue: 'Honor Banner Title (English)' })}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={bannerTitleEn}
                  onChange={(e) => setBannerTitleEn(e.target.value)}
                  placeholder="Weekly Games Arcade Honor Podium Rewards"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {rankRewards.map((tier) => (
                <div
                  key={tier.rank}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">
                      <Trophy className="w-3.5 h-3.5 text-amber-600" />
                      {tier.rank === 1 ? '🥇 Rank #1' : tier.rank === 2 ? '🥈 Rank #2' : '🥉 Rank #3'}
                    </span>
                  </div>

                  {/* Temporary Badge Selector */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Award className="w-3.5 h-3.5 text-amber-600" />
                      {t('phase10.admin.tempBadgeLabel', { defaultValue: 'Temporary Store Badge' })}
                    </label>
                    <select
                      value={tier.badge_item_code || ''}
                      onChange={(e) => updateTier(tier.rank, { badge_item_code: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
                    >
                      <option value="">
                        {t('phase10.admin.noBadgeOption', { defaultValue: '— No Badge —' })}
                      </option>
                      {badgesCatalog.map((b) => (
                        <option key={b.item_code} value={b.item_code}>
                          {(isAr ? b.name_ar || b.name_en : b.name_en || b.name_ar)} ({b.item_code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('phase10.admin.badgeDaysLabel', { defaultValue: 'Badge Duration (1–30 days)' })}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={tier.badge_days}
                      onChange={(e) => updateTier(tier.rank, { badge_days: Number(e.target.value || 1) })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                    />
                  </div>

                  {/* Gift Bag Item Selector */}
                  <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Gift className="w-3.5 h-3.5 text-rose-600" />
                      {t('phase10.admin.bagGiftLabel', { defaultValue: 'Gift Bag Reward' })}
                    </label>
                    <select
                      value={tier.gift_id || ''}
                      onChange={(e) => updateTier(tier.rank, { gift_id: e.target.value ? Number(e.target.value) : '' })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
                    >
                      <option value="">
                        {t('phase10.admin.noGiftOption', { defaultValue: '— No Bag Gift —' })}
                      </option>
                      {giftsCatalog.map((g) => (
                        <option key={g.id} value={g.id}>
                          {(isAr ? g.name_ar || g.name_en : g.name_en || g.name_ar)} (#{g.id} · {g.cost} 🪙)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('phase10.admin.giftQtyLabel', { defaultValue: 'Bag Gift Quantity (1–100)' })}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={tier.gift_qty}
                      onChange={(e) => updateTier(tier.rank, { gift_qty: Number(e.target.value || 1) })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Current Top 3 Podium + Distribute Weekly Rewards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-slate-900">
                  {t('phase10.admin.podiumPreviewTitle', { defaultValue: 'Current 7-Day Honor Podium & Distribution' })}
                </h2>
                <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
                  Top 3
                </span>
              </div>

              {honorPodium.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  {t('phase10.admin.noPodiumPlayers', { defaultValue: 'No eligible leaderboard winners in the current 7-day window yet.' })}
                </p>
              ) : (
                <div className="space-y-2">
                  {honorPodium.map((player) => (
                    <div
                      key={player.user_id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-sm font-black text-amber-600 w-7">
                          #{player.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{player.name}</div>
                          <div className="text-[11px] text-slate-500" dir="ltr">
                            ID #{player.profile_id} · {player.wins_count} W
                          </div>
                        </div>
                      </div>
                      <div className="text-end shrink-0" dir="ltr">
                        <div className="text-xs font-black text-slate-900">
                          {Number(player.arcade_points || 0).toLocaleString()} pts
                        </div>
                        <div className="text-[11px] font-bold text-emerald-700">
                          🪙 {Number(player.coins_won || 0).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('phase10.admin.distributionNoteLabel', { defaultValue: 'Distribution Audit Note (optional)' })}
                  </label>
                  <input
                    type="text"
                    value={distNote}
                    onChange={(e) => setDistNote(e.target.value)}
                    placeholder={t('phase10.admin.distributionNotePlaceholder', {
                      defaultValue: 'Weekly Spin Wheel honor distribution...',
                    })}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
                  />
                </div>

                {!confirmDistribute ? (
                  <button
                    type="button"
                    data-testid="admin-distribute-arcade-rewards"
                    disabled={distributing || honorPodium.length === 0}
                    onClick={() => setConfirmDistribute(true)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-4 py-2.5 text-xs font-black text-slate-950"
                  >
                    <Send className="w-4 h-4" />
                    {t('phase10.admin.distributeBtn', { defaultValue: 'Distribute Weekly Honor Rewards' })}
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5">
                    <span className="text-xs font-bold text-amber-950 flex-1">
                      {t('phase10.admin.confirmDistributeText', {
                        defaultValue: 'Grant configured badges & bag gifts to Top 3 now?',
                      })}
                    </span>
                    <button
                      type="button"
                      data-testid="admin-confirm-distribute-rewards"
                      disabled={distributing}
                      onClick={() => void handleDistribute()}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-black text-white"
                    >
                      {distributing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      {t('common.confirm', { defaultValue: 'Confirm' })}
                    </button>
                    <button
                      type="button"
                      disabled={distributing}
                      onClick={() => setConfirmDistribute(false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                      {t('common.cancel', { defaultValue: 'Cancel' })}
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Distribution History & 7d Leaderboard Preview */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-500" />
                <h2 className="text-base font-black text-slate-900">
                  {t('phase10.admin.historyTitle', { defaultValue: 'Reward Distribution Log' })}
                </h2>
              </div>

              {distributions.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  {t('phase10.admin.noDistributions', { defaultValue: 'No distributions recorded yet.' })}
                </p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {distributions.map((dist) => {
                    const winners = Array.isArray(dist.winners) ? dist.winners : [];
                    return (
                      <div key={dist.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                          <span>{dist.period_label}</span>
                          <span className="text-[11px] font-normal text-slate-500" dir="ltr">
                            {dist.created_at ? new Date(dist.created_at).toLocaleString() : ''}
                          </span>
                        </div>
                        {dist.note ? <p className="text-[11px] text-slate-600">{dist.note}</p> : null}
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {winners.map((w, i) => (
                            <span
                              key={`${dist.id}-${w.user_id || i}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700"
                            >
                              #{w.rank} {w.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {leaderboard.length > 0 ? (
                <div className="pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-black text-slate-700 mb-2">
                    {t('phase10.admin.leaderboardTop15', { defaultValue: '7-Day Eligible Leaderboard (Top 15)' })}
                  </h3>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {leaderboard.map((row) => (
                      <div key={row.user_id} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 truncate">
                          #{row.rank} {row.name}
                        </span>
                        <span className="text-slate-600 shrink-0" dir="ltr">
                          {Number(row.arcade_points || 0).toLocaleString()} pts · 🪙 {Number(row.coins_won || 0).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          </div>

          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                {isAr
                  ? 'إعدادات التعارف والمواعدة والكلمات المحظورة'
                  : 'Dating Settings, Pricing & Banned Words'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {isAr
                  ? 'تم جمع كل إعدادات قسم التعارف والمواعدة (نبض فامو) داخل صفحة مستقلة في لوحة الإدارة.'
                  : 'All Famo Crush / Dating settings and banned words now live on the dedicated Dating Admin page.'}
              </p>
            </div>
            <Link
              to="/admin/dating"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-3.5 py-2 text-xs font-bold text-white transition shrink-0"
            >
              <span>{isAr ? 'فتح صفحة التعارف والمواعدة' : 'Open Dating Admin'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
