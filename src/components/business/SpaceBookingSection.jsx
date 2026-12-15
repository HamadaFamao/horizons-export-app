import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Check, Clock, Loader2, Phone, User, Users, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  createBusinessPageBooking,
  getBusinessPageBookingAvailability,
  listBusinessPageBookings,
  respondBusinessPageBooking,
} from '@/lib/phase6Service';
import { resolveSpaceModuleLabel } from '@/lib/businessSpaceHelpers';

export function resolveBookingMode(page) {
  const explicit = page?.booking_config?.mode;
  if (explicit && explicit !== 'auto') return explicit;
  if (page?.category === 'restaurant_cafe') return 'table';
  if (['beauty', 'services', 'education', 'tech'].includes(page?.category)) return 'appointment';
  return 'visit';
}

export function getBookingTabLabel(page, isAr = false) {
  return resolveSpaceModuleLabel(page, 'booking', isAr);
}

export default function SpaceBookingSection({ page, canManage = false, isAr = false }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const mode = resolveBookingMode(page);
  const services = useMemo(
    () => (Array.isArray(page?.booking_config?.services) ? page.booking_config.services.filter(Boolean) : []),
    [page?.booking_config?.services]
  );

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const availabilityEnabled = Boolean(page?.booking_config?.availability_enabled);

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [availability, setAvailability] = useState(null);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState('19:00');
  const [partySize, setPartySize] = useState('2');
  const [serviceName, setServiceName] = useState(() => services[0] || '');
  const [customerName, setCustomerName] = useState(() => user?.name || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (services.length && !serviceName) setServiceName(services[0]);
  }, [services, serviceName]);

  const load = useCallback(async () => {
    if (!page?.id || !user?.id) {
      setBookings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await listBusinessPageBookings(page.id);
      setBookings(rows);
    } catch {
      setBookings([]);
    } finally {
      setLoading(false);
    }
  }, [page?.id, user?.id]);

  const loadAvailability = useCallback(async () => {
    if (!page?.id || !date || !availabilityEnabled) {
      setAvailability(null);
      return;
    }
    setLoadingAvailability(true);
    try {
      const res = await getBusinessPageBookingAvailability(page.id, date);
      setAvailability(res);
      if (res?.is_open && Array.isArray(res.slots)) {
        const availableSlots = res.slots.filter((s) => s.available);
        setTime((prev) =>
          availableSlots.some((s) => s.time === prev) ? prev : availableSlots[0]?.time || ''
        );
      } else {
        setTime('');
      }
    } catch {
      setAvailability(null);
    } finally {
      setLoadingAvailability(false);
    }
  }, [page?.id, date, availabilityEnabled]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    if (!customerName.trim() || !date || !time) return;
    setSubmitting(true);
    try {
      await createBusinessPageBooking(page.id, {
        booking_type: mode,
        service_name: mode !== 'table' ? serviceName.trim() || null : null,
        requested_date: date,
        requested_time: time,
        party_size: mode === 'appointment' ? 1 : Number(partySize || 1),
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim() || null,
        notes: notes.trim() || null,
      });
      toast({
        title: isAr ? 'تم إرسال طلب الحجز بنجاح!' : 'Booking request sent!',
        description: isAr ? 'سيصلك إشعار فور تأكيد الإدارة.' : 'You will be notified once confirmed.',
      });
      setNotes('');
      await Promise.all([load(), loadAvailability()]);
    } catch (err) {
      const msg =
        err?.message === 'booking_day_closed'
          ? isAr ? 'هذا اليوم مغلق أو غير متاح للحجز.' : 'Selected date is closed for bookings.'
          : err?.message === 'booking_slot_full'
            ? isAr ? 'عذراً، هذا الموعد مكتمل العدد بالفعل.' : 'Sorry, this time slot is fully booked.'
            : err?.message === 'booking_slot_unavailable'
              ? isAr ? 'الوقت المختار غير ضمن المواعيد المتاحة.' : 'Selected time is outside available slots.'
              : err?.message === 'booking_date_in_past'
                ? isAr ? 'لا يمكن الحجز في تاريخ ماضٍ.' : 'Cannot book a past date.'
                : err?.message;
      toast({ title: isAr ? 'تعذر إرسال الحجز' : 'Booking failed', description: msg, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRespond = async (bookingId, status) => {
    if (busyId) return;
    setBusyId(bookingId);
    try {
      await respondBusinessPageBooking(bookingId, status, null);
      toast({
        title:
          status === 'confirmed'
            ? isAr ? 'تم تأكيد الحجز' : 'Booking confirmed'
            : status === 'declined'
              ? isAr ? 'تم الاعتذار عن الحجز' : 'Booking declined'
              : isAr ? 'تم إلغاء الحجز' : 'Booking cancelled',
      });
      await load();
    } catch (err) {
      toast({ title: isAr ? 'تعذر تحديث الحجز' : 'Update failed', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const statusPill = (s) => {
    if (s === 'confirmed') return { label: isAr ? 'مؤكد ✓' : 'Confirmed ✓', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
    if (s === 'declined') return { label: isAr ? 'معتذر' : 'Declined', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' };
    if (s === 'cancelled') return { label: isAr ? 'ملغي' : 'Cancelled', cls: 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-white/60' };
    return { label: isAr ? 'قيد المراجعة' : 'Pending', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' };
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-5 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
      <div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <CalendarCheck className="w-4 h-4 text-emerald-500" />
          <span>{getBookingTabLabel(page, isAr)}</span>
        </h3>
        <p className="text-[11px] text-slate-500 dark:text-white/55">
          {mode === 'table'
            ? isAr ? 'احجز طاولتك وحدد التاريخ والوقت وعدد الضيوف.' : 'Reserve your table with date, time & party size.'
            : mode === 'appointment'
              ? isAr ? 'اختر الخدمة واليوم والوقت لحجز موعدك بسهولة.' : 'Select your service, date & preferred time slot.'
              : isAr ? 'احجز موعد زيارة أو معاينة مباشرة مع إدارة المساحة.' : 'Schedule a visit or consultation with this Space.'}
        </p>
      </div>

      {/* Booking Submission Form (Visitors & non-managers, or anyone testing) */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-emerald-200/80 bg-emerald-50/35 p-3.5 space-y-3 text-xs dark:border-emerald-500/25 dark:bg-emerald-950/15"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 dark:text-white/80">{isAr ? 'التاريخ *' : 'Date *'}</span>
            <input
              type="date"
              required
              min={todayStr}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#171a26] dark:text-white"
            />
          </label>
          {availabilityEnabled ? (
            <div className="space-y-1 sm:col-span-2" data-testid="booking-slot-picker">
              <span className="font-semibold text-slate-700 dark:text-white/80 block">
                {isAr ? 'اختر الموعد المتاح *' : 'Available Time Slots *'}
              </span>
              {loadingAvailability ? (
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 py-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                  <span>{isAr ? 'جارٍ تحميل المواعيد المتاحة...' : 'Loading available slots...'}</span>
                </div>
              ) : availability && !availability.is_open ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/25 dark:text-rose-300">
                  {availability.reason === 'blocked_date'
                    ? isAr ? 'هذا التاريخ إجازة مغلقة للحجوزات. اختر يوماً آخر.' : 'This date is closed for bookings. Pick another day.'
                    : availability.reason === 'date_in_past'
                      ? isAr ? 'اختر تاريخاً قادماً.' : 'Please choose an upcoming date.'
                      : isAr ? 'النشاط مغلق للحجز في هذا اليوم. اختر يوماً آخر.' : 'Closed for bookings on this day.'}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pt-0.5">
                  {(availability?.slots || []).map((slot) => {
                    const selected = time === slot.time;
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={!slot.available}
                        onClick={() => setTime(slot.time)}
                        dir="ltr"
                        className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                          !slot.available
                            ? 'border-slate-200 bg-slate-100 text-slate-400 line-through cursor-not-allowed dark:border-white/10 dark:bg-white/5 dark:text-white/30'
                            : selected
                              ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                              : 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-[#171a26] dark:text-emerald-200'
                        }`}
                      >
                        {slot.time}
                        {slot.available && slot.capacity > 1 && (
                          <span className="ms-1 text-[9px] opacity-80">({slot.remaining})</span>
                        )}
                      </button>
                    );
                  })}
                  {availability?.is_open && (availability?.slots || []).length === 0 && (
                    <span className="text-[11px] text-slate-500">
                      {isAr ? 'لا توجد فترات متاحة لهذا اليوم.' : 'No available slots for this day.'}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-white/80">{isAr ? 'الوقت *' : 'Time *'}</span>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#171a26] dark:text-white"
              />
            </label>
          )}
          {mode === 'appointment' ? (
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-white/80">{isAr ? 'الخدمة المطلوبة' : 'Service'}</span>
              {services.length > 0 ? (
                <select
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#171a26] dark:text-white"
                >
                  {services.map((srv) => (
                    <option key={srv} value={srv}>{srv}</option>
                  ))}
                </select>
              ) : (
                <Input
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                  placeholder={isAr ? 'نوع الجلسة أو الخدمة...' : 'Requested service...'}
                  className="h-9 bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
                />
              )}
            </label>
          ) : (
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-white/80">{isAr ? 'عدد الأشخاص' : 'Guests / Visitors'}</span>
              <Input
                type="number"
                min="1"
                max="50"
                value={partySize}
                onChange={(e) => setPartySize(e.target.value)}
                className="h-9 bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
              />
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Input
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={isAr ? 'الاسم الكامل *' : 'Your Name *'}
            className="h-9 bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
          />
          <Input
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            dir="ltr"
            placeholder={isAr ? 'رقم الهاتف للتواصل (اختياري)' : 'Phone Number (optional)'}
            className="h-9 bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
          />
        </div>

        {mode === 'visit' && (
          <Input
            value={serviceName}
            onChange={(e) => setServiceName(e.target.value)}
            placeholder={isAr ? 'غرض الزيارة (اختياري)' : 'Purpose of visit (optional)'}
            className="h-9 bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
          />
        )}

        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={isAr ? 'ملاحظات إضافية...' : 'Any extra notes or preferences...'}
          className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs outline-none focus:border-emerald-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
        />

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={submitting || (availabilityEnabled && (!availability?.is_open || !time))}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
            {isAr ? 'إرسال طلب الحجز' : 'Submit Booking Request'}
          </Button>
        </div>
      </form>

      {/* Bookings List */}
      {user?.id && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold text-slate-700 dark:text-white/80">
            {canManage ? (isAr ? 'طلبات الحجز الواردة' : 'Incoming Booking Requests') : (isAr ? 'حجوزاتي في هذه المساحة' : 'Your Bookings')}
          </h4>
          {loading ? (
            <div className="py-4 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            </div>
          ) : bookings.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-white/55">
              {isAr ? 'لا توجد حجوزات مسجلة بعد.' : 'No bookings recorded yet.'}
            </p>
          ) : (
            <div className="space-y-2">
              {bookings.map((b) => {
                const st = statusPill(b.status);
                return (
                  <article
                    key={b.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs dark:border-white/10 dark:bg-[#141724]"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                        <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-amber-500" />
                          {b.customer_name}
                        </span>
                        {b.service_name && (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                            {b.service_name}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-white/70">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-sky-500" />
                          {b.requested_date} • {b.requested_time}
                        </span>
                        {b.booking_type !== 'appointment' && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-fuchsia-500" />
                            {b.party_size}
                          </span>
                        )}
                        {b.customer_phone && (
                          <span className="inline-flex items-center gap-1" dir="ltr">
                            <Phone className="w-3 h-3 text-emerald-500" />
                            {b.customer_phone}
                          </span>
                        )}
                      </div>
                      {b.notes && <p className="text-[11px] text-slate-500 dark:text-white/60">{b.notes}</p>}
                    </div>

                    {b.status === 'pending' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canManage ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyId === b.id}
                              onClick={() => handleRespond(b.id, 'confirmed')}
                              className="h-7 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                            >
                              <Check className="w-3.5 h-3.5 me-1" />
                              {isAr ? 'تأكيد' : 'Confirm'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === b.id}
                              onClick={() => handleRespond(b.id, 'declined')}
                              className="h-7 border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 text-[11px]"
                            >
                              <X className="w-3.5 h-3.5 me-1" />
                              {isAr ? 'اعتذار' : 'Decline'}
                            </Button>
                          </>
                        ) : (
                          String(b.user_id) === String(user.id) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === b.id}
                              onClick={() => handleRespond(b.id, 'cancelled')}
                              className="h-7 border-slate-300 text-slate-600 text-[11px]"
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </Button>
                          )
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
