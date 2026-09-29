# Canonical applied migration history — do not blindly db push

SOURCE BASELINE COMPLETE is a source provenance statement, not permission to reapply migrations. 35 local versions differ from Cloud. Preserve filenames; reconcile history before any automated db push.

|Canonical file|Local file/version|Cloud applied version|Content provenance|Action before db push|
|---|---|---|---|---|
|supabase/migrations/20260907195028_admin_messages_delivery.sql|20260907195028_admin_messages_delivery.sql|20260907195028|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260907195806_admin_messages_unread_delivery.sql|20260907195806_admin_messages_unread_delivery.sql|20260907195806|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260911172037_family_leader_transfer.sql|20260911172037_family_leader_transfer.sql|20260911194451|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260911203859_family_ux_roles_chat.sql|20260911203859_family_ux_roles_chat.sql|20260911212412|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260912022823_family_meeting_foundation.sql|20260912022823_family_meeting_foundation.sql|20260912022823|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260912185508_family_meeting_livekit.sql|20260912185508_family_meeting_livekit.sql|20260912185508|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260912203728_family_meeting_preparation.sql|20260912203728_family_meeting_preparation.sql|20260912203728|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260912214031_family_meeting_lifecycle.sql|20260912214031_family_meeting_lifecycle.sql|20260912214031|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260912214934_family_meeting_flow_fixture_cleanup.sql|20260912214934_family_meeting_flow_fixture_cleanup.sql|20260912214934|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260912223910_family_meeting_screen_sharing.sql|20260912223910_family_meeting_screen_sharing.sql|20260912223910|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260913002829_family_meeting_collaboration.sql|20260913002829_family_meeting_collaboration.sql|20260913002829|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260913092544_family_meeting_completion.sql|20260913092544_family_meeting_completion.sql|20260913092544|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260913194523_family_studio_final_completion.sql|20260913194523_family_studio_final_completion.sql|20260913194523|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260913195229_family_archive_deletion_recovery.sql|20260913195229_family_archive_deletion_recovery.sql|20260913195229|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914072805_rooms_management_foundation.sql|20260914072805_rooms_management_foundation.sql|20260914072805|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914072948_rooms_management_entry_guards.sql|20260914072948_rooms_management_entry_guards.sql|20260914072948|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914073737_admin_rooms_directory.sql|20260914073737_admin_rooms_directory.sql|20260914073737|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914131137_rooms_public_id_sequence_reference.sql|20260914131137_rooms_public_id_sequence_reference.sql|20260914131137|SQL-token exact (comments/outer formatting and ledger statement delimiters normalized)|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914143545_famo_quality_gate.sql|20260914143545_famo_quality_gate.sql|20260914143545|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914144215_enable_famo_quality_gate.sql|20260914144215_enable_famo_quality_gate.sql|20260914144215|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914154235_room_gift_recipient_unavailable.sql|20260914154235_room_gift_recipient_unavailable.sql|20260914154235|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914171830_visual_content_management.sql|20260914171830_visual_content_management.sql|20260914171830|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914171844_visual_content_bootstrap.sql|20260914171844_visual_content_bootstrap.sql|20260914171844|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260914224714_visual_area_drafts.sql|20260914224714_visual_area_drafts.sql|20260914224714|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|EXCLUDED|20260915005045_visual_area_authoritative_save.sql|not applied|not in Cloud ledger|BLOCK: reconcile exact deployed SQL/provenance before inclusion|
|supabase/migrations/20260915092403_creator_collaboration_foundation.sql|20260915092403_creator_collaboration_foundation.sql|20260915092403|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915121954_creator_invitation_delivery.sql|20260915121954_creator_invitation_delivery.sql|20260915121954|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915135413_podcast_workflow_stabilization.sql|20260915135413_podcast_workflow_stabilization.sql|20260915141004|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260915150248_connections_foundation.sql|20260915150248_connections_foundation.sql|20260915152121|line-ending/trailing-space exact (including stored function text)|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260915181443_phase_a_community_message_security.sql|20260915181443_phase_a_community_message_security.sql|20260915181443|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915181737_phase_a_purchase_and_spin_guards.sql|20260915181737_phase_a_purchase_and_spin_guards.sql|20260915181737|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915182306_phase_a_pk_score_provenance.sql|20260915182306_phase_a_pk_score_provenance.sql|20260915182306|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915182456_phase_a_privileged_helpers.sql|20260915182456_phase_a_privileged_helpers.sql|20260915182456|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915183057_phase_a_spin_settlement.sql|20260915183057_phase_a_spin_settlement.sql|20260915183057|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915185127_phase_a_trivia_financial_finality.sql|20260915185127_phase_a_trivia_financial_finality.sql|20260915185127|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915185137_phase_a_vip_activation_guard.sql|20260915185137_phase_a_vip_activation_guard.sql|20260915185137|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915185833_phase_a_daily_rewards.sql|20260915185833_phase_a_daily_rewards.sql|20260915185833|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915190151_phase_a_trivia_state_authority.sql|20260915190151_phase_a_trivia_state_authority.sql|20260915190151|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915190927_phase_a_recharge_serialization.sql|20260915190927_phase_a_recharge_serialization.sql|20260915190927|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915191550_phase_a_gift_ingress.sql|20260915191550_phase_a_gift_ingress.sql|20260915191550|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915193930_phase_a_slots_crack_authority.sql|20260915193930_phase_a_slots_crack_authority.sql|20260915193930|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915195144_phase_a_ludo_team_resignation.sql|20260915195144_phase_a_ludo_team_resignation.sql|20260915195144|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915201512_phase_a_room_lock_atomic_charge.sql|20260915201512_phase_a_room_lock_atomic_charge.sql|20260915201512|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915202204_phase_a_withdrawal_funding_provenance.sql|20260915202204_phase_a_withdrawal_funding_provenance.sql|20260915202204|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915202759_phase_a_legacy_race_manual_review.sql|20260915202759_phase_a_legacy_race_manual_review.sql|20260915202759|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915202826_phase_a_board_game_authority.sql|20260915202826_phase_a_board_game_authority.sql|20260915202826|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915203248_phase_a_board_game_state_cutover.sql|20260915203248_phase_a_board_game_state_cutover.sql|20260915203248|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915204436_phase_a_withdrawal_settlement_finality.sql|20260915204436_phase_a_withdrawal_settlement_finality.sql|20260915204436|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915204922_phase_a_withdrawal_entry_serialization.sql|20260915204922_phase_a_withdrawal_entry_serialization.sql|20260915204922|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915205839_phase_a_staff_permission_sources.sql|20260915205839_phase_a_staff_permission_sources.sql|20260915205839|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915210200_phase_a_gift_request_idempotency.sql|20260915210200_phase_a_gift_request_idempotency.sql|20260915210200|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915211007_phase_a_agency_gift_funding_sources.sql|20260915211007_phase_a_agency_gift_funding_sources.sql|20260915211007|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915212003_phase_a_wallet_and_funding_cutover.sql|20260915212003_phase_a_wallet_and_funding_cutover.sql|20260915212003|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915212749_phase_a_cycle_open_authority.sql|20260915212749_phase_a_cycle_open_authority.sql|20260915212749|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915213106_phase_a_legacy_withdrawal_authorization.sql|20260915213106_phase_a_legacy_withdrawal_authorization.sql|20260915213106|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915220437_phase_a_remaining_economic_entrypoints.sql|20260915220437_phase_a_remaining_economic_entrypoints.sql|20260915220437|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260915233642_phase_a_account_migration_pending_finance.sql|20260915233642_phase_a_account_migration_pending_finance.sql|20260915233642|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260916002324_phase_a_recharge_catalog_authority.sql|20260916002324_phase_a_recharge_catalog_authority.sql|20260916002324|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260916002559_phase_a_financial_audit_destructive_privileges.sql|20260916002559_phase_a_financial_audit_destructive_privileges.sql|20260916002559|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260916004723_phase_a_partial_withdrawal_index.sql|20260916004723_phase_a_partial_withdrawal_index.sql|20260916004723|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260916010303_phase_a_referral_actor_authority.sql|20260916010303_phase_a_referral_actor_authority.sql|20260916010303|byte-exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260916022052_shared_content_messages.sql|20260916022052_shared_content_messages.sql|20260916022052|Provenance established: original executable $$ SQL matches historical cutover executable segment; corrupted ledger registration copy preserved as evidence only|Do not reapply or repair Cloud history; retain original executable SQL and explicit corrupted-ledger provenance exception. Reconcile historical version mapping before automated db push.|
|supabase/migrations/20260916053051_broadcast_core_foundation.sql|20260916053051_broadcast_core_foundation.sql|20260916070447|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260916053053_broadcast_core_scheduler.sql|20260916053053_broadcast_core_scheduler.sql|20260916071356|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260916074038_broadcast_worker_singleton_updates.sql|20260916074038_broadcast_worker_singleton_updates.sql|20260916074320|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260916175316_broadcast_social_stage_foundation.sql|20260916175316_broadcast_social_stage_foundation.sql|20260916191045|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260916201947_broadcast_presence_stabilization.sql|20260916201947_broadcast_presence_stabilization.sql|20260916204027|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260917190000_broadcast_qa_only_creation.sql|20260917190000_broadcast_qa_only_creation.sql|20260917175644|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260917190736_broadcast_shared_content.sql|20260917190736_broadcast_shared_content.sql|20260917191109|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260917191000_broadcast_observation_signal_filter.sql|20260917191000_broadcast_observation_signal_filter.sql|20260917181023|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260917202842_broadcast_session_completion.sql|20260917202842_broadcast_session_completion.sql|20260917204345|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260917204751_broadcast_session_gateway_service_execute.sql|20260917204751_broadcast_session_gateway_service_execute.sql|20260917204838|SQL-token exact (comments/outer formatting and ledger statement delimiters normalized)|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260917222334_broadcast_channel_foundation.sql|20260917222334_broadcast_channel_foundation.sql|20260917230441|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260918200153_broadcast_channel_community_away.sql|20260918200153_broadcast_channel_community_away.sql|20260918202217|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260919172511_broadcast_functional_stage_invitations.sql|20260919172511_broadcast_functional_stage_invitations.sql|20260919184905|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260919200912_broadcast_stage_navigation_stability.sql|20260919200912_broadcast_stage_navigation_stability.sql|20260919203501|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260919235153_broadcast_studio_presentation.sql|20260919235153_broadcast_studio_presentation.sql|20260920003540|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920151010_broadcast_chat_interactions.sql|20260920151010_broadcast_chat_interactions.sql|20260920155043|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920182658_broadcast_gift_context.sql|20260920182658_broadcast_gift_context.sql|20260920185634|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920183246_broadcast_classic_completion.sql|20260920183246_broadcast_classic_completion.sql|20260920185649|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920183918_broadcast_cover_storage.sql|20260920183918_broadcast_cover_storage.sql|20260920185708|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920211203_broadcast_sleeping_lifecycle.sql|20260920211203_broadcast_sleeping_lifecycle.sql|20260920214528|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920211806_broadcast_conversation_parity.sql|20260920211806_broadcast_conversation_parity.sql|20260920214542|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920212817_broadcast_gift_quantity.sql|20260920212817_broadcast_gift_quantity.sql|20260920214550|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260920215432_broadcast_sleeping_return_consistency.sql|20260920215432_broadcast_sleeping_return_consistency.sql|20260920215707|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260921130908_broadcast_closure_invitations.sql|20260921130908_broadcast_closure_invitations.sql|20260921145839|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260921132133_broadcast_closure_red_beast_general.sql|20260921132133_broadcast_closure_red_beast_general.sql|20260921145855|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260921142256_broadcast_closure_direct_invitation.sql|20260921142256_broadcast_closure_direct_invitation.sql|20260921145902|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260921142446_broadcast_closure_global_message.sql|20260921142446_broadcast_closure_global_message.sql|20260921145909|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260921170442_room_songs_owner_delete.sql|20260921170442_room_songs_owner_delete.sql|20260921170442|SQL-token exact (comments/outer formatting and ledger statement delimiters normalized)|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260921175828_broadcast_emoji_repeat_parity.sql|20260921175828_broadcast_emoji_repeat_parity.sql|20260921175828|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260921175847_broadcast_qa_music_source_parity.sql|20260921175847_broadcast_qa_music_source_parity.sql|20260921175847|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922091210_voice_room_pk_atomic_lifecycle.sql|20260922091210_voice_room_pk_atomic_lifecycle.sql|20260922091210|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922094014_voice_room_pk_finish_authority_lock.sql|20260922094014_voice_room_pk_finish_authority_lock.sql|20260922094014|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922205743_live_pk_foundation.sql|20260922205743_live_pk_foundation.sql|20260922205743|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922205759_live_pk_commands.sql|20260922205759_live_pk_commands.sql|20260922205759|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922205816_live_pk_gifts.sql|20260922205816_live_pk_gifts.sql|20260922205816|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922205834_live_pk_media.sql|20260922205834_live_pk_media.sql|20260922205834|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922205854_live_pk_worker.sql|20260922205854_live_pk_worker.sql|20260922205854|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922213450_live_pk_all_broadcast_gift_provenance.sql|20260922213450_live_pk_all_broadcast_gift_provenance.sql|20260922213450|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922214702_live_pk_verified_host_session_recovery.sql|20260922214702_live_pk_verified_host_session_recovery.sql|20260922214702|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260922215254_live_pk_host_recovery_grace.sql|20260922215254_live_pk_host_recovery_grace.sql|20260922215254|LF/outer-whitespace exact|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260923213619_live_pk_transient_absence_polish.sql|20260923213619_live_pk_transient_absence_polish.sql|20260923214411|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260926120000_live_pk_liveness_scope.sql|20260926120000_live_pk_liveness_scope.sql|20260926120000|SQL-token exact (comments/outer formatting and ledger statement delimiters normalized)|Do not reapply; verify ledger and target baseline first|
|supabase/migrations/20260926201704_live_context_switch_pk_topology.sql|20260926201704_live_context_switch_pk_topology.sql|20260926204425|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260926224406_broadcast_preview_lease_viewer_feed.sql|20260926224406_broadcast_preview_lease_viewer_feed.sql|20260926225911|byte-exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|
|supabase/migrations/20260926230704_broadcast_preview_context_generation.sql|20260926230704_broadcast_preview_context_generation.sql|20260926230928|LF/outer-whitespace exact|BLOCK: reconcile local/Cloud version mapping; do not rename/apply without approval|

