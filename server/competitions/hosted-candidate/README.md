# Hosted Auth compatibility candidate

Not wired into the App or a hosted route yet. The original token is verified through the fixed project's HTTPS /auth/v1/user endpoint, matching Supabase's documented shared-secret verification path. It uses a publishable or legacy anon API identifier, never a service-role key or JWT signing secret. Redirects are rejected, failures are closed, and authority is not cached.

The returned principal establishes identity only. Each eventual database handler must repeat the existing current-session/refresh-family, live Staff permissions and deferred commit checks, and reverify the same token before commit. This verifier must not be substituted for SQL authorization.

Local tests use the real pinned GoTrue provider with HS256 and empty JWKS. A test transport maps the fixed synthetic HTTPS project endpoint to its owned loopback provider. No real token leaves the machine. That verifies provider semantics, not hosted TLS, deployment or secret provisioning.

Reference: https://supabase.com/docs/guides/auth/jwts#verifying-with-a-shared-secret-signing-key
