# BRAIN.md: Working Memory & Active Status

Short-term operational memory for **Hold The Door! (Spec v3 Pivot, Legacy Codename: FLOOR 50)**. Update this file as phases progress.

## Current Phase

- **Status:** **Spec v3 Pivot Locked in Documentation.** **PAUSED** awaiting user confirmation before modifying any file under `src/` or `tests/` for **Phase A (`Floors 10` down to `6`)**.
- **Current `src/` & `tests/` State (Untouched):** Still holds the verified Milestone 1 v2 stationary gallery prototype on **Phaser `4.3.0`** (`19/19` Vitest tests passing, `tsc --noEmit` zero errors, `npm run build` `1.95 MiB` `dist/`, `0` browser console errors, local `graphify-out/` gitignored).

## Locked Design & Architecture Decisions (Spec v3 Pivot)

All decisions below are synchronized with [docs/SPEC.md](file:///Users/nomina/Projects/Hold%20The%20Door/docs/SPEC.md) (Spec v3):

1. **Engine & WebGL Architecture:** Phaser `4.3.0` built-in `World3D` (`this.add.world3D(360, 640, 720, 1280)`) slanted top-down diorama (`setPerspective(38, 0.5, 200)` + `createFollowControl({ followRotation: false, lerp: 0.1 })`), half-height cutaway south walls, matte dark slate floors/walls, strict `this.renderer.type === Phaser.WEBGL` guard with Canvas fallback notice. Keep `<= 2048` byte integer-only `RunSaveData` (`schemaVersion: 3`); never serialize floor grids.
2. **Gen Alpha Pacing (10 Spacious Multi-Room Floors, Not 50):** Descent runs **Floor 10 (Penthouse)** down to **Floor 1 (Grand Lobby)** (`startFloor: 10`, `phaseAVictoryFloor: 5`, `fullGameVictoryFloor: 0` in `economy.json`, tunable to `15` or `20`). Maps expand to `28x28` tiles (`8-10` rooms, Bracket 1) and `30x30` tiles (`9-12` rooms, Bracket 2) so each floor rewards exploration and multi-trip extraction.
3. **Brainrot Mascot-Horror Theme & 1-Thumb Controls:** Bright goofy NPCs (Ballerina `25c`, Panic Tungtung `25c`, Golden VIP `60c`) vs pitch-iron **Wall-Smashing Tyrant** with emissive cyan/red eyes. No fire-truck intro; the Elevator is the moving base. Drag-anywhere virtual joystick (`WASD`/Arrows on desktop) + automatic NPC pickup / Fuse pull / Vault loot + automatic Stun Tool firing on cooldown.
4. **3-Ring Anti-Skip Loop & Physical Vertical Shoulder Stack:** Doors lock on exit; glowing yellow floor cable leads to mandatory Ring 2 **Elevator Fuse** (unlocks exit + wakes Tyrant via Extraction Alarm); Ring 3 glass corner vaults hold visible Golden VIPs & `40c` chests. Rescued NPCs stack vertically on the player's shoulders (`2 -> 6` cap): Elevator Pad banking pays `1 = 1.0x`, `2 = 1.5x`, `3 = 2.5x`, `4+ = 4.0x` (does not auto-end floor). Tension: `-5%/NPC` move speed drag (capped `-15%`) + expanding red noise ring. Non-fatal swipe knocks off the top stacked NPC (`1.0s` i-frames + `0.6s` slip-past boost) or consumes `1` Suit Plating before `BREACH_CRITICAL`.
5. **Wall-Smashing Tyrant, Evolving Auto-Tools & 5 Upgrades:** Tyrant respects outer walls / `SOLID_CONCRETE` cores, smashes interior `DRYWALL` with a `1.0s` 3-beat crack/dust/glow telegraph into permanent `DRYWALL_RUBBLE` shortcuts, and shows an edge chevron with `>= 2.0s` lead-in off-screen. Auto-tools evolve via `UPG_TOOL` (`cost(n) = 20 + 8n + n^2`, `845c` Lv0->10): Tier 0 **Banana Launcher** (`1.5s` stagger) -> Tier 10 **Super Foam Blower** (`1.7s` stagger + `1.1`-tile knockback + clears Bracket 2 hazards). 5 upgrades: `UPG_SPEED` (Sneakers), `UPG_CARRY` (Back Brace), `UPG_TOOL` (Stun Tool), `UPG_SHIELD` (Suit Plating, auto-repairs `1` plate/floor), `UPG_WINCH_RADAR` (Winch & Golden Radar).
6. **Phased Execution Gate:** **Phase A** delivers Bracket 1 (`Floors 10` down to `6`) playable greybox and pauses for user fun playtest. **Phase B** adds Bracket 2 (`Floors 5` down to `1`: localized electrical fire/steam pockets + **Impostor-on-Your-Back** mimic twitch/giggle/`!` tell + `>= 108x108` `DROP [Q]` button).

## Repo Reuse Matrix (~40% Untouched)

- **Keep Untouched:** `PlatformService.ts`, `AudioService.ts`, `EventBus.ts`, `RewardService.ts`, `uiHelpers.ts`, `gameConfig.ts`, `BootScene.ts`, `PreloadScene.ts`, `main.ts`, `vite.config.ts`, `tsconfig.json`, `index.html`.
- **Adapt Shell:** `EconomyManager.ts`, `MenuScene.ts`, `HudScene.ts`, `ShopScene.ts`, `gameSession.ts`, `src/data/*.json`, `src/types/schema.ts`.
- **Replace in Phase A:** `GridCollisionSystem.ts`, `FloorBlueprintGenerator.ts`, `ShoulderStackSystem.ts`, `TyrantAiSystem.ts`, `AutoToolSystem.ts`, `ExtractionStateMachine.ts`, `World3DAssets.ts`, `RubblePool3D.ts`, and `World3D` diorama `ElevatorScene.ts`.

## Completed Milestones

- [x] Phase 1 repo bootstrap, `.gitignore`, RTK rules, root docs, and Spec v2 baseline.
- [x] Phaser `4.3.0` install, 33 official skills copied locally to `.agents/skills/`, ESLint v9 omitted.
- [x] Milestone 1 v2 stationary prototype verified (`19/19` Vitest tests, `tsc --noEmit`, `npm run build`, WCAG AA contrast, live browser check, local `graphify-out/`).
- [x] 4-agent pivot brainstorm (`pivot_brainstorm.md`) and unified **Spec v3** documentation lock (10 spacious floors, `World3D` diorama, vertical shoulder stack, Banana Launcher -> Super Foam Blower, Phase A/B gate).

## Next Steps (Paused: Awaiting User Confirmation for Phase A)

- [ ] **Phase A (Core Fun Playtest Gate: Floors 10 down to 6):**
  - [ ] Confirm Spec v3 lock and start updating `src/data/*.json` + `src/types/schema.ts` (`RunSaveData` v3, `<= 2048B`).
  - [ ] Implement & TDD-verify pure-TS `src/systems/` (`GridCollisionSystem`, `FloorBlueprintGenerator`, `ShoulderStackSystem`, `TyrantAiSystem`, `AutoToolSystem`, `EconomyManager`, `ExtractionStateMachine`).
  - [ ] Build Phaser 4.3 `World3D` diorama `ElevatorScene.ts`, `World3DAssets.ts`, `RubblePool3D.ts`, and drag-anywhere virtual joystick (`WebGL` guard + fallback notice).
  - [ ] Adapt `MenuScene`, `HudScene`, `ShopScene`, and `gameSession.ts` (including `>= 108x108` `CLOSE DOOR [E]`, stack multiplier readout, and 5 Arcade-Idle upgrades).
  - [ ] Verify Vitest, `tsc --noEmit`, `npm run build`, Antislop checks, and live browser playtest, then **pause for user Phase A fun evaluation**.
- [ ] **Phase B (Full Vertical Slice: Floors 5 down to 1):** Localized fire/steam hazard pockets cleared by Tier 10 `Super Foam Blower`, `NPC_MIMIC_01` Impostor-on-Your-Back + `>= 108x108` `DROP [Q]`, `SECOND_CHANCE` bracket offer, and Floor 1 Grand Lobby victory.
- [ ] **Milestone 2:** Final Brainrot Mascot-Horror `DESIGN.md`, custom textures/audio polish, and official YouTube Playables SDK Test Suite verification.
