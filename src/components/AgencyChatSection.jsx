import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Trash2, Mic, Square, Smile, Paperclip, Reply, X, Send, Settings2, Download, FileText, ExternalLink, ZoomIn, ZoomOut } from "lucide-react";

import useFamilyChatContext from '@/hooks/useFamilyChatContext';
import FamilyMeetingAnnouncements from '@/components/family/FamilyMeetingAnnouncements';
import FamilyActivitySeen from '@/components/family/FamilyActivitySeen.jsx';
import { FamilyChatMode } from '@/components/family/FamilyManagement';
import { FamilyLeaderBadge, FamilyModeratorBadge } from '@/components/family/FamilyBadge';
import { maySend, mayDelete, mentionSuggestions, insertMention, replyPreview, familyChatError } from '@/lib/familyChat';

function fmtTime(ts, locale) {
  try {
    return new Date(ts).toLocaleString(locale);
  } catch {
    return "";
  }
}

const DEFAULT_AVATAR = "/placeholder-avatar.png";

const EMOJI_LIST = [
  "😀","😁","😂","🤣","😊","😍","😘","😎","🥳","😢","😡","👍","👎","👏","🙏",
  "❤️","💔","🔥","💎","🎉","✨","🌹","💯","✅","❌","⚡","🎁","📌","🎤","📷",
  "😴","🤝","🤍","🖤","💙","💚","💛","💜","🧡","🌟","🎯","🥰","🤩","😇"
];

function isAudioUrl(url) {
  if (!url) return false;
  return /\.(webm|ogg|mp3|wav|m4a|aac)(\?|$)/i.test(url);
}

function isImageAttachment(m) {
  if (!m?.attachment_url) return false;
  return (
    m.content_type === "image" ||
    /\.(jpg|jpeg|png|gif|webp|avif|bmp|heic)(\?|$)/i.test(m.attachment_url)
  );
}

function fileNameFromUrl(url, fallback = "Attachment") {
  try {
    const seg = decodeURIComponent((url || "").split("?")[0].split("/").pop() || "");
    return seg || fallback;
  } catch {
    return fallback;
  }
}

function guessType(file) {
  const mime = (file?.type || "").toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  return "file";
}

async function insertMessageWithTypeFallback(row, preferredType, fallbackType) {
  const { error: e1 } = await supabase.from("agency_messages").insert({
    ...row,
    content_type: preferredType,
  });
  if (!e1) return { ok: true };

  const msg = (e1.message || "").toLowerCase();
  const isCheck =
    msg.includes("violates check constraint") ||
    msg.includes("message_type_check") ||
    msg.includes("agency_messages_message_type_check");

  if (isCheck && fallbackType) {
    const { error: e2 } = await supabase.from("agency_messages").insert({
      ...row,
      content_type: fallbackType,
    });
    if (!e2) return { ok: true };
    return { ok: false, error: e2 };
  }

  return { ok: false, error: e1 };
}

