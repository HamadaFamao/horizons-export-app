# Famo Brand Entrance

2026-09-10. Presentation only, awaiting final user acceptance.

The Home entrance now groups the existing official logo/account header, brand greeting, Search/Create and horizontal ribbon in one cyan/lilac surface. The entrance scrolls away as a unit so it does not cover content; existing bottom navigation remains. Feed post components, order, backend contracts, media sizing and discovery rhythm were not changed.

Explore Famo is now mounted in Home as a compact horizontal rail. Rooms links to /rooms. Games links to /rooms with an explicit Inside rooms label, reflecting the existing GamesLobby in LiveRoomPage. Families links to /profile with a Your family tools label. Live, Events, Creator Studio, Championships and Rewards are clearly marked Preview and expand explanatory text; no unavailable routes or fabricated activity are introduced. Preview cards do not create their underlying features.

Validation: ESLint passed; 34 focused regressions passed for Home data/rhythm, media actions/navigation/resume and profile location. Vite/PWA build passed (2,955 modules). Local 390px visual review, 320px overflow check, Search results and Preview touch/keyboard expansion passed. Real Android/iPhone acceptance remains with the user. No backend/database/RLS changes.

Existing unrelated workspace files remain untouched. Release builds use the tested workspace; scoped commits do not claim to contain older unrelated uncommitted work. Production evidence is stored in .vercel/milestone4a-brand-entrance-release/DEPLOYMENT-REPORT.md.
