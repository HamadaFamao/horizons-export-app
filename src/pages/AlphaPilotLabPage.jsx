import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Play, Square, Car, Crown, Layers, Smartphone } from 'lucide-react';
import { GiftAudioProvider } from '@/contexts/GiftAudioContext';
import VehicleEntranceOverlay from '@/components/cosmetics/VehicleEntranceOverlay';
import GiftPresentation from '@/components/gifts/GiftPresentation';

const PILOT_SAMPLES = {
  phantom: {
    key: 'phantom',
    kind: 'vehicle',
    titleAr: 'فانتوم جولد GT',
    titleEn: 'Phantom Gold GT',
    durationLabel: '4.97s • 1.25 MB',
    url: '/__alpha-pilot/phantom-rgb-alpha.mp4',
  },
  lion: {
    key: 'lion',
    kind: 'gift',
    titleAr: 'الأسد الملكي الذهبي',
    titleEn: 'Royal Golden Lion',
    durationLabel: '10.0s • 1.61 MB',
    url: '/__alpha-pilot/lion-rgb-alpha.mp4',
  },
};

const SCENES = [
  { id: 'dark-room', label: 'غرفة داكنة', en: 'Dark Room' },
  { id: 'light-room', label: 'غرفة فاتحة', en: 'Light Room' },
  { id: 'light-store', label: 'المتجر الفاتح', en: 'Light Store' },
  { id: 'split', label: 'مقارنة داكن / فاتح', en: 'Dark / Light Split' },
];

