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
    [4, 8, 16, 20, 28, 32],
  );
  assert.deepEqual(
    homeModuleSlots(12, ["people", "rooms"], 0),
    slots.slice(0, 2),
  );
  assert.notDeepEqual(
    homeModuleSlots(12, ["people", "rooms"], 1),
    slots.slice(0, 2),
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
  const c = clientFor({ data: [{ id: "room" }] });
  c.rpc = async () => ({ error: Error("unavailable") });
  const mod = await api(c),
    r = await mod.loadHomeInvitations();
  assert.deepEqual(r.people, []);
  assert.deepEqual(r.rooms, [{ id: "room" }]);
  assert.deepEqual(r.stories, []);
  assert.deepEqual(r.moments, []);
});
test("meet-people invitations exclude the signed-in profile", async () => {
  const c = clientFor({ data: [{ profile_id: 42 }] });
  c.rpc = async () => ({ data: [{ profile_id: 42 }, { profile_id: 81 }] });
  const mod = await api(c),
    result = await mod.loadHomeInvitations("owner-id");
  assert.deepEqual(result.people, [{ profile_id: 81 }]);
  assert.ok(
    c.calls.some(
      (call) => call[0] === "eq" && call[1] === "id" && call[2] === "owner-id",
    ),
  );
});
