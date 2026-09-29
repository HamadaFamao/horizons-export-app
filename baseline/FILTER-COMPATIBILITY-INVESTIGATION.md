# Filters runtime investigation — 2026-09-29

Investigation only. Music checkpoint 55a081bb904dddbdad1ddf92da0c361019fe46dc and its migration are unchanged. No compatibility broadening, frontend correction, Cloud mutation or release acceptance.

## Farah: confirmed policy rejection, compatibility not yet established
User reports Android10 / Chrome153.0.8010.53 / WebGL available; model unknown and device unavailable for direct inspection.

Exact classifier input {browser:'Chrome',major:153,platform:'Android',osMajor:10,model:any} returns {status:'unverified',rule:null}. It does NOT return 'unsupported'. getVideoFilterEligibility requires performance.status==='eligible' AND capable. Consequently even complete secure/TrackProcessor/WebGL/captureStream/requestFrame support returns eligible=false solely due to the registry. LiveVideoFilters then offers Original only; binding returns Original before allocating a processor, and processor independently repeats the guard. This is evidence of a narrow positive registry, not a native-path failure on Farah.

WebGL availability alone cannot establish the other required APIs or actual GPU shader/native output/SDK compatibility. The runtime was not inspected remotely. Chrome's reduced Android10 UA may represent a later OS; actual high-entropy platformVersion/model and brands must be read if available. Missing model alone is not evidence of incompatibility. Tests independently prove rejection for every model at OS10 and Note10 OS12 restoration from hints despite an Android10 UA.

## S7: different finding
User physically observed current Classic Live Filters panel with unavailable explanation and only Original. This is accepted newer physical UI evidence; not substituted with a fixture.

Known source rule returns {status:'unsupported',rule:'android8-chrome101-readback'} before positive matches, even when all APIs exist. Historical Sep25 native output failure is retained. Current read-only S7 inspection independently confirms SM-G935F, Android8, Chrome101, secure visible Famo, all required API symbols, current public main index-5b3640dd.js. At this later inspection the panel was closed and no videos were attached; that does not invalidate the user's earlier reproduction. No panel reopening, camera, microphone or Live operation performed.

S7 remains Original-only. Supporting it requires an actual corrected native/output path with filtered local presentation and published output verified at unchanged settings; simply removing the exclusion or enabling the historical generated RGBX path is not supported by current evidence. No broad performance/thermal/endurance test is proposed.

## Minimum bounded evidence for Android10/Chrome153
1. Read actual Chrome runtime hints and all secure/TrackProcessor/WebGL/captureStream/requestFrame capabilities on the affected device. No credentials or camera access needed.
2. In a local isolated candidate, permit only the diagnostic runtime after prerequisites, while retaining the S7 explicit deny rule. Initialize the real existing shader/native output against that device's normal camera; no synthetic performance claim, quality change, extra capture or second publication.
3. A short functional sequence Warm/B&W -> Original must visibly process moving camera frames, preserve source dimensions/settings, and demonstrate local preview plus one normal authorized remote receiver of the processed publication. This is visual/function/ownership confirmation, not an FPS/thermal benchmark. Check existing init/context-loss fallback, Original/camera-off teardown and unchanged microphone ownership. No Team/PK/Gifts.
4. Only after success choose a narrowly evidenced capability-based eligibility boundary. An unknown device model is not itself disqualifying; the operational GPU/native track/SDK evidence is decisive. One device result must not be presented as proof for every Android10 device or arbitrary newer browser.

Because Farah is unavailable, no safe runtime support expansion can be claimed in this turn. A synthetic test showing capable=true only proves the classifier logic; it does not qualify her hardware. There is no reason to ask for an S7 camera action just to repeat its known rejection. When the target device becomes available, batch any unavoidable physical steps into one static checklist and one READY.

## Checks and resources
12 new focused tests pass; 21 preserved native/binding/eligibility tests pass against the clean current source (33 total). New tests cover complete-API policy rejection, missing prerequisites, hint reduction/failure, S7 precedence, Original fallback and no allocations on rejection. Scoped ESLint and diff check pass. Tests/mocks are not physical compatibility evidence.

New source files only tests/video-filters/compatibility.mjs and this investigation document. Existing Music/product/SQL source unchanged. No new consolidated commit/tag because Filters restoration has not been demonstrated. Temporary localhost S7 inspection mapping is removed after the read; CDP connection closed. External observations/tests remain outside product source. Historical workspace untouched.

Cloud approval: NONE executed or requested now. After a physically supported filter candidate exists, review its exact frontend scope together with pending Music migration 20260929090707_broadcast_music_entitlement_decoupling.sql for one bounded decision. No blind db push. Current Classic public authority, eight QA accounts, PK/Team/Music gates, Gift economy and Friends Beta unchanged by this turn.

Preserve: CLASSIC LIVE PUBLIC; TEAM FROZEN/QA ONLY; FOUR-HOST STAGE2 DEFERRED/UNVERIFIED; FRIENDS BETA ENABLED=0.

Final follow-up disposition: compatibility restoration DEFERRED pending access to Farah. The subsequent Music-only deployment was approved/applied independently (local 20260929090707 -> Cloud 20260929093626); see MUSIC-FILTERS-CORRECTION.md. UI-1 does not change the registry or claim Filter acceptance.
