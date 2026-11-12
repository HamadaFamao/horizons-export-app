// server/security/rest-candidate/vercel-cleanup.mjs
import { performance as performance2 } from "node:perf_hooks";

// server/security/rest-candidate/diagnostics.mjs
import { performance } from "node:perf_hooks";
var stages = /* @__PURE__ */ new Set(["worker_auth", "media_auth", "rpc", "member_auth", "member_call", "storage_read", "storage_put", "storage_remove", "identity_http", "cleanup_http"]);
var code = (error) => typeof error?.code === "string" && /^[A-Z0-9]{5}$/.test(error.code) ? error.code : typeof error?.status === "number" ? String(error.status) : "unavailable";
function emitDiagnostic(event, write = console.info) {
  if (!event || !stages.has(event.stage) || !Number.isFinite(event.elapsedMs))
    return;
  const clean = { event: "FAMO_IDENTITY_DIAGNOSTIC", stage: event.stage, outcome: event.outcome === "ok" ? "ok" : "failed", elapsedMs: Math.max(0, Math.round(event.elapsedMs)) };
  if (event.code && /^[A-Z0-9_]{1,24}$/.test(event.code))
    clean.code = event.code;
  if (Number.isInteger(event.status) && event.status >= 100 && event.status <= 599)
    clean.status = event.status;
  if (event.stage === "cleanup_http" && event.cron === true)
    clean.cron = true;
  if (event.stage === "cleanup_http" && typeof event.schedule === "string" && /^\d{1,2} \d{1,2} \* \* \*$/.test(event.schedule))
    clean.schedule = event.schedule;
  if (event.stage === "cleanup_http") {
    for (const key of ["claimed", "removed", "failed"])
      if (Number.isSafeInteger(event[key]) && event[key] >= 0)
        clean[key] = event[key];
  }
  write(JSON.stringify(clean));
}
function observed(stage, operation, write) {
  return async (...args) => {
    const start = performance.now();
    try {
      const value = await operation(...args), elapsedMs = performance.now() - start;
      if (elapsedMs >= 1500)
        emitDiagnostic({ stage, outcome: "ok", elapsedMs }, write);
      return value;
    } catch (error) {
      emitDiagnostic({ stage, outcome: "failed", elapsedMs: performance.now() - start, code: code(error) }, write);
      throw error;
    }
  };
}

// server/security/rest-candidate/cleanup-authority.mjs
import { timingSafeEqual } from "node:crypto";
function cleanupRequestAllowed(req, { secret, deploymentHost }) {
  const header = req.headers.authorization;
  if (typeof secret !== "string" || secret.length < 32 || typeof header !== "string" || Buffer.byteLength(header) !== Buffer.byteLength("Bearer " + secret) || !timingSafeEqual(Buffer.from(header), Buffer.from("Bearer " + secret)))
    return false;
  const trustedDeployment = typeof deploymentHost === "string" && /^famo-[a-z0-9]+-famomediaproduction-1558s-projects\.vercel\.app$/.test(deploymentHost);
  return req.method === "GET" && (req.headers.host === "getfamo.com" || trustedDeployment && req.headers.host === deploymentHost);
}

// server/security/hosted-candidate/project.mjs
var projectRef = "wymywyrdahtahkfxxkkt";
function isPublicAPIKey(value) {
  if (typeof value !== "string" || value.length > 16e3 || /[\r\n]/.test(value))
    return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value))
    return true;
  try {
    const parts = value.split(".");
    if (parts.length !== 3)
      return false;
    const p = JSON.parse(Buffer.from(parts[1], "base64url"));
    return p.role === "anon" && p.ref === projectRef && p.iss === "supabase" && Number.isSafeInteger(p.exp) && p.exp > Date.now() / 1e3;
  } catch {
    return false;
  }
}