export function isLocalPilotAllowed(hostnameOverride) {
  if (import.meta.env?.DEV) return true;
  const rawHost =
    hostnameOverride !== undefined
      ? hostnameOverride
      : typeof window !== 'undefined'
        ? window.location?.hostname
        : '';
  const host = String(rawHost || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

const DEMO_SEATS = [
  { id: 1, name: 'يوسف', badge: 'Host' },
  { id: 2, name: 'سارة', badge: 'VIP' },
  { id: 3, name: 'عمر', badge: 'Mic 3' },
  { id: 4, name: 'ليلى', badge: 'Mic 4' },
  { id: 5, name: 'كريم', badge: 'Mic 5' },
  { id: 6, name: 'نور', badge: 'Mic 6' },
];

export default function AlphaPilotLabPage() {
  const allowed = useMemo(() => isLocalPilotAllowed(), []);
  const initialParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return { scene: 'light-room', auto: null, vehicle: null, portal: 'scoped' };
    }
    const sp = new URLSearchParams(window.location.search);
    return {
      scene: SCENES.some((s) => s.id === sp.get('scene')) ? sp.get('scene') : 'light-room',
      auto: sp.get('auto'),
      vehicle: sp.get('vehicle'),
      portal: sp.get('portal') === 'fullscreen' ? 'fullscreen' : 'scoped',
    };
  }, []);

  const [scene, setScene] = useState(initialParams.scene);
  const [portalMode, setPortalMode] = useState(initialParams.portal);
  const [muted, setMuted] = useState(false);
  const [stageEl, setStageEl] = useState(null);
  const [leftRoom, setLeftRoom] = useState(false);
  const [libraryVehicles, setLibraryVehicles] = useState([]);
  const [selectedLibrarySlug, setSelectedLibrarySlug] = useState(
    initialParams.vehicle || 'crimson-hypercar'
  );

  const [activeVehicle, setActiveVehicle] = useState(null);
  const [activeGift, setActiveGift] = useState(null);
  const [stats, setStats] = useState(null);
  const [tapCount, setTapCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [lastCompleted, setLastCompleted] = useState(null);

  const seqRef = useRef(0);
  const autoPlayedRef = useRef(false);

  const unlockAudio = useCallback(() => {
    if (typeof window !== 'undefined' && typeof Event === 'function') {
      window.dispatchEvent(new Event('famo-audio-unlocked'));
    }
  }, []);

  const launchPhantom = useCallback(() => {
    unlockAudio();
    setLeftRoom(false);
    setActiveGift(null);
    seqRef.current += 1;
    setActiveVehicle({
      id: `pilot-phantom-${seqRef.current}`,
      item_code: 'pilot_phantom',
      name: PILOT_SAMPLES.phantom.titleEn,
      name_ar: PILOT_SAMPLES.phantom.titleAr,
      user_name: 'يوسف',
      tone: 'gold',
      video_url: PILOT_SAMPLES.phantom.url,
      alpha_layout: 'sbs_rgb_alpha',
      style_meta: {
        video_url: PILOT_SAMPLES.phantom.url,
        motion: 'hyper_drift',
        accent: '#f59e0b',
        alpha_layout: 'sbs_rgb_alpha',
      },
    });
  }, [unlockAudio]);

  const launchLion = useCallback(() => {
    unlockAudio();
    setLeftRoom(false);
    setActiveVehicle(null);
    seqRef.current += 1;
    setActiveGift({
      id: `pilot-lion-${seqRef.current}`,
      gift_name: PILOT_SAMPLES.lion.titleEn,
      name_ar: PILOT_SAMPLES.lion.titleAr,
      animation_asset_url: PILOT_SAMPLES.lion.url,
      animation_asset_type: 'video/mp4',
      video_alpha_layout: 'sbs_rgb_alpha',
      effect_level: 'large',
      animation_type: 'fullscreen',
      metadata: {
        presentation: {
          alpha_layout: 'sbs_rgb_alpha',
          blend_mode: 'normal',
        },
      },
    });
  }, [unlockAudio]);

  const launchLibraryVehicle = useCallback(
    (slug) => {
      if (!slug) return;
      unlockAudio();
      setLeftRoom(false);
      setActiveGift(null);
      seqRef.current += 1;
      const url = `/__alpha-pilot/lib/${encodeURIComponent(slug)}.mp4`;
      setActiveVehicle({
        id: `pilot-lib-${slug}-${seqRef.current}`,
        item_code: `pilot_${slug}`,
        name: slug,
        name_ar: slug,
        user_name: 'يوسف',
        tone: 'gold',
        video_url: url,
        alpha_layout: 'sbs_rgb_alpha',
        style_meta: {
          video_url: url,
          motion: 'hyper_drift',
          accent: '#f59e0b',
          blend_mode: 'normal',
          alpha_layout: 'sbs_rgb_alpha',
        },
      });
    },
    [unlockAudio]
  );

  const abortAndLeave = useCallback(() => {
    setActiveVehicle(null);
    setActiveGift(null);
    setLeftRoom(true);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    fetch('/__alpha-pilot/library.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.vehicles)) setLibraryVehicles(data.vehicles);
      })
      .catch(() => {});
  }, [allowed]);

  useEffect(() => {
    if (!allowed || autoPlayedRef.current) return;
    if (initialParams.vehicle) {
      autoPlayedRef.current = true;
      launchLibraryVehicle(initialParams.vehicle);
    } else if (initialParams.auto === 'phantom') {
      autoPlayedRef.current = true;
      launchPhantom();
    } else if (initialParams.auto === 'lion') {
      autoPlayedRef.current = true;
      launchLion();
    }
  }, [allowed, initialParams.auto, initialParams.vehicle, launchLibraryVehicle, launchLion, launchPhantom]);

  const handleStats = useCallback((nextStats) => {
    setStats(nextStats);
    if (typeof window !== 'undefined') {
      window.__ALPHA_PILOT_STATS__ = {
        ...nextStats,
        updatedAt: Date.now(),
      };
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__ALPHA_PILOT_STATE__ = {
        scene,
        portalMode,
        muted,
        leftRoom,
        activeKind: activeVehicle ? 'vehicle' : activeGift ? 'gift' : null,
        tapCount,
        completedCount,
        lastCompleted,
      };
    }
  }, [activeGift, activeVehicle, completedCount, lastCompleted, leftRoom, muted, portalMode, scene, tapCount]);

  if (!allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h1 className="text-lg font-bold mb-2">Local Alpha Pilot Only</h1>
          <p className="text-sm text-slate-400">
            هذا المختبر متاح فقط عبر الخادم المحلي أثناء اختبار عينات RGB + Alpha.
          </p>
        </div>
      </div>
    );
  }

  const isLight = scene === 'light-room' || scene === 'light-store';
  const overlayContainer = portalMode === 'scoped' ? stageEl : null;

  return (
    <GiftAudioProvider surface="room" contextId={null}>
      <div
        dir="rtl"
        data-testid="alpha-pilot-lab"
        className="min-h-screen bg-slate-950 text-slate-100 flex flex-col gap-3 p-3 sm:p-5 max-w-6xl mx-auto"
      >
        <header className="rounded-2xl border border-slate-800 bg-slate-900/90 p-3 sm:p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-base sm:text-lg font-bold text-amber-400 flex items-center gap-2">
                <Smartphone className="w-5 h-5" />
                مختبر اختبار RGB + Alpha المحلي (Phantom GT & Golden Lion)
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                تركيب مباشر بالشفافية الحقيقية 16:9 عبر WebGL بدون Screen أو تغميق شاشة.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="toggle-mute"
                onClick={() => {
                  unlockAudio();
                  setMuted((m) => !m);
                }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                  muted
                    ? 'bg-rose-950/70 border-rose-700 text-rose-200'
                    : 'bg-emerald-950/70 border-emerald-700 text-emerald-200'
                }`}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                {muted ? 'الصوت مكتوم' : 'الصوت مفعّل'}
              </button>
              <button
                type="button"
                data-testid="toggle-portal-mode"
                onClick={() =>
                  setPortalMode((p) => (p === 'scoped' ? 'fullscreen' : 'scoped'))
                }
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-200 flex items-center gap-1.5"
              >
                <Layers className="w-4 h-4" />
                {portalMode === 'scoped' ? 'العرض: داخل المسرح' : 'العرض: ملء الشاشة'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="play-phantom"
              onClick={launchPhantom}
              className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 flex items-center gap-1.5 shadow"
            >
              <Car className="w-4 h-4" />
              تشغيل السيارة Phantom GT (4.97s)
            </button>
            <button
              type="button"
              data-testid="play-lion"
              onClick={launchLion}
              className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-indigo-500 text-white hover:bg-indigo-400 flex items-center gap-1.5 shadow"
            >
              <Crown className="w-4 h-4" />
              تشغيل هدية الأسد (10.0s)
            </button>
            <div className="flex items-center gap-1.5">
              <select
                data-testid="library-vehicle-select"
                value={selectedLibrarySlug}
                onChange={(e) => setSelectedLibrarySlug(e.target.value)}
                className="px-2.5 py-2 rounded-xl text-xs bg-slate-800 border border-slate-700 text-slate-100"
              >
                {(libraryVehicles.length
                  ? libraryVehicles
                  : [
                      { name: 'crimson-hypercar', duration: 10 },
                      { name: 'imperial-yacht', duration: 10 },
                      { name: 'emerald-carriage', duration: 10 },
                      { name: 'solaris', duration: 9.25 },
                    ]
                ).map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.duration}s)
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="play-library-vehicle"
                onClick={() => launchLibraryVehicle(selectedLibrarySlug)}
                className="px-3 py-2 rounded-xl text-xs sm:text-sm font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400 flex items-center gap-1.5 shadow"
              >
                <Play className="w-3.5 h-3.5" />
                تشغيل من مكتبة الـ21
              </button>
            </div>
            <button
              type="button"
              data-testid="abort-pilot"
              onClick={abortAndLeave}
              className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-rose-600/90 text-white hover:bg-rose-500 flex items-center gap-1.5"
            >
              <Square className="w-3.5 h-3.5" />
              إيقاف ومغادرة
            </button>
            {leftRoom && (
              <button
                type="button"
                data-testid="reenter-pilot"
                onClick={() => setLeftRoom(false)}
                className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-500 flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                رجوع للمسرح
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SCENES.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`scene-${item.id}`}
                onClick={() => setScene(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                  scene === item.id
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300'
                }`}
              >
                {item.label} ({item.en})
              </button>
            ))}
          </div>
        </header>

        {/* Preview Stage Container */}
        {!leftRoom ? (
          <section
            ref={setStageEl}
            data-testid="pilot-stage"
            data-scene={scene}
            className={`relative rounded-2xl overflow-hidden border min-h-[430px] sm:min-h-[520px] flex flex-col justify-between p-4 select-none ${
              scene === 'dark-room'
                ? 'bg-gradient-to-b from-[#070b18] via-[#0f172a] to-[#090d1a] border-slate-800 text-white'
                : scene === 'light-room'
                  ? 'bg-gradient-to-b from-[#e0f2fe] via-[#f8fafc] to-[#fef3c7] border-slate-300 text-slate-900'
                  : scene === 'light-store'
                    ? 'bg-white border-slate-200 text-slate-900'
                    : 'border-slate-600 text-white'
            }`}
          >
            {scene === 'split' && (
              <div
                aria-hidden="true"
                className="absolute inset-0 grid grid-cols-2 pointer-events-none"
              >
                <div className="bg-[#090d18]" />
                <div className="bg-[#f8fafc]" />
              </div>
            )}

            {/* Room or Store UI mock underneath overlay */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div
                className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                  isLight
                    ? 'bg-white/90 border-slate-300 text-slate-900 shadow-sm'
                    : 'bg-slate-900/75 border-slate-700 text-white'
                }`}
              >
                {scene === 'light-store'
                  ? 'متجر فامو — معاينة المركبات والهدايا'
                  : 'غرفة صوتية تجريبية — 6 مقاعد'}
              </div>
              <button
                type="button"
                data-testid="pilot-touch-target"
                onClick={() => setTapCount((c) => c + 1)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold border shadow-sm active:scale-95 transition ${
                  isLight
                    ? 'bg-amber-400 border-amber-500 text-slate-950'
                    : 'bg-amber-500 border-amber-400 text-slate-950'
                }`}
              >
                اختبار اللمس الخلفي ({tapCount})
              </button>
            </div>

            {scene === 'light-store' ? (
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3 my-auto py-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
                  <div className="text-xs font-bold text-amber-600 mb-1">مركبة دخول VIP</div>
                  <div className="text-base font-extrabold text-slate-900">Phantom Gold GT</div>
                  <div className="text-xs text-slate-600 mt-1">
                    خلفية بيضاء نظيفة لاختبار حدود الإطارات وهيكل السيارة بدون هالة سوداء.
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
                  <div className="text-xs font-bold text-indigo-600 mb-1">هدية فيديو كبرى</div>
                  <div className="text-base font-extrabold text-slate-900">Royal Golden Lion</div>
                  <div className="text-xs text-slate-600 mt-1">
                    اختبار شعر الأسد والشرار على بطاقات المتجر الفاتحة.
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative z-10 grid grid-cols-3 gap-3 sm:gap-4 my-auto py-6 max-w-md mx-auto w-full">
                {DEMO_SEATS.map((seat) => (
                  <button
                    key={seat.id}
                    type="button"
                    onClick={() => setTapCount((c) => c + 1)}
                    className={`rounded-2xl p-2.5 sm:p-3 flex flex-col items-center gap-1.5 border transition active:scale-95 ${
                      isLight
                        ? 'bg-white/85 border-slate-300 text-slate-900 shadow-sm'
                        : scene === 'split'
                          ? 'bg-slate-800/75 border-slate-500/60 text-white'
                          : 'bg-slate-900/70 border-slate-700/80 text-white'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center font-bold text-sm border-2 ${
                        isLight
                          ? 'bg-amber-100 border-amber-500 text-amber-900'
                          : 'bg-slate-800 border-amber-400 text-amber-300'
                      }`}
                    >
                      {seat.name.slice(0, 1)}
                    </div>
                    <span className="text-xs font-semibold truncate">{seat.name}</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${
                        isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {seat.badge}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
              <span
                className={`px-3 py-1.5 rounded-xl border ${
                  isLight
                    ? 'bg-white/90 border-slate-300 text-slate-700'
                    : 'bg-slate-900/80 border-slate-700 text-slate-300'
                }`}
              >
                اكتب رسالة أو اضغط مقعدًا أثناء التشغيل للتأكد أن اللمس يمر خلف الفيديو.
              </span>
              <span
                data-testid="pilot-tap-count"
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-500 font-bold"
              >
                Taps: {tapCount}
              </span>
            </div>

            {activeVehicle && (
              <VehicleEntranceOverlay
                key={activeVehicle.id}
                entrance={activeVehicle}
                container={overlayContainer}
                muted={muted}
                onAlphaStats={handleStats}
                onComplete={() => {
                  setActiveVehicle(null);
                  setCompletedCount((c) => c + 1);
                  setLastCompleted('phantom');
                }}
              />
            )}

            {activeGift && (
              <GiftPresentation
                key={activeGift.id}
                gift={activeGift}
                surface="room"
                container={overlayContainer}
                muted={muted}
                onAlphaStats={handleStats}
                onComplete={() => {
                  setActiveGift(null);
                  setCompletedCount((c) => c + 1);
                  setLastCompleted('lion');
                }}
              />
            )}
          </section>
        ) : (
          <section
            data-testid="pilot-left-view"
            className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-300"
          >
            تمت مغادرة الغرفة وإيقاف جميع عناصر الفيديو والـ Canvas بنجاح.
          </section>
        )}

        {/* Telemetry Readout */}
        <footer
          data-testid="pilot-telemetry"
          className="rounded-2xl border border-slate-800 bg-slate-900/90 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs"
        >
          <div className="bg-slate-950/60 rounded-xl p-2 border border-slate-800/80">
            <div className="text-slate-400">المحرك / النسبة</div>
            <div className="font-bold text-slate-100 mt-0.5">
              {stats ? `${stats.renderer.toUpperCase()} • ${stats.visibleWidth}×${stats.visibleHeight} (${stats.aspect?.toFixed(2)})` : 'جاهز للبدء'}
            </div>
          </div>
          <div className="bg-slate-950/60 rounded-xl p-2 border border-slate-800/80">
            <div className="text-slate-400">زمن الرسم / الإطارات</div>
            <div className="font-bold text-slate-100 mt-0.5">
              {stats ? `avg ${stats.avgRenderMs}ms / max ${stats.maxRenderMs}ms • ${stats.drawCalls}f` : '—'}
            </div>
          </div>
          <div className="bg-slate-950/60 rounded-xl p-2 border border-slate-800/80">
            <div className="text-slate-400">التوقيت / الصوت</div>
            <div className="font-bold text-slate-100 mt-0.5">
              {stats ? `${stats.currentTime}s / ${stats.duration}s • ${stats.muted ? 'Muted' : 'Audio On'}` : '—'}
            </div>
          </div>
          <div className="bg-slate-950/60 rounded-xl p-2 border border-slate-800/80">
            <div className="text-slate-400">الاكتمال / اللمس</div>
            <div className="font-bold text-slate-100 mt-0.5">
              {`Completed: ${completedCount} (${lastCompleted || 'none'}) • Taps: ${tapCount}`}
            </div>
          </div>
        </footer>
      </div>
    </GiftAudioProvider>
  );
}
