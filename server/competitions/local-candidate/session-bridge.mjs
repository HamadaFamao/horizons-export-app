// LOCAL candidate. No credentials, issuer discovery from tokens, JWT minting or network.
import { createLocalJWKSet, jwtVerify } from 'jose';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const authError = () => Object.assign(new Error('competition_session_invalid'), { status: 401 });
export function createLocalSessionVerifier({ issuer, jwks } = {}) {
  const url = new URL(issuer);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password ||
      !Array.isArray(jwks?.keys) || !jwks.keys.length ||
      jwks.keys.some(k => k.kty !== 'EC' || k.crv !== 'P-256' || k.d || k.alg !== 'ES256'))
    throw Error('competition_local_auth_configuration_invalid');
  const keySet = createLocalJWKSet(structuredClone(jwks));
  return async authorization => {
    if (typeof authorization !== 'string' || authorization.length > 16000 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization))
      throw authError();
    try {
      const token = authorization.slice(7);
      const { payload } = await jwtVerify(token, keySet, {
        issuer, audience: 'authenticated', algorithms: ['ES256'], typ: 'JWT',
        requiredClaims: ['sub', 'session_id', 'exp', 'iat', 'role'], clockTolerance: 0,
      });
      if (!uuid.test(payload.sub) || !uuid.test(payload.session_id) || payload.role !== 'authenticated' ||
          payload.is_anonymous === true || !Number.isSafeInteger(payload.iat) ||
          payload.iat > Math.floor(Date.now() / 1000) || !Number.isSafeInteger(payload.exp) ||
          payload.exp <= payload.iat) throw authError();
      return Object.freeze({ userId: payload.sub, sessionId: payload.session_id, expiresAt: payload.exp });
    } catch { throw authError(); }
  };
}
// Trusted local pool ONLY, private to one request. The caller never supplies actor_id.
export function bindLocalSessionPool(pool, principal, reverify) {
  if (pool?.options?.host !== '127.0.0.1' || pool.options.user !== 'competition_test') throw Error('competition_local_candidate_only');
  const checkSession = async c => {
    const current = await reverify();
    if (current.userId !== principal.userId || current.sessionId !== principal.sessionId) throw authError();
    // GoTrue reuse detection can revoke all refresh tokens while retaining auth.sessions.
    // Require both live session ownership and an active provider refresh family.
    const result = await c.query('select 1 from auth.sessions s where s.id=$1 and s.user_id=$2' +
      ' and (s.not_after is null or s.not_after>clock_timestamp())' +
      ' and exists (select 1 from auth.refresh_tokens r where r.session_id=s.id and r.revoked=false)', [principal.sessionId, principal.userId]);
    if (result.rowCount !== 1) throw authError();
  };
  return {
    options: pool.options,
    async connect() {
      const c = await pool.connect();
      let begun = false;
      return {
        async query(sql, params) {
          if (/^begin\b/i.test(sql)) {
            if (begun) throw Error('competition_nested_transaction');
            const { rows: [identity] } = await c.query('select inet_server_addr()::text host,session_user::text,current_user::text');
            if (!['127.0.0.1', '127.0.0.1/32'].includes(identity.host) ||
                identity.session_user !== 'competition_test' || identity.current_user !== 'competition_test')
              throw Error('competition_local_candidate_only');
            // Exclusive trusted pool; clear prior context before opening a new transaction.
            await c.query("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false),set_config('request.jwt.claim.role','',false)");
            const result = await c.query(sql); begun = true;
            await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('request.jwt.claim.role','authenticated',true)",
              [principal.userId, JSON.stringify({ sub: principal.userId, session_id: principal.sessionId, role: 'authenticated' })]);
            await checkSession(c);
            return result;
          }
          if (/^commit\b/i.test(sql)) {
            // Also checked after waiting/writing, before the transaction is accepted.
            await checkSession(c);
            const result = await c.query(sql); begun = false; return result;
          }
          const result = await c.query(sql, params);
          if (/^rollback\b/i.test(sql)) begun = false;
          return result;
        },
        release(error) { c.release(error); },
      };
    },
  };
}