// server/security/hosted-candidate/native-media-credential.mjs
var mediaIssuer = "https://" + projectRef + ".supabase.co/auth/v1";
var uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var unavailable = () => Object.assign(Error("identity_worker_credential_unavailable"), { status: 503 });
function nativeMediaClaims(token, workerId) {
  try {
    if (!uuid.test(workerId) || typeof token !== "string" || token.length > 16e3 || !/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))
      throw unavailable();
    const [h, p] = token.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url"))), now = Math.floor(Date.now() / 1e3);
    if (!["HS256", "ES256", "RS256"].includes(h.alg) || h.jku || h.x5u || p.iss !== mediaIssuer || p.role !== "famo_media_worker" || p.sub !== workerId || !uuid.test(p.session_id) || p.aud !== "authenticated" || p.is_anonymous !== false || !Number.isSafeInteger(p.iat) || !Number.isSafeInteger(p.exp) || p.iat > now + 5 || p.exp <= now + 5 || p.exp <= p.iat || p.exp - p.iat > 3600)
      throw unavailable();
    return p;
  } catch {
    throw unavailable();
  }
}
function createNativeMediaCredential({ workerId, email, password, publishableKey }, fetcher = fetch) {
  if (!uuid.test(workerId) || typeof email !== "string" || !email.includes("@") || typeof password !== "string" || password.length < 32 || !isPublicAPIKey(publishableKey))
    throw Error("identity_worker_configuration_invalid");
  let cached = null, pending = null, started = false, closed = false, failed = false;
  async function exchange() {
    if (closed || failed)
      throw unavailable();
    const initial = !started;
    started = true;
    try {
      const r = await fetcher(mediaIssuer + "/token?grant_type=" + (initial ? "password" : "refresh_token"), {
        method: "POST",
        headers: { apikey: publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify(initial ? { email, password } : { refresh_token: cached?.refresh }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15e3)
      });
      if (!r.ok || r.redirected) {
        await r.body?.cancel();
        throw unavailable();
      }
      const reader = r.body?.getReader();
      if (!reader)
        throw unavailable();
      let size = 0, complete = false;
      const parts = [];
      try {
        for (; ; ) {
          const x = await reader.read();
          if (x.done) {
            complete = true;
            break;
          }
          size += x.value.length;
          if (size > 65536)
            throw unavailable();
          parts.push(x.value);
        }
      } finally {
        if (!complete)
          await reader.cancel().catch(() => {
          });
        reader.releaseLock();
      }
      const data = JSON.parse(Buffer.concat(parts, size)), claims = nativeMediaClaims(data.access_token, workerId);
      if (typeof data.refresh_token !== "string" || data.refresh_token.length < 8 || data.refresh_token.length > 4096 || data.user?.id !== workerId || data.user?.role !== "famo_media_worker" || closed)
        throw unavailable();
      if (!initial && claims.session_id !== cached.sessionId)
        throw unavailable();
      cached = { access: data.access_token, refresh: data.refresh_token, exp: claims.exp, sessionId: claims.session_id };
      return cached.access;
    } catch {
      failed = true;
      cached = null;
      throw unavailable();
    }
  }
  function getToken({ refresh = false } = {}) {
    if (closed || failed)
      return Promise.reject(unavailable());
    if (pending)
      return pending;
    if (!refresh && cached && cached.exp > Math.floor(Date.now() / 1e3) + 45)
      return Promise.resolve(cached.access);
    pending = exchange().finally(() => {
      pending = null;
    });
    return pending;
  }
  return Object.freeze({ getToken, close() {
    closed = true;
    cached = null;
    password = "";
  } });
}

// server/security/local-candidate/private-object-store.mjs
import { createHash } from "node:crypto";
var PRIVATE_AVATAR_BUCKET = "competition-private-avatars";
var sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// server/security/hosted-candidate/private-object-store.mjs
var uuid2 = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
var objectKey = new RegExp("^" + uuid2 + "/" + uuid2 + "\\.png$", "i");
var issuer = "https://" + projectRef + ".supabase.co/auth/v1";
var unavailable2 = () => Object.assign(Error("identity_storage_unavailable"), { status: 503 });
function scopedToken(token) {
  try {
    if (typeof token !== "string" || token.length > 16e3 || !/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))
      throw unavailable2();
    const [h, p] = token.split(".").slice(0, 2).map((s) => JSON.parse(Buffer.from(s, "base64url"))), now = Math.floor(Date.now() / 1e3);
    if (!["HS256", "ES256", "RS256"].includes(h.alg) || h.jku || h.x5u || p.role !== "famo_media_worker" || p.iss !== issuer || p.session_id || !Number.isSafeInteger(p.iat) || !Number.isSafeInteger(p.exp) || p.iat > now || p.exp <= now + 5 || p.exp - p.iat > 3600 || p.exp <= p.iat)
      throw unavailable2();
    return token;
  } catch {
    throw unavailable2();
  }
}
async function limited(response, max) {
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > max)) {
    await response.body?.cancel();
    throw unavailable2();
  }
  const reader = response.body?.getReader();
  if (!reader)
    throw unavailable2();
  let size = 0, complete = false;
  const parts = [];
  try {
    for (; ; ) {
      const { value, done } = await reader.read();
      if (done) {
        complete = true;
        break;
      }
      size += value.length;
      if (size > max)
        throw unavailable2();
      parts.push(value);
    }
    if (length !== null && Number(length) !== size)
      throw unavailable2();
    return Buffer.concat(parts, size);
  } finally {
    if (!complete)
      await reader.cancel().catch(() => {
      });
    reader.releaseLock();
  }
}
function createHostedPrivateObjectStore({ getToken, publishableKey, nativeWorkerId }, fetcher = fetch) {
  if (typeof getToken !== "function" || !isPublicAPIKey(publishableKey))
    throw Error("identity_storage_configuration_invalid");
  const key = (value) => {
    if (typeof value !== "string" || !objectKey.test(value))
      throw Error("identity_object_key_invalid");
    return value;
  };
  async function request(path, options = {}) {
    const supplied = await getToken();
    const token = nativeWorkerId ? (nativeMediaClaims(supplied, nativeWorkerId), supplied) : scopedToken(supplied);
    try {
      return await fetcher("https://" + projectRef + ".supabase.co/storage/v1" + path, { ...options, headers: { ...options.headers, apikey: publishableKey, Authorization: "Bearer " + token }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15e3) });
    } catch {
      throw unavailable2();
    }
  }
  async function read(k) {
    const r = await request("/object/authenticated/" + PRIVATE_AVATAR_BUCKET + "/" + key(k));
    if (!r.ok || r.redirected) {
      await r.body?.cancel();
      throw unavailable2();
    }
    const png = await limited(r, 65536);
    if (png.length < 8 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
      throw unavailable2();
    return png;
  }
  return Object.freeze({
    read,
    async put(k, png, digest) {
      key(k);
      if (!Buffer.isBuffer(png) || png.length > 65536 || png.length < 8 || sha256(png) !== digest)
        throw Error("identity_storage_input_invalid");
      const r = await request("/object/" + PRIVATE_AVATAR_BUCKET + "/" + k, { method: "POST", headers: { "Content-Type": "image/png", "x-upsert": "false", "cache-control": "no-store" }, body: png });
      if (!r.ok) {
        const bytes = await limited(r, 8192);
        let error;
        try {
          error = JSON.parse(bytes);
        } catch {
          throw unavailable2();
        }
        if (r.status !== 409 && String(error.statusCode) !== "409")
          throw unavailable2();
      } else
        await r.body?.cancel();
      if (sha256(await read(k)) !== digest)
        throw unavailable2();
    },
    async remove(k) {
      const r = await request("/object/" + PRIVATE_AVATAR_BUCKET, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [key(k)] }) });
      await r.body?.cancel();
      if (!r.ok || r.redirected)
        throw unavailable2();
    }
  });
}

