# Classic Music correction / Filters provenance — local checkpoint

Status: Music candidate locally verified; FILTER RESTORATION NOT COMPLETE. No Cloud deployment/migration/flag/account change.
Base: codex/classic-public-release @ 7cc881ff81f0897bb16eb1bd1e60d0422784af64.

## Music
Existing migration 20260921175847 couples broadcast_music_allowed to qa_creation_only. This was a QA rollout condition, not a separate Music entitlement. Public Classic intentionally disabled that creation restriction. Current Cloud prosrc MD5 is 06546b6ca3770f8b567de58c4eb11713.

Candidate 20260929090707_broadcast_music_entitlement_decoupling.sql replaces only this predicate dependency with music_qa_enabled, default true to restore its previously intended existing QA scope. The predicate continues to require current unexpired QA membership, QA Classic original broadcast, live/preparing/reconnecting state, Host not Away, broadcast_allowed, admitted and nonsuspended/unblocked microphone, original Host or explicit seated joined Guest Moderator. Normal Classic-only actors remain denied. The new flag can disable QA Music independently. No PK eligibility is used as Music authority.

No Edge/frontend change required. Existing famo-live v31 derives music_allowed through the gateway and revalidates before signing; host/guest grants use screen-share source only when authorized, mic block/suspension still restrict publication. SQL helper remains sealed from anon/authenticated/service_role direct invocation. All other function definitions/ACLs/table security fingerprints remain unchanged.

Local verification: 25 Music database/isolation checks; 91 Classic contract checks; normal HTTP/capability/retirement checks; four publication-source assertions; ESLint zero errors; canonical build 123 files unchanged. Tests use disposable loopback PostgreSQL only and drop their database in finally. No real Gift/media/broadcast.

## Filters: exact historical divergence, not an unsupported-device assumption
Sep 22 working release dpl_2Fg3WxfmNAheLveyYqF6GSqDZBdA used TrackProcessor -> WebGL -> TrackGenerator. Its documented physical device was Note10 Android12/Chrome96; Guest was desktop fake-camera evidence, not a physical S7 proof. Preserve the user's report of prior S7 success separately from these narrower saved records.

Sep 25 native capture replaced the output path with WebGL canvas captureStream/requestFrame. docs/s7-native-presentation-diagnostic.md records S7 Android8/Chrome101 native local presentation failure, then recommends excluding that runtime and explicitly warns against silently restoring the old RGBX generator as proven safe. docs/native-filter-runtime-qa-release.md records the ensuing deployed Original-only S7 policy.

Current clean source matches the accepted five-file native-policy manifest at its recorded representation boundary: three canonical LF hashes and two raw-byte hashes (checkout line endings differ); canonical Git history shows no subsequent filter-source change. Registry explicitly denies Android8/Chrome101, permits only Chrome153 Windows or Note10 Android12/SM-N975F, and marks other combinations unverified. Thus newer browser/device versions can also remain Original by policy. This is not evidence establishing Farah's specific runtime.

Current physical read-only S7 inspection: SM-G935F, Android8, Chrome101, secure visible Famo page with index-5b3640dd.js. TrackProcessor, TrackGenerator, captureStream and requestFrame exist. No filter panel was open. Exact classifier rejects this runtime before thumbnails/processor allocation. No camera was acquired, filter visually applied or publication created. Other background tabs timed out and are not claimed inspected.

Runtime detection: bounded high-entropy UA hints feed an evidence registry plus native API requirements. UI hides choices when eligibility is false. Binding restores Original on rejection; Practice and published Live share the binding. Native processor uses original settings/frame dimensions, video-only processing, same shader, requestFrame output; watchdog/context/track failure restores Original. Local SDK attachment uses processed video for both preview and publication; microphone is separately owned. No quality reduction proposed.

Filters require a separately demonstrated safe supported path before claiming restoration. Do not remove the known S7 exclusion or broaden the version registry without exact runtime/functional evidence. Farah device/browser/error remains unknown. No speculative filter product changes in this checkpoint; no visual/performance acceptance claim.

## Cloud approval boundary
Prepare/apply ONLY 20260929090707_broadcast_music_entitlement_decoupling.sql after explicit approval and fresh predecessor guard check. Cloud version is NULL / NOT APPLIED. Existing backend/frontend deployment unnecessary for Music. No blind db push; historical versions differ. Classic public flags remain enabled; QA/PK/Team/Friends Beta unchanged.

Actual Classic release mapping, recorded here from accepted deployment evidence: local 20260929075814 -> Cloud 20260929083037; canonical/ledger SHA256 9243ae08e96412fdd4cadf51890d676ba575e9027aa88c6fa9f738a9aada5a05, five installed bodies exact. Historical candidate-only manifests describe their checkpoint moment.

Preserve CLASSIC PUBLICLY ENABLED; TEAM FROZEN/QA ONLY; FOUR-HOST STAGE2 DEFERRED/UNVERIFIED; FRIENDS BETA ENABLED=0.

Music deployed 2026-09-29: local 20260929090707 -> Cloud 20260929093626. Source and exact Cloud ledger SHA256 7c98dd0a4115d41be2c9b3ecf873c7c69d299eb3f7e417fe978a40ecba72b1a4. Installed body exact; predecessor MD5 06546b6ca3770f8b567de58c4eb11713 -> 171bfe0131a494d85a055d3a8a8aad71. Earlier LOCAL/NOT APPLIED statements describe checkpoint time. Already applied: NO BLIND db push; never reapply; historical mapping reconciliation remains required before automated workflows. Backend v31 unchanged (4/4 files exact); no frontend/backend deployment. Flags classic_public_enabled=true, qa_creation_only=false, creation_enabled=true, music_qa_enabled=true. QA eight/infinity/preferences, PK/Team and other function/security fingerprints unchanged; Beta enabled=0; active resources=0. Restored entitlement is conditional on unchanged role/seat/access restrictions; no physical playback test or fixtures.

Filters final disposition: S7 intentionally unsupported on current native path (android8-chrome101-readback). Farah Android10/Chrome153 unverified due narrow positive registry; actual compatibility unresolved. Restoration deferred until device access for bounded functional verification. No Filter registry/source change or acceptance claim.
