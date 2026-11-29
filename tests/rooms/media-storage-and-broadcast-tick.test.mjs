import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  STORAGE_ROOM_BACKGROUNDS_ROOT,
  ROOM_VIDEO_BACKGROUND_URLS,
  MEETING_WASM_BASE_URL,
  MEETING_FACE_LANDMARKER_URL,
  MEETING_SELFIE_SEGMENTER_URL,
  resolveRoomBackgroundUrl,
} from "../../src/lib/mediaStorageAssets.js";

const root = path.resolve(import.meta.dirname, "../..");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log("PASS", name);
}

test("resolveRoomBackgroundUrl maps default room MP4s to Supabase Storage and preserves other URLs", () => {
  for (const name of ["romantic", "vip", "neon", "luxury"]) {
    assert.equal(
      resolveRoomBackgroundUrl(`/room-backgrounds/${name}.mp4`),
      ROOM_VIDEO_BACKGROUND_URLS[name]
    );
    assert.ok(ROOM_VIDEO_BACKGROUND_URLS[name].startsWith(STORAGE_ROOM_BACKGROUNDS_ROOT));
  }
  assert.equal(resolveRoomBackgroundUrl("/room-backgrounds/abstract.webp"), "/room-backgrounds/abstract.webp");
  assert.equal(
    resolveRoomBackgroundUrl("https://cdn.example.com/custom.mp4"),
    "https://cdn.example.com/custom.mp4"
  );
  assert.ok(MEETING_WASM_BASE_URL.endsWith("/meeting-assets/wasm"));
  assert.ok(MEETING_FACE_LANDMARKER_URL.endsWith("/meeting-assets/face_landmarker.task"));
  assert.ok(MEETING_SELFIE_SEGMENTER_URL.endsWith("/meeting-assets/selfie_segmenter.tflite"));
});

test("frontend modules use mediaStorageAssets instead of local MP4 or WASM/model paths", () => {
  for (const rel of [
    "src/components/room/RoomModals.jsx",
    "src/lib/faceArEngine.js",
    "src/lib/familyMeetingBackground.js",
    "src/lib/virtualBackgroundSegmenter.js",
    "src/components/broadcast/PodcastStudio.jsx",
  ]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.match(src, /mediaStorageAssets/);
    assert.equal(/['"]\/room-backgrounds\/(romantic|vip|neon|luxury)\.mp4['"]/.test(src), false, rel);
    assert.equal(/['"]\/meeting-backgrounds\/wasm['"]/.test(src), false, rel);
  }
  const liveRoomSrc = fs.readFileSync(path.join(root, "src/pages/LiveRoomPage.jsx"), "utf8");
  assert.match(liveRoomSrc, /resolveRoomBackgroundUrl\(room\.background_url\)/);
});

test("vercel.json has 308 redirects for moved room MP4 and meeting WASM/model paths", () => {
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const routes = vercelCfg.routes || [];
  assert.ok(routes.some((r) => r.status === 308 && String(r.src).includes("room-backgrounds")));
  assert.ok(routes.some((r) => r.status === 308 && String(r.src).includes("meeting-backgrounds")));
});

test("10 large static media files were removed from public/", () => {
  for (const rel of [
    "public/room-backgrounds/luxury.mp4",
    "public/room-backgrounds/neon.mp4",
    "public/room-backgrounds/romantic.mp4",
    "public/room-backgrounds/vip.mp4",
    "public/meeting-backgrounds/wasm/vision_wasm_internal.wasm",
    "public/meeting-backgrounds/wasm/vision_wasm_nosimd_internal.wasm",
    "public/meeting-backgrounds/wasm/vision_wasm_internal.js",
    "public/meeting-backgrounds/wasm/vision_wasm_nosimd_internal.js",
    "public/meeting-backgrounds/face_landmarker.task",
    "public/meeting-backgrounds/selfie_segmenter.tflite",
  ]) {
    assert.equal(fs.existsSync(path.join(root, rel)), false, `${rel} should not exist`);
  }
  assert.equal(fs.existsSync(path.join(root, "public/room-backgrounds/abstract.webp")), true);
});

test("migration 20261129060000 optimizes broadcast_tick inside 60s health gate", () => {
  const sql = fs.readFileSync(
    path.join(root, "supabase/migrations/20261129060000_optimize_broadcast_tick_and_room_video_urls.sql"),
    "utf8"
  );
  assert.match(sql, /worker_seen_at > clock_timestamp\(\) - interval '35 seconds'/i);
  assert.match(sql, /UPDATE public\.live_rooms/i);
});

console.log(`MEDIA_STORAGE_AND_BROADCAST_TICK_TESTS PASS (${passed})`);
