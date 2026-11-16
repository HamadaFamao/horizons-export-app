import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Send, X, Loader2, Upload, Clock, Zap, Bell, MessageSquare, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { submitAdminMessage, validateAdminAttachment } from '@/lib/adminMessages';

const AdminMessagesPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef(null);
  const sendingRef = useRef(false);
  const attemptRef = useRef(null);

  // Permission Check
  const [hasPermission, setHasPermission] = useState(null);
  const [permissionLoading, setPermissionLoading] = useState(true);

  // Form State
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreview, setMediaPreview] = useState(null);
  const [mediaType, setMediaType] = useState(null); // 'image' or 'video'

  // Message Type Selection
  const [messageTypes, setMessageTypes] = useState({
    chat: false,
    notification: false,
  });

  // Recipient Segments
  const [selectedSegments, setSelectedSegments] = useState(new Set());
  const [showSegmentDropdown, setShowSegmentDropdown] = useState(false);

  // Delivery Method
  const [deliveryMethods, setDeliveryMethods] = useState({
    in_app: true,
    push: false,
  });

  // Send Type
  const [sendType, setSendType] = useState('immediate');
  const [scheduledDateTime, setScheduledDateTime] = useState('');

  // Loading State
  const [sending, setSending] = useState(false);

  // Check Permission on Mount
  useEffect(() => {
    const checkPermission = async () => {
      setPermissionLoading(true);
      try {
        if (!user?.id) {
          setHasPermission(false);
          return;
        }

        const { data, error } = await supabase.rpc('can_send_admin_system_message');

        if (error) {
          console.error('[PERMISSION_CHECK_ERROR]', error);
          setHasPermission(false);
          return;
        }

        setHasPermission(Boolean(data));
      } catch (err) {
        console.error('[PERMISSION_ERROR]', err);
        setHasPermission(false);
      } finally {
        setPermissionLoading(false);
      }
    };

    checkPermission();
  }, [user?.id]);

  // Permission Denied Screen
  if (permissionLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50" dir={i18n.dir()}>
        <div className="text-center">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mx-auto mb-4" />
          <p className="text-gray-600 font-medium">
            {t('phase6.admin_messages.checking_permissions', { defaultValue: 'Checking permissions...' })}
          </p>
        </div>
      </div>
    );
  }

  if (!hasPermission) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-red-50 to-orange-50" dir={i18n.dir()}>
        <div className="text-center max-w-md px-4">
          <div className="bg-white rounded-full w-20 h-20 flex items-center justify-center mx-auto mb-6 shadow-lg">
            <Lock className="w-10 h-10 text-red-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            ⛔ {t('phase6.admin_messages.no_permission_title', { defaultValue: 'Access Denied' })}
          </h1>
          <p className="text-gray-600 mb-6 text-lg">
            {t('phase6.admin_messages.no_permission_desc', { defaultValue: 'You are not authorized to access this page.' })}
          </p>
          <p className="text-sm text-gray-500 bg-red-50 border border-red-200 rounded-lg p-4">
            {t('phase6.admin_messages.no_permission_hint', {
              defaultValue: 'Ask a system administrator to enable the "Notifications" permission in Staff Management.',
            })}
          </p>
          <Link
            to="/admin"
            className="inline-block mt-6 px-6 py-2 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 transition"
          >
            {t('phase6.admin_messages.back_to_admin', { defaultValue: '← Back to Admin Dashboard' })}
          </Link>
        </div>
      </div>
    );
  }

  // Recipient Segments
  const segments = [
    { id: 'all', label: `🌐 ${t('phase6.admin_messages.segment_all', { defaultValue: 'All Users' })}`, icon: '🌐' },
    { id: 'active_famous', label: `⭐ ${t('phase6.admin_messages.segment_active_famous', { defaultValue: 'Active & Popular Creators' })}`, icon: '⭐' },
    { id: 'recent_chargers', label: `💳 ${t('phase6.admin_messages.segment_recent_chargers', { defaultValue: 'Recent Coin Top-Up Users' })}`, icon: '💳' },
    { id: 'inactive_chargers', label: `⏸️ ${t('phase6.admin_messages.segment_inactive_chargers', { defaultValue: 'Inactive Top-Up Users (5+ Months)' })}`, icon: '⏸️' },
    { id: 'new_users', label: `🆕 ${t('phase6.admin_messages.segment_new_users', { defaultValue: 'New Users' })}`, icon: '🆕' },
    { id: 'agents', label: `👤 ${t('phase6.admin_messages.segment_agents', { defaultValue: 'Host Agencies' })}`, icon: '👤' },
    { id: 'recharge_agents', label: `💰 ${t('phase6.admin_messages.segment_recharge_agents', { defaultValue: 'Recharge Agents' })}`, icon: '💰' },
  ];

  // Handle File Selection
  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImage = file.type.startsWith('image/');
    try {
      validateAdminAttachment(file);
    } catch (error) {
      toast({ title: error.message, variant: 'destructive' });
      return;
    }
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);

    setMediaFile(file);
    setMediaType(isImage ? 'image' : 'video');
    setMediaPreview(URL.createObjectURL(file));
  };

  const handleRemoveMedia = () => {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(null);
    setMediaPreview(null);
    setMediaType(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Handle Segment Toggle
  const toggleSegment = (segmentId) => {
    const newSet = new Set(selectedSegments);
    if (newSet.has(segmentId)) {
      newSet.delete(segmentId);
    } else {
      newSet.add(segmentId);
    }
    setSelectedSegments(newSet);
  };

  // Validation
  const isValid = () => {
    const hasMessageType = messageTypes.chat || messageTypes.notification;
    const hasRecipients = selectedSegments.size > 0;
    const hasDelivery = deliveryMethods.in_app || deliveryMethods.push;
    const hasContent = content.trim().length > 0;

    if (!hasMessageType) {
      toast({
        title: t('phase6.admin_messages.err_select_type', { defaultValue: 'Select at least one message type (Chat or Notification).' }),
        variant: 'destructive',
      });
      return false;
    }
    if (!hasRecipients) {
      toast({
        title: t('phase6.admin_messages.err_select_segments', { defaultValue: 'Select at least one user segment.' }),
        variant: 'destructive',
      });
      return false;
    }
    if (!hasDelivery) {
      toast({
        title: t('phase6.admin_messages.err_select_delivery', { defaultValue: 'Select at least one delivery channel.' }),
        variant: 'destructive',
      });
      return false;
    }
    if (!hasContent) {
      toast({
        title: t('phase6.admin_messages.err_enter_content', { defaultValue: 'Please enter the message content.' }),
        variant: 'destructive',
      });
      return false;
    }
    if (sendType === 'scheduled' && (!scheduledDateTime || !Number.isFinite(new Date(scheduledDateTime).getTime()) || new Date(scheduledDateTime).getTime() <= Date.now())) {
      toast({
        title: t('phase6.admin_messages.err_future_schedule', { defaultValue: 'Choose a future date and time for a scheduled message.' }),
        variant: 'destructive',
      });
      return false;
    }

    return true;
  };

  // Handle Submit
  const handleSubmit = async () => {
    if (sendingRef.current || !isValid() || !user?.id) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const payload = {
        title: title.trim(),
        content: content.trim(),
        messageTypes: Object.keys(messageTypes).filter((key) => messageTypes[key]),
        deliveryMethods: Object.keys(deliveryMethods).filter((key) => deliveryMethods[key]),
        segments: Array.from(selectedSegments).sort(),
        scheduledAt: sendType === 'scheduled' ? new Date(scheduledDateTime).toISOString() : null,
      };
      const fingerprint = JSON.stringify(payload);
      if (!attemptRef.current || attemptRef.current.fingerprint !== fingerprint || attemptRef.current.file !== mediaFile) {
        attemptRef.current = { requestId: crypto.randomUUID(), fingerprint, file: mediaFile };
      }
      const result = await submitAdminMessage(supabase, {
        ...payload,
        requestId: attemptRef.current.requestId,
        userId: user.id,
        file: mediaFile,
      });
      attemptRef.current = null;

      const wasImmediate = sendType === 'immediate';

      // Reset form
      setTitle('');
      setContent('');
      handleRemoveMedia();
      setMessageTypes({ chat: false, notification: false });
      setSelectedSegments(new Set());
      setDeliveryMethods({ in_app: true, push: false });
      setSendType('immediate');
      setScheduledDateTime('');

      toast({
        title: wasImmediate
          ? `✅ ${t('phase6.admin_messages.sent_success', { defaultValue: 'Message sent successfully!' })}`
          : `✅ ${t('phase6.admin_messages.scheduled_success', { defaultValue: 'Message scheduled successfully!' })}`,
        description:
          result.warning ||
          t('phase6.admin_messages.recipient_count', {
            defaultValue: 'Recipients: {{count}}',
            count: result.recipientCount ?? 0,
          }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
    } catch (err) {
      console.error('[MESSAGE_ERROR]', err);
      toast({
        title: t('phase6.admin_messages.send_failed', { defaultValue: 'Failed to send message' }),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto" dir={i18n.dir()}>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          🔔 {t('phase6.admin_messages.title', { defaultValue: 'Messages & Notifications' })}
        </h1>
        <p className="text-gray-600">
          {t('phase6.admin_messages.subtitle', { defaultValue: 'Send direct system messages and notifications to users' })}
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-6">
        {/* Content Editor */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-3">
            📝 {t('phase6.admin_messages.content_heading', { defaultValue: 'Message Content' })}
          </label>
          <div className="space-y-3">
            <input
              type="text"
              placeholder={t('phase6.admin_messages.title_placeholder', { defaultValue: 'Title (optional)' })}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            <textarea
              placeholder={t('phase6.admin_messages.body_placeholder', { defaultValue: 'Write your message content...' })}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
            />
            <p className="text-xs text-gray-400 text-end">
              {t('phase6.admin_messages.char_count', {
                defaultValue: '{{count}} characters',
                count: content.length,
              })}
            </p>
          </div>
        </div>

        {/* Media Upload */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-3">
            📸 {t('phase6.admin_messages.media_heading', { defaultValue: 'Images & Video (optional)' })}
          </label>
          {!mediaPreview ? (
            <label className="cursor-pointer block">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <div className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center hover:border-indigo-300 hover:bg-indigo-50/30 transition">
                <Upload className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-600 font-medium">
                  {t('phase6.admin_messages.media_drop_title', { defaultValue: 'Drag an image or video here' })}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  {t('phase6.admin_messages.media_drop_hint', { defaultValue: 'or click to select a file' })}
                </p>
                <p className="text-xs text-gray-400 mt-2">
                  {t('phase6.admin_messages.media_limits', { defaultValue: 'Images: JPG, PNG, WebP, GIF (max 10MB) • Video: MP4, WebM, MOV (max 100MB)' })}
                </p>
              </div>
            </label>
          ) : (
            <div className="relative rounded-xl overflow-hidden bg-gray-100">
              {mediaType === 'image' ? (
                <img src={mediaPreview} alt="Attachment preview" className="w-full max-h-64 object-cover" />
              ) : (
                <video src={mediaPreview} className="w-full max-h-64 object-cover" controls />
              )}
              <button
                type="button"
                onClick={handleRemoveMedia}
                aria-label={t('phase6.admin_messages.remove_media', { defaultValue: 'Remove attachment' })}
                className="absolute top-2 end-2 bg-black/60 text-white p-1.5 rounded-full hover:bg-black/80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Message Type Selection */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-3">
            💬 {t('phase6.admin_messages.type_heading', { defaultValue: 'Message Type' })}
          </label>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={messageTypes.chat}
                onChange={(e) => setMessageTypes({ ...messageTypes, chat: e.target.checked })}
                className="w-4 h-4 rounded border-gray-300"
              />
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-500" />
                <span className="text-sm font-medium text-gray-700">
                  {t('phase6.admin_messages.type_chat', { defaultValue: 'Chat Message' })}
                </span>
              </div>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={messageTypes.notification}
                onChange={(e) => setMessageTypes({ ...messageTypes, notification: e.target.checked })}
                className="w-4 h-4 rounded border-gray-300"
              />
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-500" />
                <span className="text-sm font-medium text-gray-700">
                  {t('phase6.admin_messages.type_notification', { defaultValue: 'Notification' })}
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Recipient Segments */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-3">
            👥 {t('phase6.admin_messages.recipients_heading', { defaultValue: 'Recipient Segments' })}
          </label>
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowSegmentDropdown(!showSegmentDropdown)}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl text-start flex items-center justify-between hover:bg-gray-50 transition"
            >
              <span className="text-gray-700">
                {selectedSegments.size === 0
                  ? t('phase6.admin_messages.select_recipients', { defaultValue: 'Select user segments...' })
                  : t('phase6.admin_messages.selected_segments_count', {
                      defaultValue: '{{count}} segment(s) selected',
                      count: selectedSegments.size,
                    })}
              </span>
              <svg className={cn('w-5 h-5 transition', showSegmentDropdown && 'rotate-180')} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
              </svg>
            </button>

            {showSegmentDropdown && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-gray-200 rounded-xl shadow-lg z-10 max-h-96 overflow-y-auto">
                {segments.map((segment) => (
                  <label
                    key={segment.id}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSegments.has(segment.id)}
                      onChange={() => toggleSegment(segment.id)}
                      className="w-4 h-4 rounded border-gray-300"
                    />
                    <span className="text-sm font-medium text-gray-700">{segment.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Selected Segments Display */}
          {selectedSegments.size > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {Array.from(selectedSegments).map((segmentId) => {
                const segment = segments.find((s) => s.id === segmentId);
                if (!segment) return null;
                return (
                  <div
                    key={segmentId}
                    className="inline-flex items-center gap-2 bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full text-sm font-medium"
                  >
                    <span>{segment.label}</span>
                    <button
                      type="button"
                      onClick={() => toggleSegment(segmentId)}
                      className="hover:text-indigo-900"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Delivery Method */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-3">
            📲 {t('phase6.admin_messages.delivery_heading', { defaultValue: 'Delivery Channels' })}
          </label>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={deliveryMethods.in_app}
                onChange={(e) => setDeliveryMethods({ ...deliveryMethods, in_app: e.target.checked })}
                className="w-4 h-4 rounded border-gray-300"
              />
              <span className="text-sm font-medium text-gray-700">
                {t('phase6.admin_messages.delivery_in_app', { defaultValue: 'In-App' })}
              </span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={deliveryMethods.push}
                onChange={(e) => setDeliveryMethods({ ...deliveryMethods, push: e.target.checked })}
                className="w-4 h-4 rounded border-gray-300"
              />
              <span className="text-sm font-medium text-gray-700">
                {t('phase6.admin_messages.delivery_push', { defaultValue: 'Mobile Push Notification' })}
              </span>
            </label>
          </div>
        </div>

        {/* Send Type */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-3">
            ⏰ {t('phase6.admin_messages.timing_heading', { defaultValue: 'Send Timing' })}
          </label>
          <div className="space-y-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="radio"
                name="sendType"
                value="immediate"
                checked={sendType === 'immediate'}
                onChange={(e) => setSendType(e.target.value)}
                className="w-4 h-4"
              />
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-500" />
                <span className="text-sm font-medium text-gray-700">
                  {t('phase6.admin_messages.send_immediate', { defaultValue: 'Send Immediately' })}
                </span>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="radio"
                name="sendType"
                value="scheduled"
                checked={sendType === 'scheduled'}
                onChange={(e) => setSendType(e.target.value)}
                className="w-4 h-4"
              />
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-500" />
                <span className="text-sm font-medium text-gray-700">
                  {t('phase6.admin_messages.send_scheduled', { defaultValue: 'Schedule Message' })}
                </span>
              </div>
            </label>
          </div>

          {sendType === 'scheduled' && (
            <div className="mt-3">
              <input
                type="datetime-local"
                value={scheduledDateTime}
                onChange={(e) => setScheduledDateTime(e.target.value)}
                className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={sending || !content.trim()}
          className="w-full mt-6 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white py-3 rounded-xl font-semibold text-sm disabled:opacity-50 hover:opacity-90 transition flex items-center justify-center gap-2"
        >
          {sending ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t('phase6.admin_messages.sending', { defaultValue: 'Sending...' })}
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              {sendType === 'scheduled'
                ? t('phase6.admin_messages.submit_schedule', { defaultValue: 'Schedule Message' })
                : t('phase6.admin_messages.submit_send', { defaultValue: 'Send Message' })}
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default AdminMessagesPage;
