# Changelog

All notable changes to Hold The Door! (legacy codename: FLOOR 50) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed (Spec v3.1 Phase A.2 Overhaul: Dying Light x Mascot-Horror Extraction)

- Removed passive auto-firing `Banana Launcher` (`AutoToolSystem.ts`) and added `GadgetSystem.ts`: **Adrenaline Dash / Vault** (`DASH [SPC]`, vaults `VAULT_DESK` barriers & dodges lunges) and **Manual Noise Decoy** (`DECOY [Q]`, boombox toss that lures the Stalker away, upgrades to `Flash-Decoy` at Lv10).
- Replaced single 3x3 layout in `FloorBlueprintGenerator.ts` with **4 permuted procedural floor archetypes** (`CUBICLE_MAZE`, `CENTRAL_ATRIUM`, `VAULT_WINGS`, `QUARANTINE_LAB`) + seeded mirror flip, intentional Ring 1/2/3 loot placement, and `>= 75%` destructible interior (`DRYWALL`, `GLASS_WALL`, `VAULT_DESK`, `SEC_DOOR_OPEN` / `SEC_DOOR_CLOSED`).
- Upgraded `TyrantAiSystem.ts`: removed permanent start-of-floor radar badge in favor of diegetic crimson dread vignette + brief `2.0s` `! CRASH` edge ping; added `PATROL_GUARD` LOS/noise stealth, `INVESTIGATE_DECOY`, **Intercept Wall-Smash** (`2.5` tiles ahead of player velocity), **Hallway Lunge** (`0.55s` windup -> `0.42s` `2.15x` burst), and distinct smash telegraphs (`1.4s` slammed security door, `0.9s` drywall, `0.45s` glass/desk).
- Added **Dying Light Power Outage + `World3D` `SpotLight` Flashlight Cone** on Fuse pull (reusing 2 `Light3D` instances across floors, widened by `Winch & Flashlight` upgrade).
- Fixed both `AudioService.ts` bugs (async `AudioContext.resume()` race and `ShopScene` `'MODAL'` pause muting UI SFX), added procedural white-noise buffer foley, and replaced `setInterval` threat loop with frame-driven distance-scaled footsteps + heartbeat.
- Updated `HudScene.ts` with clean 3-button bottom-right thumb arc (`DECOY [Q]`, `DASH [SPC]`, context `CLOSE [E]` / `SLAM [E]`) verified zero-overlap in live browser smoke testing (`CENTRAL ATRIUM` Floor 10 -> `CUBICLE MAZE` Floor 9, `0` console errors).

### Added (Spec v3 Phase A Playtest Gate: Floors 10 down to 6)

- Applied 3 locked adjustments: Suit Plating priority FIRST, `ELEVATOR_PAD` / `DOOR_GATE` Tyrant exclusion + `DOOR_CLOSING` swipe lock, and `"Hold The Door!"` exclusive UI title.
- Built pure-TS `src/systems/`, Phaser `4.3.0` `World3D` diorama, and `RunSaveData` v3 (`<= 2048B` UTF-8).

### Planned (Phase B & Milestone 2)

- Phase B (`Floors 5` to `1`): `30x30` blueprints with localized fire/steam hazard pockets cleared by `Lv10 Flash-Decoy`, `NPC_MIMIC_01` Impostor-on-Your-Back (`DROP [Q]`), and `Floor 1` Grand Lobby victory.
- Milestone 2: Final Brainrot Mascot-Horror `DESIGN.md`, custom 3D/billboard textures, optional recorded audio assets, and official YouTube Playables SDK Test Suite verification.

## [0.1.0] - 2026-12-27 (Milestone 1: Spec v2 Stationary Gallery Baseline)

### Added

- Bootstrapped Git repository, `.gitignore`, RTK Antigravity rules, root agent docs, and Phaser `4.3.0` + Vite `6` + strict TypeScript `5.8` + Vitest `3` stack (ESLint v9 omitted).
- Implemented initial YouTube Playables `PlatformService`, procedural `AudioService`, `RewardService`, typed `EventBus`, and `uiHelpers` SDF button system.