|supabase/migrations/20260927202837_live_pk_shared_ownership_primitives.sql|20260927202837_live_pk_shared_ownership_primitives.sql|20260927203629|Exact SQL; two trailing Cloud newlines|BLOCK: already applied; reconcile history; no blind db push|

Cloud-only relative to this Stage 1A checkpoint: diagnostic migration `20260927212624`, local `20260927212359_live_pk_three_source_qa_diagnostic.sql`, SHA-256 `e34a26d0530d5180799f1b53e9ff113e29885dab91a298b94e3e1a8b6591f2d2`. Preserved outside this checkpoint; do not reapply or omit it when reconciling current Cloud history.

Stage A: `20260928064532_live_pk_team_assembly.sql` maps to Cloud `20260928065700` (`live_pk_team_assembly`). Local SHA-256 `67ac96b6f3fb40f3b2ebf70785242ecb717aa0bc0de91f27c8c56cd256a97b1e`; Cloud statements SHA-256 `900f91dd56ba44afb939049c74d3cd4cbde72472b86f31734d192ddc255409b1`. SQL is exact after LF/outer-whitespace normalization. Already applied: do not reapply or run blind `db push`.
# Team Stage B — pre-media only

`20260928095719_live_pk_team_pre_media.sql` is already applied in Cloud as
`20260928100824`. Executable content matches after LF/outer-whitespace comparison.
Do not reapply it. The canonical source checkpoint does not reconcile historical
Cloud/local versions; **blind `db push` remains unsafe**.

