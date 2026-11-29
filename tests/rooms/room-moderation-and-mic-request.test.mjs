import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");

const migrationSql = fs.readFileSync(
  path.join(
    root,
    "supabase/migrations/20261129040000_fix_room_moderation_and_voice_snapshot_load.sql"
  ),
  "utf8"
);

const liveRoomSource = fs.readFileSync(
  path.join(root, "src/pages/LiveRoomPage.jsx"),
  "utf8"
);
const roomSeatsSource = fs.readFileSync(
  path.join(root, "src/components/room/RoomSeats.jsx"),
  "utf8"
);
const roomChatSource = fs.readFileSync(
  path.join(root, "src/components/room/RoomChat.jsx"),
  "utf8"
);
const livekitSource = fs.readFileSync(
  path.join(root, "src/lib/livekit.js"),
  "utf8"
);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log("PASS", name);
}

test("migration defines tiered room_moderation_rank (owner+manager 6 > manager 5 > owner 4 > moderator 3 > room_admin 2 > room_mod 1 > user 0)", () => {
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.room_moderation_rank/i);
  assert.match(migrationSql, /super_admin'[\s\S]*?THEN 8/);
  assert.match(migrationSql, /p\.staff_role = 'admin'[\s\S]*?THEN 7/);
  assert.match(migrationSql, /r\.owner_user_id = p_user_id[\s\S]*?p\.staff_role = 'manager'[\s\S]*?THEN 6/);
  assert.match(migrationSql, /p\.staff_role = 'manager'[\s\S]*?THEN 5/);
  assert.match(migrationSql, /r\.owner_user_id = p_user_id[\s\S]*?THEN 4/);
  assert.match(migrationSql, /p\.staff_role IN \('moderator', 'finance', 'support'\)[\s\S]*?THEN 3/);
  assert.match(migrationSql, /lower\(rr\.role\) = 'admin'[\s\S]*?THEN 2/);
  assert.match(migrationSql, /lower\(rr\.role\) IN \('mod', 'moderator'\)[\s\S]*?THEN 1/);
});

test("migration allows Room Owner to remove non-admin guests from mic", () => {
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.remove_user_from_mic/i);
  assert.match(migrationSql, /v_is_room_owner AND public\.room_moderation_rank\(p_room_id, p_user_id\) < 7/);
});

test("migration adds lock-free read-only precheck to reconcile_voice_media, throttles voice_media_snapshot last_seen_at, adds partial indexes, and widens safety grace to 45s", () => {
  assert.match(migrationSql, /IF NOT EXISTS \(\s*SELECT 1\s*FROM famo_private\.voice_media_contexts c1/i);
  assert.match(migrationSql, /last_seen_at IS NULL OR last_seen_at < clock_timestamp\(\) - interval '10 seconds'/i);
  assert.match(migrationSql, /idx_voice_media_contexts_non_retired/);
  assert.match(migrationSql, /idx_voice_media_contexts_current_room/);
  assert.match(migrationSql, /idx_voice_media_operations_active/);
  assert.match(migrationSql, /last_healthy_at < clock_timestamp\(\) - interval '45 seconds'/i);
});

test("LiveRoomPage, RoomSeats, and RoomChat route visiting staff through requestMic in requests mode instead of direct takeSeat/openSeatMenu", () => {
  assert.match(liveRoomSource, /const isRoomHostOrMod = Boolean\(isOwner \|\| isRoomAdmin \|\| isMod\);/);
  assert.match(liveRoomSource, /if \(micMode === "open" \|\| isRoomHostOrMod\) \{\s*await takeSeat\(\);\s*return;\s*\}/);
  assert.match(liveRoomSource, /event:\s*"mic_requests_updated"/);
  assert.match(liveRoomSource, /canDirectSeatManage=\{isRoomHostOrMod\}/);
  assert.match(liveRoomSource, /canDirectTakeMic=\{isRoomHostOrMod\}/);

  assert.match(roomSeatsSource, /canDirectSeatManage = canModerate/);
  assert.match(roomSeatsSource, /if \(canDirectSeatManage\) \{\s*openSeatMenu\?\.\(s\.seat_no\);\s*return;\s*\}/);
  assert.match(roomSeatsSource, /\{!canDirectSeatManage && myPendingRequest && typeof onCancelMicRequest === "function"/);

  assert.match(roomChatSource, /canDirectTakeMic = canModerate/);
  assert.match(roomChatSource, /const isDirectTakeMic = Boolean\(canDirectTakeMic \|\| room\?\.mic_mode === "open"\);/);
});

test("LiveRoomPage avoids duplicate concurrent heartbeats and uses throttled 10s room mic reconciliation + 2s/5s snapshot cadence", () => {
  assert.match(liveRoomSource, /intervalMs:\s*10000/);
  assert.match(liveRoomSource, /const heartbeat = heartbeatWorker\s*\?\s*null\s*:\s*setInterval/);
  assert.match(liveRoomSource, /const pollIntervalMs = pkActiveRef\.current \? 5000 : 20000;/);
  assert.match(roomSeatsSource, /const RoomSeatsStyles = React\.memo/);
  assert.match(roomSeatsSource, /const RoomSeats = React\.memo/);
  assert.match(livekitSource, /nextRefreshAt = requestedAt \+ 2000;/);
  assert.match(livekitSource, /performance\.now\(\) - checkedAt < 5000/);
});

console.log(`ROOM_MODERATION_AND_MIC_REQUEST_TESTS PASS (${passed})`);
