# Changelog

All notable changes to Hold The Door! (legacy codename: FLOOR 50) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed (Spec v3 Gameplay Pivot Locked in Docs; Awaiting Phase A Confirmation)

- Pivoted `docs/SPEC.md`, `BRAIN.md`, `AGENTS.md`, and `llms.txt` from the v2 stationary gallery shooter to a **Slanted Top-Down 3D Arcade-Idle Mascot-Horror Floor Extraction** design powered by Phaser `4.3.0` built-in `World3D` (`WebGL` guarded).
- Rescoped tower descent from `50` short floors to **10 spacious multi-room floors** (`Floor 10` Penthouse down to `Floor 1` Grand Lobby; `28x28` tiles in Bracket 1, `30x30` tiles in Bracket 2) tuned for Gen Alpha YouTube Playables sessions.
- Specified 3-Ring anti-skip extraction loop with glowing yellow floor cable leading to the mandatory Ring 2 Elevator Fuse, **Physical Vertical Shoulder Stacking** (`1.0x / 1.5x / 2.5x / 4.0x`, `-5%/NPC` drag cap `-15%`, noise ring, non-fatal swipe knock-off), **Wall-Smashing Tyrant** (`1.0s` 3-beat drywall telegraph -> permanent `DRYWALL_RUBBLE` shortcuts), evolving auto-tools (Tier 0 `Banana Launcher` -> Tier 10 `Super Foam Blower` at `845c`), and 5 Arcade-Idle upgrades (`cost(n) = 20 + 8n + n^2`).
- Split implementation into **Phase A** (`Floors 10-6` core fun playtest gate) and **Phase B** (`Floors 5-1` fire/steam hazard pockets + Impostor-on-Your-Back `DROP [Q]`). Zero `src/` or `tests/` changes made yet pending user confirmation.

### Planned (Milestone 2)

- Final Brainrot Mascot-Horror `DESIGN.md`, custom 3D/billboard textures, optional recorded audio assets, and verification inside the official YouTube Playables SDK Test Suite.

## [0.1.0] - 2026-12-27 (Milestone 1: Tactical Greybox Vertical Slice, Spec v2 Baseline)

### Added

- Bootstrapped Git repository, `.gitignore` (excluding `.env`, build outputs, `graphify-out/`, `.graphify/`, and `.agents/skills/`), RTK Antigravity rules, root agent context docs (`AGENTS.md`, `BRAIN.md`, `CHANGELOG.md`, `llms.txt`), and reconciled `docs/SPEC.md` (Spec v2 after 7-lens `egm-brainstorm` review).
- Scaffolded Phaser `4.3.0` (Beam WebGL renderer, native context-loss recovery, SDF shapes, 33 bundled Phaser 4 skills copied to local `.agents/skills/`), Vite `6` (`base: './'`, `phaser` manual chunk), strict TypeScript `5.8`, and Vitest `3` (ESLint v9 omitted by author decision).
- Implemented SSOT JSON tables (`entities.json`, `weapons.json`, `buffs.json`, `floor_pacing.json`, `economy.json`), runtime validator (`src/data/index.ts`), and strict discriminated-union TypeScript contracts + `RunSaveData` v2 (`src/types/schema.ts`).
- Implemented pure-TS game logic systems with 19 passing Vitest unit tests: `CorridorProjection`, `ThreatSystem`, `EconomyManager`, `SpawnDirector`, and `FloorStateMachine`.
- Implemented platform, audio, reward, and event services (`PlatformService` with YouTube Playables `game_api/v1` + `IN_PLAYABLES_ENV` detection, `loadData` barrier, pause-reason stack, `LocalMockAdapter`; procedural `AudioService` WebAudio synth with lazy gesture unlock and muted visual parity; `RewardService`; typed `EventBus`).
- Implemented pooled Phaser 4 entity containers (`BaseEntity`, `NpcEntity`, `MonsterEntity`, `Projectile`) and all 6 scenes (`BootScene`, `PreloadScene`, `MenuScene`, 4-layer `ElevatorScene`, `HudScene` with `CLOSE [E]` dead-zone & DEV QA strip, `ShopScene` with `41 -> 40` Knife offer & escalating ammo packs).
- Verified `tsc --noEmit`, `npm run build` (`1.95 MiB` dist), WCAG AA contrast checks (`8.02:1` to `18.81:1`), live browser click-through (`0` console errors), and fixed `DEV QA` panel spacing plus `ShopScene` sublabel display.