export default function AgencyChatSection({ embedded = true, profile: profileProp = null, fullHeight = false }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { user: authUser, family } = useAuth();
  const context = useFamilyChatContext(family?.id);
  const canSend = maySend(context.data) || (!context.loading && family?.isLeader === true);
  const [replyTo, setReplyTo] = useState(null);
  const [replyMap, setReplyMap] = useState({});
  const [selectedMentions, setSelectedMentions] = useState([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionOpen, setMentionOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const composerRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(profileProp);
  const [chatId, setChatId] = useState(null);

  const [messages, setMessages] = useState([]);
  const [profilesMap, setProfilesMap] = useState({});
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const [error, setError] = useState("");

  const permLoading = context.loading;
  const suggestions = mentionOpen ? mentionSuggestions(text, context.data?.members || []) : [];
  const selectMention = member => {
    setText(value => insertMention(value, member));
    setSelectedMentions(previous => [...previous.filter(m => m.profile_id !== member.profile_id), member]);
    setMentionOpen(false);
    composerRef.current?.focus();
  };

  const [emojiOpen, setEmojiOpen] = useState(false);
  const listRef = useRef(null);

  const [isRecording, setIsRecording] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState(null);
  const voicePreviewUrl = useMemo(() => (voiceBlob ? URL.createObjectURL(voiceBlob) : null), [voiceBlob]);
  useEffect(() => {
    return () => {
      if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
    };
  }, [voicePreviewUrl]);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);

  const myProfileId = useMemo(() => profile?.profile_id ?? null, [profile]);

  // 1) Load profile
  useEffect(() => {
    let mounted = true;

    const run = async () => {
      if (profileProp) {
        setProfile(profileProp);
        return;
      }
      try {
        if (!authUser?.id) return;

        const { data, error } = await supabase
          .from("v_user_profile_with_wallet")
          .select("id, profile_id, name, avatar_url, is_agent")
          .eq("id", authUser.id)
          .single();

        if (error) throw error;
        if (!mounted) return;
        setProfile(data);
      } catch (e) {
        if (mounted) setError(e?.message || t('s4.agency.chat.errors.loadProfile'));
      }
    };

    run();
    return () => { mounted = false; };
  }, [authUser?.id, profileProp, t]);

  // 2) Get chatId
  useEffect(() => {
    let mounted = true;

    const run = async () => {
      try {
        setLoading(true);
        setError("");
        setChatId(null);

        if (!authUser?.id) throw new Error(t('s4.agency.chat.errors.notAuthenticated'));

        let cid = context.data?.chat_id || null;

        if (!cid && family?.id) {
          const r2 = await supabase.rpc("get_or_create_agency_chat");
          if (r2.error) throw r2.error;
          cid = r2.data || null;
          await context.refresh();
        }

        if (!mounted) return;
        setChatId(cid);
      } catch (e) {
        if (mounted) setError(e?.message || t('s4.agency.chat.errors.openChat'));
      } finally {
        if (mounted) setLoading(false);
      }
    };

    if ((!profile && !profileProp) || context.loading) return;
    if (!context.data) {
      setLoading(false);
      setChatId(null);
      setError(context.error || t('s4.agency.chat.errors.familyAccessUnavailable'));
      return;
    }
    run();

    return () => { mounted = false; };
    // A role refresh with the same chat must not clear a member's draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id, profile, profileProp, family?.id, context.data?.chat_id, context.loading, context.error]);

  // 3) Load messages + sender profiles
  useEffect(() => {
    let mounted = true;
    setMessages([]);
    setReplyTo(null);
    setReplyMap({});
    setText('');
    setSelectedMentions([]);
    if (!chatId) return;

    const load = async () => {
      try {
        setError("");

        const { data, error } = await supabase
          .from("agency_messages")
          .select("id, chat_id, sender_profile_id, content_type, content, attachment_url, created_at, deleted_at, deleted_by_profile_id, reply_to_message_id, mentions_profile_ids, mentions")
          .eq("chat_id", chatId)
          .order("created_at", { ascending: false }).order("id", { ascending: false })
          .limit(500);

        if (error) throw error;
        if (!mounted) return;

        const list = Array.isArray(data) ? data.reverse() : [];
        setMessages(list);

        const senderIds = Array.from(new Set(list.map((m) => m.sender_profile_id).filter(Boolean)));
        if (senderIds.length) {
          const { data: pData } = await supabase
            .from("v_user_profile_public")
            .select("profile_id, name, avatar_url")
            .in("profile_id", senderIds);

          if (Array.isArray(pData)) {
            const mp = {};
            for (const p of pData) mp[p.profile_id] = p;
            if (mounted) setProfilesMap(mp);
          }
        }
      } catch (e) {
        if (mounted) setError(e?.message || t('s4.agency.chat.errors.loadMessages'));
      }
    };

    load();
    const onVisible = () => { if (!document.hidden) load(); };
    window.addEventListener('focus', onVisible);
    const timer = setInterval(onVisible, 15000);
    return () => { mounted = false; clearInterval(timer); window.removeEventListener('focus', onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  useEffect(() => {
    let cancelled = false;
    const missing = [...new Set(messages.map(m => m.reply_to_message_id).filter(id => id && !messages.some(m => m.id === id)))];
    if (missing.length) {
      supabase
        .from('agency_messages')
        .select('id, content, content_type, deleted_at, sender_profile_id')
        .eq('chat_id', chatId)
        .in('id', missing)
        .then(({ data }) => {
          if (!cancelled && data) setReplyMap(Object.fromEntries(data.map(m => [m.id, m])));
        });
    }
    return () => { cancelled = true; };
  }, [messages, chatId]);

  useEffect(() => {
    if (!canSend && recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
      setIsRecording(false);
    }
  }, [canSend]);

  useEffect(() => () => {
    try { recorderRef.current?.stream?.getTracks().forEach(track => track.stop()); } catch {}
  }, []);

  // 4) Realtime: INSERT + UPDATE
  useEffect(() => {
    if (!chatId) return;

    const channel = supabase
      .channel(`agency_chat_${chatId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "agency_messages", filter: `chat_id=eq.${chatId}` },
        async (payload) => {
          const row = payload.new;
          setMessages((prev) => (prev.some((x) => x.id === row.id) ? prev : [...prev, row]));

          const sid = row?.sender_profile_id;
          if (sid && !profilesMap[sid]) {
            const { data } = await supabase
              .from("v_user_profile_public")
              .select("profile_id, name, avatar_url")
              .eq("profile_id", sid)
              .maybeSingle();
            if (data) setProfilesMap((p) => ({ ...p, [sid]: data }));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "agency_messages", filter: `chat_id=eq.${chatId}` },
        (payload) => {
          const row = payload.new;
          setMessages((prev) => prev.map((m) => (m.id === row.id ? row : m)));
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  // Auto scroll
  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length]);

  const canDeleteMessage = m => mayDelete(context.data, m, myProfileId);

  const sendText = async () => {
    try {
      const msg = (text || "").trim();
      if (!msg || !chatId || !canSend || sending) return;
      if (!myProfileId) throw new Error(t('s4.agency.chat.errors.missingProfileId'));

      setSending(true);
      setError("");

      const activeMentions = selectedMentions.filter(m => msg.includes(`@${m.name || m.profile_id}`));
      const { data: sent, error } = await supabase.from("agency_messages").insert({
        chat_id: chatId,
        sender_profile_id: myProfileId,
        content_type: "text",
        content: msg,
        attachment_url: null,
        reply_to_message_id: replyTo?.id || null,
        mentions_profile_ids: activeMentions.map(m => m.profile_id),
        mentions: activeMentions.map(m => ({ profile_id: m.profile_id, name: m.name })),
      }).select().single();

      if (error) throw error;
      setMessages(previous => previous.some(m => m.id === sent.id) ? previous : [...previous, sent]);
      setText("");
      setReplyTo(null);
      setSelectedMentions([]);
      setEmojiOpen(false);
    } catch (e) {
      setError(familyChatError(e, t('s4.agency.chat.errors.sendFailed')));
      context.refresh();
    } finally {
      setSending(false);
    }
  };

  const sendFile = async (file) => {
    try {
      if (!file || !chatId || !canSend) return;
      if (!myProfileId) throw new Error(t('s4.agency.chat.errors.missingProfileId'));

      setUploading(true);
      setError("");

      const bucket = "agency_attachments";
      const ext = (file.name || "file").split(".").pop();
      const safeExt = ext ? ext.toLowerCase() : "bin";
      const path = `agency/${chatId}/${Date.now()}_${Math.random().toString(16).slice(2)}.${safeExt}`;

      const up = await supabase.storage.from(bucket).upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type || "application/octet-stream",
      });
      if (up.error) throw up.error;

      const pub = supabase.storage.from(bucket).getPublicUrl(path);
      const url = pub?.data?.publicUrl;
      if (!url) throw new Error(t('s4.agency.chat.errors.publicUrlFailed'));

      const ctype = guessType(file);

      if (ctype === "image") {
        const { error } = await supabase.from("agency_messages").insert({
          chat_id: chatId,
          sender_profile_id: myProfileId,
          content_type: "image",
          content: null,
          attachment_url: url,
          reply_to_message_id: replyTo?.id || null,
        });
        if (error) throw error;
        setReplyTo(null);
        return;
      }

      const res = await insertMessageWithTypeFallback(
        { chat_id: chatId, sender_profile_id: myProfileId, content: null, attachment_url: url, reply_to_message_id: replyTo?.id || null },
        ctype,
        "voice"
      );

      if (!res.ok) throw res.error;
      setReplyTo(null);
    } catch (e) {
      setError(familyChatError(e, t('s4.agency.chat.errors.attachmentFailed')));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const deleteMessage = async (messageId) => {
    try {
      setError("");
      const r = await supabase.rpc("delete_agency_message", { p_message_id: messageId });
      if (r.error) throw r.error;

      if (r.data?.success !== true) {
        throw new Error(r.data?.error || t('s4.agency.chat.errors.deleteFailedShort'));
      }
      setMessages(previous => previous.map(m => m.id === messageId ? { ...m, deleted_at: new Date().toISOString() } : m));
      setReplyTo(previous => previous?.id === messageId ? null : previous);
    } catch (e) {
      setError(familyChatError(e, t('s4.agency.chat.errors.deleteFailed')));
    }
  };

  const startRecording = async () => {
    if (!canSend) return;
    try {
      setError("");
      setVoiceBlob(null);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);

      recorderRef.current = rec;
      chunksRef.current = [];

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        try { stream.getTracks().forEach((tr) => tr.stop()); } catch {}
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setVoiceBlob(blob);
      };

      rec.start();
      setIsRecording(true);
      setEmojiOpen(false);
    } catch {
      setError(t('s4.agency.chat.errors.micDenied'));
    }
  };

  const stopRecording = () => {
    try { recorderRef.current?.stop(); } catch {}
    setIsRecording(false);
  };

  const cancelVoice = () => {
    setIsRecording(false);
    setVoiceBlob(null);
    chunksRef.current = [];
    try { recorderRef.current?.stop(); } catch {}
  };

  const sendVoice = async () => {
    try {
      if (!voiceBlob || !chatId || !canSend) return;
      if (!myProfileId) throw new Error(t('s4.agency.chat.errors.missingProfileId'));

      setUploading(true);
      setError("");

      const bucket = "agency_attachments";
      const file = new File([voiceBlob], `voice_${Date.now()}.webm`, {
        type: voiceBlob.type || "audio/webm",
      });

      const path = `agency/${chatId}/voice_${Date.now()}_${Math.random().toString(16).slice(2)}.webm`;

      const up = await supabase.storage.from(bucket).upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

      if (up.error) throw up.error;

      const pub = supabase.storage.from(bucket).getPublicUrl(path);
      const url = pub?.data?.publicUrl;
      if (!url) throw new Error(t('s4.agency.chat.errors.publicUrlFailed'));

      const res = await insertMessageWithTypeFallback(
        { chat_id: chatId, sender_profile_id: myProfileId, content: null, attachment_url: url, reply_to_message_id: replyTo?.id || null },
        "audio",
        "voice"
      );
      if (!res.ok) throw res.error;

      setVoiceBlob(null);
      setReplyTo(null);
      chunksRef.current = [];
    } catch (e) {
      setError(familyChatError(e, t('s4.agency.chat.errors.voiceFailed')));
    } finally {
      setUploading(false);
    }
  };

  const addEmoji = (em) => setText((prev) => (prev || "") + em);

  if (loading) {
    return (
      <div dir={i18n.dir()} className={embedded ? "" : "bg-white rounded-2xl shadow-lg p-6"}>
        <div className="flex items-center gap-2 text-gray-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('s4.agency.chat.loadingChat')}
        </div>
      </div>
    );
  }

  if (!chatId) {
    return (
      <div dir={i18n.dir()} className={embedded ? "" : "bg-white rounded-2xl shadow-lg p-6"}>
        <div className="text-sm text-gray-600">
          {error || t('s4.agency.chat.notAvailableYet')}
        </div>
      </div>
    );
  }

  return (
    <div
      dir={i18n.dir()}
      className={
        fullHeight
          ? "flex-1 min-h-0 flex flex-col bg-white dark:bg-slate-950"
          : embedded
          ? ""
          : "bg-white rounded-2xl shadow-lg p-6"
      }
    >
      {error ? <div className="px-3 pt-2 text-xs text-red-600 whitespace-pre-line shrink-0">{error}</div> : null}

      {/* Compact Chat Mode Toggle Bar */}
      <div className={`shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 ${fullHeight ? "" : "mb-3 rounded-xl border"}`}>
        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
          {context.data?.moderators_only
            ? t('s4.familyCore.management.moderatorsOnly')
            : t('s4.familyCore.management.everyoneCanChat')}
        </span>
        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/50 shrink-0"
        >
          <Settings2 className="w-3.5 h-3.5" />
          {isAr ? 'إعدادات' : 'Settings'}
        </button>
      </div>
      {settingsOpen && (
        <div className="shrink-0 p-3 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <FamilyChatMode context={context.data} refresh={context.refresh} />
        </div>
      )}
      {context.error && (
        <div role="alert" className="shrink-0 px-3 py-1.5 text-xs text-red-700">
          {context.error}{' '}
          <button type="button" onClick={context.refresh} className="underline">
            {t('s4.agency.chat.retry')}
          </button>
        </div>
      )}
      <div className={fullHeight ? "flex-1 min-h-0 flex flex-col overflow-hidden" : "border rounded-xl overflow-hidden"}>
        <FamilyMeetingAnnouncements family={family} />

        <div
          ref={listRef}
          className={
            fullHeight
              ? "flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 bg-gray-50 dark:bg-slate-950 space-y-3"
              : "h-[60vh] overflow-y-auto p-4 bg-gray-50 space-y-3"
          }
        >
          {messages.length === 0 ? (
            <div className="text-sm text-gray-500">{t('s4.agency.chat.noMessages')}</div>
          ) : (
            messages.map((m) => {
              const sp = profilesMap?.[m.sender_profile_id];
              const name = sp?.name || `#${m.sender_profile_id}`;
              const avatar = sp?.avatar_url || DEFAULT_AVATAR;
              const isMine = myProfileId && m.sender_profile_id === myProfileId;

              const senderRole = context.data?.members.find(member => String(member.profile_id) === String(m.sender_profile_id))?.role;
              const parent = messages.find(message => message.id === m.reply_to_message_id) || replyMap[m.reply_to_message_id];

              const looksAudio =
                m.attachment_url &&
                (m.content_type === "audio" || m.content_type === "voice" || isAudioUrl(m.attachment_url));

              return (
                <FamilyActivitySeen key={m.id} activityKey={`message:${m.id}`} className={`flex gap-3 ${isMine ? "justify-end" : ""}`}>
                  {!isMine && (
                    <img
                      src={avatar}
                      alt={name}
                      className="w-9 h-9 rounded-full object-cover bg-white border"
                      onError={(e) => (e.currentTarget.src = DEFAULT_AVATAR)}
                    />
                  )}

                  <div className={`min-w-0 max-w-[82%] ${isMine ? "text-end" : ""}`}>
                    <div className="text-xs text-gray-500 mb-1 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        {!isMine ? <span className="font-semibold text-gray-700">{name}</span> : t('s4.agency.chat.you')}
                        {senderRole === 'leader' && <FamilyLeaderBadge agencyType={family?.agencyType} />}
                        {senderRole === 'moderator' && <FamilyModeratorBadge />}
                        <span className="mx-2">•</span>
                        <span>{fmtTime(m.created_at, locale)}</span>
                      </div>

                      {!m.deleted_at && canSend && (
                        <button
                          type="button"
                          aria-label={t('s4.agency.chat.replyToUser', { name })}
                          onClick={() => { setReplyTo(m); composerRef.current?.focus(); }}
                          className="inline-flex items-center gap-1 min-h-[32px]"
                        >
                          <Reply size={14} />
                          {t('s4.agency.chat.reply')}
                        </button>
                      )}
                      {canDeleteMessage(m) && !m.deleted_at ? (
                        <button
                          type="button"
                          onClick={() => deleteMessage(m.id)}
                          className="text-xs text-red-600 hover:text-red-700 inline-flex items-center gap-1"
                          title={t('s4.agency.chat.delete')}
                          disabled={permLoading}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t('s4.agency.chat.delete')}
                        </button>
                      ) : null}
                    </div>

                    <div className="rounded-2xl px-4 py-3 bg-white border break-words">
                      {!m.deleted_at && m.reply_to_message_id && (
                        <blockquote className="mb-2 border-s-2 border-stone-300 ps-2 text-start text-xs text-stone-500">
                          <strong>{t('s4.agency.chat.reply')}</strong>
                          <p>{replyPreview(parent)}</p>
                        </blockquote>
                      )}
                      {m.deleted_at ? (
                        <div className="text-sm italic text-gray-400">{t('s4.agency.chat.messageDeleted')}</div>
                      ) : (
                        <>
                          {m.content_type === "text" && (
                            <div className="text-sm whitespace-pre-wrap">{m.content}</div>
                          )}
                          {Array.isArray(m.mentions) && m.mentions.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2 text-xs text-indigo-700">
                              {m.mentions
                                .filter(person => m.mentions_profile_ids?.includes(person.profile_id))
                                .map(person => (
                                  <a key={person.profile_id} href={`/user/${person.profile_id}`}>
                                    @{person.name || person.profile_id}
                                  </a>
                                ))}
                            </div>
                          )}

                          {m.attachment_url ? (
                            <div className="text-sm mt-1">
                              {isImageAttachment(m) ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLightboxZoomed(false);
                                    setLightboxImage({
                                      url: m.attachment_url,
                                      name: fileNameFromUrl(m.attachment_url, t('s4.agency.chat.attachmentAlt')),
                                    });
                                  }}
                                  className="block overflow-hidden rounded-lg border cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-indigo-400"
                                >
                                  <img
                                    src={m.attachment_url}
                                    alt={t('s4.agency.chat.attachmentAlt')}
                                    loading="lazy"
                                    className="max-h-64 w-auto object-cover"
                                  />
                                </button>
                              ) : looksAudio ? (
                                <audio controls src={m.attachment_url} className="w-full" />
                              ) : (
                                <a
                                  href={m.attachment_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-800 max-w-full"
                                >
                                  <FileText className="w-4 h-4 shrink-0" />
                                  <span className="truncate">{fileNameFromUrl(m.attachment_url, t('s4.agency.chat.openFile'))}</span>
                                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75" />
                                </a>
                              )}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>

                  {isMine && (
                    <img
                      src={avatar}
                      alt={name}
                      className="w-9 h-9 rounded-full object-cover bg-white border"
                      onError={(e) => (e.currentTarget.src = DEFAULT_AVATAR)}
                    />
                  )}
                </FamilyActivitySeen>
              );
            })
          )}
        </div>

        {emojiOpen && (
          <div className="p-3 bg-white border-t">
            <div className="grid grid-cols-6 sm:grid-cols-10 gap-1">
              {EMOJI_LIST.map((em) => (
                <button
                  type="button"
                  key={em}
                  onClick={() => addEmoji(em)}
                  className="h-9 w-9 rounded-lg hover:bg-gray-100 text-lg"
                  title={em}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        )}

        {voiceBlob && (
          <div className="shrink-0 p-2.5 bg-white dark:bg-slate-900 border-t flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <audio controls src={voicePreviewUrl || undefined} className="w-full sm:flex-1 h-9" />
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={cancelVoice} disabled={uploading} className="flex-1">
                {t('s4.agency.chat.cancel')}
              </Button>
              <Button size="sm" onClick={sendVoice} disabled={!canSend || uploading} className="flex-1">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : t('s4.agency.chat.sendVoice')}
              </Button>
            </div>
          </div>
        )}

        {replyTo && (
          <div className="border-t bg-stone-50 p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold">
                {t('s4.agency.chat.replyingTo', {
                  name: profilesMap[replyTo.sender_profile_id]?.name || t('s4.agency.chat.aMember'),
                })}
              </p>
              <p className="text-sm truncate">
                {replyPreview(messages.find(m => m.id === replyTo.id) || replyTo)}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('s4.agency.chat.cancelReply')}
              onClick={() => setReplyTo(null)}
            >
              <X size={18} />
            </button>
          </div>
        )}

        {!canSend && (
          <p role="status" className="p-3 text-sm text-stone-600">
            {context.loading
              ? t('s4.agency.chat.checkingRoles')
              : context.data?.moderators_only
                ? t('s4.agency.chat.moderatorsOnlyNotice')
                : t('s4.agency.chat.errors.familyAccessUnavailable')}
          </p>
        )}

        <div className="shrink-0 px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-col gap-1.5">
            {suggestions.length > 0 && (
              <ul
                id="family-mentions"
                role="listbox"
                aria-label={t('s4.agency.chat.mentionMemberAria')}
                className="max-h-40 overflow-y-auto rounded-lg border bg-white dark:bg-slate-900"
              >
                {suggestions.map((member, index) => (
                  <li key={member.profile_id} id={`family-mention-${index}`} role="option" aria-selected={index === mentionIndex}>
                    <button
                      type="button"
                      className={`w-full text-start p-2 rounded-lg text-xs ${index === mentionIndex ? 'bg-stone-100 dark:bg-slate-800' : ''}`}
                      onClick={() => selectMention(member)}
                    >
                      {member.name} <small>#{member.profile_id}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Single-line WhatsApp/Telegram-style composer */}
            <div className="flex items-center gap-1.5">
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                accept="image/*,audio/*,.pdf,.doc,.docx,.zip,.rar,.txt"
                onChange={(e) => sendFile(e.target.files?.[0])}
              />
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-full"
                onClick={() => fileRef.current?.click()}
                disabled={!canSend || sending || uploading || isRecording}
                title={t('s4.agency.chat.attach')}
              >
                <Paperclip className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-full"
                onClick={() => setEmojiOpen((v) => !v)}
                disabled={!canSend || sending || uploading || isRecording}
                title={t('s4.agency.chat.emojis')}
              >
                <Smile className="h-4 w-4" />
              </Button>

              <Input
                ref={composerRef}
                role="combobox"
                aria-label={t('s4.agency.chat.messageInputAria')}
                aria-autocomplete="list"
                aria-controls="family-mentions"
                aria-expanded={suggestions.length > 0}
                aria-activedescendant={suggestions.length ? `family-mention-${Math.min(mentionIndex, suggestions.length - 1)}` : undefined}
                maxLength={4000}
                value={text}
                onChange={(e) => { setText(e.target.value); setMentionOpen(true); setMentionIndex(0); }}
                placeholder={t('s4.agency.chat.messagePlaceholder')}
                onFocus={() => {
                  setEmojiOpen(false);
                  const scrollBottom = () => {
                    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
                  };
                  setTimeout(scrollBottom, 120);
                  setTimeout(scrollBottom, 350);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (suggestions.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
                    e.preventDefault();
                    setMentionIndex(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length);
                  }
                  if (e.key === 'Escape') setMentionOpen(false);
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (suggestions.length) selectMention(suggestions[Math.min(mentionIndex, suggestions.length - 1)]);
                    else sendText();
                  }
                }}
                disabled={!canSend || sending || uploading || isRecording}
                className="flex-1 min-w-0 h-10 rounded-full px-3.5 text-sm bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
              />

              {isRecording ? (
                <Button
                  variant="destructive"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-full"
                  onClick={stopRecording}
                  disabled={uploading}
                  title={t('s4.agency.chat.stop')}
                >
                  <Square className="h-4 w-4" />
                </Button>
              ) : (text || '').trim() ? (
                <Button
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={sendText}
                  disabled={!canSend || sending || uploading}
                  title={t('s4.agency.chat.send')}
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-full"
                  onClick={startRecording}
                  disabled={!canSend || sending || uploading}
                  title={t('s4.agency.chat.record')}
                >
                  <Mic className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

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