`20260928101736_live_pk_team_observation_order.sql` is already applied in Cloud
as `20260928102014`. Content matches after LF/outer-whitespace comparison.
It preserves the first migration and makes older provider observations no-ops;
they cannot overwrite a newer source SID/context or satisfy a stale Ready.
Do not reapply or rename either migration to reconcile history automatically.

Unified Lobby: `20260928114711_live_pk_unified_lobby.sql` maps to Cloud
`20260928115851` (`live_pk_unified_lobby`). Local SHA-256
`aed09ecd3e44d24cad793f88fd570003868111f3906670112db05fe244f8bfa3`.
Exact after LF/outer-whitespace comparison. Already applied under a different
version; do not reapply, rename, or use blind `db push`.

Stage C inert scoring contract: `20260928124459_live_pk_team_scoring_contract.sql`
maps to Cloud `20260928125843`. SHA-256
`b9b01059e5642920fd467f6fe0984bdb1206f7127574adc767c86463336c3b81`.
Ledger SQL matches after LF/outer-whitespace normalization; all eleven installed
function bodies match. Team `battle` remains disallowed by the unchanged state
constraint. Already applied under a different version: **NO BLIND db push**;
reconcile history before future automated migrations, never reapply blindly.

Friends Beta Gate 0/1: local 20260928160000_broadcast_friends_beta.sql maps to Cloud 20260928170701. Original SHA-256 571ebcb1e1341e622713a0fccb416d688ddfc7dd230f8b8171ec43443c51b9a8; ledger SHA-256 2bf593cdf1097f929f53780f9f9d51783c00e9f5d7363909e4e350fba5963ec1. Outer whitespace only; all 21 installed function bodies match. Already applied: NO BLIND db push; do not reapply or repair historical versions.

