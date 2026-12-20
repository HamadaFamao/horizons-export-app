import useCosmeticAppearance from '@/features/inventory/useCosmeticAppearance';
import { CosmeticAvatar, CosmeticBadge, bubbleStyle } from '@/features/inventory/CosmeticAppearance';
import { readInteractionStatus, startInteractionRefresh } from '@/lib/interactionRefresh';
import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import SharedMessageText from '@/components/SharedMessageText';
import CompactGiftIcon from '@/components/CompactGiftIcon';
import { messagePreview, parseGiftMessagePayload } from '@/lib/messagePreview';
import SharedContentCard from '@/components/SharedContentCard';
import BusinessPageEmbedCard from '@/components/business/BusinessPageEmbedCard';
import { sharedContent, messageAttachment, mergeMessage } from '@/lib/sharedContent';
import {
  readShareAttempt,
  createShareAttempt,
  clearShareAttempt,
  deliverSharedMessage,
} from '@/lib/sharedMessageDelivery';
import { recordShare } from '@/lib/postsService';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useLastSeenUpdate } from '@/hooks/useLastSeenUpdate';
import {
  loadThreadMessages,
  markMessagesAsSeen,
  deleteMessageForUser,
  getUserRole,
  getOrCreateThread,
} from '@/lib/messageUtils';
import { getThreadDmState, respondToDmRequest } from '@/lib/messagingUtils';
import {
  CHAT_ATTACHMENTS_BUCKET,
  encodeChatAttachmentBody,
  formatFileSize,
  parseChatAttachmentBody,
  sanitizeAttachmentFilename,
  validateChatAttachmentFile,
} from '@/lib/chatAttachments';
import { sendGiftSecure } from '@/lib/sendGiftSecure';
import { handleGiftSendSuccess, handleGiftSendError } from '@/lib/giftUIHelpers';
import { getEmojiFromMessage, shouldTriggerBurst } from '@/lib/emojiUtils';
import {
  shouldChatBeUnlocked,
  getTimeUntilLock,
  formatTimeRemaining,
  formatOpenUntilTime,
} from '@/lib/chatLockUtils';
import ChatGiftModal from '@/components/ChatGiftModal';
import ImprovedEmojiPicker from '@/components/ImprovedEmojiPicker';
import EmojiBurst from '@/components/EmojiBurst';
import UserAvatar from '@/components/UserAvatar';
import TypingIndicator from '@/components/TypingIndicator';
import OnlineStatus from '@/components/OnlineStatus';
import ReportModal from '@/components/ReportModal';
import {
  Loader2,
  ArrowLeft,
  Send,
  MoreVertical,
  Trash2,
  Paperclip,
  FileText,
  Download,
  X,
  Check,
  Coins,
  ShieldCheck,
} from 'lucide-react';
import { getVipInfo } from '@/utils/vip';
import { getStaffPresentation } from '@/lib/staffPresentation';
import StaffIdentityBadge from '@/components/StaffIdentityBadge';

