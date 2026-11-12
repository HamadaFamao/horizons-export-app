import {receiptAttempt,recoverableAttempt} from '@/lib/audioStudio/publicationReceipt.mjs';
import {VIDEO_MAX_BYTES,VIDEO_SIZE_MESSAGE,videoSizeAllowed} from '@/lib/audioStudio/videoLimits.mjs';
import {addHashtags} from '@/lib/postText';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { qualityError } from '@/lib/qualityGate';
import { generateVideoPoster } from '@/lib/videoPoster';
import { Image, Video, X, Loader2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

export default function PostUploader({ onPostCreated, userId, initialType = 'photo', adminManagement = false, localReview = false, renderRecorder, renderMediaEditor, localDraft, onLocalDraftChange, localDraftSaved = true, publicationAdapter = null, momentLayout = false }) {
  const { user } = useAuth();
  const draftMode = localReview || Boolean(onLocalDraftChange);
  const { requireQuality, status: qualityStatus } = useQualityGate();
  const { toast } = useToast();
  const [type, setType] = useState(draftMode ? localDraft?.type || initialType : initialType); // 'photo' | 'video' | 'text'
  const [file, setFile] = useState(draftMode ? localDraft?.file || null : null);
  const [sourceFile, setSourceFile] = useState(draftMode ? localDraft?.sourceFile || null : null);
  const [preview, setPreview] = useState(() => draftMode && localDraft?.file ? URL.createObjectURL(localDraft.file) : null);
  const [caption, setCaption] = useState(draftMode ? localDraft?.caption || '' : '');
  const [tagDraft,setTagDraft]=useState(draftMode ? localDraft?.tagDraft || '' : ''),[tagError,setTagError]=useState('');
  const [visibility, setVisibility] = useState(draftMode ? localDraft?.visibility || 'public' : 'public');
  const [editorState, setEditorState] = useState(draftMode ? localDraft?.editorState || null : null);
  const [draftTransition,setDraftTransition]=useState(false);
  const draftActive=useRef(true);
  useEffect(()=>{draftActive.current=true;return()=>{draftActive.current=false;};},[]);
  const attempt=useRef(localDraft?.publishAttempt || null);
  const [attemptBlocked,setAttemptBlocked]=useState(Boolean(localDraft?.publishAttempt));
  const [receiptStatus,setReceiptStatus]=useState('');
  const momentPreviewRef=useRef(null),focusSavedPreview=useRef(false);
  const TagsContainer=momentLayout?'details':'div';
  useEffect(()=>{if(momentLayout&&preview&&focusSavedPreview.current){focusSavedPreview.current=false;momentPreviewRef.current?.scrollIntoView({block:'start',behavior:'instant'});momentPreviewRef.current?.focus({preventScroll:true});}},[momentLayout,preview]);
  const receiptMode=Boolean(publicationAdapter && draftMode && !adminManagement && (!userId || userId===user?.id));
  const changeEditorState = useCallback(value => setEditorState(value), []);
  useEffect(() => {
    if (draftMode) Promise.resolve().then(()=>onLocalDraftChange?.({type,file,sourceFile,caption,tagDraft,visibility,editorState,publishAttempt:attempt.current})).catch(()=>{});
  }, [draftMode,onLocalDraftChange,type,file,sourceFile,caption,tagDraft,visibility,editorState]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef(null);
  const recordInputRef = useRef(null);
  const submitting = useRef(false);
  const published = useRef(false);
  const [submitError, setSubmitError] = useState('');
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // Use provided userId (for admin) or current user's id
  const targetUserId = userId || user?.id;
  const isAdminOperation = adminManagement;

  useEffect(() => {
    console.log('[PostUploader] Loaded', { userId });
  }, [userId]);

  const handleFileSelect = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    // Validate
    const isVideo = selected.type.startsWith('video/');
    const isImage = selected.type.startsWith('image/');

    if (type === 'photo' && !isImage) {
      toast({ title: 'Please select an image file', variant: 'destructive' });
      return;
    }
    if (type === 'video' && !isVideo) {
      toast({ title: 'Please select a video file', variant: 'destructive' });
      return;
    }

    // Size limits
    const maxSize = type === 'video' ? VIDEO_MAX_BYTES : 10 * 1024 * 1024;
    if (selected.size > maxSize || (type === 'video' && !videoSizeAllowed(selected))) {
      if(type === 'video')setSubmitError(VIDEO_SIZE_MESSAGE);
      toast({
        title: type === 'video' ? VIDEO_SIZE_MESSAGE : 'Image max size is 10MB',
        variant: 'destructive'
      });
      return;
    }

    setSubmitError('');
    setFile(selected);
    setSourceFile(selected);
    setEditorState(momentLayout && editorState?.sound ? {sound:editorState.sound} : null);
    setPreview(URL.createObjectURL(selected));
  };

  const handleRemoveFile = () => {
    setFile(null);
    setSourceFile(null);
    setEditorState(null);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const snapshot = marker => ({type,file,sourceFile,caption,tagDraft,visibility,editorState,publishAttempt:marker});
  async function acceptReceipt(result) {
    if(result.state!=='committed')throw Error('Publication not confirmed');
    if(!draftActive.current)return;
    // Keep media until acknowledgement itself has reached durable draft storage.
    attempt.current={...attempt.current,status:'committed',postId:result.post_id};
    await onLocalDraftChange(snapshot(attempt.current));
    if(!draftActive.current)return;
    await onLocalDraftChange({type,file:null,sourceFile:null,caption:'',tagDraft:'',visibility,editorState:null,publishAttempt:null});
    attempt.current=null;setAttemptBlocked(false);setFile(null);setSourceFile(null);setEditorState(null);setPreview(null);setCaption('');setTagDraft('');
    setReceiptStatus(publicationAdapter?.simulation ? 'Test publication confirmed. Nothing was published to FAMO.' : 'Publication confirmed.');setSubmitError('');onPostCreated?.();
  }
  async function recoverPublication(retry=false) {
    if(localReview || !receiptMode || !recoverableAttempt(attempt.current,targetUserId) || submitting.current)return;
    submitting.current=true;setUploading(true);setSubmitError('');
    try {
      const result=await publicationAdapter.check(attempt.current);
      if(!draftActive.current)return;
      if(result.state==='committed')await acceptReceipt(result);
      else if(retry){
        await onLocalDraftChange(snapshot(attempt.current));
        if(!draftActive.current)return;
        await acceptReceipt(await publicationAdapter.publish(attempt.current));
      } else setReceiptStatus('Not confirmed. You can retry this same request safely.');
    } catch {if(draftActive.current){setReceiptStatus('');setSubmitError('Could not confirm publication. Your draft is saved. Check again when connected.');}}
    finally {submitting.current=false;if(draftActive.current)setUploading(false);}
  }
  const handleSubmit = async () => {
    if(momentLayout && editorState?.composition?.sound){setSubmitError('Prepare and save your music video before publishing.');return;}
    if(draftMode && attempt.current){setSubmitError('Publication confirmation pending. Your draft is kept. Do not resend this post.');return;}
    // Local acceptance must never enter the upload/publish path, even via Enter.
    if(published.current) { setSubmitError('This post was already sent. Reload before creating another post.'); return; }
    if (localReview) { setSubmitError('Publishing is disabled in this local review.'); return; }
    if(draftMode && (!localDraftSaved || draftTransition)) return;
    if(receiptMode && type !== 'video'){setSubmitError('This studio publishes videos. Your draft is kept. Use the existing post tools for photos or text.');return;}
    if(type === 'video' && !videoSizeAllowed(file)){setSubmitError(VIDEO_SIZE_MESSAGE);return;}
    if(tagDraft.trim()){setTagError('Tap Add hashtags or clear this field before sharing.');return;}
    if (!requireQuality()) return;
    if (!targetUserId) { setSubmitError('Your session is still loading. Please try again.'); return; }
    if ((type !== 'text' && !file) || (type === 'text' && !caption.trim()) || submitting.current) return;
    submitting.current = true;
    setSubmitError('');
    setUploading(true);
    setUploadProgress(0);

    try {
      if(draftMode) await onLocalDraftChange({type,file,sourceFile,caption,tagDraft,visibility,editorState,publishAttempt:attempt.current});
      if(!draftActive.current) throw Error('Draft closed. Saved video retained.');
      let mediaUrl = null;
      let thumbnailUrl = null;
      // Prepare the frame BEFORE uploading anything. A failed public-video
      // preview leaves the existing draft editable and does not publish a post.
      let poster=null;
      if(type === 'video' && visibility === 'public'){
        try{poster=await generateVideoPoster(file);}catch{throw Object.assign(new Error('Could not prepare the video thumbnail. Your video and draft are saved. Please try again.'),{studioPosterError:true});}
      }

      if (type !== 'text') {
        const ext = file.name.split('.').pop();
        const uploadOwnerId = user?.id;
        const fileName = `${uploadOwnerId}/${Date.now()}.${ext}`;

        console.log('DEBUG: Uploading to path:', fileName);

        const { error: uploadError } = await supabase.storage
          .from('posts')
          .upload(fileName, file, { upsert: false });

        if (uploadError) {
          console.error('DEBUG: Upload error:', uploadError);
          throw uploadError;
        }

        const { data: urlData } = supabase.storage
          .from('posts')
          .getPublicUrl(fileName);

        mediaUrl = urlData.publicUrl;
        if (poster) {
          const posterName = `${uploadOwnerId}/posters/${crypto.randomUUID()}.jpg`;
          const { error: posterError } = await supabase.storage.from('posts')
            .upload(posterName, poster, { contentType: 'image/jpeg', upsert: false });
          if (posterError) throw new Error('Your video preview could not be uploaded. Your post has not been published. Please try again.');
          thumbnailUrl = supabase.storage.from('posts').getPublicUrl(posterName).data.publicUrl;
        }
      }

      const postData = {
        user_id: targetUserId,
        type,
        caption: caption.trim() || null,
        media_url: mediaUrl,
        ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
        visibility,
        is_public: true,
      };

      if(draftMode && !draftActive.current) throw Error('Draft closed before publishing.');
      if(draftMode){
        attempt.current=receiptMode ? (publicationAdapter.createAttempt||receiptAttempt)(targetUserId,postData) : {id:crypto.randomUUID(),status:'confirmation-pending',startedAt:Date.now(),owner:targetUserId};
        setAttemptBlocked(true);
        await onLocalDraftChange({type,file,sourceFile,caption,tagDraft,visibility,editorState,publishAttempt:attempt.current});
        if(!draftActive.current)throw Error('Draft closed before publication.');
      }
      if(receiptMode){
        await acceptReceipt(await publicationAdapter.publish(attempt.current));
        return;
      }
      const insertDirectly = async () => {
        const { error: postError } = await supabase
          .from('posts')
          .insert(postData);

        if (postError) throw postError;
      };

      if (isAdminOperation) {
        const { data: result, error } = await supabase.rpc('admin_create_user_post', {
          p_user_id: targetUserId, p_type: type, p_caption: postData.caption,
          p_media_url: mediaUrl, p_thumbnail_url: thumbnailUrl,
          p_visibility: visibility, p_is_public: postData.is_public,
        });
        if (error) throw error;
        if (!result?.success) throw new Error('Admin post creation failed');

        toast({
          title: '✅ Post created for user!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      } else {
        await insertDirectly();
        toast({
          title: '✅ Post shared!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      }

      if(draftMode){published.current=true;await onLocalDraftChange({type,file:null,sourceFile:null,caption:'',tagDraft:'',visibility,editorState:null,publishAttempt:null});attempt.current=null;setAttemptBlocked(false);}
      setFile(null);
      setSourceFile(null);
      setEditorState(null);
      setPreview(null);
      setCaption('');setTagDraft('');setTagError('');
      published.current=false;
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (onPostCreated) onPostCreated();

    } catch (err) {
      console.error('[POST_ERROR]', err);
      const message = attempt.current ? 'Publication confirmation pending. Your draft is kept. Do not resend this post.' : published.current ? 'Post sent, but the local draft could not be cleared. Do not send it again.' : err.studioPosterError ? err.message : qualityError(err, 'Your post could not be shared yet. Please try again.');
      setSubmitError(message);
      toast({ title: 'Before you share', description: message, variant: 'destructive' });
    } finally {
      submitting.current = false;
      setUploading(false);
      setUploadProgress(0);
    }
  };

  if (qualityStatus?.enabled && !qualityStatus.complete) return <section className="rounded-2xl border border-rose-100 bg-rose-50 p-5 space-y-3"><h2 className="font-semibold text-slate-900">Before you share</h2><p className="text-sm text-slate-600">Add your photo and display name so people can recognize you.</p><button type="button" onClick={requireQuality} className="min-h-12 rounded-xl bg-rose-600 px-5 text-white">Complete profile</button></section>;

  const MediaPicker = draftMode ? "div" : "label";
  return (
    <form aria-label="Create a post" onSubmit={event => { event.preventDefault(); return handleSubmit(); }} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <fieldset disabled={uploading || draftTransition || attemptBlocked} className="min-w-0">
      {/* Type Toggle */}
      {(!momentLayout || type !== 'video') && <div className="flex gap-2 mb-4">
        <button type="button"
          disabled={receiptMode}
          aria-pressed={type === 'photo'}
          onClick={() => { setType('photo'); handleRemoveFile(); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition',
            type === 'photo'
              ? 'bg-rose-500 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          <Image className="w-4 h-4" />
          Photo
        </button>
        <button type="button"
          aria-pressed={type === 'video'}
          onClick={() => { setType('video'); handleRemoveFile(); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition',
            type === 'video'
              ? 'bg-purple-500 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          <Video className="w-4 h-4" />
          Video
        </button>
        <button type="button"
          disabled={receiptMode}
          aria-pressed={type === 'text'}
          onClick={() => { setType('text'); handleRemoveFile(); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition',
            type === 'text'
              ? 'bg-amber-500 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          <span className="text-base">✍️</span>
          Text
        </button>
      </div>}

      {draftMode && type === 'video' && !preview && renderRecorder?.({editorState, draftSaved:localDraftSaved, onChange:async value=>{await onLocalDraftChange({type,file,sourceFile,caption,tagDraft,visibility,editorState:value,publishAttempt:attempt.current});setEditorState(value);},onRecorded:async (next,value)=>{if(!videoSizeAllowed(next))throw Error(VIDEO_SIZE_MESSAGE);await onLocalDraftChange({type,file:next,sourceFile:next,caption,tagDraft,visibility,editorState:value,publishAttempt:attempt.current});focusSavedPreview.current=true;setEditorState(value);setFile(next);setSourceFile(next);setPreview(URL.createObjectURL(next));}})}
      {type === "video" && <p>Video limit: 50 MB. Larger files will not replace your saved draft.</p>}
      {/* File Upload Area */}
      {type !== 'text' && !preview && (
        type === 'video' ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <MediaPicker className="flex-1 cursor-pointer">
                <input
                  type="file"
                  disabled={draftMode && !localDraftSaved}
                  accept="video/*"
                  ref={recordInputRef}
                  aria-label="Record video with camera"
                  hidden={draftMode}
                  capture="environment"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <div className="flex items-center justify-center gap-2 bg-purple-100 text-purple-700 py-2.5 rounded-xl text-sm font-medium hover:bg-purple-200 transition">
                  {draftMode ? <button type="button" disabled={!localDraftSaved} onClick={e=>{e.preventDefault();recordInputRef.current?.click();}}><span aria-hidden="true">📹</span> Record Video</button> : "📹 Record Video"}
                </div>
              </MediaPicker>

              <MediaPicker className="flex-1 cursor-pointer">
                <input
                  ref={fileInputRef}
                  hidden={draftMode}
                  aria-label="Upload video from device"
                  type="file"
                  disabled={draftMode && !localDraftSaved}
                  accept="video/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <div className="flex items-center justify-center gap-2 bg-gray-100 text-gray-700 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-200 transition">
                  {draftMode ? <button type="button" disabled={!localDraftSaved} onClick={e=>{e.preventDefault();fileInputRef.current?.click();}}><span aria-hidden="true">📤</span> Upload Video</button> : "📂 Upload Video"}
                </div>
              </MediaPicker>
            </div>
          </div>
        ) : (
          <label className="block cursor-pointer">
            <input
              ref={fileInputRef}
              type="file"
                  disabled={draftMode && !localDraftSaved}
              accept="image/*"
              onChange={handleFileSelect}
              className="hidden"
            />
            <div className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center hover:border-indigo-300 hover:bg-indigo-50/30 transition">
              <Upload className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm text-gray-500 font-medium">Upload Photo</p>
              <p className="text-xs text-gray-400 mt-1">JPG, PNG, WEBP (max 10MB)</p>
            </div>
          </label>
        )
      )}

      {type !== 'text' && preview && (
        <div ref={momentPreviewRef} tabIndex={momentLayout?-1:undefined} aria-label={momentLayout?"Saved video preview":undefined} className={cn("relative rounded-xl overflow-hidden mb-4",momentLayout&&"moment-preview")}>
          {type === 'photo' ? (
            <img src={preview} alt="preview" className="w-full max-h-64 object-cover" />
          ) : (
            <video src={preview} className={momentLayout?"w-full object-contain":"w-full max-h-64 object-cover"} controls playsInline />
          )}
          <button type="button"
            aria-label="Remove selected media"
            onClick={handleRemoveFile}
            className="absolute top-2 right-2 bg-black/60 text-white p-1.5 rounded-full hover:bg-black/80"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {type === 'video' && sourceFile && renderMediaEditor?.({
        sourceFile,
        onCommit: async (next,value) => {
          if(!draftMode || !draftActive.current || attempt.current)throw Error('Draft is not editable');
          if(!videoSizeAllowed(next))throw Error(VIDEO_SIZE_MESSAGE);
          await onLocalDraftChange({type,file:next,sourceFile:next,caption,tagDraft,visibility,editorState:value,publishAttempt:null});
          if(!draftActive.current)return;
          focusSavedPreview.current=true;setEditorState(value);setFile(next);setSourceFile(next);setPreview(URL.createObjectURL(next));
        },
        initialEditorState: editorState,
        onEditorStateChange: changeEditorState,
        commitEditorState: draftMode ? async value => { if(!onLocalDraftChange || !draftActive.current)throw Error('Durable draft save unavailable');setDraftTransition(true);try{await onLocalDraftChange({type,file,sourceFile,caption,tagDraft,visibility,editorState:value,publishAttempt:attempt.current});if(draftActive.current)setEditorState(value);}finally{if(draftActive.current)setDraftTransition(false);} } : undefined,
        draftSaved: localDraftSaved,
        onUseFile: nextFile => { if(!videoSizeAllowed(nextFile)){setSubmitError(VIDEO_SIZE_MESSAGE);return;} setFile(nextFile); setPreview(URL.createObjectURL(nextFile)); },
      })}

      {draftMode && type === 'video' && file && file !== sourceFile && preview && <a href={preview} download="famo-local-mixed.mp4">Download saved exported video</a>}
      {/* Caption */}
      {draftMode && <label htmlFor="local-post-caption">Post caption {!momentLayout&&<small id="local-caption-help">Write the text viewers will see with your video or post. This is not the file name.</small>}</label>}
      <textarea
        id={draftMode ? "local-post-caption" : undefined}
        aria-describedby={draftMode && !momentLayout ? "local-caption-help" : undefined}
        aria-label="Post caption"
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder={draftMode ? "Describe your video for viewers…" : "Write a caption..."}
        maxLength={500}
        rows={2}
        className="w-full bg-gray-50 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-300 resize-none mt-3"
      />
      <p className="text-xs text-gray-400 text-right">{caption.length}/500</p>

      <TagsContainer className="mt-3 mb-3">{momentLayout&&<summary># Hashtags (optional)</summary>}<label className="text-sm font-medium" htmlFor="post-hashtags">Hashtags</label><div className="flex gap-2 mt-1"><input id="post-hashtags" value={tagDraft} onChange={e=>{setTagDraft(e.target.value);setTagError('');}} placeholder="#Travel #Music" maxLength={500} className="min-w-0 flex-1 rounded-xl border bg-transparent p-2"/><button type="button" disabled={!tagDraft.trim()} className="rounded-xl border px-3" onClick={()=>{try{setCaption(addHashtags(caption,tagDraft));setTagDraft('');setTagError('');}catch(e){setTagError(e.message);}}}>Add hashtags</button></div><p className="text-xs mt-1">Add tags to your caption before sharing.</p>{tagError&&<p role="alert">{tagError}</p>}</TagsContainer>
      {/* Visibility */}
      <div className={momentLayout?"moment-privacy":"flex gap-2 mt-3"} aria-label="Post audience">
        {[
          { key: 'public', label: '🌍 Public' },
          { key: 'followers', label: '👥 Followers' },
          { key: 'friends', label: '👫 Friends' },
          { key: 'private', label: '🔒 Private' },
        ].map(v => (
          <button
            key={v.key}
            type="button"
            aria-pressed={visibility === v.key}
            onClick={() => setVisibility(v.key)}
            className={cn(
              'flex-1 py-2 rounded-xl text-xs font-medium transition',
              visibility === v.key
                ? 'bg-indigo-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      </fieldset>
      {attemptBlocked && <p role="status">Publication confirmation pending. Your video, caption and privacy are saved. Sending again is blocked until this attempt is checked.</p>}
      {submitError && <p role="alert" className="mt-3 text-sm text-red-600">{submitError}</p>}
      {receiptStatus && <p role="status" className="studio-publication-result">{receiptStatus}</p>}
      {receiptMode && recoverableAttempt(attempt.current,targetUserId) && <div>
        <button type="button" disabled={localReview || uploading} onClick={()=>recoverPublication(false)}>Check publication result</button>
        {receiptStatus.startsWith('Not confirmed.') && <button type="button" disabled={localReview || uploading} onClick={()=>recoverPublication(true)}>Retry same publication</button>}
      </div>}
      {localReview && <p>Preview only — publishing is disabled. Your draft stays saved.</p>}
      {/* Submit */}
      <button
        type="submit"
        disabled={Boolean(momentLayout && editorState?.composition?.sound) || attemptBlocked || localReview || (draftMode && (!localDraftSaved || draftTransition)) || (type !== 'text' && !file) || uploading || (type === 'text' && !caption.trim())}
        className={cn("w-full mt-3 bg-gradient-to-r from-rose-500 to-pink-500 text-white py-3 rounded-xl font-semibold text-sm disabled:opacity-50 hover:opacity-90 transition flex items-center justify-center gap-2",momentLayout&&"moment-publish")}
      >
        {uploading ? (
          <><Loader2 className="w-4 h-4 animate-spin" /> Uploading...</>
        ) : (
          draftMode ? <><span aria-hidden="true">🚀</span> Publish Post</> : 'Share Post'
        )}
      </button>
    </form>
  );
}