// server/security/local-candidate/normalize-avatar.mjs
import sharp from "sharp";
var UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

// server/security/hosted-candidate/identity-transport.mjs
var base = "/api/competitions/identity";
var U = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
var uuid3 = new RegExp("^" + U + "$", "i");
var identities = new RegExp("^" + base + "/competitions/(" + U + ")/leaderboards/(sender|receiver)/identities$", "i");
var media = new RegExp("^/competition-identity-media/(" + U + ")/(sender|receiver)/(" + U + ")/(" + U + ")\\.png$", "i");
var ownMedia = new RegExp("^" + base + "/avatar/image/(" + U + ")\\.png$", "i");

// server/security/rest-candidate/rest-client.mjs
import assert from "node:assert/strict";
var endpoint = mediaIssuer.replace("/auth/v1", "/rest/v1");
var unavailable3 = () => Object.assign(Error("identity_service_unavailable"), { status: 503 });
async function boundedJSON(response) {
  const reader = response.body?.getReader();
  if (!reader)
    throw unavailable3();
  let size = 0;
  const chunks = [];
  try {
    for (; ; ) {
      const { value, done } = await reader.read();
      if (done)
        break;
      size += value.byteLength;
      if (size > 262144)
        throw unavailable3();
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    await reader.cancel().catch(() => {
    });
    throw unavailable3();
  }
}
function createIdentityREST({ workerId, getToken, publishableKey }, fetcher = fetch) {
  assert.equal(typeof getToken, "function");
  assert.ok(isPublicAPIKey(publishableKey));
  return async (operation, body) => {
    if (!["request", "cleanup"].includes(operation))
      throw unavailable3();
    const serialized = JSON.stringify(body);
    if (!serialized || Buffer.byteLength(serialized) > 16384)
      throw unavailable3();
    let response;
    try {
      const token = await getToken();
      nativeMediaClaims(token, workerId);
      const headers = { apikey: publishableKey, Authorization: "Bearer " + token };
      const probe = await fetcher(endpoint + "/http_request_queue?select=id&limit=0", {
        method: "GET",
        headers: { ...headers, "Accept-Profile": "net" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(1e4)
      });
      const result2 = await boundedJSON(probe);
      if (probe.status !== 406 || probe.redirected || result2.code !== "PGRST106")
        throw unavailable3();
      response = await fetcher(endpoint + "/rpc/" + operation, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", "Accept-Profile": "famo_identity_api", "Content-Profile": "famo_identity_api" },
        body: serialized,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15e3)
      });
    } catch {
      throw unavailable3();
    }
    const result = await boundedJSON(response);
    if (response.redirected)
      throw unavailable3();
    if (!response.ok) {
      if (response.status === 409 && result?.code === "PT409")
        throw Object.assign(Error("identity_conflict_reload"), { code: "40001" });
      if (["28000", "42501", "22023", "P0002", "23505", "40001"].includes(result?.code))
        throw Object.assign(Error("identity_request_denied"), { code: result.code });
      throw unavailable3();
    }
    return result;
  };
}
function createRESTCleanup({ rpc, store }) {
  assert.equal(typeof rpc, "function");
  assert.equal(typeof store?.remove, "function");
  return async ({ signal } = {}) => {
    if (signal?.aborted)
      return { claimed: 0, removed: 0, failed: 0 };
    const rows = await rpc("cleanup", { p_op: "claim", p_asset: null });
    let removed = 0, failed = 0;
    for (const row of rows) {
      if (signal?.aborted)
        break;
      try {
        await store.remove(row.object_key);
        await rpc("cleanup", { p_op: "ack", p_asset: row.asset_id });
        removed++;
      } catch {
        failed++;
      }
    }
    return { claimed: rows.length, removed, failed };
  };
}