Team shared registration correction: local `20260928184145_live_pk_team_shared_registration.sql` maps to Cloud `20260928185101` (`live_pk_team_shared_registration`). Local/ledger SHA-256 `250d81a86e6a8a09909a624ad3ba546cd435d062bfe073cd80607ff2b33cd43e`. Exact SQL and installed registration-only gateway/helper parity. No frontend/Edge deployment or media fixtures. Already applied explicitly: **NO BLIND db push**; do not reapply/rename/repair historical migrations. See `baseline/TEAM-SHARED-REGISTRATION.md`.

D2 accepted deployment: local 20260929002512_live_pk_team_media_preparation.sql -> Cloud 20260929072317; canonical LF/ledger SHA-256 c6fa7dfdcfa39d619491c0786f4cd09c85f40ac68afc90d5c0d00f66f8985d2d. Historical LOCAL ONLY D2 checkpoint manifests describe their earlier checkpoint moment. Current applied mapping is recorded here using preserved accepted deployment evidence; no Cloud mutation in this reconciliation.

Normal Classic candidate: local 20260929075814_broadcast_classic_public_release.sql; Cloud version NULL / NOT APPLIED. LF SHA-256 9243ae08e96412fdd4cadf51890d676ba575e9027aa88c6fa9f738a9aada5a05. Explicit guarded application only after separate approval. Default-off flag; no historical rename/reapply/repair. **NO BLIND db push**. See CLASSIC-PUBLIC-RELEASE.md for release/rollback ordering.

