import FriendsPicker from './FriendsPicker';
import {insertCommentMention,sendPostComment} from '@/lib/commentMentions';
import PostCaption from './PostCaption';
import RepostDialog from './RepostDialog';
import {applyVideoSound} from '@/lib/videoSoundPreference';
import { attachCommentIdentity } from '@/lib/publicIdentity';
import VideoSoundButton from '@/components/VideoSoundButton';
import useSilentPreview from '@/hooks/useSilentPreview';
import ContentShareDialog from '@/components/ContentShareDialog';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { playbackState, readPlayback, savePlayback, restorePlayback } from '@/lib/mediaResume';
import { createPortal } from 'react-dom';
import FamoEmptyState from '@/components/FamoEmptyState';
import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import PostGiftPanel from '@/components/PostGiftPanel';
import { useToast } from '@/components/ui/use-toast';
import { Heart, MessageCircle, Repeat2, Bookmark, Gift, Eye, Play, Loader2, X, MoreVertical, Share2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import { loadPostEngagement } from '@/lib/postEngagement';
import { nextViewCount } from '@/lib/postMedia';
import MediaViewer from '@/components/MediaViewer';
import * as Dialog from '@radix-ui/react-dialog';
import './wall-experience.css';
import useCommentViewport from '@/hooks/useCommentViewport';
import ProfileIdentity from '@/components/ProfileIdentity';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import PostPrivacySettings from '@/components/profile/PostPrivacySettings';

export default function PostCard({ post, currentUserId, onUpdate, onOpenMedia, mediaActionHost, silentPreview = false, previewBlocked = false }) {
  const { requireQuality } = useQualityGate();
  const navigate = useNavigate();
  const [shareOpen,setShareOpen]=useState(false);
  const [localActionHost, setLocalActionHost] = useState(null);
  const actionHost = mediaActionHost || localActionHost;
  const openFromMedia = action => { actionHost?.dismiss(); requestAnimationFrame(action); };
  const [liked, setLiked] = useState(post.is_liked || false);
  const [saved, setSaved] = useState(post.is_saved || false);
  const [likeCount, setLikeCount] = useState(Number(post.like_count || 0));
  const [commentCount, setCommentCount] = useState(Number(post.comment_count || 0));
  useEffect(() => { setLikeCount(Number(post.like_count || 0)); setLiked(!!post.is_liked); }, [post.id, post.like_count, post.is_liked]);
  useEffect(() => { setCommentCount(Number(post.comment_count || 0)); }, [post.id, post.comment_count]);
  const refreshCommentCount = async () => {
    try {
      const counts = await loadPostEngagement(supabase, [post.id], currentUserId);
      const value = counts.get(String(post.id));
      if (value) setCommentCount(value.comment_count);
    } catch { /* Keep the last confirmed count; never invent a replacement. */ }
  };
  const [viewCount, setViewCount] = useState(Number(post.view_count || 0));
  useEffect(() => { setViewCount(Number(post.view_count || 0)); }, [post.id, post.view_count]);
  const [viewedByUser, setViewedByUser] = useState(false);
  const [replayCount, setReplayCount] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [showPostReport, setShowPostReport] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showOwnerMenu, setShowOwnerMenu] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showPostPermissions, setShowPostPermissions] = useState(false);
  const [showRepostConfirm, setShowRepostConfirm] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [selectedPrivacy, setSelectedPrivacy] = useState(post.visibility || 'public');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [comments, setComments] = useState([]);
  const author = {id:post.user_id,profile_id:post.user_profile_id,name:post.user_name,avatar_url:post.user_avatar,...post.identity};
  const identityFor = useSharedIdentities([author,...comments.flatMap(comment => [{...comment.profiles,id:comment.user_id},...(comment.replies || []).map(reply => reply.profiles)])]);
  const [newComment, setNewComment] = useState('');
  const [mentionOpen,setMentionOpen]=useState(false),[commentError,setCommentError]=useState('');
  const commentLock=useRef(false),commentScope=useRef(null);
  const commentKey=String(post.id)+':'+String(currentUserId);
  if(commentScope.current?.key!==commentKey)commentScope.current={key:commentKey,active:true};
  useEffect(()=>{const scope=commentScope.current;scope.active=true;return()=>{scope.active=false;};},[commentKey]);
  const [replyTo, setReplyTo] = useState(null);
  const [replyContent, setReplyContent] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [showGiftPanel, setShowGiftPanel] = useState(false);
  const [postGifts, setPostGifts] = useState([]);
  const [showGifts, setShowGifts] = useState(false);
  const [loadingGifts, setLoadingGifts] = useState(false);
  const videoRef = useRef(null);
  const [videoSize, setVideoSize] = useState(null);
  const previewMuted = useRef(true);
  useEffect(() => { previewMuted.current = true; }, [post.media_url]);
  const commentsButton = useRef(null);
  const commentInput = useRef(null);
  const commentsClose = useRef(null);
  const commentsPosition = useRef(0);
  const postElement = useRef(null);
  const commentViewport = useCommentViewport(showComments, postElement);
  const playbackBridge = useRef(null);
  const reportMenuRef = useRef(null);
  const ownerMenuRef = useRef(null);
  const [playing, setPlaying] = useState(false);
    const [showLightbox, setShowLightbox] = useState(false);
  useSilentPreview(videoRef, silentPreview, previewBlocked || showComments, previewMuted);
  const openMedia = () => {
    const inline = videoRef.current;
    const bridge = inline ? { url: post.media_url, time: inline.currentTime, paused: inline.paused, muted: inline.muted, volume: inline.volume, rate: inline.playbackRate, restore: state => {
      if (!inline.isConnected) return;
      inline.currentTime = state.time; inline.muted = silentPreview ? previewMuted.current : state.muted; inline.volume = state.volume; inline.playbackRate = state.rate; applyVideoSound(inline);
      if (!silentPreview && !state.paused) inline.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }} : null;
    playbackBridge.current = bridge;
    inline?.pause();
    if (onOpenMedia) onOpenMedia(post.id, bridge); else setShowLightbox(true);
  };