// server/security/rest-candidate/hosted-service.mjs
function dependencies({ worker, mediaWorker, publishableKey }) {
  const authority = createNativeMediaCredential({ ...worker, publishableKey });
  try {
    const media2 = createNativeMediaCredential({ ...mediaWorker, publishableKey });
    const rpc = createIdentityREST({ workerId: worker.workerId, getToken: observed("worker_auth", authority.getToken), publishableKey });
    const store = createHostedPrivateObjectStore({ getToken: observed("media_auth", media2.getToken), publishableKey, nativeWorkerId: mediaWorker.workerId });
    const safeRPC = observed("rpc", rpc), safeStore = Object.freeze({ read: observed("storage_read", store.read), put: observed("storage_put", store.put), remove: observed("storage_remove", store.remove) });
    return { rpc: safeRPC, store: safeStore, close: () => {
      authority.close();
      media2.close();
    } };
  } catch (e) {
    authority.close();
    throw e;
  }
}
function createHostedRESTCleanup({ cleanupWorker, mediaWorker, publishableKey }) {
  const dep = dependencies({ worker: cleanupWorker, mediaWorker, publishableKey });
  return Object.freeze({ run: createRESTCleanup(dep), close: dep.close });
}

// server/security/rest-candidate/vercel-cleanup.mjs
var service;
var running = false;
async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("CDN-Cache-Control", "no-store");
  if (!cleanupRequestAllowed(req, { secret: process.env.CRON_SECRET, deploymentHost: process.env.VERCEL_URL })) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (running) {
    res.writeHead(409);
    res.end();
    return;
  }
  running = true;
  const started = performance2.now();
  let summary;
  res.once("finish", () => emitDiagnostic({ stage: "cleanup_http", outcome: res.statusCode === 200 ? "ok" : "failed", status: res.statusCode, elapsedMs: performance2.now() - started, cron: req.headers["user-agent"] === "vercel-cron/1.0", schedule: req.headers["x-vercel-cron-schedule"], ...summary }));
  try {
    if (!service)
      service = createHostedRESTCleanup(JSON.parse(process.env.FAMO_COMPETITION_IDENTITY_CLEANUP_CONFIG || "null"));
    const result = await service.run({ signal: AbortSignal.timeout(5e4) });
    summary = result;
    res.writeHead(result.failed ? 503 : 200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result));
  } catch {
    res.writeHead(503);
    res.end();
  } finally {
    running = false;
  }
}
export {
  handler as default
};
