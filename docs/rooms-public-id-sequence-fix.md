# Rooms Public ID sequence fix — 2026-09-14

## Scope and deployment

Applied to Supabase project `wymywyrdahtahkfxxkkt` as migration
`20260914131137_rooms_public_id_sequence_reference`.

Only `public.set_public_room_id()` changed:
`nextval('live_rooms_public_id_seq')` now references
`nextval('public.live_rooms_public_id_seq')`.

The existing sequence was confirmed before deployment (last_value 1010,
is_called true). The admin creation function uses an empty search_path, so
the old unqualified reference failed even though the sequence existed.
No sequence creation/reset, table/index/policy/grant change, ownership change,
creation-rule change, frontend change, or LiveKit change is included.
Future inserts retain the existing numbering and explicit-ID behavior.

The deployed definition and migration history were read back successfully.
No Vercel/frontend deployment was performed for this database-only fix.

## Verification

- `node tools/test-room-public-id-sequence.mjs`: **6 passed** in isolated PGlite.
  Reproduces the original error with the actual empty-search-path calling
  pattern; verifies sequence state preservation, consecutive generated IDs,
  explicit IDs, repeat application, ordinary inserts, and rollback behavior.
- `node tools/verify-rooms-foundation-db.mjs`: **18 passed** in isolated PGlite.
  Includes permission checks, one-active-owner constraint, lifecycle,
  ownership transfer, stale updates, directory and foundation rollback.
  This older suite uses a reduced schema; the new focused suite supplies
  the previously missing sequence/trigger regression coverage.
- `node tools/test-rooms-livekit.mjs`: **7 passed**, mocked integration
  regression only; not a live audio/LiveKit session.

### Real browser Create Room, against Production backend

Used the existing authenticated MANAGER session at
`http://127.0.0.1:3002/admin/rooms`.
The form visibly confirmed `Selected Owner: Salma (#200324)`.
Submitted the existing test form with its selected Cover and Background.

- Save succeeded and displayed `Room saved`.
- Exactly one room persisted: `Owner Selection QA - Salma`, Public ID **1011**.
- Room UUID: `5e362a0c-10dc-4a51-a95c-b143eeafd009`.
- Owner: Salma, profile ID **200324**.
- Status remains **Draft**, is_active false.
- Refresh showed the room in Rooms Management with owner, ID and Draft status.
- Reopening Edit loaded the saved Cover (765x1024) and Background (1536x1024)
  from Storage; both DOM images reported complete with nonzero naturalWidth.
- Saved image URLs point to the existing `room_avatars` and `room_backgrounds`
  buckets, under this room UUID.

### Production database regression, rolled back

In one transaction, used the existing admin RPC under the authenticated role
with a permitted manager identity to transition only the test room through
Active, Archived and Draft. Each transition preserved its Public ID, owner,
Cover and Background and synchronized is_active correctly.

While Active, attempted a second Active creation for the same owner. PostgreSQL
rejected it with `live_rooms_one_active_owner`. The exception was checked by
constraint name. No duplicate room persisted.

Changed the transaction's authenticated identity to the room owner and verified
the owner could SELECT the Draft room through RLS, while Draft voice access
was denied. This is database role simulation, **not a browser login as Salma**.
Rolled back all lifecycle test mutations. Sequence gaps from rejected INSERTs
are normal PostgreSQL behavior and are not reset.

Final readback: 21 rooms total (20 prior rooms plus this test room), one matching
test room, Draft, Public ID 1011, zero duplicate active owners. No rooms deleted.

## Remaining acceptance boundary

The sequence bug is fixed and deployed; the actual admin Create Room path passed.
An owner-side browser review using Salma's real account is still pending because
the available browser session is the manager account. RLS verification does not
prove the owner's page navigation/rendering. The complete Rooms Management
frontend has not been published by this fix, and full phase closure is not
claimed until that final acceptance check succeeds.

For final review: sign in as Salma (#200324), open the existing owned-room
management entry, verify room #1011 and both images. Draft must remain unavailable
for voice entry. In Admin Rooms, search 1011, open Edit, and verify its saved data.
Retain the test room as Draft; do not delete it as cleanup.

## Rollback

`supabase/rollbacks/rooms-public-id-sequence-reference.sql` restores only the old
function body. It does not delete rooms or reset numbering. It intentionally
restores the known admin creation error and should not be applied routinely.
No app rollback or downtime is needed for this additive function replacement.

## Commit scope

Only this report, the focused regression test, migration and matching rollback
belong to the sequence-fix commit. Other uncommitted UI/backend work is excluded.
