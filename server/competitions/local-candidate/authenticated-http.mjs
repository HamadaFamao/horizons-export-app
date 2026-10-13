// LOCAL HTTP boundary. Not imported by api/, the deployed application, or Supabase.
import { createLocalSessionVerifier, bindLocalSessionPool } from './session-bridge.mjs';
import { createLocalStaffCompetitionCommands } from './staff-commands.mjs';
import { createLocalPublishedReads } from './published-reads.mjs';
import { createLocalCompetitionOperations } from './operation-commands.mjs';
import { createLocalIdentityAuthority } from '../../security/local-candidate/identity-source.mjs';
const base = '/__competition_local/api';
function error(status, message) { return Object.assign(new Error(message), { status }); }
async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw error(415, 'competition_json_required');
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    chunks.push(chunk); size += chunk.length;
    if (size > 256000) throw error(413, 'competition_request_too_large');
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw error(400, 'competition_invalid_json'); }
}
function keys(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(k => !allowed.includes(k))) throw error(400, 'competition_request_invalid');
}
const pick = (value, fields) => Object.fromEntries(fields.map(k => [k, value[k]]));
const cycleFields = ['id','series_id','competition_type','cycle_date','state','revision','title','timezone','starts_at','ends_at','featured_gift_id','gift_snapshot','gift_override_id','banner','eligibility_text','leaderboard_display_limit','reward_tiers'];
export function cycleDTO(c) {
  const value = pick(c, cycleFields);
  value.contract_version = 'gift_acceptance_v1'; // Read-only draft policy; never publish authority.
  value.reward_tiers = c.reward_tiers.map(t => pick(t, ['id','mode','rank_from','rank_to','rewards']));
  return value;
}
export function createLocalCompetitionHTTP({ pool, seriesId, issuer, jwks, origin, enablePublishedReads = false, enableIdentitySource = false, privateStorage = null, enableQualityWizard = false, enableOperations = false }) {
  const allowed = new URL(origin);
  if (allowed.origin !== origin || allowed.protocol !== 'http:' || allowed.hostname !== '127.0.0.1')
    throw Error('competition_local_origin_required');
  const verify = createLocalSessionVerifier({ issuer, jwks });
  const operations = enableOperations ? createLocalCompetitionOperations({ pool, seriesId, issuer, jwks }) : null;
  // Validate pool scope even before the first request.
  createLocalStaffCompetitionCommands({ pool, seriesId });
  async function permissions(bound) {
    const c = await bound.connect(); let broken;
    try {
      await c.query('begin isolation level read committed read only');
      const result = await c.query('select famo_private.competition_permissions() as value');
      await c.query('commit'); return result.rows[0].value;
    } catch (e) { try { await c.query('rollback'); } catch (r) { broken = r; } throw e; }
    finally { c.release(broken); }
  }
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Vary', 'Authorization, Origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const respond = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    try {
      if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== allowed.host ||
          (req.headers.origin !== origin && !(req.method === 'GET' && !req.headers.origin && req.headers['sec-fetch-site'] === 'same-origin')))
        throw error(403, 'competition_origin_denied');
      const path = new URL(req.url, origin);
      if (path.search) throw error(400, 'competition_query_not_allowed');
      const route = req.method + ' ' + path.pathname;
      const operationStatus = enableOperations && req.method === 'GET' && path.pathname.match(/^\/__competition_local\/api\/operations\/([0-9a-f-]{36})$/i);
      const operationWrite = enableOperations && route === 'POST '+base+'/operations';
      const published = enablePublishedReads && req.method === 'GET' && path.pathname.match(/^\/__competition_local\/api\/competitions(?:\/([0-9a-f-]{36})(?:\/leaderboards\/(sender|receiver))?)?$/i);
      const identity = enableIdentitySource && req.method === 'GET' && path.pathname.match(/^\/__competition_local\/api\/competitions\/([0-9a-f-]{36})\/leaderboards\/(sender|receiver)\/identities$/i);
      const media = enableIdentitySource && req.method === 'GET' && path.pathname.match(/^\/competition-identity-media\/([0-9a-f-]{36})\/(sender|receiver)\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.png$/i);
      const privacy = enableIdentitySource && ['GET','POST'].includes(req.method) && path.pathname === base+'/identity/privacy';
      const avatarWrite = enableIdentitySource && privateStorage && ['GET','POST','DELETE'].includes(req.method) && path.pathname === base+'/identity/avatar';
      const qualityProfile = enableQualityWizard && ['GET','POST'].includes(req.method) && path.pathname === base+'/identity/profile';
      const ownImage = enableQualityWizard && privateStorage && req.method === 'GET' && path.pathname.match(/^\/__competition_local\/api\/identity\/avatar\/image\/([0-9a-f-]{36})\.png$/i);
      if (!operationStatus && !operationWrite && !qualityProfile && !ownImage && !published && !identity && !media && !privacy && !avatarWrite && !['GET '+base+'/permissions','GET '+base+'/workspace','POST '+base+'/drafts','POST '+base+'/save'].includes(route))
        throw error(404, 'competition_route_unavailable');
      const authorization = req.headers.authorization;
      const principal = await verify(authorization);
      const bound = bindLocalSessionPool(pool, principal, () => verify(authorization));
      if (operationStatus) return respond(200, await operations.status(authorization, operationStatus[1]));
      if (operationWrite) {
        const input = await body(req); keys(input, ['competitionId','operation','expectedRevision','coinsLimit','grantId']);
        return respond(200, await operations.execute(authorization, input));
      }
      if (qualityProfile) {
        const {createLocalQualityProfile}=await import('../../security/local-candidate/quality-wizard.mjs');
        let name;if(req.method==='POST'){const input=await body(req);keys(input,['name']);if(typeof input.name!=='string')throw error(400,'invalid_name');name=input.name;}
        const value=await createLocalQualityProfile({pool:bound})(name);
        return respond(200,{...value,viewer_id:principal.userId,session_id:principal.sessionId});
      }
      if (ownImage) {
        const {createLocalAvatarCommands}=await import('../../security/local-candidate/avatar-commands.mjs');
        const png=await createLocalAvatarCommands({pool:bound,store:privateStorage}).image(ownImage[1]);
        if(!png)throw error(404,'identity_image_unavailable');
        res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.length,'Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox"});res.end(png);return;
      }
      if (avatarWrite) {
        const {handleLocalAvatarRequest} = await import('../../security/local-candidate/avatar-http.mjs');
        return respond(200, await handleLocalAvatarRequest(req, {pool:bound,store:privateStorage}));
      }
      if (identity || media || privacy) {
        const source = createLocalIdentityAuthority({ pool: bound, seriesId, store:privateStorage });
        if (identity) return respond(200, await source.read(identity[1], identity[2]));
        if (media) {
          const png = await source.avatar(...media.slice(1));
          if (!png) throw error(404, 'competition_route_unavailable');
          res.writeHead(200, {'Content-Type':'image/png', 'Content-Length':png.length,
            'Cache-Control':'private, no-store', 'Content-Security-Policy':"default-src 'none'; sandbox"});
          res.end(png); return;
        }
        if (req.method === 'GET') return respond(200, await source.privacy());
        const input = await body(req); keys(input, ['audience','display']);
        return respond(200, await source.setPrivacy(input));
      }
      if (published) {
        const reads = createLocalPublishedReads({ pool: bound, seriesId, enableRewardStatus: enableOperations });
        return respond(200, await (published[2] ? reads.leaderboard(published[1], published[2]) :
          published[1] ? reads.detail(published[1]) : reads.list()));
      }
      const commands = createLocalStaffCompetitionCommands({ pool: bound, seriesId });
      if (route === 'GET '+base+'/permissions')
        return respond(200, { user_id: principal.userId, session_id: principal.sessionId, permissions: await permissions(bound) });
      if (route === 'GET '+base+'/workspace') {
        const workspace = await commands.readDraftWorkspace();
        const access = await permissions(bound);
        if (access.can_view_competitions !== true) throw error(403, 'competition_not_authorized');
        return respond(200, { available: true, user_id: principal.userId, server_time: workspace.server_time,
          can_edit_drafts: access.can_manage_competitions === true, permissions: access,
          series: pick(workspace.series, ['id','title','timezone','week_day','start_local']),
          gift_pool: workspace.gift_pool, gift_catalog: workspace.gift_catalog,
          contract_version: 'gift_acceptance_v1', operations_available: enableOperations, reward_catalog: [], competitions: workspace.competitions.filter(c => enableOperations || c.state === 'draft').map(cycleDTO) });
      }
      const input = await body(req);
      if (route === 'POST '+base+'/drafts') {
        keys(input, ['cycleDate','overrideId']);
        const result = await commands.createWeeklyDraft(input);
        return respond(200, { draft: { ...cycleDTO(result.draft), gift_pool: result.gift_pool } });
      }
      keys(input, ['draft','expectedRevision','expectedPool']);
      const result = await commands.saveDraft(input.draft, { expectedRevision: input.expectedRevision, expectedPool: input.expectedPool });
      return respond(200, { draft: { ...cycleDTO(result.draft), gift_pool: result.draft.gift_pool } });
    } catch (e) {
      const conflict = /competition_(revision|pool|cycle_request)_conflict/.test(e.code || e.message);
      const status = e.status || (e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '40001' ? 409 : e.code === '54000' ? 429 : conflict ? 409 :
        /^competition_/.test(e.code || '') || ['P0001','22007','22023','23514'].includes(e.code) ? 400 : 503);
      const message = status === 401 ? 'competition_session_invalid' : status === 403 ? 'competition_not_authorized' :
        status === 409 ? 'competition_conflict_reload' : status === 503 ? 'competition_service_unavailable' :
        status === 404 ? 'competition_route_unavailable' : 'competition_request_invalid';
      const allowedReasons = ['competition_busy_retry','competition_budget_insufficient','competition_budget_approval_required','competition_budget_conflict','competition_publication_start_passed','competition_gift_snapshot_stale','competition_reward_adapter_unavailable','competition_reward_configuration_required','competition_rewards_incomplete','competition_not_ended','competition_activation_time_invalid','competition_revision_conflict','competition_state_invalid'];
      respond(status, { error: message, ...(enableOperations && allowedReasons.includes(e.message) ? { reason: e.message } : {}) });
    }
  };
}
