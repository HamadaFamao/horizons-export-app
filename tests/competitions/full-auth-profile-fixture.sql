-- Disposable read model solely for the unchanged AuthContext bootstrap.
-- No Staff/Competition authority is defined here. Only self rows are readable.
create schema competition_auth_ui_fixture;
grant usage on schema competition_auth_ui_fixture to anon,authenticated;
create table competition_auth_ui_fixture.v_user_profile_with_wallet(
 id uuid primary key,name text,isadmin boolean,staff_role text,admin_role text,avatar_url text);
create table competition_auth_ui_fixture.user_bans(user_id uuid,banned_until timestamptz,is_active boolean,reason text);
create table competition_auth_ui_fixture.agencies(id uuid,name text,agency_code text,owner_user_id uuid,is_active boolean,banned_at timestamptz,created_at timestamptz);
create table competition_auth_ui_fixture.agency_memberships(agency_id uuid,user_id uuid,left_at timestamptz);
alter table competition_auth_ui_fixture.v_user_profile_with_wallet enable row level security;
alter table competition_auth_ui_fixture.user_bans enable row level security;
alter table competition_auth_ui_fixture.agencies enable row level security;
alter table competition_auth_ui_fixture.agency_memberships enable row level security;
create policy self_profile on competition_auth_ui_fixture.v_user_profile_with_wallet for select to authenticated
 using(id=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid);
create policy self_bans on competition_auth_ui_fixture.user_bans for select to authenticated
 using(user_id=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid);
create policy self_agency on competition_auth_ui_fixture.agencies for select to authenticated
 using(owner_user_id=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid);
create policy self_membership on competition_auth_ui_fixture.agency_memberships for select to authenticated
 using(user_id=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid);
grant select on all tables in schema competition_auth_ui_fixture to authenticated;