const { toast } = useToast();

  useEffect(() => {
    if (!showPostReport) return;

    const handlePointerDown = (event) => {
      if (reportMenuRef.current && !reportMenuRef.current.contains(event.target)) {
        setShowPostReport(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowPostReport(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showPostReport]);

  useEffect(() => {
    if (!showOwnerMenu) return;

    const handlePointerDown = (event) => {
      if (ownerMenuRef.current && !ownerMenuRef.current.contains(event.target)) {
        setShowOwnerMenu(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowOwnerMenu(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showOwnerMenu]);

  useEffect(() => {
    if (post?.visibility) {
      setSelectedPrivacy(post.visibility);
    }
  }, [post?.visibility]);

  const fetchPostGifts = async () => {
    setLoadingGifts(true);
    try {
      const { data } = await supabase
        .from('post_gifts')
        .select(`
          id, gems_awarded, coins_spent, created_at,
          sender:sender_id (name, avatar_url, profile_id),
          gift:gift_id (name_en, icon_url)
        `)
        .eq('post_id', post.id)
        .order('created_at', { ascending: false })
        .limit(20);
      setPostGifts(data || []);
    } finally {
      setLoadingGifts(false);
    }
  };

  const handleLike = async () => {
    if (!currentUserId) return;
    const prev = liked;
    setLiked(!liked);
    setLikeCount(prev ? likeCount - 1 : likeCount + 1);
    try {
      const { data, error } = await supabase.rpc('toggle_post_like', { p_post_id: post.id });
      if (error) throw error;
      setLiked(data.liked);
      setLikeCount(Number(data.like_count));
    } catch {
      setLiked(prev);
      setLikeCount(prev ? likeCount + 1 : likeCount - 1);
    }
  };

  const handleSave = async () => {
    if (!currentUserId) return;
    const prev = saved;
    setSaved(!saved);
    try {
      await supabase.rpc('toggle_post_save', { p_post_id: post.id });
    } catch {
      setSaved(prev);
    }
  };

  const handleShare = async () => {
    if(actionHost)openFromMedia(()=>setShareOpen(true));
    else setShareOpen(true);
  };

  const recordVideoView = async () => {
      // Use the new cooldown-aware RPC function
      try {
        const { data, error: viewErr } = await supabase.rpc('increment_post_view_with_cooldown', {
          p_post_id: post.id,
          p_user_id: currentUserId
        });
        console.log('[VIEW_COUNT_COOLDOWN]', {
          post_id: post.id,
          post_type: post.type,
          user_id: currentUserId,
          data,
          error: viewErr
        });

        if (!viewErr && data?.success) {
          setViewCount(current => nextViewCount(current, data));
          console.log('[VIEW_COUNT_SUCCESS]', { new_count: data.view_count, message: data.message });
        } else if (viewErr) {
          console.error('[VIEW_COUNT_ERROR]', viewErr);
        }
      } catch (err) {
        console.error('[VIEW_COUNT_ERROR]', err);
      }
  };

  const fetchComments = async () => {
    setLoadingComments(true);
    try {
      const { data } = await supabase
        .from('post_comments')
        .select('*, replies:post_comments(id, user_id, content, created_at)')
        .eq('post_id', post.id)
        .eq('is_active', true)
        .is('parent_id', null)
        .order('created_at', { ascending: true })
        .limit(20);
      setComments(await attachCommentIdentity(supabase, data || []));
    } finally {
      setLoadingComments(false);
    }
  };

  const handleToggleComments = () => {
    if (!showComments) fetchComments();
    setShowComments(!showComments);
  };

  const submitComment = async (content,parentId=null) => {
    if(!content.trim()||!currentUserId||commentLock.current)return;
    const scope=commentScope.current;commentLock.current=true;setSubmittingComment(true);setCommentError('');
    try{
      await sendPostComment(supabase,{postId:post.id,content,parentId});
      if(commentScope.current!==scope||!scope.active)return;
      if(parentId!=null){setReplyContent('');setReplyTo(null);}else setNewComment('');
      setMentionOpen(false);void fetchComments();void refreshCommentCount();
    }catch(error){if(commentScope.current===scope&&scope.active)setCommentError(error.message);}
    finally{commentLock.current=false;if(commentScope.current===scope&&scope.active)setSubmittingComment(false);}
  };
  const handleSubmitComment=()=>submitComment(newComment);
  const handleSubmitReply=parentId=>submitComment(replyContent,parentId);
  const selectCommentFriend=person=>{
    const input=commentInput.current,text=replyTo?replyContent:newComment;
    try{const next=insertCommentMention(text,person,input?.selectionStart??text.length,input?.selectionEnd??text.length);
      if(replyTo)setReplyContent(next.text);else setNewComment(next.text);
      setMentionOpen(false);setCommentError('');requestAnimationFrame(()=>{input?.focus({preventScroll:true});input?.setSelectionRange(next.cursor,next.cursor);});
    }catch{setCommentError('This friend is unavailable. Choose another friend.');}
  };

  return (
    <div ref={postElement} style={commentViewport.mediaStyle} className={cn("famo-post bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden", showComments && "famo-post--comments", commentViewport.typing && "famo-post--typing")}>
      <ContentShareDialog open={shareOpen} onOpenChange={setShareOpen} content={{kind:'post',id:post.id}}/>
      {actionHost?.node && createPortal(<div role="toolbar" aria-label="Post actions" className="famo-media-action-buttons">
        <button aria-label={liked ? "Unlike" : "Like"} aria-pressed={liked} onClick={handleLike}><Heart className={liked ? "fill-rose-500 text-rose-500" : ""}/><span>Like</span></button>
        <button aria-label="Comment" onClick={() => openFromMedia(handleToggleComments)}><MessageCircle/><span>Comment</span></button>
        <button aria-label="Share" onClick={handleShare}><Share2/><span>Share</span></button>
        <button aria-label="Repost" onClick={() => openFromMedia(() => setShowRepostConfirm(true))}><Repeat2/><span>Repost</span></button>
        <button aria-label="Gift" disabled={post.type !== "video" || !currentUserId || currentUserId === post.user_id} onClick={() => openFromMedia(() => setShowGiftPanel(true))}><Gift/><span>Gift</span></button>
        <button aria-label={saved ? "Unsave" : "Save"} aria-pressed={saved} onClick={handleSave}><Bookmark className={saved ? "fill-indigo-400 text-indigo-400" : ""}/><span>Save</span></button>
      </div>, actionHost.node)}
      {/* Header */}
      <div className="flex items-center gap-3 p-4">
        <div className="flex-1 min-w-0"><ProfileIdentity compact profile={identityFor(author)} subtitle={post.created_at ? formatDistanceToNow(new Date(post.created_at), { addSuffix: true }) : ''}/></div>

        {post.is_pinned && (
          <span className="text-xs text-amber-500 font-medium flex items-center gap-1">
            📌 Pinned
          </span>
        )}

        {currentUserId === post.user_id && post.visibility && post.visibility !== 'public' && (
          <span className="text-[10px] text-gray-400 flex items-center gap-0.5">
            {post.visibility === 'private' ? '🔒' :
             post.visibility === 'friends' ? '👫' :
             post.visibility === 'followers' ? '👥' : ''}
          </span>
        )}

        {currentUserId === post.user_id && (
          <div className="relative" ref={ownerMenuRef}>
            <button
              onClick={() => setShowOwnerMenu(!showOwnerMenu)}
              className="text-gray-400 hover:text-gray-600 transition p-1"
              aria-label="Open owner post menu"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showOwnerMenu && (
              <div className="absolute right-0 top-8 bg-white rounded-2xl shadow-xl border border-gray-100 z-20 overflow-hidden w-44">
                <button
                  onClick={async () => {
                    setShowOwnerMenu(false);
                    await supabase.from('posts')
                      .update({ is_pinned: !post.is_pinned })
                      .eq('id', post.id);
                    if (onUpdate) onUpdate();
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                >
                  📌 {post.is_pinned ? 'Unpin' : 'Pin Post'}
                </button>

                <button
                  onClick={() => {
                    setShowOwnerMenu(false);
                    setSelectedPrivacy(post.visibility || 'public');
                    setShowPrivacyModal(true);
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                >
                  🔒 Privacy
                </button>
                <button onClick={() => { setShowOwnerMenu(false); setShowPostPermissions(true); }} className="w-full text-left px-4 py-3 text-sm text-gray-700 hover:bg-gray-50">Interaction privacy</button>

                <button
                  onClick={async () => {
                    setShowOwnerMenu(false);
                    if (!window.confirm('Delete this post?')) return;
                    await supabase.from('posts').update({ is_active: false }).eq('id', post.id);
                    if (onUpdate) onUpdate();
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2 border-t border-gray-100"
                >
                  🗑️ Delete
                </button>
              </div>
            )}
          </div>
        )}

        {currentUserId && currentUserId !== post.user_id && (
          <div className="relative ml-auto" ref={reportMenuRef}>
            <button
              onClick={() => setShowPostReport(!showPostReport)}
              className="text-gray-300 hover:text-gray-500 transition p-1"
              aria-label="Report post"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showPostReport && (
              <div className="absolute right-0 top-8 bg-white rounded-xl shadow-lg border z-10 overflow-hidden w-36">
                <button
                  onClick={() => {
                    setShowPostReport(false);
                    setShowReportModal(true);
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
                >
                  🚩 Report Post
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowReportModal(false)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-xl"
            onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-gray-900 mb-3">🚩 Report Post</h3>
            <div className="space-y-2 mb-4">
              {['Spam', 'Inappropriate content', 'Harassment', 'Misinformation', 'Other'].map(reason => (
                <button
                  key={reason}
                  onClick={() => setReportReason(reason)}
                  className={cn(
                    'w-full text-left px-4 py-2.5 rounded-xl text-sm transition',
                    reportReason === reason
                      ? 'bg-red-50 text-red-600 font-medium border border-red-200'
                      : 'bg-gray-50 text-gray-700 hover:bg-gray-100'
                  )}
                >
                  {reportReason === reason ? '✓ ' : ''}{reason}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setShowReportModal(false); setReportReason(''); }}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-gray-100 text-gray-600 hover:bg-gray-200 transition"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (!reportReason) return;
                  setSubmittingReport(true);
                  try {
                    await supabase.from('post_reports').insert({
                      post_id: post.id,
                      reporter_id: currentUserId,
                      reason: reportReason,
                    });
                    toast({ title: '✅ Report submitted', description: 'Thank you for your feedback.', className: 'bg-green-50 border-green-200 text-green-800' });
                    setShowReportModal(false);
                    setReportReason('');
                  } catch {
                    toast({ title: 'Already reported', variant: 'destructive' });
                  } finally {
                    setSubmittingReport(false);
                  }
                }}
                disabled={!reportReason || submittingReport}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-red-500 text-white hover:bg-red-600 transition disabled:opacity-50"
              >
                {submittingReport ? 'Sending...' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Dialog.Root open={showPostPermissions} onOpenChange={setShowPostPermissions}><Dialog.Portal><Dialog.Overlay className="famo-comments-overlay"/><Dialog.Content className="famo-post-permissions" aria-describedby={undefined}><header className="flex items-center justify-between mb-4"><Dialog.Title className="font-bold text-lg">Post privacy</Dialog.Title><Dialog.Close aria-label="Close post privacy" className="social-action"><X size={20}/></Dialog.Close></header><PostPrivacySettings postId={post.id} userId={currentUserId} currentVisibility={post.visibility}/></Dialog.Content></Dialog.Portal></Dialog.Root>
      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowPrivacyModal(false)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-xl"
            onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-gray-900 mb-3">🔒 Post Privacy</h3>
            <div className="space-y-2">
              {[
                { key: 'public', label: '🌍 Public', desc: 'Everyone can see this' },
                { key: 'followers', label: '👥 Followers', desc: 'Only your followers' },
                { key: 'friends', label: '👫 Friends', desc: 'Only your friends' },
                { key: 'private', label: '🔒 Private', desc: 'Only you' },
              ].map(v => (
                <button
                  key={v.key}
                  onClick={async () => {
                    await supabase.from('posts')
                      .update({ visibility: v.key })
                      .eq('id', post.id);
                    setShowPrivacyModal(false);
                    if (onUpdate) onUpdate();
                    toast({ title: `✅ Privacy set to ${v.label}`, className: 'bg-green-50 border-green-200 text-green-800' });
                  }}
                  className={cn(
                    'w-full text-left px-4 py-3 rounded-xl transition flex items-start gap-3',
                    post.visibility === v.key
                      ? 'bg-indigo-50 border border-indigo-200'
                      : 'bg-gray-50 hover:bg-gray-100'
                  )}
                >
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{v.label}</p>
                    <p className="text-xs text-gray-400">{v.desc}</p>
                  </div>
                  {post.visibility === v.key && (
                    <span className="ml-auto text-indigo-600 font-bold">✓</span>
                  )}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowPrivacyModal(false)}
              className="w-full mt-3 py-2.5 rounded-xl text-sm font-medium bg-gray-100 text-gray-600 hover:bg-gray-200 transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Media */}
      {post.media_url && (
        <div className="famo-post-media relative bg-black">
          {post.type === 'video' ? (
            <div className="famo-post-video relative mx-auto w-full" style={{ aspectRatio: '9/16', '--post-video-ratio': videoSize?.url === post.media_url ? videoSize.ratio : 'auto' }}>
              <video
                ref={videoRef}
                src={post.media_url}
                className="w-full h-full object-contain"
                loop
                controls={!silentPreview && playing} muted={silentPreview} preload="metadata"
                playsInline
                poster={post.thumbnail_url || undefined}
                onLoadedMetadata={event => { const video = event.currentTarget; if (video.videoWidth && video.videoHeight) setVideoSize({url:post.media_url,ratio:`${video.videoWidth} / ${video.videoHeight}`}); if (!silentPreview) restorePlayback(event.currentTarget, readPlayback(post.media_url)); applyVideoSound(video); }}
                onTimeUpdate={event => { if (!silentPreview) savePlayback(post.media_url, playbackState(event.currentTarget)); }}
                onPlay={() => setPlaying(true)} onPause={event => { if (!silentPreview) savePlayback(post.media_url, playbackState(event.currentTarget)); setPlaying(false); }}
                onEnded={() => setPlaying(false)}
              />
              <VideoSoundButton videoRef={videoRef} source={post.media_url} onSoundChange={muted => { previewMuted.current = muted; }} />
              {!playing && (
                <button
                  onClick={openMedia}
                  aria-label="Open video"
                  className="absolute inset-0 flex items-center justify-center bg-black/20"
                >
                  <div className="w-16 h-16 bg-white/90 rounded-full flex items-center justify-center shadow-lg">
                    <Play className="w-7 h-7 text-gray-900 ml-1" />
                  </div>
                </button>
              )}
              {playing && <button onClick={openMedia} aria-label="Open video" className="absolute inset-0 cursor-pointer" />}
              {/* View count */}
              <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-1 bg-black/50 text-white text-xs px-2 py-1 rounded-full">
                <Eye className="w-3 h-3" />
                <span>{viewCount.toLocaleString()}</span>
              </div>
            </div>
          ) : (
            <img
              src={post.media_url}
              alt={post.caption || 'post'}
              className="w-full h-auto cursor-pointer hover:opacity-90 transition-opacity"
              onClick={openMedia}
              style={{ background: '#000' }}
            />
          )}
        </div>
      )}

      {/* Caption */}
      {post.caption && (
        <div className="px-4 py-3">
          <p className="text-sm text-gray-800 leading-relaxed"><PostCaption text={post.caption}/></p>
        </div>
      )}

      {/* Actions */}
      <div className="px-4 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Like */}
            <button
              aria-label={liked ? "Unlike" : "Like"}
              onClick={handleLike}
              className="flex items-center gap-1.5 group"
            >
              <Heart
                className={cn(
                  'w-6 h-6 transition-all',
                  liked ? 'fill-rose-500 text-rose-500 scale-110' : 'text-gray-400 group-hover:text-rose-400'
                )}
              />
              <span className={cn('text-sm font-medium', liked ? 'text-rose-500' : 'text-gray-500')}>
                {likeCount > 0 ? likeCount.toLocaleString() : ''}
              </span>
            </button>

            {/* Comment */}
            <button
              ref={commentsButton} aria-label="Open comments" aria-haspopup="dialog" aria-expanded={showComments} onClick={handleToggleComments}
              className="flex items-center gap-1.5 group"
            >
              <MessageCircle className="w-6 h-6 text-gray-400 group-hover:text-blue-400 transition" />
              <span className="text-sm font-medium text-gray-500">
                {commentCount > 0 ? commentCount.toLocaleString() : ''}
              </span>
            </button>

            <button onClick={handleShare} aria-label="Share" className="group"><Share2 className="w-6 h-6 text-gray-400" /></button>
            {/* Repost */}
            <button onClick={() => setShowRepostConfirm(true)} aria-label="Repost" className="group">
              <Repeat2 className="w-6 h-6 text-gray-400 group-hover:text-green-400 transition" />
            </button>

            {/* Gift (فيديو بس) */}
            {post.type === 'video' && currentUserId && currentUserId !== post.user_id && (
              <button
                aria-label="Gift" onClick={() => setShowGiftPanel(true)}
                className="group"
              >
                <Gift className="w-6 h-6 text-gray-400 group-hover:text-purple-400 transition" />
              </button>
            )}

            {post.type === 'video' && Number(post.gift_count || 0) > 0 && (
              <button
                onClick={() => {
                  setShowGifts(!showGifts);
                  if (!showGifts) fetchPostGifts();
                }}
                className="flex items-center gap-1 text-xs text-purple-500 font-medium"
              >
                <Gift className="w-4 h-4" />
                {Number(post.gift_count).toLocaleString()} gifts
              </button>
            )}
          </div>

          {/* Save */}
          <button aria-label={saved ? "Unsave" : "Save"} onClick={handleSave} className="group">
            <Bookmark
              className={cn(
                'w-6 h-6 transition-all',
                saved ? 'fill-indigo-500 text-indigo-500' : 'text-gray-400 group-hover:text-indigo-400'
              )}
            />
          </button>
        </div>

        {/* Comments Section */}
        {/* Keep the feed mounted; the portal locks background scrolling without changing layout. */}
        <Dialog.Root open={showComments} onOpenChange={setShowComments}><Dialog.Portal>
          <Dialog.Overlay className="famo-comments-overlay" />
          <Dialog.Content className="famo-comments-sheet" style={commentViewport.sheetStyle} aria-describedby={undefined} onOpenAutoFocus={event => { event.preventDefault(); commentsClose.current?.focus({ preventScroll: true }); }} onCloseAutoFocus={event => { event.preventDefault(); commentsButton.current?.focus({ preventScroll: true }); }}>
            <header className="famo-comments-heading"><span className="famo-comments-handle"/><Dialog.Title>Conversation</Dialog.Title><Dialog.Close ref={commentsClose} aria-label="Close comments"><X size={20}/></Dialog.Close></header>
          <div className="famo-comments-list space-y-3" ref={node => { if (node) node.scrollTop = commentsPosition.current; }} onScroll={event => { commentsPosition.current = event.currentTarget.scrollTop; }}>
            <div className="h-px bg-gray-100" />
            {loadingComments && comments.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-2">Loading...</p>
            ) : comments.length === 0 ? (
              <FamoEmptyState compact title="Start a little conversation">A kind word can be the beginning of a Famo friendship.</FamoEmptyState>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="flex gap-2">
                  <div className="flex-1">
                    <div className="bg-gray-50 rounded-2xl px-3 py-2">
                      <ProfileIdentity compact profile={identityFor({...c.profiles,id:c.user_id})}/>
                      <p className="text-sm text-gray-700"><PostCaption text={c.content||''}/></p>
                    </div>
                    <button
                      onClick={() => {
                        setReplyTo((prev) => (prev === c.id ? null : c.id));
                        setReplyContent('');
                        setMentionOpen(false);setCommentError('');
                        commentInput.current?.focus({ preventScroll: true });
                      }}
                      disabled={submittingComment} className="text-xs text-gray-400 hover:text-indigo-500 mt-1 ml-2 transition"
                    >
                      Reply
                    </button>

                    {/* Replies */}
                    {c.replies && c.replies.length > 0 && (
                      <div className="mt-2 ml-2 space-y-2">
                        {c.replies.map(r => (
                          <div key={r.id} className="flex gap-2">
                            <div className="bg-indigo-50 rounded-2xl px-3 py-1.5 flex-1">
                              <ProfileIdentity compact profile={identityFor(r.profiles)}/>
                              <p className="text-xs text-gray-700"><PostCaption text={r.content||''}/></p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

          </div>
            {/* Add Comment */}
            {currentUserId && (
              <div className="famo-comments-compose">
                {replyTo && <div className="flex justify-between items-center text-xs text-indigo-600"><span>Replying to {comments.find(c => c.id === replyTo)?.profiles?.name || 'a Famo member'}</span><button disabled={submittingComment} onClick={() => {setReplyTo(null);setMentionOpen(false);setCommentError('');}} aria-label="Cancel reply"><X size={16}/></button></div>}
                {mentionOpen&&<div className="famo-comment-mentions"><FriendsPicker variant="share" actionLabel="Mention" disabled={submittingComment} hint="Choose a friend to link in your comment. No new mention notification is sent." onSelect={selectCommentFriend}/></div>}
                {commentError&&<p role="alert" className="text-sm">{commentError}</p>}
                <div className="famo-comments-compose-row">
                <button type="button" className="famo-comment-mention-toggle" aria-label="Mention a friend" aria-expanded={mentionOpen} disabled={submittingComment} onClick={()=>setMentionOpen(v=>!v)}> @ </button>
                <input
                  type="text"
                  value={replyTo ? replyContent : newComment}
                  onChange={(e) => replyTo ? setReplyContent(e.target.value) : setNewComment(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (replyTo ? handleSubmitReply(replyTo) : handleSubmitComment())}
                  disabled={submittingComment} ref={commentInput} aria-label="Add a comment" placeholder="Add a comment..."
                  className="flex-1 bg-gray-100 rounded-full px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-300"
                />
                <button
                  onClick={() => replyTo ? handleSubmitReply(replyTo) : handleSubmitComment()}
                  disabled={!(replyTo ? replyContent : newComment).trim() || submittingComment}
                  className="bg-indigo-500 text-white px-4 py-2 rounded-full text-sm font-medium disabled:opacity-50 hover:bg-indigo-600 transition"
                >
                  {replyTo ? 'Reply' : 'Post'}
                </button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal></Dialog.Root>

        {/* Gifts Section */}
        {showGifts && post.type === 'video' && (
          <div className="mt-3 space-y-2">
            <div className="h-px bg-gray-100" />
            <p className="text-xs font-semibold text-gray-500">🎁 Gifts Received</p>
            {loadingGifts ? (
              <Loader2 className="w-4 h-4 animate-spin mx-auto text-purple-400" />
            ) : postGifts.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-2">No gifts yet</p>
            ) : (
              <div className="space-y-2">
                {/* صاحب المحتوى يشوف كل التفاصيل */}
                {currentUserId === post.user_id ? (
                  postGifts.map((g) => (
                    <div key={g.id} className="flex items-center gap-2">
                      <img
                        src={g.sender?.avatar_url || '/default-avatar.svg'}
                        className="w-7 h-7 rounded-full object-cover cursor-pointer"
                        onClick={() => navigate(`/user/${g.sender?.profile_id}`)}
                      />
                      <div className="flex-1">
                        <p
                          className="text-xs font-semibold text-gray-900 cursor-pointer hover:underline"
                          onClick={() => navigate(`/user/${g.sender?.profile_id}`)}
                        >
                          {g.sender?.name}
                        </p>
                        <p className="text-xs text-gray-400">sent {g.gift?.name_en}</p>
                      </div>
                      <div className="text-right">
                        {g.gift?.icon_url && (
                          <img src={g.gift.icon_url} className="w-8 h-8 object-contain" />
                        )}
                        <p className="text-xs text-green-600 font-semibold">
                          +{g.gems_awarded} 💎
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  /* الزائر يشوف الإجمالي بس */
                  <div className="flex items-center justify-between bg-purple-50 rounded-xl p-3">
                    <div className="flex items-center gap-2">
                      <Gift className="w-5 h-5 text-purple-500" />
                      <p className="text-sm font-semibold text-purple-700">
                        {postGifts.length} gift{postGifts.length !== 1 ? 's' : ''} sent
                      </p>
                    </div>
                    <p className="text-sm font-bold text-green-600">
                      +{postGifts.reduce((sum, g) => sum + (g.gems_awarded || 0), 0).toLocaleString()} 💎
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {showGiftPanel && (
        <PostGiftPanel
          postId={post.id}
          postRecipientId={post.user_id}
          postType={post.type}
          onClose={() => setShowGiftPanel(false)}
          onGiftSent={() => {
            if (onUpdate) onUpdate();
          }}
        />
      )}

      {/* Repost indicator */}
      {post.repost_of && (
        <div className="px-4 pt-3 pb-1 flex items-center gap-1.5 text-xs text-gray-400 border-b border-gray-50">
          <span>🔄</span>
          <span className="font-medium text-gray-500">Reposted from</span>
          {post.original_user_name && (
            <span
              className="font-bold text-indigo-500 cursor-pointer hover:underline"
              onClick={() => navigate(`/user/${post.original_user_profile_id}`)}
            >
              {post.original_user_name}
            </span>
          )}
        </div>
      )}


      <MediaViewer onActionHost={setLocalActionHost} playbackBridge={playbackBridge.current} items={[{url:post.media_url,type:post.type,title:post.caption,poster:post.thumbnail_url,creator:identityFor(author),onPlay:recordVideoView}]} index={showLightbox ? 0 : null} onIndexChange={() => {}} onClose={() => setShowLightbox(false)} />
      {showRepostConfirm && <RepostDialog key={post.id} post={post} userId={currentUserId} requireQuality={requireQuality} onClose={()=>setShowRepostConfirm(false)} onSuccess={()=>toast({title:'✅ Reposted!',className:'bg-green-50 border-green-200 text-green-800'})}/>}
    </div>
  );
}


