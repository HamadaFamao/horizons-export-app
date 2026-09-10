import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import {
  appendHomePosts,
  homeModuleSlots,
  currentMoments,
  mapHomePost,
} from "../src/lib/homeExperience.js";

test("discovery stays sparse and existing slots stay stable as pages append", () => {
  const slots = homeModuleSlots(36, ["people", "rooms"], 0);
  assert.deepEqual(
    slots.map((s) => s.after),
    [5, 13, 20, 27, 33],
  );
  assert.deepEqual(
    homeModuleSlots(12, ["people", "rooms"], 0),
    slots.slice(0, 1),
  );
  assert.notDeepEqual(
    homeModuleSlots(12, ["people", "rooms"], 1),
    slots.slice(0, 1),
  );
  assert.deepEqual(homeModuleSlots(12, [], 0), []);
  assert.deepEqual(homeModuleSlots(3, ["people"], 0), []);
});
test("dedup handles retried pages without moving already rendered posts", () => {
  assert.deepEqual(
    appendHomePosts(
      [{ id: 1 }],
      [{ id: "1" }, { id: 2 }, { id: 2 }, { id: 3 }],
    ),
    [{ id: 1 }, { id: 2 }, { id: 3 }],
  );
});
test("expired, undated and external moments cannot become live claims", () => {
  const now = Date.parse("2026-09-09T12:00:00Z"),
    good = {
      id: "event",
      title: "A moment",
      href: "/rooms",
      expiresAt: "2026-09-09T13:00:00Z",
    };
  assert.deepEqual(
    currentMoments(
      [
        good,
        { ...good, expiresAt: null },
        { ...good, expiresAt: "2026-09-09T11:00:00Z" },
        { ...good, href: "//evil.test" },
      ],
      now,
    ),
    [good],
  );
});
test("post counts and viewer state use returned data, not invented activity", () => {
  const post = mapHomePost(
    {
      id: 3,
      profiles: { name: "Someone", profile_id: 22 },
      post_likes: [{ count: 4 }],
    },
    new Set(["3"]),
    new Set(),
  );
  assert.equal(post.like_count, 4);
  assert.equal(post.is_liked, true);
  assert.equal(post.is_saved, false);
  assert.equal(post.user_profile_id, 22);
});
let slot = 0;
async function api(client) {
  const key = `homeTest${++slot}`;
  globalThis[key] = client;
  try {
    const r = await build({
      entryPoints: ["src/lib/homeApi.js"],
      bundle: true,
      write: false,
      format: "esm",
      platform: "node",
      logLevel: "silent",
      plugins: [
        {
          name: "mock",
          setup(b) {
            b.onResolve({ filter: /^@\/lib\/supabaseClient$/ }, () => ({
              path: "client",
              namespace: "fixture",
            }));
            b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
              contents: `export const supabase=globalThis[${JSON.stringify(key)}]`,
              loader: "js",
            }));
          },
        },
      ],
    });
    return await import(
      `data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString("base64")}`
    );
  } finally {
    delete globalThis[key];
  }
}
function clientFor(response) {
  const calls = [];
  const chain = new Proxy(
    {},
    {
      get(_, method) {
        if (method === "then") return (resolve) => resolve(response);
        return (...args) => {
          calls.push([method, ...args]);
          return chain;
        };
      },
    },
  );
  return {
    calls,
    from(table) {
      calls.push(["from", table]);
      return chain;
    },
    rpc() {
      throw Error("unexpected RPC");
    },
  };
}
test("public feed read restricts both visibility fields and active state server-side", async () => {
  const client = clientFor({ data: [] }),
    mod = await api(client);
  await mod.loadHomePosts({ before: "2026-09-09T00:00:00Z" });
  for (const args of [
    ["eq", "is_public", true],
    ["eq", "is_active", true],
    ["eq", "visibility", "public"],
    ["eq", "post_comments.is_active", true],
    ["range", 0, 11],
  ])
    assert.ok(
      client.calls.some(
        (call) => JSON.stringify(call) === JSON.stringify(args),
      ),
    );
  assert.equal(client.calls.filter((c) => c[0] === "from").length, 1);
});
test("permission rejection fails closed without raw fallback or privileged retry", async () => {
  const client = clientFor({ error: Error("permission denied") }),
    mod = await api(client);
  await assert.rejects(() => mod.loadHomePosts(), /permission denied/);
  assert.equal(client.calls.filter((c) => c[0] === "from").length, 1);
});
test("a failed people invitation does not discard rooms or manufacture stories", async () => {
  const c = clientFor({
    data: [
      {
        id: "room",
        avatar_url: "https://images.test/room.jpg",
        owner_user_id: "room",
      },
    ],
  });
  c.rpc = async () => ({ error: Error("unavailable") });
  const mod = await api(c),
    r = await mod.loadHomeInvitations();
  assert.deepEqual(r.people, []);
  assert.equal(r.rooms.length, 1);
  assert.equal(r.rooms[0].participant_count, null);
  assert.deepEqual(r.stories, []);
  assert.deepEqual(r.moments, []);
});
test("meet-people invitations exclude the signed-in profile", async () => {
  const c = clientFor({ data: [{ profile_id: 42 }] });
  c.rpc = async () => ({
    data: [
      { profile_id: 42, avatar_url: "https://images.test/42.jpg" },
      { profile_id: 81, avatar_url: "https://images.test/81.jpg" },
    ],
  });
  const mod = await api(c),
    result = await mod.loadHomeInvitations("owner-id");
  assert.deepEqual(
    result.people.map((p) => p.profile_id),
    [81],
  );
  assert.ok(
    c.calls.some(
      (call) => call[0] === "eq" && call[1] === "id" && call[2] === "owner-id",
    ),
  );
});

