import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Reply, Send, Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import {
  listBusinessPageReviews,
  replyBusinessPageReview,
  upsertBusinessPageReview,
} from '@/lib/phase6Service';

export default function SpaceReviewsSection({
  page,
  isOwner = false,
  canManage = false,
  isAr = false,
  onReviewsChanged,
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [reviews, setReviews] = useState([]);
  const [avg, setAvg] = useState(Number(page?.rating_avg || 0));
  const [count, setCount] = useState(Number(page?.reviews_count || 0));
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [replyTargetId, setReplyTargetId] = useState(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  const load = useCallback(async () => {
    if (!page?.id) return;
    setLoading(true);
    try {
      const res = await listBusinessPageReviews(page.id);
      setReviews(res.reviews);
      setAvg(res.ratingAvg);
      setCount(res.reviewsCount);
      if (res.myReview) {
        setRating(Number(res.myReview.rating || 5));
        setComment(res.myReview.comment || '');
      }
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [page?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    setSaving(true);
    try {
      const res = await upsertBusinessPageReview(page.id, rating, comment);
      toast({ title: isAr ? 'شكراً على تقييمك!' : 'Review saved!' });
      setAvg(Number(res.rating_avg || avg));
      setCount(Number(res.reviews_count || count));
      await load();
      onReviewsChanged?.({ rating_avg: res.rating_avg, reviews_count: res.reviews_count });
    } catch (err) {
      toast({ title: isAr ? 'تعذر إرسال التقييم' : 'Review failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendReply = async (reviewId) => {
    if (!replyDraft.trim() || replyBusy) return;
    setReplyBusy(true);
    try {
      await replyBusinessPageReview(reviewId, replyDraft);
      toast({ title: isAr ? 'تم نشر الرد الرسمي' : 'Reply posted' });
      setReplyTargetId(null);
      setReplyDraft('');
      await load();
    } catch (err) {
      toast({ title: isAr ? 'تعذر إرسال الرد' : 'Reply failed', description: err?.message, variant: 'destructive' });
    } finally {
      setReplyBusy(false);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
            <span>{isAr ? 'التقييمات والمراجعات' : 'Ratings & Reviews'}</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-white/55">
            {count > 0
              ? isAr
                ? `متوسط التقييم ${avg.toFixed(1)} من 5 بناءً على ${count} مراجعة`
                : `Average ${avg.toFixed(1)} / 5 from ${count} reviews`
              : isAr
                ? 'لا توجد تقييمات بعد — كن أول من يشارك تجربته.'
                : 'No reviews yet — be the first to leave one.'}
          </p>
        </div>

        {count > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500/15 border border-amber-400/30 px-3 py-1.5">
            <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
            <strong className="text-sm font-black text-amber-800 dark:text-amber-300 tabular-nums">{avg.toFixed(1)}</strong>
            <span className="text-[11px] text-slate-600 dark:text-white/70">({count})</span>
          </div>
        )}
      </div>

      {!isOwner && (
        <form
          onSubmit={handleSubmitReview}
          className="rounded-2xl border border-amber-200/80 bg-amber-50/35 p-3.5 space-y-2.5 text-xs dark:border-amber-500/25 dark:bg-amber-950/15"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-800 dark:text-white">{isAr ? 'قيّم تجربتك' : 'Rate this Space'}</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`${star} stars`}
                  className="p-0.5 transition hover:scale-110"
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= rating
                        ? 'text-amber-500 fill-amber-500'
                        : 'text-slate-300 dark:text-white/25'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={2}
            value={comment}
            maxLength={600}
            onChange={(e) => setComment(e.target.value)}
            placeholder={isAr ? 'اكتب رأيك أو ملاحظتك للزوار...' : 'Share your experience...'}
            className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={saving} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />}
              {isAr ? 'نشر التقييم' : 'Submit Review'}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-6 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
        </div>
      ) : reviews.length === 0 ? null : (
        <div className="space-y-2.5">
          {reviews.map((rev) => (
            <article
              key={rev.id}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 text-xs dark:border-white/10 dark:bg-[#141724]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={rev.reviewer?.avatar_url || '/default-avatar.svg'}
                    alt=""
                    className="h-7 w-7 rounded-full object-cover shrink-0"
                  />
                  <strong className="truncate text-slate-900 dark:text-white">{rev.reviewer?.name || 'User'}</strong>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-3.5 h-3.5 ${
                        n <= Number(rev.rating || 0)
                          ? 'text-amber-500 fill-amber-500'
                          : 'text-slate-300 dark:text-white/20'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {rev.comment && <p className="text-slate-700 dark:text-white/80 leading-relaxed">{rev.comment}</p>}

              {rev.owner_reply && (
                <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 px-3 py-2 text-[11px] dark:border-amber-500/30 dark:bg-amber-950/20">
                  <strong className="text-amber-800 dark:text-amber-300 block mb-0.5">
                    {isAr ? `رد ${page?.name}:` : `${page?.name} Reply:`}
                  </strong>
                  <span className="text-slate-700 dark:text-white/85">{rev.owner_reply}</span>
                </div>
              )}

              {canManage && !rev.owner_reply && (
                replyTargetId === rev.id ? (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={replyDraft}
                      maxLength={600}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={isAr ? 'اكتب ردك الرسمي...' : 'Write official reply...'}
                      className="flex-1 h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-white/5 dark:text-white"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={replyBusy}
                      onClick={() => handleSendReply(rev.id)}
                      className="h-8 bg-amber-500 text-slate-950 font-bold"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTargetId(rev.id);
                      setReplyDraft('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:underline dark:text-amber-300"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رد باسم المساحة' : 'Reply as Space'}</span>
                  </button>
                )
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
