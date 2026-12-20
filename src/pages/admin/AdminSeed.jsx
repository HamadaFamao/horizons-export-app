import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Database, ExternalLink, Heart, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { fetchDemoVisitorConfig } from '@/lib/demoVisitorsService';
import DemoAccountsControlCenter from '@/components/admin/DemoAccountsControlCenter';

export default function AdminSeed() {
  const { i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');

  const [demoLoading, setDemoLoading] = useState(true);
  const [demoConfig, setDemoConfig] = useState({
    enabled: false,
    apply_to_voice_rooms: true,
    apply_to_broadcasts: true,
    min_visitors_per_surface: 2,
    max_visitors_per_surface: 6,
    min_stay_seconds: 45,
    max_stay_seconds: 420,
    online_presence_enabled: false,
    online_min_count: 12,
    online_max_count: 28,
    online_rotation_minutes: 8,
    show_in_active_circle: true,
    online_now_count: 0,
    online_last_tick_at: null,
    active_targeted_visits_count: 0,
    pool_count: 0,
    active_sessions_count: 0,
    updated_at: null,
  });

  const loadDemoConfig = useCallback(async () => {
    setDemoLoading(true);
    try {
      const cfg = await fetchDemoVisitorConfig();
      if (cfg && typeof cfg === 'object') {
        setDemoConfig((prev) => ({
          ...prev,
          ...cfg,
          enabled: Boolean(cfg.enabled),
          apply_to_voice_rooms: cfg.apply_to_voice_rooms !== false,
          apply_to_broadcasts: cfg.apply_to_broadcasts !== false,
          min_visitors_per_surface: Number(cfg.min_visitors_per_surface ?? 2),
          max_visitors_per_surface: Number(cfg.max_visitors_per_surface ?? 6),
          min_stay_seconds: Number(cfg.min_stay_seconds ?? 45),
          max_stay_seconds: Number(cfg.max_stay_seconds ?? 420),
          online_presence_enabled: Boolean(cfg.online_presence_enabled),
          online_min_count: Number(cfg.online_min_count ?? 12),
          online_max_count: Number(cfg.online_max_count ?? 28),
          online_rotation_minutes: Number(cfg.online_rotation_minutes ?? 8),
          show_in_active_circle: cfg.show_in_active_circle !== false,
          online_now_count: Number(cfg.online_now_count ?? 0),
          active_targeted_visits_count: Number(cfg.active_targeted_visits_count ?? 0),
          pool_count: Number(cfg.pool_count ?? 0),
          active_sessions_count: Number(cfg.active_sessions_count ?? 0),
        }));
      }
    } catch (err) {
      console.warn('[AdminSeed] fetchDemoVisitorConfig failed:', err);
    } finally {
      setDemoLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDemoConfig();
  }, [loadDemoConfig]);

  return (
    <div className="space-y-6" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold flex items-center gap-2 text-gray-900">
            <Database className="h-7 w-7 text-sky-600" />
            <span>{isAr ? 'البيانات التجريبية والزوار' : 'Seed Data & Demo Visitors'}</span>
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            {isAr
              ? 'إدارة الحسابات التجريبية والزوار الوهميين للغرف والبثوث فقط.'
              : 'Dedicated control center for demo visitor pool and room/broadcast presence.'}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={demoLoading}
          onClick={() => void loadDemoConfig()}
          className="gap-1.5"
        >
          <RefreshCw className={`h-4 w-4 ${demoLoading ? 'animate-spin' : ''}`} />
          {isAr ? 'تحديث' : 'Refresh'}
        </Button>
      </div>

      {/* Moved Dating & Famo Crush Banner */}
      <Card className="border-sky-200 bg-sky-50/70">
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-sky-200 text-rose-500 shadow-xs">
              <Heart className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900">
                {isAr
                  ? 'تم نقل إدارة التعارف والمواعدة إلى صفحة مستقلة'
                  : 'Dating & Famo Crush moved to its own page'}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {isAr
                  ? 'لإدارة الأسعار، الكلمات المحظورة (dating_banned_words)، البلاغات، وبطاقات المواعدة افتح صفحة التعارف والمواعدة.'
                  : 'Open the dedicated Dating & Famo Crush page to manage pricing, banned words, reports, and player cards.'}
              </p>
            </div>
          </div>
          <Button asChild size="sm" className="bg-sky-600 hover:bg-sky-700 text-white font-bold gap-1.5 shrink-0">
            <Link to="/admin/dating">
              <span>{isAr ? 'فتح صفحة التعارف والمواعدة' : 'Open Dating Admin'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      <DemoAccountsControlCenter
        demoConfig={demoConfig}
        setDemoConfig={setDemoConfig}
        demoLoading={demoLoading}
        onReloadConfig={loadDemoConfig}
      />
    </div>
  );
}
