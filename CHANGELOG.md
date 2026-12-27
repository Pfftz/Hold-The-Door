# Changelog

All notable changes to Hold The Door! (legacy codename: FLOOR 50) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added (Spec v3 Phase A Playtest Gate: Floors 10 down to 6)

- Applied 3 locked Spec v3 adjustments: Suit Plating absorbs Tyrant swipes FIRST (preserving carried stack & multiplier), `ELEVATOR_PAD` / `DOOR_GATE` are strictly non-walkable for the Tyrant with immediate swipe lock on `DOOR_CLOSING`, and `"Hold The Door!"` is used exclusively in all player-facing UI.
- Replaced v2 gallery modules with Spec v3 SSOT JSON tables (`entities.json`, `tools.json`, `upgrades.json`, `floor_pacing.json`, `economy.json`), `RunSaveData` (`schemaVersion: 3`, `<= 2048B` UTF-8 check in `PlatformService`), and 7 pure-TS controllers (`GridCollisionSystem`, `FloorBlueprintGenerator`, `EconomyManager`, `ShoulderStackSystem`, `TyrantAiSystem`, `AutoToolSystem`, `ExtractionStateMachine`).
- Implemented Phaser `4.3.0` `World3D` slanted floor diorama (`ElevatorScene.ts`, `World3DAssets.ts`, `RubblePool3D.ts`) with WebGL guard & Canvas fallback notice, cutaway south/interior walls, glowing yellow-to-green Fuse cable, vertical shoulder stacking, `1.0s` 3-beat Wall-Smashing Tyrant with permanent `DRYWALL_RUBBLE` shortcuts, Tier 0 `Banana Launcher` auto-stagger, drag-anywhere virtual joystick, and edge chevrons.
- Updated `MenuScene`, `HudScene`, and `ShopScene` for the 5 Arcade-Idle upgrades (`cost(n) = 20 + 8n + n^2`, `845c` Lv0->10), `STACK`, `PLATE`, `CLOSE [E]` dead-zone, and `DEV QA` jump/warp tools.
- Fixed live-playtest layout issues: raised `CLOSE [E]` / `PULL FUSE` button clear of expanded `DEV QA` strip (`y = 1038`), added outer foundation apron plane south of the elevator cab, removed `#game-container` flex double-offset centering, and softened `ELEVATOR_PAD` glow tint.
- Verified with 15 passing Vitest unit tests, `tsc --noEmit`, `npm run build`, Antislop zero-dash / zero-`FLOOR 50` UI / WCAG AA contrast audits, and live browser smoke test (`0` console errors).

### Planned (Phase B & Milestone 2)

- Phase B (`Floors 5` to `1`): `30x30` blueprints with localized fire/steam hazard pockets cleared by Tier 10 `Super Foam Blower`, `NPC_MIMIC_01` Impostor-on-Your-Back (`DROP [Q]`), and `Floor 1` Grand Lobby victory.
- Milestone 2: Final Brainrot Mascot-Horror `DESIGN.md`, custom 3D/billboard textures, optional recorded audio assets, and official YouTube Playables SDK Test Suite verification.

## [0.1.0] - 2026-12-27 (Milestone 1: Spec v2 Stationary Gallery Baseline)

### Added

- Bootstrapped Git repository, `.gitignore`, RTK Antigravity rules, root agent docs, and Phaser `4.3.0` + Vite `6` + strict TypeScript `5.8` + Vitest `3` stack (ESLint v9 omitted).
- Implemented initial YouTube Playables `PlatformService`, procedural `AudioService`, `RewardService`, typed `EventBus`, and `uiHelpers` SDF button system (reused ~40% in Spec v3).