Classic accepted public release: local 20260929075814 -> Cloud 20260929083037; exact source/ledger SHA256 9243ae08e96412fdd4cadf51890d676ba575e9027aa88c6fa9f738a9aada5a05. Earlier candidate entry is historical. Already applied; NO BLIND db push.

Music candidate: local 20260929090707 -> Cloud NULL / NOT APPLIED; LF SHA256 7c98dd0a4115d41be2c9b3ecf873c7c69d299eb3f7e417fe978a40ecba72b1a4. Only after explicit Cloud approval; no history repair.

Music deployed 2026-09-29: local 20260929090707 -> Cloud 20260929093626. Source and exact Cloud ledger SHA256 7c98dd0a4115d41be2c9b3ecf873c7c69d299eb3f7e417fe978a40ecba72b1a4. Installed body exact; predecessor MD5 06546b6ca3770f8b567de58c4eb11713 -> 171bfe0131a494d85a055d3a8a8aad71. Earlier LOCAL/NOT APPLIED statements describe checkpoint time. Already applied: NO BLIND db push; never reapply; historical mapping reconciliation remains required before automated workflows. Backend v31 unchanged (4/4 files exact); no frontend/backend deployment. Flags classic_public_enabled=true, qa_creation_only=false, creation_enabled=true, music_qa_enabled=true. QA eight/infinity/preferences, PK/Team and other function/security fingerprints unchanged; Beta enabled=0; active resources=0. Restored entitlement is conditional on unchanged role/seat/access restrictions; no physical playback test or fixtures.
