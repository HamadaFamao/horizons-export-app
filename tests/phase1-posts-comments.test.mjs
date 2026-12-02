import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { getPublishMergeBlockReason } from '../src/lib/studioMergeGuard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const rpcCalls = [];
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/supabaseClient') {
      return {
        shortCircuit: true,
        url: 'famo-test://mock-supabase',
      };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'famo-test://mock-supabase') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `
          export const supabase = {
            rpc: async (name, args) => {
              globalThis.__famoTestRpcCalls.push({ name, args });
              return {
                data: {
                  success: true,
                  comment_id: args.p_comment_id,
                  content: args.p_content,
                  edited_at: '2026-12-02T00:05:00Z',
                },
                error: null,
              };
            },
          };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

globalThis.__famoTestRpcCalls = rpcCalls;
const { normalizeComment, updateComment } = await import('../src/lib/postsService.js');

test('FAMO-000028: getPublishMergeBlockReason blocks unmerged or in-progress merges and allows complete posts', () => {
  assert.equal(
    getPublishMergeBlockReason({
      type: 'photo',
      selectedTrack: { id: 12, title: 'Track' },
    }),
    'unmerged_photo_audio'
  );

  assert.equal(
    getPublishMergeBlockReason({
      type: 'photo',
      customVideoOverlay: { url: 'blob:video', visible: true },
    }),
    'unmerged_photo_video'
  );

  assert.equal(
    getPublishMergeBlockReason({
      type: 'video',
      slideshowBusy: true,
    }),
    'merging_in_progress'
  );

  assert.equal(
    getPublishMergeBlockReason({
      type: 'video',
      mergingPhotoAudio: true,
    }),
    'merging_in_progress'
  );

  assert.equal(
    getPublishMergeBlockReason({
      type: 'video',
      slideshowStudioOpen: true,
    }),
    'merging_in_progress'
  );

  assert.equal(
    getPublishMergeBlockReason({
      type: 'video',
      editorState: {
        composition: { photos: [{ name: 'a.jpg' }], sound: {} },
        compositionAssembled: false,
      },
    }),
    'unmerged_slideshow'
  );

  assert.equal(
    getPublishMergeBlockReason({
      type: 'video',
      editorState: {
        embeddedAudio: true,
        compositionAssembled: true,
        composition: { photos: [{ name: 'a.jpg' }], sound: {} },
      },
    }),
    null
  );

  assert.equal(getPublishMergeBlockReason({ type: 'photo' }), null);
  assert.equal(getPublishMergeBlockReason({ type: 'text' }), null);
  assert.equal(getPublishMergeBlockReason({ type: 'video', selectedTrack: { id: 5 } }), null);
});

test('FAMO-000026: normalizeComment exposes editedAt & canEdit and updateComment validates and invokes RPC', async () => {
  const c = normalizeComment({
    id: 42,
    post_id: 99,
    user_id: 'u1',
    content: 'Edited text',
    created_at: '2026-12-01T10:00:00Z',
    edited_at: '2026-12-01T12:00:00Z',
    is_mine: true,
    can_edit: true,
    can_delete: true,
  });

  assert.equal(c.id, 42);
  assert.equal(c.editedAt, '2026-12-01T12:00:00Z');
  assert.equal(c.edited_at, '2026-12-01T12:00:00Z');
  assert.equal(c.canEdit, true);
  assert.equal(c.canDelete, true);

  const emptyRes = await updateComment(42, '   ');
  assert.equal(emptyRes.success, false);
  assert.equal(emptyRes.error, 'empty');
  assert.equal(rpcCalls.length, 0);

  const okRes = await updateComment(42, '  Updated comment text  ');
  assert.equal(okRes.success, true);
  assert.equal(okRes.commentId, 42);
  assert.equal(okRes.content, 'Updated comment text');
  assert.equal(okRes.editedAt, '2026-12-02T00:05:00Z');
  assert.equal(rpcCalls.length, 1);
  assert.deepEqual(rpcCalls[0], {
    name: 'update_post_comment',
    args: { p_comment_id: 42, p_content: 'Updated comment text' },
  });
});

test('FAMO-000021 & FAMO-000026 structural checks in PostCard, wall-experience CSS & HashtagPage', () => {
  const postCard = fs.readFileSync(path.join(ROOT, 'src/components/PostCard.jsx'), 'utf8');
  const wallCss = fs.readFileSync(path.join(ROOT, 'src/components/wall-experience.css'), 'utf8');
  const hashtagPage = fs.readFileSync(path.join(ROOT, 'src/pages/HashtagPage.jsx'), 'utf8');

  // Portal-backed Radix DropdownMenu so owner delete menu is never clipped on short text posts
  assert.match(postCard, /DropdownMenu/);
  assert.match(postCard, /DropdownMenuContent[^>]*z-\[95\][^>]*dark:bg-slate-900/s);
  assert.match(postCard, /deleteMyPost\(post\.id\)/);
  // Dark mode + unified bottom composer comment editing & copy actions
  assert.match(postCard, /updateComment\(/);
  assert.match(postCard, /handleCopyComment\(/);
  assert.match(postCard, /handleStartEditComment\(/);
  assert.match(postCard, /let editingCommentItem = null/);
  assert.match(postCard, /value=\{[\s\S]*editingCommentItem[\s\S]*editingCommentText[\s\S]*\}/);
  assert.match(postCard, /if \(isEditing\) setEditingCommentText\(next\.text\)/);
  assert.match(postCard, /ref=\{commentsListRef\}/);
  assert.match(postCard, /feed_moments\.comments_ui\.edited_badge/);
  assert.doesNotMatch(wallCss, /\.dark \.famo-comments-list button/);
  // HashtagPage refreshes/removes deleted post via onUpdate
  assert.match(hashtagPage, /onUpdate=\{?\(\)\s*=>\s*refreshPost\(post\.id\)\}?/);
});

test('FAMO-000028 & Dark mode button contrast in PostUploader & DeviceCompositionEditor', () => {
  const uploader = fs.readFileSync(path.join(ROOT, 'src/components/PostUploader.jsx'), 'utf8');
  const compEditor = fs.readFileSync(path.join(ROOT, 'src/components/studio/DeviceCompositionEditor.jsx'), 'utf8');

  assert.match(uploader, /getPublishMergeBlockReason\(/);
  assert.match(uploader, /handleMergePhotoWithAudio/);
  assert.match(uploader, /Boolean\(publishMergeBlockReason\)/);
  assert.match(uploader, /dark:from-amber-950\/80[\s\S]{0,400}dark:text-amber-100[\s\S]{0,400}photo_tab_slideshow_cta/);
  assert.match(compEditor, /compositionAssembled:\s*true/);
  assert.match(compEditor, /compositionAssembled:\s*false/);
});
