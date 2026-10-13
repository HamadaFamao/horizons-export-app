-- Release candidate: install this private receipt table with the reviewed Competition migration.
-- No account is changed by this DDL. No runtime/client grant is added.
create table famo_competition_admin.settings_assignments(
 assignment_key text primary key,
 target_user_id uuid not null,
 profile_id bigint not null,
 permissions jsonb not null,
 applied_at timestamptz not null default clock_timestamp(),
 database_actor name not null,
 check (assignment_key='weekly-gift-settings-200152-v1'),
 check (profile_id=200152),
 check (permissions='{"can_view_competitions":true,"can_manage_competitions":true,"can_publish_competitions":false,"can_review_competition_results":false}'::jsonb)
);
alter table famo_competition_admin.settings_assignments enable row level security;
revoke all on famo_competition_admin.settings_assignments from public,anon,authenticated,service_role,famo_competition_admin_login;
