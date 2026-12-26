import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Crown,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Paperclip,
  Send,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
  addFamilyMeetingAttachment,
  listFamilyMeetingMessages,
  sendFamilyMeetingMessage,
} from '@/lib/familyHubService';

const ACCEPTED_FILES =
  'image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar';

function isImageMsg(m) {
  if (!m?.attachment_url) return false;
  return (
    Boolean(m.attachment_is_image) ||
    String(m.attachment_mime || '').toLowerCase().startsWith('image/') ||
    /\.(jpg|jpeg|png|gif|webp|avif|bmp|heic)(\?|$)/i.test(m.attachment_url)
  );
}

export default function MeetingLiveChat({
  familyId,
  meetingId,
  userId,
  open = true,
  onUnreadDelta,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const listRef = useRef(null);
  const fileRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;

  const scrollToBottom = () => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    let active = true;
    setMessages([]);
    setError('');
    if (!familyId || !meetingId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    listFamilyMeetingMessages({ familyId, meetingId, limit: 200 })
      .then((res) => {
        if (!active) return;
        setMessages(Array.isArray(res?.messages) ? res.messages : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || (isAr ? 'تعذر تحميل شات الاجتماع' : 'Could not load meeting chat'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const channel = supabase
      .channel(`meeting_chat_${meetingId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'family_meeting_messages',
          filter: `meeting_id=eq.${meetingId}`,
        },
        (payload) => {
          const row = payload.new;
          if (!row) return;
          setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
          if (!openRef.current && row.sender_user_id !== userId) {
            onUnreadDelta?.(1);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [familyId, meetingId, userId, isAr, onUnreadDelta]);

  useEffect(() => {
    if (open) scrollToBottom();
  }, [messages.length, open]);

  const handleSend = async (e) => {
    e?.preventDefault?.();
    const clean = text.trim();
    if (!clean || sending || !meetingId) return;
    setSending(true);
    setError('');
    try {
      const res = await sendFamilyMeetingMessage({
        familyId,
        meetingId,
        content: clean,
      });
      const sent = res?.message;
      if (sent) {
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      }
      setText('');
      setTimeout(scrollToBottom, 50);
    } catch (err) {
      setError(err?.message || (isAr ? 'فشل إرسال الرسالة' : 'Failed to send message'));
    } finally {
      setSending(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploading || !familyId || !meetingId) return;
    if (file.size > 25 * 1024 * 1024) {
      setError(isAr ? 'الحد الأقصى لحجم الملف 25 ميجابايت.' : 'Maximum file size is 25 MB.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const storagePath = `meeting-files/${familyId}/${meetingId}/${Date.now()}_${Math.random()
        .toString(16)
        .slice(2)}.${ext || 'bin'}`;
      const up = await supabase.storage.from('agency_attachments').upload(storagePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || 'application/octet-stream',
      });
      if (up.error) throw up.error;
      const pub = supabase.storage.from('agency_attachments').getPublicUrl(storagePath);
      const url = pub?.data?.publicUrl;
      if (!url) throw new Error('public_url_failed');
      const res = await addFamilyMeetingAttachment({
        familyId,
        meetingId,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        fileUrl: url,
        storagePath,
      });
      if (res?.message) {
        const msg = res.message;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setTimeout(scrollToBottom, 50);
      }
    } catch (err) {
      setError(err?.message || (isAr ? 'تعذر رفع الملف، حاول مرة أخرى.' : 'Upload failed, please retry.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full" dir={i18n.dir()}>
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 space-y-2 bg-slate-900/60 rounded-xl border border-white/10"
      >
        {loading ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            {isAr ? 'جاري تحميل الرسائل...' : 'Loading chat...'}
          </div>
        ) : messages.length === 0 ? (
          <p className="text-center text-xs text-slate-400 py-6">
            {isAr
              ? 'ابدأ المحادثة الكتابية مع أعضاء الاجتماع هنا.'
              : 'Start chatting with meeting participants here.'}
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.sender_user_id === userId;
            const hasAtt = Boolean(m.attachment_url);
            const imgAtt = hasAtt && isImageMsg(m);
            return (
              <div
                key={m.id}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5 px-1">
                  <span className="font-semibold text-slate-200">
                    {mine ? (isAr ? 'أنت' : 'You') : m.sender_name || 'Member'}
                  </span>
                  {m.sender_role === 'leader' && (
                    <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                  )}
                  <span dir="ltr">
                    {new Date(m.created_at).toLocaleTimeString(locale, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl text-xs whitespace-pre-wrap break-words ${
                    imgAtt ? 'p-1.5' : 'px-3 py-1.5'
                  } ${
                    mine
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 border border-white/10 text-slate-100'
                  }`}
                >
                  {imgAtt ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxZoomed(false);
                        setLightboxImage({
                          url: m.attachment_url,
                          name: m.attachment_name || m.content || 'Image',
                        });
                      }}
                      className="block overflow-hidden rounded-xl cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-emerald-300"
                    >
                      <img
                        src={m.attachment_url}
                        alt={m.attachment_name || 'Image'}
                        loading="lazy"
                        className="max-h-48 w-auto rounded-xl object-cover"
                      />
                    </button>
                  ) : hasAtt ? (
                    <a
                      href={m.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 max-w-full ${
                        mine ? 'bg-white/15 hover:bg-white/25' : 'bg-white/10 hover:bg-white/20'
                      }`}
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span className="truncate font-semibold" dir="auto">
                        {m.attachment_name || m.content || 'File'}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    </a>
                  ) : (
                    m.content
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <p className="text-[11px] text-rose-400 mt-1 px-1 shrink-0" role="alert">
          {error}
        </p>
      )}

      <form onSubmit={handleSend} className="mt-2 flex items-center gap-1.5 shrink-0">
        <input
          ref={fileRef}
          type="file"
          hidden
          accept={ACCEPTED_FILES}
          onChange={handleFileChange}
        />
        <button
          type="button"
          disabled={uploading || !meetingId}
          onClick={() => fileRef.current?.click()}
          className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center shrink-0 disabled:opacity-40"
          title={isAr ? 'رفع صورة أو ملف' : 'Attach image or file'}
          aria-label={isAr ? 'رفع صورة أو ملف' : 'Attach image or file'}
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => {
            setTimeout(scrollToBottom, 120);
            setTimeout(scrollToBottom, 350);
          }}
          maxLength={2000}
          placeholder={isAr ? 'اكتب رسالة للاجتماع...' : 'Type a message...'}
          className="flex-1 min-w-0 h-9 rounded-full border border-white/15 bg-white/10 px-3.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="h-9 w-9 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shrink-0 disabled:opacity-40"
          aria-label={isAr ? 'إرسال' : 'Send'}
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setLightboxImage(null);
            setLightboxZoomed(false);
          }}
          className="fixed inset-0 z-[150] bg-slate-950/92 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[92dvh] flex flex-col items-center gap-3 overflow-auto"
          >
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              onClick={() => setLightboxZoomed((z) => !z)}
              className={`max-h-[78dvh] w-auto rounded-2xl shadow-2xl object-contain transition-transform duration-200 ${
                lightboxZoomed ? 'scale-150 cursor-zoom-out' : 'cursor-zoom-in'
              }`}
            />
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 text-white px-4 py-2 text-xs font-bold hover:bg-white/25"
              >
                {lightboxZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                {lightboxZoomed ? '1×' : '1.6×'}
              </button>
              <a
                href={lightboxImage.url}
                download={lightboxImage.name}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-white text-slate-900 px-4 py-2 text-xs font-bold hover:bg-slate-100"
              >
                <Download className="w-4 h-4" />
                {isAr ? 'تحميل الصورة' : 'Download'}
              </a>
              <button
                type="button"
                onClick={() => {
                  setLightboxImage(null);
                  setLightboxZoomed(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 text-white px-4 py-2 text-xs font-bold hover:bg-white/25"
              >
                <X className="w-4 h-4" />
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