// ─── Timestamp formatter ───────────────────────────────────────────────────
const formatMessageTimestamp = (dateString, t, locale) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const msgDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const timeStr = date.toLocaleTimeString(locale || [], {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (msgDate.getTime() === today.getTime()) return timeStr;
  if (msgDate.getTime() === yesterday.getTime()) {
    return t('s2.chatPage.yesterdayAt', { time: timeStr });
  }
  return (
    date.toLocaleDateString(locale || [], {
      day: 'numeric',
      month: 'short',
      year: msgDate.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    }) + ` ${timeStr}`
  );
};

// ─── MessageItem ───────────────────────────────────────────────────────────
const MessageItem = ({
  message,
  currentUser,
  senderName,
  userRole,
  onDelete,
  setContextMenu,
  contextMenu,
  setEmojiBurst,
  cosmeticAppearance,
  onPreviewImage,
}) => {
  const { t, i18n } = useTranslation();
  const attachment = messageAttachment(message);
  const chatFile = parseChatAttachmentBody(message.body);
  const isOwn = message.sender_id === currentUser?.id;
  const isVoiceMessage = message.body?.startsWith('VOICE_MESSAGE:');
  const voiceUrl = isVoiceMessage ? message.body.replace('VOICE_MESSAGE:', '') : null;
  const isGiftMessage =
    typeof message.body === 'string' && message.body.startsWith('SENT_GIFT_JSON:');
  const giftPayload = isGiftMessage ? parseGiftMessagePayload(message.body) : null;
  const giftLabel = isGiftMessage ? messagePreview(message.body) : null;
  const giftIcon = giftPayload?.iconUrl || null;
  const isArMsg = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const displayGiftName = giftPayload
    ? (isArMsg
        ? giftPayload.giftNameAr || giftPayload.giftNameEn || giftPayload.giftName
        : giftPayload.giftNameEn || giftPayload.giftNameAr || giftPayload.giftName)
    : giftLabel?.slice(3) || '';
  const emoji = isGiftMessage ? null : getEmojiFromMessage(message.body);
  const isEmojiMessage = emoji !== null;
  const messageRef = useRef(null);

  useEffect(() => {
    if (isEmojiMessage && shouldTriggerBurst(emoji)) {
      const timer = setTimeout(() => {
        if (messageRef.current) {
          const rect = messageRef.current.getBoundingClientRect();
          setEmojiBurst({ x: rect.left + rect.width / 2, y: rect.top, key: message.id });
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isEmojiMessage, emoji, message.id, setEmojiBurst]);

  const deleteFlag =
    userRole === 'user_a' ? 'deleted_for_user_a' : 'deleted_for_user_b';
  if (message[deleteFlag]) return null;

  // Uploaded image / file attachment
  if (chatFile) {
    return (
      <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'} mb-3 group`}>
        <div
          className={`max-w-[80%] sm:max-w-[65%] p-2 rounded-2xl shadow-sm ${
            isOwn
              ? 'bg-blue-600 text-white rounded-br-none'
              : 'bg-white text-gray-900 border border-gray-200 rounded-bl-none dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700'
          }`}
        >
          {chatFile.kind === 'image' ? (
            <button
              type="button"
              onClick={() => onPreviewImage?.(chatFile)}
              className="block overflow-hidden rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-300"
            >
              <img
                src={chatFile.url}
                alt={chatFile.name}
                loading="lazy"
                className="max-h-64 w-auto rounded-xl object-cover"
              />
            </button>
          ) : (
            <a
              href={chatFile.url}
              target="_blank"
              rel="noopener noreferrer"
              download={chatFile.name}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${
                isOwn
                  ? 'bg-white/15 hover:bg-white/25 text-white'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-900 dark:bg-slate-900 dark:hover:bg-slate-700 dark:text-slate-100'
              }`}
            >
              <FileText className="w-5 h-5 shrink-0" />
              <div className="min-w-0 flex-1 text-start">
                <div className="truncate text-xs font-bold">{chatFile.name}</div>
                {chatFile.size > 0 && (
                  <div className={`text-[10px] ${isOwn ? 'text-blue-100' : 'text-slate-500'}`}>
                    {formatFileSize(chatFile.size)}
                  </div>
                )}
              </div>
              <Download className="w-4 h-4 shrink-0 opacity-80" />
            </a>
          )}
          {chatFile.caption && (
            <p className="mt-1.5 px-1 text-sm break-words whitespace-pre-wrap leading-relaxed">
              {chatFile.caption}
            </p>
          )}
          <div
            className={`mt-1 px-1 flex items-center justify-end text-[10px] ${
              isOwn ? 'text-blue-100' : 'text-gray-400'
            }`}
          >
            {formatMessageTimestamp(message.created_at, t, i18n.language)}
          </div>
        </div>
      </div>
    );
  }

  // Voice message
  if (isVoiceMessage) {
    return (
      <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'} mb-3`}>
        <div
          className={`max-w-[75%] px-3 py-2 rounded-2xl ${
            isOwn
              ? 'bg-blue-500 rounded-br-none'
              : 'bg-white border rounded-bl-none shadow-sm'
          }`}
        >
          <div className="flex items-center gap-2 mb-1">
            <span className="text-lg">🎙️</span>
            <span
              className={`text-xs font-medium ${
                isOwn ? 'text-blue-100' : 'text-gray-500'
              }`}
            >
              {t('s2.chatPage.voiceMessage')}
            </span>
          </div>
          <audio src={voiceUrl} controls className="max-w-[200px] h-8" />
          <div
            className={`text-[10px] mt-1 ${
              isOwn ? 'text-blue-100' : 'text-gray-400'
            }`}
          >
            {formatMessageTimestamp(message.created_at, t, i18n.language)}
          </div>
        </div>
      </div>
    );
  }

  // Big emoji message
  if (isEmojiMessage) {
    return (
      <div
        ref={messageRef}
        className={`flex ${isOwn ? 'justify-end' : 'justify-start'} mb-6 group`}
      >
        <div className="flex flex-col items-center gap-1 relative">
          <div
            className={`w-24 h-24 flex items-center justify-center rounded-2xl shadow-md ${
              isOwn
                ? 'bg-blue-100 border-2 border-blue-300'
                : 'bg-white border-2 border-gray-100'
            }`}
            style={{
              animation: 'emoji-pop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
            }}
          >
            <span className="text-6xl select-none">{emoji}</span>
          </div>
          <p className="text-xs text-gray-400">
            {formatMessageTimestamp(message.created_at, t, i18n.language)}
          </p>
          <button
            type="button"
            aria-label={t('s2.chatPage.messageOptionsAria')}
            onClick={(e) => {
              e.stopPropagation();
              setContextMenu(
                contextMenu?.messageId === message.id
                  ? null
                  : { messageId: message.id }
              );
            }}
            className="absolute top-0 -end-6 opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-gray-100 rounded text-gray-500"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
          {contextMenu?.messageId === message.id && (
            <div className="absolute top-6 -end-32 bg-white border border-gray-200 rounded-lg shadow-xl z-20 min-w-[140px] overflow-hidden">
              <button
                type="button"
                onClick={() => onDelete(message.id)}
                className="w-full text-start px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
              >
                <Trash2 className="w-3 h-3" /> {t('s2.chatPage.deleteForMe')}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Normal text message
  return (
    <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'} mb-3 group`}>
      <div
        {...bubbleStyle(cosmeticAppearance)}
        className={`max-w-[80%] px-4 py-2 rounded-2xl relative shadow-sm ${
          isOwn
            ? 'bg-blue-500 text-white rounded-br-none'
            : 'bg-white text-gray-900 border border-gray-100 rounded-bl-none'
        }`}
      >
        <CosmeticBadge appearance={cosmeticAppearance} />
        {attachment ? (
          <>
            <SharedContentCard
              content={attachment.content}
              senderId={message.sender_id}
              senderName={senderName}
            />
            {attachment.text && (
              <p className="mt-2 text-sm break-words whitespace-pre-wrap">
                <SharedMessageText text={attachment.text} />
              </p>
            )}
          </>
        ) : isGiftMessage ? (
          <div
            data-testid="chat-gift-message-card"
            className={`flex items-center gap-3 min-w-[190px] rounded-xl p-2 border ${
              isOwn
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-amber-50/90 border-amber-200/90 text-slate-900 dark:bg-amber-950/35 dark:border-amber-700/50 dark:text-amber-50'
            }`}
            title={giftLabel}
          >
            <div
              className={`h-12 w-12 shrink-0 rounded-xl flex items-center justify-center p-1 shadow-xs border ${
                isOwn
                  ? 'bg-white/95 border-white/40'
                  : 'bg-white border-amber-200/80 dark:bg-slate-900 dark:border-amber-800/50'
              }`}
            >
              {giftIcon ? (
                <img
                  src={giftIcon}
                  alt={displayGiftName}
                  className="h-full w-full object-contain"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <CompactGiftIcon src={null} />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p
                className={`text-[10px] font-semibold uppercase tracking-wide ${
                  isOwn ? 'text-amber-100' : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {isOwn
                  ? isArMsg
                    ? 'أرسلت هدية'
                    : 'You sent a gift'
                  : isArMsg
                    ? 'أرسل لك هدية'
                    : 'Sent you a gift'}
              </p>
              <p className="text-sm font-extrabold truncate leading-tight">
                {displayGiftName}
              </p>
              {giftPayload?.cost > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isOwn
                      ? 'bg-amber-300/25 text-amber-100'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                  }`}
                >
                  <Coins className="h-3 w-3" />
                  <span>{giftPayload.cost.toLocaleString()}</span>
                </span>
              )}
            </div>
          </div>
        ) : (() => {
          const bizMatch = String(message.body || '').match(
            /(?:https?:\/\/(?:www\.)?getfamo\.com)?\/business\/([a-zA-Z0-9_-]{2,120})/i
          );
          return (
            <>
              <p className="text-sm break-words whitespace-pre-wrap leading-relaxed">
                <SharedMessageText text={message.body} />
              </p>
              {bizMatch && <BusinessPageEmbedCard slugOrId={bizMatch[1]} compact />}
            </>
          );
        })()}
        <div
          className={`cosmetic-message-meta flex items-center justify-between mt-1 gap-2 ${
            isOwn ? 'text-blue-100' : 'text-gray-400'
          }`}
        >
          <p className="text-[10px]">
            {formatMessageTimestamp(message.created_at, t, i18n.language)}
          </p>
          {isOwn && message.seen_at && (
            <span className="text-[10px]">{t('s2.chatPage.seenStatus')}</span>
          )}
          {isOwn && !message.seen_at && <span className="text-[10px]">✓</span>}
        </div>
        <button
          type="button"
          aria-label={t('s2.chatPage.messageOptionsAria')}
          onClick={(e) => {
            e.stopPropagation();
            setContextMenu(
              contextMenu?.messageId === message.id
                ? null
                : { messageId: message.id }
            );
          }}
          className={`absolute top-1 ${
            isOwn ? 'left-1' : 'right-1'
          } opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-black/10 rounded-full`}
        >
          <MoreVertical className="w-3 h-3" />
        </button>
        {contextMenu?.messageId === message.id && (
          <div
            className={`absolute top-6 ${
              isOwn ? 'left-0' : 'right-0'
            } bg-white border border-gray-200 rounded-lg shadow-xl z-20 min-w-[140px] overflow-hidden`}
          >
            <button
              type="button"
              onClick={() => onDelete(message.id)}
              className="w-full text-start px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
            >
              <Trash2 className="w-3 h-3" /> {t('s2.chatPage.deleteForMe')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── ChatPage ──────────────────────────────────────────────────────────────
export default function ChatPage() {
  const { threadId: routeParamId } = useParams();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const language = i18n.resolvedLanguage || i18n.language || 'en';

  const getSharedKindLabel = (kind) => {
    if (kind === 'post') return t('s2.chatPage.sharedKindPost');
    if (kind === 'room') return t('s2.chatPage.sharedKindRoom');
    if (kind === 'studio') return t('s2.chatPage.sharedKindPodcast');
    if (kind === 'profile') return t('s2.chatPage.sharedKindProfile');
    if (kind === 'live') return t('s2.chatPage.sharedKindLive');
    if (kind === 'business') return t('phase7.business_share.kind_label', { defaultValue: 'Business Page' });
    return t('s2.chatPage.sharedKindContent');
  };

  useLastSeenUpdate(currentUser?.id);

  // ── State ──────────────────────────────────────────────────────────────
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [otherUser, setOtherUser] = useState(null);
  const [otherUserLastSeen, setOtherUserLastSeen] = useState(null);
  const sharedLocation = useLocation();
  const appliedShare = useRef(null);
  const [pendingContentShare, setPendingContentShare] = useState(null);
  const sendInFlight = useRef(false);
  const [deliveryUncertain, setDeliveryUncertain] = useState(false);
  const currentRoute = useRef(routeParamId);
  currentRoute.current = routeParamId;
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    setPendingContentShare(null);
    setInputValue('');
    setDeliveryUncertain(false);
  }, [routeParamId]);

  useEffect(() => {
    const share = sharedLocation.state?.contentShare;
    if (
      !share ||
      share.recipient !== routeParamId ||
      appliedShare.current === sharedLocation.key
    ) {
      return;
    }
    const content = sharedContent(share);
    if (!content) return;
    appliedShare.current = sharedLocation.key;
    setPendingContentShare(content);
    const rest = { ...sharedLocation.state };
    delete rest.contentShare;
    navigate(sharedLocation.pathname, { replace: true, state: rest });
  }, [
    sharedLocation.key,
    sharedLocation.state,
    sharedLocation.pathname,
    routeParamId,
    navigate,
  ]);

  useEffect(() => {
    const share = sharedLocation.state?.studioShare;
    if (
      !share ||
      !/^[0-9a-f-]{36}$/i.test(share.id) ||
      appliedShare.current === sharedLocation.key
    ) {
      return;
    }
    appliedShare.current = sharedLocation.key;
    setPendingContentShare(sharedContent({ kind: 'studio', id: share.id }));
  }, [sharedLocation.key, sharedLocation.state]);

  useEffect(() => {
    if (!thread?.id || !currentUser?.id) return;
    const attempt = readShareAttempt(currentUser.id, thread.id);
    if (attempt) {
      setPendingContentShare(attempt.content);
      setInputValue(attempt.text);
      setDeliveryUncertain(true);
    }
  }, [thread?.id, currentUser?.id]);

  const [isSending, setIsSending] = useState(false);
  const [isSendingGift, setIsSendingGift] = useState(false);
  const [showGiftModal, setShowGiftModal] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [, setWallet] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recipientId, setRecipientId] = useState(null);
  const [emojiBurst, setEmojiBurst] = useState(null);
  const [otherUserTyping, setOtherUserTyping] = useState(false);

  // Chat locking (general DM chat is now open for everyone; kept for backwards compatibility)
  const [, setIsChatUnlocked] = useState(true);
  const [, setUserIsVIP] = useState(false);
  const [, setTimeUntilLock] = useState(null);
  const [openUntil, setOpenUntil] = useState(null);
  const [, setTimeRemaining] = useState(null);
  const [, setOpenUntilLabel] = useState(null);
  const isChatUnlocked = true;

  // DM privacy & message request state (Option A)
  const [dmState, setDmState] = useState(null);
  const [respondingRequest, setRespondingRequest] = useState(false);

  // Image / File attachment state
  const [pendingUpload, setPendingUpload] = useState(null); // { file, kind, previewUrl }
  const [uploadingFile, setUploadingFile] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const fileInputRef = useRef(null);

  // Menu & clear
  const [showMenu, setShowMenu] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Block / Mute / DND
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedByOther, setBlockedByOther] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [otherUserDND, setOtherUserDND] = useState(true);

  // Voice recording
  const [isRecording, setIsRecording] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [sendingVoice, setSendingVoice] = useState(false);

  // ── Refs ───────────────────────────────────────────────────────────────
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const inputRef = useRef(null);
  const realtimeChannelRef = useRef(null);
  const typingChannelRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastTypingEventRef = useRef(0);
  const lastSeenRefreshIntervalRef = useRef(null);
  const threadRefreshIntervalRef = useRef(null);
  const countdownIntervalRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const [footerHeight, setFooterHeight] = useState(0);
  const footerRef = useRef(null);

  // ── Helpers ────────────────────────────────────────────────────────────
  const playNotificationSound = () => {
    if (isMuted) return;
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      oscillator.frequency.value = 800;
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(
        0.01,
        audioContext.currentTime + 0.1
      );
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.1);
    } catch {
      console.debug('Audio notification not available');
    }
  };

  const forceScrollToBottom = (behavior = 'auto') => {
    const el = messagesContainerRef.current;
    if (!el) return;

    const run = () => {
      el.scrollTo({
        top: el.scrollHeight + 9999,
        behavior,
      });
    };

    run();
    requestAnimationFrame(run);
    setTimeout(run, 50);
    setTimeout(run, 150);
    setTimeout(run, 350);
    setTimeout(run, 700);
  };

  // ── Effects ────────────────────────────────────────────────────────────

  useEffect(() => {
    try {
      if (window.navigator?.virtualKeyboard) {
        window.navigator.virtualKeyboard.overlaysContent = true;
      }
    } catch {
      /* ignore virtualKeyboard unsupported */
    }

    const footerEl = footerRef.current;
    if (!footerEl || typeof window === 'undefined') return;

    const updateFooterHeight = () => {
      const next = Math.ceil(footerEl.getBoundingClientRect().height || 0);
      setFooterHeight((prev) => (prev === next ? prev : next));
    };

    updateFooterHeight();

    let resizeObserver;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateFooterHeight);
      resizeObserver.observe(footerEl);
    }

    window.addEventListener('resize', updateFooterHeight);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateFooterHeight);
    };
  }, []);

  useEffect(() => {
    if (!loading && messages.length > 0) {
      forceScrollToBottom('auto');
    }
  }, [messages.length, loading, footerHeight]);

  // Countdown timer
  useEffect(() => {
    if (!openUntil) {
      setTimeRemaining(null);
      setOpenUntilLabel(null);
      return;
    }
    const update = () => {
      setTimeRemaining(formatTimeRemaining(openUntil));
      setOpenUntilLabel(formatOpenUntilTime(openUntil));
    };
    update();
    countdownIntervalRef.current = setInterval(update, 30000);
    return () => clearInterval(countdownIntervalRef.current);
  }, [openUntil]);

  // Load mute from localStorage when thread is ready
  useEffect(() => {
    if (!thread?.id) return;
    const muted = localStorage.getItem(`muted_thread_${thread.id}`) === 'true';
    setIsMuted(muted);
  }, [thread?.id]);

  // Close menu on outside click
  useEffect(() => {
    if (!showMenu) return;
    const close = () => setShowMenu(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [showMenu]);

  // Cleanup recording timer on unmount
  useEffect(() => {
    return () => clearInterval(recordingTimerRef.current);
  }, []);

  // ── Initial data load ──────────────────────────────────────────────────
  const fetchThreadData = async (threadId, userId) => {
    if (!threadId || !userId) return;
    try {
      const { data: threadData, error } = await supabase
        .from('threads')
        .select('open_until, user_a, user_b')
        .eq('id', threadId)
        .single();
      if (error) return;
      setThread((prev) => ({ ...prev, ...threadData }));
      setOpenUntil(threadData.open_until ? new Date(threadData.open_until) : null);
      const { data: profile } = await supabase
        .from('v_user_profile_with_wallet')
        .select('vip_until')
        .eq('id', userId)
        .single();
      const vipUntil = profile?.vip_until;
      setIsChatUnlocked(shouldChatBeUnlocked(threadData.open_until, vipUntil));
      setTimeUntilLock(getTimeUntilLock(threadData.open_until));
    } catch (err) {
      console.error('Exception fetching thread:', err);
    }
  };

  useEffect(() => {
    if (!currentUser?.id || !routeParamId) return;

    const initializeChat = async () => {
      try {
        setLoading(true);
        let threadData = null;
        let targetUserId = null;

        const { data: existingThread } = await supabase
          .from('threads')
          .select('*')
          .eq('id', routeParamId)
          .single();
        if (existingThread) {
          threadData = existingThread;
          targetUserId =
            existingThread.user_a === currentUser.id
              ? existingThread.user_b
              : existingThread.user_a;
        } else {
          targetUserId = routeParamId;
          const threadResult = await getOrCreateThread(currentUser.id, targetUserId);
          if (threadResult.status === 'error') {
            const { data: userCheck } = await supabase
              .from('v_user_profile_public')
              .select('id')
              .eq('id', targetUserId)
              .single();
            if (!userCheck) {
              toast({
                title: t('s2.chatPage.errorTitle'),
                description: t('s2.chatPage.chatNotFound'),
                variant: 'destructive',
              });
              navigate('/messages');
              return;
            }
          } else {
            threadData = threadResult.thread;
          }
        }

        setThread(threadData);
        setRecipientId(targetUserId);
        setOpenUntil(threadData?.open_until ? new Date(threadData.open_until) : null);

        // VIP
        const { data: userProfile } = await supabase
          .from('v_user_profile_with_wallet')
          .select('vip_until')
          .eq('id', currentUser.id)
          .single();
        const vipUntil = userProfile?.vip_until;
        if (vipUntil && new Date(vipUntil) > new Date()) setUserIsVIP(true);

        if (threadData) {
          const role = getUserRole(threadData, currentUser.id);
          setUserRole(role);
          setIsChatUnlocked(shouldChatBeUnlocked(threadData.open_until, vipUntil));
          setTimeUntilLock(getTimeUntilLock(threadData.open_until));

          const messagesResult = await loadThreadMessages(
            threadData.id,
            currentUser.id
          );
          if (messagesResult.status === 'ok') {
            setMessages(
              Array.isArray(messagesResult.messages) ? messagesResult.messages : []
            );
          }

          await markMessagesAsSeen(threadData.id, currentUser.id);

          // Clear unread badge
          await supabase
            .from('unread_messages')
            .update({ unread_count: 0 })
            .eq('user_id', currentUser.id)
            .eq('thread_id', threadData.id);

          // Load DM privacy / message request state
          try {
            const state = await getThreadDmState(threadData.id);
            setDmState(state);
          } catch {
            setDmState(null);
          }
        }

        // Other user profile
        const { data: userData } = await supabase
          .from('v_user_profile_public')
          .select(
            'id, name, avatar_url, age, last_seen, is_vip, vip_number, vip_until, public_badge'
          )
          .eq('id', targetUserId)
          .single();
        if (userData) {
          setOtherUser(userData);
          setOtherUserLastSeen(userData.last_seen);
        }

        // Wallet
        const { data: walletData } = await supabase
          .from('wallets')
          .select('coins, gems, level, xp')
          .eq('user_id', currentUser.id)
          .single();
        if (walletData) setWallet(walletData);

        // Block status
        const { data: iBlockedThem } = await supabase
          .from('blocks')
          .select('id')
          .eq('blocker', currentUser.id)
          .eq('blocked', targetUserId)
          .maybeSingle();
        setIsBlocked(!!iBlockedThem);

        const { data: theyBlockedMe } = await supabase
          .from('blocks')
          .select('id')
          .eq('blocker', targetUserId)
          .eq('blocked', currentUser.id)
          .maybeSingle();
        setBlockedByOther(!!theyBlockedMe);
      } catch (err) {
        console.error('Error initializing chat:', err);
        toast({
          title: t('s2.chatPage.errorTitle'),
          description: t('s2.chatPage.failedLoadChat'),
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    };

    initializeChat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, routeParamId, navigate, toast]);

  // Thread refresh interval
  useEffect(() => {
    if (!thread?.id || !currentUser?.id) return;
    threadRefreshIntervalRef.current = setInterval(
      () => fetchThreadData(thread.id, currentUser.id),
      30000
    );
    return () => clearInterval(threadRefreshIntervalRef.current);
  }, [thread?.id, currentUser?.id]);

  // Last seen refresh
  useEffect(() => {
    if (!recipientId) return;
    const refreshLastSeen = async () => {
      const { data } = await supabase
        .from('v_user_profile_public')
        .select('last_seen')
        .eq('id', recipientId)
        .single();
      if (data) setOtherUserLastSeen(data.last_seen);
    };
    refreshLastSeen();
    lastSeenRefreshIntervalRef.current = setInterval(refreshLastSeen, 20000);
    return () => clearInterval(lastSeenRefreshIntervalRef.current);
  }, [recipientId]);

  // Real-time: Messages
  useEffect(() => {
    if (!thread?.id || !currentUser?.id || !userRole) return;
    if (realtimeChannelRef.current) {
      supabase.removeChannel(realtimeChannelRef.current);
    }

    const channel = supabase
      .channel(`messages:${thread.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `thread_id=eq.${thread.id}`,
        },
        (payload) => {
          const newMessage = payload.new;
          const deleteFlag =
            userRole === 'user_a' ? 'deleted_for_user_a' : 'deleted_for_user_b';
          if (newMessage[deleteFlag]) return;
          setMessages((prev) => {
            if (!Array.isArray(prev)) return [newMessage];
            if (prev.some((msg) => String(msg.id) === String(newMessage.id))) {
              return prev;
            }
            if (newMessage.sender_id !== currentUser.id) playNotificationSound();
            setOtherUserTyping(false);
            return [...prev, newMessage].sort(
              (a, b) => new Date(a.created_at) - new Date(b.created_at)
            );
          });
          markMessagesAsSeen(thread.id, currentUser.id);
        }
      )
      .subscribe();

    realtimeChannelRef.current = channel;
    return () => {
      if (realtimeChannelRef.current) {
        supabase.removeChannel(realtimeChannelRef.current);
        realtimeChannelRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread?.id, currentUser?.id, userRole, isMuted]);

  // Real-time: Typing
  useEffect(() => {
    if (!thread?.id || !currentUser?.id) return;
    const channel = supabase
      .channel(`typing:${thread.id}`)
      .on('broadcast', { event: 'typing' }, (payload) => {
        if (payload.payload.userId !== currentUser.id) {
          setOtherUserTyping(payload.payload.isTyping);
        }
      })
      .subscribe();
    typingChannelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
      typingChannelRef.current = null;
    };
  }, [thread?.id, currentUser?.id]);

  // Real-time: Block changes
  useEffect(() => {
    if (!currentUser?.id || !recipientId) return;
    const channel = supabase
      .channel(`blocks_rt_${currentUser.id}_${recipientId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'blocks' },
        (payload) => {
          const row = payload.eventType === 'DELETE' ? payload.old : payload.new;
          if (!row) return;
          const isMyBlock =
            String(row.blocker) === String(currentUser.id) &&
            String(row.blocked) === String(recipientId);
          const isTheirBlock =
            String(row.blocker) === String(recipientId) &&
            String(row.blocked) === String(currentUser.id);
          if (isMyBlock) setIsBlocked(payload.eventType === 'INSERT');
          if (isTheirBlock) setBlockedByOther(payload.eventType === 'INSERT');
        }
      )
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [currentUser?.id, recipientId]);

  // Canonical interaction freshness only
  useEffect(() => {
    setOtherUserDND(true);
    if (!currentUser?.id || !recipientId || !thread?.id) return;
    if (routeParamId !== thread.id && routeParamId !== recipientId) return;
    return startInteractionRefresh({
      read: (signal) => readInteractionStatus(supabase, recipientId, signal),
      onValue: (available) => setOtherUserDND(!available),
    });
  }, [currentUser?.id, recipientId, thread?.id, routeParamId]);

  // ── Handlers ───────────────────────────────────────────────────────────
  const broadcastTypingStatus = (isTyping) => {
    if (!typingChannelRef.current || !thread?.id || !currentUser?.id) return;
    typingChannelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId: currentUser.id, isTyping },
    });
  };

  const handleInputChange = (e) => {
    const newValue = e.target.value;
    setInputValue(newValue);
    const now = Date.now();
    if (now - lastTypingEventRef.current > 300 && newValue.trim().length > 0) {
      broadcastTypingStatus(true);
      lastTypingEventRef.current = now;
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(
      () => broadcastTypingStatus(false),
      1000
    );
  };

  const handleInputClear = () => {
    setInputValue('');
    broadcastTypingStatus(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  };

  const appearanceMap = useCosmeticAppearance({
    surface: 'thread',
    contextId: thread?.id,
    targets: [currentUser?.id, recipientId],
    enabled:
      !isBlocked &&
      !blockedByOther &&
      (routeParamId === thread?.id || routeParamId === recipientId),
  });

  const handleAttachmentPick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const check = validateChatAttachmentFile(file);
    if (!check.ok) {
      const errMsg =
        check.error === 'file_too_large'
          ? isRtl
            ? 'الحد الأقصى لحجم الملف أو الصورة هو 15 ميجابايت.'
            : 'Maximum file size is 15 MB.'
          : isRtl
            ? 'نوع الملف غير مدعوم. يمكنك رفع صور أو PDF / Word / Excel / TXT / ZIP.'
            : 'Unsupported file type. Upload images or PDF / Word / Excel / TXT / ZIP.';
      toast({
        title: isRtl ? 'تعذر إرفاق الملف' : 'Attachment rejected',
        description: errMsg,
        variant: 'destructive',
      });
      return;
    }
    if (pendingUpload?.previewUrl) {
      URL.revokeObjectURL(pendingUpload.previewUrl);
    }
    setPendingUpload({
      file,
      kind: check.kind,
      previewUrl: check.kind === 'image' ? URL.createObjectURL(file) : null,
    });
  };

  const clearPendingUpload = () => {
    if (pendingUpload?.previewUrl) {
      URL.revokeObjectURL(pendingUpload.previewUrl);
    }
    setPendingUpload(null);
  };

  const handleRespondDmRequest = async (action) => {
    if (!thread?.id || respondingRequest) return;
    setRespondingRequest(true);
    try {
      await respondToDmRequest(thread.id, action);
      if (action === 'accept') {
        const nextState = await getThreadDmState(thread.id).catch(() => null);
        setDmState(
          nextState || {
            request_status: 'accepted',
            is_incoming_request: false,
            is_outgoing_request: false,
            is_rejected_for_me: false,
          }
        );
        toast({
          title: isRtl ? 'تم قبول طلب المراسلة' : 'Message request accepted',
        });
      } else {
        toast({
          title: isRtl ? 'تم رفض طلب المراسلة' : 'Message request declined',
        });
        navigate('/messages', { replace: true });
      }
    } catch (err) {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setRespondingRequest(false);
    }
  };

  const handleSendMessage = async () => {
    const trimmedInput = inputValue.trim();
    if (
      sendInFlight.current ||
      (!trimmedInput && !pendingContentShare && !pendingUpload) ||
      !thread?.id ||
      !currentUser?.id
    ) {
      return;
    }

    if (dmState?.is_rejected_for_me) {
      toast({
        title: isRtl ? 'لا يمكن الإرسال' : 'Cannot send message',
        description: isRtl
          ? 'تم رفض طلب المراسلة من هذا المستخدم.'
          : 'This user declined your message request.',
        variant: 'destructive',
      });
      return;
    }

    if (isBlocked) {
      toast({
        title: t('s2.chatPage.cannotSendTitle'),
        description: t('s2.chatPage.youBlockedUserDesc'),
        variant: 'destructive',
      });
      return;
    }
    if (blockedByOther) {
      toast({
        title: t('s2.chatPage.cannotSendTitle'),
        description: t('s2.chatPage.cannotMessagePersonDesc'),
        variant: 'destructive',
      });
      return;
    }
    if (otherUserDND) {
      toast({
        title: t('s2.chatPage.cannotSendTitle'),
        description: t('s2.chatPage.userNotAcceptingMessages', {
          name: otherUser?.name,
        }),
        variant: 'destructive',
      });
      return;
    }

    sendInFlight.current = true;
    setIsSending(true);
    const route = routeParamId;
    const sharedItemToRecord = pendingContentShare;
    const uploadToSend = pendingUpload;
    let savedMessage;
    try {
      if (uploadToSend?.file) {
        setUploadingFile(true);
        const safeName = sanitizeAttachmentFilename(uploadToSend.file.name);
        const storagePath = `${currentUser.id}/${thread.id}/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from(CHAT_ATTACHMENTS_BUCKET)
          .upload(storagePath, uploadToSend.file, {
            contentType: uploadToSend.file.type || undefined,
            upsert: false,
          });
        if (uploadErr) throw uploadErr;
        const { data: pubData } = supabase.storage
          .from(CHAT_ATTACHMENTS_BUCKET)
          .getPublicUrl(storagePath);
        const body = encodeChatAttachmentBody({
          kind: uploadToSend.kind,
          url: pubData.publicUrl,
          name: uploadToSend.file.name,
          size: uploadToSend.file.size,
          mime: uploadToSend.file.type || '',
          caption: trimmedInput,
        });
        const { data, error } = await supabase
          .from('messages')
          .insert({
            thread_id: thread.id,
            sender_id: currentUser.id,
            body,
            created_at: new Date().toISOString(),
          })
          .select()
          .single();
        if (error) throw error;
        savedMessage = data;
      } else if (sharedItemToRecord) {
        const attempt = createShareAttempt(
          currentUser.id,
          thread.id,
          sharedItemToRecord,
          trimmedInput
        );
        savedMessage = await deliverSharedMessage(
          supabase,
          currentUser.id,
          thread.id,
          attempt
        );
        clearShareAttempt(currentUser.id, thread.id);
      } else {
        const { data, error } = await supabase
          .from('messages')
          .insert({
            thread_id: thread.id,
            sender_id: currentUser.id,
            body: trimmedInput,
            created_at: new Date().toISOString(),
          })
          .select()
          .single();
        if (error) throw error;
        savedMessage = data;
      }
      if (thread?.id && (!dmState || dmState.request_status !== 'accepted')) {
        void getThreadDmState(thread.id).then((st) => st && setDmState(st)).catch(() => {});
      }
    } catch (err) {
      if (sharedItemToRecord && !err.deliveryUncertain) {
        clearShareAttempt(currentUser.id, thread.id);
      }
      setDeliveryUncertain(Boolean(sharedItemToRecord && err.deliveryUncertain));
      const errRaw = String(err?.message || '');
      const desc = errRaw.includes('recipient_do_not_disturb')
        ? t('s2.chatPage.userNotAcceptingMessages', { name: otherUser?.name })
        : errRaw.includes('dm_request_rejected')
          ? isRtl
            ? 'تم رفض طلب المراسلة من هذا المستخدم.'
            : 'This user declined your message request.'
          : sharedItemToRecord
            ? err.message || t('s2.chatPage.deliveryUnconfirmedDesc')
            : errRaw || t('s2.chatPage.deliveryUnconfirmedDesc');
      toast({
        title: sharedItemToRecord
          ? t('s2.chatPage.shareStatusTitle')
          : t('s2.chatPage.messageStatusTitle'),
        description: desc,
        variant: 'destructive',
      });
    } finally {
      sendInFlight.current = false;
      setIsSending(false);
      setUploadingFile(false);
    }

    if (savedMessage && sharedItemToRecord) {
      if (
        (sharedItemToRecord.kind === 'post' || sharedItemToRecord.kind === 'moment') &&
        sharedItemToRecord.id
      ) {
        void recordShare(sharedItemToRecord.id).then((res) => {
          if (
            res?.success &&
            res.count != null &&
            Number.isFinite(Number(res.count)) &&
            typeof window !== 'undefined'
          ) {
            window.dispatchEvent(
              new CustomEvent('famo-post-shared', {
                detail: { postId: Number(sharedItemToRecord.id), count: Number(res.count) },
              })
            );
          }
        });
      }
    }

    if (savedMessage && currentRoute.current === route) {
      setMessages((prev) => mergeMessage(prev, savedMessage));
      setPendingContentShare(null);
      if (uploadToSend) clearPendingUpload();
      setDeliveryUncertain(false);
      setInputValue('');
      setShowEmojiPicker(false);
      try {
        handleInputClear();
        inputRef.current?.blur?.();
        forceScrollToBottom('smooth');
      } catch (error) {
        console.debug('Message saved; optional UI feedback unavailable', error);
      }
    }
  };

  const handleSendGift = async (giftData) => {
    if (giftData?.sent) {
      const route = currentRoute.current;
      try {
        const fresh = await loadThreadMessages(thread.id, currentUser.id);
        if (currentRoute.current === route && fresh.status === 'ok') {
          setMessages(fresh.messages);
          setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          }, 80);
        }
        if (currentRoute.current === route) {
          await fetchThreadData(thread.id, currentUser.id);
        }
      } catch {
        /* Realtime/re-entry can deliver the server row later. */
      }
      return;
    }
    if (isSendingGift || !giftData?.gift_id || !currentUser?.id || !recipientId) {
      return;
    }
    try {
      setIsSendingGift(true);
      const result = await sendGiftSecure({
        senderId: currentUser.id,
        recipientId,
        giftId: giftData.gift_id,
        message: giftData.message || '',
      });
      if (result.status === 'error') {
        handleGiftSendError({ result, showToast: toast, navigate, language });
        return;
      }
      giftData.giftName =
        giftData?.giftName ||
        (isRtl && giftData?.gift?.name_ar
          ? giftData.gift.name_ar
          : giftData?.gift?.name_en || giftData?.name_en) ||
        t('s2.chatPage.giftFallback');
      giftData.iconUrl =
        giftData?.iconUrl ||
        giftData?.gift?.icon_url ||
        giftData?.icon_url ||
        '';
      await handleGiftSendSuccess({
        result,
        setWallet,
        showToast: toast,
        setShowGiftModal,
        language,
      });
      try {
        const freshMessages = await loadThreadMessages(thread.id, currentUser.id);
        if (freshMessages.status === 'ok' && Array.isArray(freshMessages.messages)) {
          setMessages(freshMessages.messages);
        }
        await fetchThreadData(thread.id, currentUser.id);
      } catch {
        /* Settlement succeeded; delayed presentation is not a payment failure. */
      }
      setShowGiftModal(false);
    } catch {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: t('s2.chatPage.anErrorOccurred'),
        variant: 'destructive',
      });
    } finally {
      setIsSendingGift(false);
    }
  };

  const handleDeleteMessage = async (messageId) => {
    if (!userRole) return;
    try {
      const result = await deleteMessageForUser(messageId, userRole);
      if (result.status === 'ok') {
        setMessages((prev) =>
          Array.isArray(prev) ? prev.filter((msg) => msg.id !== messageId) : []
        );
        setContextMenu(null);
        toast({
          title: t('s2.chatPage.deletedTitle'),
          description: t('s2.chatPage.messageDeletedDesc'),
        });
      } else {
        toast({
          title: t('s2.chatPage.errorTitle'),
          description: t('s2.chatPage.failedDeleteMessage'),
          variant: 'destructive',
        });
      }
    } catch {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: t('s2.chatPage.failedDeleteMessage'),
        variant: 'destructive',
      });
    }
  };

  const handleClearChat = () => setShowClearConfirm(true);

  const confirmClearChat = async () => {
    if (!thread?.id || !userRole || clearingChat) return;
    setClearingChat(true);
    try {
      const deleteFlag =
        userRole === 'user_a' ? 'deleted_for_user_a' : 'deleted_for_user_b';
      const { error } = await supabase
        .from('messages')
        .update({ [deleteFlag]: true })
        .eq('thread_id', thread.id);
      if (error) throw error;
      setMessages([]);
      setShowClearConfirm(false);
      toast({
        title: t('s2.chatPage.chatClearedTitle'),
        description: t('s2.chatPage.chatClearedDesc'),
      });
    } catch {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: t('s2.chatPage.failedClearChat'),
        variant: 'destructive',
      });
    } finally {
      setClearingChat(false);
    }
  };

  const toggleMute = () => {
    if (!thread?.id) return;
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    localStorage.setItem(`muted_thread_${thread.id}`, String(newMuted));
    toast({
      title: newMuted
        ? t('s2.chatPage.chatMutedToastTitle')
        : t('s2.chatPage.chatUnmutedToastTitle'),
      description: newMuted
        ? t('s2.chatPage.chatMutedToastDesc')
        : t('s2.chatPage.chatUnmutedToastDesc'),
    });
  };

  const handleBlock = async () => {
    if (!currentUser?.id || !recipientId || blocking) return;
    setBlocking(true);
    try {
      let { data: blockData, error } = await supabase.rpc('toggle_user_block', {
        p_target_user_id: recipientId,
      });
      if (!error && blockData?.blocked === false) {
        ({ error } = await supabase.rpc('toggle_user_block', {
          p_target_user_id: recipientId,
        }));
      }
      if (error) throw error;
      setIsBlocked(true);
      setShowBlockConfirm(false);
      toast({
        title: t('s2.chatPage.userBlockedToastTitle'),
        description: t('s2.chatPage.userBlockedToastDesc', {
          name: otherUser?.name,
        }),
      });
    } catch (err) {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: err.message || t('s2.chatPage.anErrorOccurred'),
        variant: 'destructive',
      });
    } finally {
      setBlocking(false);
    }
  };

  const handleUnblock = async () => {
    if (!currentUser?.id || !recipientId || blocking) return;
    setBlocking(true);
    try {
      let { data: unblockData, error } = await supabase.rpc(
        'toggle_user_block',
        { p_target_user_id: recipientId }
      );
      if (!error && unblockData?.blocked === true) {
        ({ error } = await supabase.rpc('toggle_user_block', {
          p_target_user_id: recipientId,
        }));
      }
      if (error) throw error;
      setIsBlocked(false);
      toast({
        title: t('s2.chatPage.userUnblockedToastTitle'),
        description: t('s2.chatPage.userUnblockedToastDesc', {
          name: otherUser?.name,
        }),
      });
    } catch (err) {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: err.message || t('s2.chatPage.anErrorOccurred'),
        variant: 'destructive',
      });
    } finally {
      setBlocking(false);
    }
  };

  const handleEmojiSelect = (emoji) => {
    setInputValue((prev) => prev + emoji);
    inputRef.current?.focus();
  };

  // Voice recording
  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mediaRecorder.onstop = () => {
        if (audioChunksRef.current.length > 0) {
          setVoiceBlob(new Blob(audioChunksRef.current, { type: 'audio/webm' }));
        }
        stream.getTracks().forEach((track) => track.stop());
      };
      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 120) {
            stopRecording();
            return prev;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      toast({
        title: t('s2.chatPage.micErrorTitle'),
        description: t('s2.chatPage.micErrorDesc'),
        variant: 'destructive',
      });
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      audioChunksRef.current = [];
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    setVoiceBlob(null);
    setRecordingSeconds(0);
    clearInterval(recordingTimerRef.current);
  };

  const sendVoiceMessage = async () => {
    if (!voiceBlob || !thread?.id || !currentUser?.id) return;
    setSendingVoice(true);
    try {
      const fileName = `voice_${currentUser.id}_${Date.now()}.webm`;
      const filePath = `voice-messages/${thread.id}/${fileName}`;
      const { error: uploadError } = await supabase.storage
        .from('profile-photos')
        .upload(filePath, voiceBlob, { contentType: 'audio/webm', upsert: false });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage
        .from('profile-photos')
        .getPublicUrl(filePath);
      const { data, error } = await supabase
        .from('messages')
        .insert({
          thread_id: thread.id,
          sender_id: currentUser.id,
          body: `VOICE_MESSAGE:${urlData.publicUrl}`,
          created_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;
      setMessages((prev) => (Array.isArray(prev) ? [...prev, data] : [data]));
      setVoiceBlob(null);
      setRecordingSeconds(0);
    } catch {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: t('s2.chatPage.failedSendVoice'),
        variant: 'destructive',
      });
    } finally {
      setSendingVoice(false);
    }
  };

  const isInputDisabled =
    isBlocked || blockedByOther || otherUserDND || Boolean(dmState?.is_rejected_for_me);

  // ── Render ─────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!thread || !otherUser) {
    return (
      <div
        dir={i18n.dir()}
        className="flex flex-col items-center justify-center h-screen bg-gray-50"
      >
        <p className="text-gray-500 mb-4">{t('s2.chatPage.chatNotFound')}</p>
        <button
          type="button"
          onClick={() => navigate('/messages')}
          className="text-blue-500 hover:underline"
        >
          {t('s2.chatPage.goBackToMessages')}
        </button>
      </div>
    );
  }

  const vipInfo = getVipInfo(otherUser);
  const staffIdentity = getStaffPresentation(otherUser);
  const isVip = !staffIdentity && vipInfo.isVip;

  const inputPlaceholder = blockedByOther
    ? t('s2.chatPage.placeholderBlockedByOther')
    : otherUserDND
      ? t('s2.chatPage.placeholderOtherDnd', { name: otherUser?.name })
      : isBlocked
        ? t('s2.chatPage.placeholderYouBlocked')
        : dmState?.is_rejected_for_me
          ? isRtl
            ? 'تم رفض طلب المراسلة'
            : 'Message request was declined'
          : pendingUpload
            ? isRtl
              ? 'أضف تعليقاً اختيارياً...'
              : 'Add an optional caption...'
            : t('s2.chatPage.placeholderTypeMessage');

  return (
    <div
      dir={i18n.dir()}
      className="fixed inset-0 z-50 flex flex-col bg-gray-50 overflow-hidden"
    >
      {/* Header */}
      <header className="shrink-0 flex items-center justify-between px-4 py-3 bg-white border-b border-gray-100 shadow-sm z-30">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={t('s2.chatPage.backAria')}
            onClick={() => navigate(-1)}
            className="p-2 -ms-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <ArrowLeft
              className={`w-5 h-5 text-gray-600 ${isRtl ? 'rotate-180' : ''}`}
            />
          </button>
          <div
            className="flex items-center gap-3 cursor-pointer"
            onClick={() => navigate(`/user/${otherUser.id}`)}
          >
            <div className="relative">
              <CosmeticAvatar compact appearance={appearanceMap[recipientId]}>
                <UserAvatar
                  user={otherUser}
                  size="md"
                  className={isVip ? 'ring-2 ring-yellow-400' : ''}
                />
              </CosmeticAvatar>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <p className="font-bold text-gray-900 leading-tight">
                  {otherUser.name}
                  <CosmeticBadge appearance={appearanceMap[recipientId]} />
                  {isMuted && (
                    <span
                      className="ms-1 text-xs"
                      title={t('s2.chatPage.chatMutedAttr')}
                    >
                      🔕
                    </span>
                  )}
                </p>
                {staffIdentity && <StaffIdentityBadge profile={otherUser} />}
                {isVip && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold bg-yellow-100 text-yellow-700">
                    {vipInfo.label} 👑
                  </span>
                )}
              </div>
              {otherUserTyping ? (
                <p className="text-xs text-blue-500 font-medium animate-pulse">
                  {t('s2.chatPage.typingLower')}
                </p>
              ) : (
                <OnlineStatus lastSeen={otherUserLastSeen} />
              )}
            </div>
          </div>
        </div>

        {/* Menu */}
        <div className="relative">
          <button
            type="button"
            aria-label={t('s2.chatPage.chatMenuAria')}
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu((prev) => !prev);
            }}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <MoreVertical className="w-5 h-5 text-gray-600" />
          </button>
          {showMenu && (
            <div
              className={`absolute ${
                isRtl ? 'left-0' : 'right-0'
              } top-10 bg-white border border-gray-200 rounded-xl shadow-xl z-30 min-w-[180px] overflow-hidden`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  handleClearChat();
                }}
                className="w-full text-start px-4 py-3 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" /> {t('s2.chatPage.clearChatMenu')}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  toggleMute();
                }}
                className="w-full text-start px-4 py-3 text-sm text-gray-700 hover:bg-gray-50"
              >
                {isMuted
                  ? t('s2.chatPage.unmuteChatMenu')
                  : t('s2.chatPage.muteChatMenu')}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  if (isBlocked) handleUnblock();
                  else setShowBlockConfirm(true);
                }}
                className="w-full text-start px-4 py-3 text-sm text-gray-700 hover:bg-gray-50"
              >
                {isBlocked
                  ? t('s2.chatPage.unblockUserMenu')
                  : t('s2.chatPage.blockUserMenu')}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  setShowReport(true);
                }}
                className="w-full text-start px-4 py-3 text-sm text-gray-700 hover:bg-gray-50"
              >
                {t('s2.chatPage.reportUserMenu')}
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Clear Chat Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setShowClearConfirm(false)}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl p-6 mx-4 max-w-sm w-full">
            <div className="text-center">
              <div className="text-4xl mb-3">🗑️</div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">
                {t('s2.chatPage.clearChatConfirmTitle')}
              </h3>
              <p className="text-sm text-gray-500 mb-6">
                {t('s2.chatPage.clearChatConfirmBody')}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowClearConfirm(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 font-semibold hover:bg-gray-50 transition"
                >
                  {t('s2.chatPage.cancelBtn')}
                </button>
                <button
                  type="button"
                  onClick={confirmClearChat}
                  disabled={clearingChat}
                  className="flex-1 py-2.5 rounded-xl bg-red-500 text-white font-semibold hover:bg-red-600 transition disabled:opacity-50 flex items-center justify-center"
                >
                  {clearingChat ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    t('s2.chatPage.clearBtn')
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Block Confirm Modal */}
      {showBlockConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setShowBlockConfirm(false)}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl p-6 mx-4 max-w-sm w-full">
            <div className="text-center">
              <div className="text-4xl mb-3">🚫</div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">
                {t('s2.chatPage.blockConfirmTitle', { name: otherUser?.name })}
              </h3>
              <p className="text-sm text-gray-500 mb-6">
                {t('s2.chatPage.blockConfirmBody')}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowBlockConfirm(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 font-semibold hover:bg-gray-50 transition"
                >
                  {t('s2.chatPage.cancelBtn')}
                </button>
                <button
                  type="button"
                  onClick={handleBlock}
                  disabled={blocking}
                  className="flex-1 py-2.5 rounded-xl bg-red-500 text-white font-semibold hover:bg-red-600 transition disabled:opacity-50 flex items-center justify-center"
                >
                  {blocking ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    t('s2.chatPage.blockBtn')
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Messages */}
      <main
        ref={messagesContainerRef}
        className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2 bg-slate-100/50"
        style={{
          paddingBottom: '8px',
        }}
        onClick={() => setShowEmojiPicker(false)}
      >
        {Array.isArray(messages) && messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center mt-[-40px]">
            <div className="bg-white p-4 rounded-full shadow-sm mb-3">
              <span className="text-4xl">👋</span>
            </div>
            <p className="text-gray-900 font-medium">
              {t('s2.chatPage.noMessagesYet')}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              {t('s2.chatPage.startConversationWith', { name: otherUser.name })}
            </p>
          </div>
        ) : (
          Array.isArray(messages) &&
          messages.map((message, index) => {
            const msgDate = new Date(message.created_at).toLocaleDateString();
            const prevMsgDate =
              index > 0
                ? new Date(messages[index - 1].created_at).toLocaleDateString()
                : null;
            const showDateSeparator = msgDate !== prevMsgDate;
            return (
              <React.Fragment key={message.id}>
                {showDateSeparator && (
                  <div className="flex items-center gap-3 my-4">
                    <div className="flex-1 h-px bg-gray-200" />
                    <span className="text-xs text-gray-400 font-medium px-2">
                      {new Date(message.created_at).toLocaleDateString(
                        i18n.language || [],
                        {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                          year:
                            new Date(message.created_at).getFullYear() !==
                            new Date().getFullYear()
                              ? 'numeric'
                              : undefined,
                        }
                      )}
                    </span>
                    <div className="flex-1 h-px bg-gray-200" />
                  </div>
                )}
                <MessageItem
                  cosmeticAppearance={appearanceMap[message.sender_id]}
                  message={message}
                  currentUser={currentUser}
                  userRole={userRole}
                  senderName={
                    message.sender_id === currentUser.id
                      ? currentUser.name
                      : otherUser.name
                  }
                  onDelete={handleDeleteMessage}
                  setContextMenu={setContextMenu}
                  contextMenu={contextMenu}
                  setEmojiBurst={setEmojiBurst}
                  onPreviewImage={setLightboxImage}
                />
              </React.Fragment>
            );
          })
        )}
        {otherUserTyping && <TypingIndicator userName={otherUser.name} />}
        <div
          ref={messagesEndRef}
          style={{
            height: `calc(${footerHeight + 140}px + env(safe-area-inset-bottom, 0px) + env(keyboard-inset-height, 0px))`,
            flexShrink: 0,
          }}
        />
        {emojiBurst && (
          <EmojiBurst x={emojiBurst.x} y={emojiBurst.y} key={emojiBurst.key} />
        )}
      </main>

      {/* Input area */}
      <footer
        ref={footerRef}
        className="fixed left-0 right-0 bottom-0 border-t border-gray-200 bg-white p-3 z-40"
        style={{
          bottom: 'env(keyboard-inset-height, 0px)',
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 8px)',
        }}
      >
        {/* Status banners */}
        {pendingContentShare && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 p-2">
            <div className="min-w-0 flex-1 text-sm text-indigo-900">
              <span className="font-semibold">
                {t('s2.chatPage.sharedAttached', {
                  kind: getSharedKindLabel(pendingContentShare.kind),
                })}
              </span>
              {deliveryUncertain && (
                <p role="status" className="mt-1 text-xs">
                  {t('s2.chatPage.deliveryNotConfirmedRetry')}
                </p>
              )}
            </div>
            {!deliveryUncertain && (
              <button
                type="button"
                disabled={isSending}
                onClick={() => setPendingContentShare(null)}
                className="rounded-lg p-2 text-sm text-indigo-700"
                aria-label={t('s2.chatPage.removeSharedContentAria')}
              >
                {t('s2.chatPage.removeBtn')}
              </button>
            )}
          </div>
        )}
        {isBlocked && (
          <div className="px-4 py-2 bg-red-50 border border-red-100 rounded-xl mb-2 flex items-center justify-between">
            <span className="text-sm text-red-600 font-medium">
              {t('s2.chatPage.youBlockedBanner', { name: otherUser?.name })}
            </span>
            <button
              type="button"
              onClick={handleUnblock}
              className="text-xs text-red-500 underline hover:text-red-700"
            >
              {t('s2.chatPage.unblockBtn')}
            </button>
          </div>
        )}
        {blockedByOther && (
          <div className="px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl mb-2 flex items-center gap-2">
            <span className="text-sm text-slate-500 font-medium">
              {t('s2.chatPage.blockedByOtherBanner')}
            </span>
          </div>
        )}
        {otherUserDND && (
          <div className="px-4 py-2 bg-amber-50 border border-amber-100 rounded-xl mb-2 flex items-center gap-2">
            <span className="text-lg">🔕</span>
            <span className="text-sm text-amber-700 font-medium">
              {t('s2.chatPage.userNotAcceptingMessages', {
                name: otherUser?.name,
              })}
            </span>
          </div>
        )}

        {/* Voice recording state */}
        {isRecording && (
          <div className="flex items-center gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-2xl mb-2">
            <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
            <span className="text-sm font-medium text-red-600 flex-1">
              {t('s2.chatPage.recordingTimer', {
                time: `${Math.floor(recordingSeconds / 60)}:${String(
                  recordingSeconds % 60
                ).padStart(2, '0')}`,
              })}
            </span>
            <button
              type="button"
              onClick={cancelRecording}
              className="text-gray-500 hover:text-gray-700 text-sm"
            >
              {t('s2.chatPage.cancelBtn')}
            </button>
            <button
              type="button"
              onClick={stopRecording}
              className="bg-red-500 text-white px-3 py-1.5 rounded-full text-sm font-semibold hover:bg-red-600"
            >
              {t('s2.chatPage.stopBtn')}
            </button>
          </div>
        )}

        {/* Voice preview state */}
        {voiceBlob && !isRecording && (
          <div className="flex items-center gap-3 px-4 py-3 bg-blue-50 border border-blue-200 rounded-2xl mb-2">
            <audio
              src={URL.createObjectURL(voiceBlob)}
              controls
              className="flex-1 h-8"
            />
            <button
              type="button"
              aria-label={t('s2.chatPage.discardVoiceAria')}
              onClick={() => setVoiceBlob(null)}
              className="text-gray-500 hover:text-gray-700 text-sm"
            >
              ✕
            </button>
            <button
              type="button"
              onClick={sendVoiceMessage}
              disabled={sendingVoice}
              className="bg-blue-500 text-white px-3 py-1.5 rounded-full text-sm font-semibold hover:bg-blue-600 disabled:opacity-50"
            >
              {sendingVoice ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                t('s2.chatPage.sendBtn')
              )}
            </button>
          </div>
        )}

        {dmState?.is_incoming_request && (
          <div
            data-testid="dm-incoming-request-banner"
            className="mb-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 space-y-2.5 dark:border-indigo-800/60 dark:bg-indigo-950/50"
          >
            <div className="flex items-start gap-2 text-xs text-indigo-950 dark:text-indigo-100">
              <ShieldCheck className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400 mt-0.5" />
              <div>
                <p className="font-bold">
                  {isRtl
                    ? `طلب مراسلة جديد من ${otherUser?.name || ''}`
                    : `Message request from ${otherUser?.name || ''}`}
                </p>
                <p className="text-[11px] opacity-80">
                  {isRtl
                    ? 'هذا المستخدم ليس في قائمة أصدقائك. يمكنك قبول الطلب لنقل المحادثة إلى بريدك أو رفضه.'
                    : 'Not on your friends list. Accept to move to inbox or decline.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={respondingRequest}
                onClick={() => handleRespondDmRequest('accept')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-bold disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {isRtl ? 'موافقة' : 'Accept'}
              </button>
              <button
                type="button"
                disabled={respondingRequest}
                onClick={() => handleRespondDmRequest('reject')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 py-2 text-xs font-bold disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
                {isRtl ? 'رفض' : 'Decline'}
              </button>
            </div>
          </div>
        )}
        {dmState?.is_outgoing_request && (
          <div className="px-4 py-2 bg-sky-50 border border-sky-200 rounded-xl mb-2 text-xs text-sky-900 font-medium">
            {isRtl
              ? `تم إرسال طلب مراسلة إلى ${otherUser?.name || ''}. ستصله رسائلك ضمن طلبات المراسلة لحين الموافقة.`
              : `Message request sent to ${otherUser?.name || ''}. They will see it under Requests until accepted.`}
          </div>
        )}
        {dmState?.is_rejected_for_me && (
          <div className="px-4 py-2 bg-slate-100 border border-slate-200 rounded-xl mb-2 text-xs text-slate-600 font-medium">
            {isRtl
              ? 'تعذر إرسال رسائل جديدة لأن هذا المستخدم رفض طلب المراسلة.'
              : 'You cannot send new messages because this user declined your request.'}
          </div>
        )}

        {pendingUpload && (
          <div
            data-testid="chat-pending-attachment"
            className="mb-2 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-2"
          >
            {pendingUpload.kind === 'image' && pendingUpload.previewUrl ? (
              <img
                src={pendingUpload.previewUrl}
                alt={pendingUpload.file.name}
                className="h-12 w-12 rounded-lg object-cover border border-sky-200"
              />
            ) : (
              <div className="h-12 w-12 rounded-lg bg-white border border-sky-200 flex items-center justify-center text-sky-700">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0 flex-1 text-xs text-slate-800">
              <div className="font-bold truncate">{pendingUpload.file.name}</div>
              <div className="text-[11px] text-slate-500">
                {formatFileSize(pendingUpload.file.size)}
              </div>
            </div>
            <button
              type="button"
              onClick={clearPendingUpload}
              disabled={uploadingFile || isSending}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-800"
              aria-label={isRtl ? 'إزالة المرفق' : 'Remove attachment'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <ImprovedEmojiPicker
          isOpen={showEmojiPicker}
          onClose={() => setShowEmojiPicker(false)}
          onEmojiSelect={handleEmojiSelect}
        />

        <div className="flex gap-2 items-end max-w-4xl mx-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,.pdf,.txt,.doc,.docx,.xls,.xlsx,.zip"
            className="hidden"
            onChange={handleAttachmentPick}
          />
          <button
            type="button"
            data-testid="chat-attach-file-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isInputDisabled || uploadingFile || isSending}
            className={`flex-shrink-0 p-2.5 rounded-xl transition-colors text-gray-500 ${
              isInputDisabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-100 hover:text-blue-600'
            }`}
            title={isRtl ? 'إرفاق صورة أو ملف' : 'Attach image or file'}
          >
            <Paperclip className="w-5 h-5" />
          </button>
          {/* Emoji button */}
          <button
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            disabled={isInputDisabled}
            className={`flex-shrink-0 p-2.5 rounded-xl transition-colors ${
              showEmojiPicker ? 'bg-gray-100 text-gray-800' : 'text-gray-500'
            } ${
              isInputDisabled
                ? 'opacity-50 cursor-not-allowed'
                : 'hover:bg-gray-50'
            }`}
            title={t('s2.chatPage.addEmojiTitle')}
          >
            <span className="text-xl leading-none">😀</span>
          </button>

          {/* Voice button */}
          {!isRecording && !voiceBlob && (
            <button
              type="button"
              onClick={startRecording}
              disabled={isInputDisabled}
              className="flex-shrink-0 p-2.5 hover:bg-gray-100 text-gray-500 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title={t('s2.chatPage.recordVoiceTitle')}
            >
              <span className="text-xl">🎙️</span>
            </button>
          )}
          {isRecording && (
            <button
              type="button"
              title={t('s2.chatPage.stopBtn')}
              onClick={stopRecording}
              className="flex-shrink-0 p-2.5 bg-red-100 text-red-500 rounded-xl animate-pulse"
            >
              <span className="text-xl">⏹️</span>
            </button>
          )}

          {/* Text input */}
          <textarea
            ref={inputRef}
            value={inputValue}
            onChange={handleInputChange}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            onFocus={() => {
              forceScrollToBottom('smooth');
              setTimeout(() => forceScrollToBottom('smooth'), 100);
              setTimeout(() => forceScrollToBottom('smooth'), 300);
              setTimeout(() => forceScrollToBottom('smooth'), 700);
            }}
            disabled={isInputDisabled || isSending || deliveryUncertain}
            placeholder={inputPlaceholder}
            className={`flex-1 px-4 py-3 border rounded-2xl resize-none focus:outline-none focus:ring-2 transition-all text-sm md:text-base min-h-[48px] max-h-[120px] ${
              !isInputDisabled
                ? 'bg-gray-50 border-gray-200 focus:ring-blue-100 focus:border-blue-300 focus:bg-white'
                : 'bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed placeholder:text-gray-400'
            }`}
            rows={1}
          />

          {/* Gift button */}
          <button
            type="button"
            onClick={() => setShowGiftModal(true)}
            className="flex-shrink-0 p-2.5 hover:bg-pink-50 text-pink-500 rounded-xl transition-colors"
            title={t('s2.chatPage.sendAGiftTitle')}
          >
            <span className="text-xl leading-none">🎁</span>
          </button>

          {/* Send button */}
          <button
            type="button"
            aria-label={t('s2.chatPage.sendBtn')}
            onClick={handleSendMessage}
            disabled={
              (!inputValue.trim() && !pendingContentShare && !pendingUpload) ||
              isSending ||
              uploadingFile ||
              isInputDisabled
            }
            className={`flex-shrink-0 w-12 h-12 flex items-center justify-center text-white rounded-xl font-bold transition-all shadow-sm ${
              isInputDisabled
                ? 'bg-gray-300 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400'
            }`}
          >
            {isSending ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send
                className={`w-5 h-5 ${isRtl ? '-scale-x-100' : 'ml-0.5'}`}
              />
            )}
          </button>
        </div>
      </footer>

      <ChatGiftModal
        isOpen={showGiftModal}
        onClose={() => setShowGiftModal(false)}
        recipientId={recipientId}
        recipientName={otherUser.name}
        onGiftSelected={handleSendGift}
        isLoading={isSendingGift}
      />

      <ReportModal
        isOpen={showReport}
        onClose={() => setShowReport(false)}
        reportType="message"
        targetId={recipientId}
        targetName={otherUser?.name}
      />

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[150] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl max-h-[90vh] flex flex-col items-center gap-3"
          >
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="max-h-[78vh] w-auto rounded-2xl shadow-2xl object-contain"
            />
            <div className="flex items-center gap-3">
              <a
                href={lightboxImage.url}
                download={lightboxImage.name}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-white text-slate-900 px-4 py-2 text-xs font-bold hover:bg-slate-100"
              >
                <Download className="w-4 h-4" />
                {isRtl ? 'تحميل الصورة' : 'Download'}
              </a>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 text-white px-4 py-2 text-xs font-bold hover:bg-white/25"
              >
                <X className="w-4 h-4" />
                {isRtl ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes emoji-pop {
          0% { transform: scale(0.3) rotate(-10deg); opacity: 0; }
          50% { transform: scale(1.1) rotate(5deg); }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