import {
  hasDiscoveryPhoto,
  eligibleHomePeople,
  homePresence,
  nextHomeSeed,
  eligibleBreakingMoment,
} from "../src/lib/homeExperience.js";
test("photo gate rejects missing, placeholder and unsafe URLs without rejecting uploaded images", () => {
  for (const url of [
    null,
    "",
    "  ",
    "/default-avatar.svg",
    "https://x.test/placeholder.png",
    "https://ui-avatars.com/api/",
    "javascript:alert(1)",
    "data:image/png;base64,x",
  ])
    assert.equal(hasDiscoveryPhoto(url), false, url);
  assert.equal(hasDiscoveryPhoto("https://x.test/storage/photo.jpg"), true);
  assert.equal(
    eligibleHomePeople(
      [
        { profile_id: 1 },
        { profile_id: 2, avatar_url: "/photos/a.jpg" },
        { profile_id: 3, avatar_url: "/photos/b.jpg" },
      ],
      2,
    ).length,
    1,
  );
});
test("unknown or future presence never claims online, valid time uses the existing 60 second threshold", () => {
  const now = Date.parse("2026-09-09T12:00:00Z");
  assert.equal(homePresence({}, now).text, "Status unavailable");
  assert.equal(homePresence({ last_seen: "2027-01-01" }, now).online, false);
  assert.equal(
    homePresence({ last_seen: "2026-09-09T11:59:30Z" }, now).online,
    true,
  );
  assert.match(
    homePresence({ last_seen: "2026-09-09T11:55:00Z" }, now).text,
    /5 minutes/,
  );
});
test("route returns advance module selection while a mounted visit keeps the same seed", () => {
  const seed = nextHomeSeed(null, 0.2),
    next = nextHomeSeed(seed);
  assert.notDeepEqual(
    homeModuleSlots(12, ["people", "rooms"], seed),
    homeModuleSlots(12, ["people", "rooms"], next),
  );
  assert.deepEqual(
    homeModuleSlots(12, ["people", "rooms"], seed),
    homeModuleSlots(12, ["people", "rooms"], seed),
  );
});
test("breaking moments are deduplicated, limited to two and separated by two minutes", () => {
  const now = Date.parse("2026-09-09T12:00:00Z"),
    event = {
      id: "a",
      title: "Real event",
      href: "/rooms",
      expiresAt: "2026-09-09T13:00:00Z",
    };
  assert.equal(eligibleBreakingMoment([event], new Set(), null, now), event);
  assert.equal(
    eligibleBreakingMoment([event], new Set(["a"]), null, now),
    null,
  );
  assert.equal(
    eligibleBreakingMoment([event], new Set(), now - 119999, now),
    null,
  );
  assert.equal(
    eligibleBreakingMoment([event], new Set(["b", "c"]), null, now),
    null,
  );
});

import { homeCarouselRecords } from '../src/lib/homeExperience.js';
import { contentNavigationContext } from '../src/lib/contentNavigation.js';
test('single-source discovery remains sparse and carousel rotation preserves input', () => {
  assert.ok(homeModuleSlots(36, ['people'], 0).every((s,i,all)=>{const gap=s.after-(all[i-1]?.after||0);return gap>=5&&gap<=8;}));
  assert.deepEqual(homeModuleSlots(4, ['people','rooms'], 0), []);
  const records = Array.from({length:10}, (_,id)=>({id}));
  assert.equal(homeCarouselRecords(records,1)[0].id,1);
  assert.equal(homeCarouselRecords(records,1).length,8);
  assert.equal(records[0].id,0);
  assert.deepEqual(homeCarouselRecords([],1),[]);
});
test('future content context is optional, validated and never invents routes or episodes', () => {
  assert.equal(contentNavigationContext(null),null);
  const value={kind:'series',id:'s1',title:'A series',href:'/series/s1',position:2};
  assert.deepEqual(contentNavigationContext(value),value);
  for(const href of ['https://outside.test','//outside.test','/\\outside.test'])
    assert.equal(contentNavigationContext({...value,href}),null);
  assert.equal(contentNavigationContext({...value,kind:'unknown'}),null);
  assert.equal(contentNavigationContext({...value,position:-1}).position,null);
});


import { manualMediaPause, setManualMediaPause, viewerPlayback } from '../src/lib/mediaIntent.js';
import { draftMentions } from '../src/lib/postMentions.js';
test('manual pause overrides inherited preview pause and survives next-video initialization',()=>{
  setManualMediaPause(false);
  assert.equal(viewerPlayback({time:12,paused:true}).paused,false);
  assert.equal(viewerPlayback({time:12,paused:true}).time,12);
  setManualMediaPause(true);
  assert.equal(viewerPlayback(null).paused,true);
  assert.equal(manualMediaPause(),true);
  setManualMediaPause(false);
  assert.equal(viewerPlayback(null).paused,false);
});
test('discovery gaps stay between five and eight across seeds and pagination',()=>{
  for(let seed=0;seed<30;seed++){
    const slots=homeModuleSlots(100,['people','rooms'],seed);
    assert.ok(slots.every((s,i)=>s.after-(slots[i-1]?.after||0)>=5 && s.after-(slots[i-1]?.after||0)<=8));
    assert.deepEqual(homeModuleSlots(25,['people','rooms'],seed),slots.filter(s=>s.after<=25));
  }
});
test('mention draft preparation excludes email addresses and does not resolve identities',()=>{
  assert.deepEqual(draftMentions('Hello @Yousef and @مريم!').map(m=>m.label),['Yousef','مريم']);
  assert.deepEqual(draftMentions('email@example.com'),[]);
});
