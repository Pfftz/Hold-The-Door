# BRAIN.md: Working Memory & Active Status

Short-term operational memory for **Hold The Door! (Spec v3.1, Legacy Codename: FLOOR 50)**. Update this file as phases progress.

## Current Phase

- **Status:** **Phase A.2 Overhaul Complete & Verified (`Floors 10` down to `6`, `phaseAVictoryFloor: 5`).** **PAUSED at the Phase A Playtest Gate** for user re-playtest before starting Phase B (`Floors 5` down to `1`).
- **Verification Summary:** `16/16` Vitest tests passing, `tsc --noEmit` zero errors, `npm run build` clean (`dist/index.html` `1.38 kB`, `dist/assets/index-*.js` `31.38 kB` gzip, `dist/assets/phaser-*.js` `440.98 kB` gzip), `38` files clean on Antislop dash & `"FLOOR 50"` UI audits, WCAG AA contrast passing, and live browser smoke test passed (`CENTRAL ATRIUM` Floor 10 -> Power Outage + Flashlight Cone -> `DASH` / `DECOY` -> `REVIVE` -> Shop -> `CUBICLE MAZE` Floor 9, `0` console errors).

## Key Phase A.2 Changes (User Feedback Overhaul)

1. **Removed Banana Launcher -> Dying Light Active Kit (`GadgetSystem.ts`):**
   - **Adrenaline Dash / Vault (`DASH [SPC]`):** `2.1x` burst speed for `0.26s` (`3.2s` base cd, `-0.18s/lv` via `Parkour Sneakers`) that lets the player **vault over `VAULT_DESK` low office barriers** and dodge the Stalker's Hallway Lunge.
   - **Manual Noise Decoy (`DECOY [Q]`):** Boombox toss (`2` charges/floor base, up to `5` via `Noise Decoy Rig`, restores `1` charge on banking `2+` NPCs) that lures the Stalker into `INVESTIGATE_DECOY` (smashing walls in the way).
2. **4 Distinct Procedural Floor Archetypes (`FloorBlueprintGenerator.ts`):** Permuted per run + horizontal mirror flip (`CUBICLE_MAZE`, `CENTRAL_ATRIUM`, `VAULT_WINGS`, `QUARANTINE_LAB`) with intentional Ring 1/2/3 loot zones, `>= 75%` destructible interior (`DRYWALL`, `GLASS_WALL`, `VAULT_DESK`, `SEC_DOOR_OPEN`/`CLOSED`), and `>= 2` BFS-verified return routes.
3. **Unpredictable Stalker AI & No Free Start Radar (`TyrantAiSystem.ts`):** Removed permanent start-of-floor radar badge. Replaced with pulsing crimson screen-edge dread vignette (`<= 8.5` tiles), spatial footsteps/heartbeat, and brief `2.0s` `! CRASH` directional pulse only on wall smash / lunge roar. Added `PATROL_GUARD` LOS/noise stealth, **Intercept Wall-Smashing** (`2.5` tiles ahead of player velocity), and **Hallway Lunge** (`0.55s` wind-up -> `0.42s` `2.15x` lunge).
4. **Dying Light Power Outage + Flashlight Cone (`ElevatorScene.ts`):** Pulling the Ring 2 Fuse kills building lights and activates 2 reused `Light3D` lights (`SpotLight` flashlight cone widened by `Winch & Flashlight` + soft shoulder halo) while glowing Stalker eyes, exit chevrons, and Golden VIPs pierce the dark.
5. **Interactive Environment:** Slamable security doors (`SEC_DOOR_OPEN` -> `SLAM [E]` -> `SEC_DOOR_CLOSED`, forcing `1.4s` loud door-rip telegraph) and vaultable desks (`VAULT_DESK`, `0.45s` Stalker smash).
6. **WebAudio Bug Fixes (`AudioService.ts`):** Fixed async `AudioContext.resume()` race dropping first clicks, kept UI/Shop SFX audible during `'MODAL'`/`'USER'` pause (only `'PLATFORM'`/`hidden` suspends context), added procedural white-noise buffer foley, and replaced flat `setInterval` beeps with frame-driven distance-scaled footsteps + heartbeat.
7. **Preserved Prior 3 Adjustments:** Suit Plating absorbs swipes FIRST (preserving stack & multiplier), `ELEVATOR_PAD` / `DOOR_GATE` strictly non-walkable for Stalker + immediate swipe lock on `DOOR_CLOSING`, and `"Hold The Door!"` used exclusively in player-facing UI.

## Next Steps (Paused at Phase A Playtest Gate)

- [ ] User re-playtests Phase A.2 (`Floors 10` to `6`): archetypes, stealth vs pursuit, Power Outage flashlight feel, Dash/Vault, Noise Decoy, Security Door slams, and spatial audio.
- [ ] **Phase B (`Floors 5` down to `1`):** `30x30` `BRACKET_2` floors with localized fire/steam hazard pockets cleared by `Lv10 Flash-Decoy`, `NPC_MIMIC_01` Impostor-on-Your-Back (`DROP [Q]`), and `Floor 1` Grand Lobby victory.
- [ ] **Milestone 2:** Final Brainrot Mascot-Horror `DESIGN.md`, custom textures/audio polish, and official YouTube Playables SDK Test Suite verification.
