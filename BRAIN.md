# BRAIN.md: Working Memory & Active Status

Short-term operational memory for **Hold The Door! (Spec v3 Pivot, Legacy Codename: FLOOR 50)**. Update this file as phases progress.

## Current Phase

- **Status:** **Phase A Complete & Verified (`Floors 10` down to `6`, `phaseAVictoryFloor: 5`).** **PAUSED at the Phase A Playtest Gate** awaiting user hands-on evaluation of movement feel, vertical shoulder stacking, and Tyrant wall-smashing before starting Phase B.
- **Verification Summary:** `15/15` Vitest pure-TS tests passing, `tsc --noEmit` zero errors, `npm run build` clean (`dist/index.html` `1.46 kB`, `dist/assets/index-*.js` `~26.7 kB` gzip, `dist/assets/phaser-*.js` `440.98 kB` gzip), `38` files clean on Antislop dash & `"FLOOR 50"` UI title audits, `8/8` WCAG AA contrast pairs (`7.66:1` to `18.81:1`) passing, and live browser smoke test passed (`0` console errors, `World3D` diorama + Fuse/Pad/Shop/Floor 9 transition verified).

## Locked Design & Architecture Decisions (Spec v3 Pivot)

All decisions below are synchronized with [docs/SPEC.md](file:///Users/nomina/Projects/Hold%20The%20Door/docs/SPEC.md) (Spec v3):

1. **Engine & WebGL Architecture:** Phaser `4.3.0` built-in `World3D` (`this.add.world3D(360, 640, 720, 1280)`) slanted top-down diorama (`setPerspective(38, 0.5, 200)` + `createFollowControl({ followRotation: false, lerp: 0.12 })`), cutaway south/east-west walls, matte dark slate floors/walls, strict `this.renderer.type === Phaser.WEBGL` guard with Canvas fallback notice. Save payload `RunSaveData` (`schemaVersion: 3`, integers & booleans only) strictly `<= 2048` UTF-8 bytes.
2. **Gen Alpha Pacing (10 Spacious Multi-Room Floors, Not 50):** Descent runs **Floor 10 (Penthouse)** down to **Floor 1 (Grand Lobby)** (`startFloor: 10`, `phaseAVictoryFloor: 5`, `fullGameVictoryFloor: 0`). Phase A implements `BRACKET_1` (`28x28` tiles, `10` rooms, `5` Normal NPCs + `1` Golden VIP + `1` Vault Chest).
3. **Player-Facing Title Rule (Adjustment #3):** `"Hold The Door!"` is used exclusively across `index.html`, `BootScene`, `MenuScene`, `HudScene`, and `ShopScene` (`FLOOR 50` stays internal codename only).
4. **3-Ring Anti-Skip Loop, Shoulder Stack & Swipe Priority (Adjustment #1):** Doors lock on exit; glowing yellow floor cable leads to mandatory Ring 2 **Elevator Fuse** (unlocks exit + wakes Tyrant); Ring 3 glass corner vaults hold visible Golden VIPs & `40c` chests. Rescued NPCs stack vertically on the player's shoulders (`2 -> 6` cap): Elevator Pad banking pays `1 = 1.0x`, `2 = 1.5x`, `3 = 2.5x`, `4+ = 4.0x` (does not auto-end floor). On a Tyrant swipe: **consume `1` `Suit Plating` FIRST** (preserving stack & multiplier + `1.0s` i-frames + `0.6s` `1.2x` adrenaline burst) -> else knock off top carried NPC -> else `BREACH_CRITICAL`.
5. **Elevator Cab & Door Closing Fairness (Adjustment #2):** `ELEVATOR_PAD` and `DOOR_GATE` are strictly **non-walkable for the Tyrant** (stops at outer `DOOR_GATE` threshold, never enters cab). Triggering `CLOSE DOOR [E]` while on `ELEVATOR_PAD` (`DOOR_CLOSING`) immediately locks the threshold against Tyrant swipes.
6. **Wall-Smashing Tyrant, Auto-Tools & 5 Upgrades:** Tyrant respects `SOLID_CONCRETE` cores, smashes interior `DRYWALL` with a `1.0s` 3-beat crack/dust/glow telegraph into permanent `DRYWALL_RUBBLE` shortcuts, and shows an edge chevron with `>= 2.0s` lead-in. `UPG_TOOL` (`cost(n) = 20 + 8n + n^2`, `845c` Lv0->10) auto-fires Tier 0 **Banana Launcher** (`1.5s` stagger) and evolves at Lv10 into Tier 10 **Super Foam Blower** (hazard clearing wired in Phase B).

## Completed Phase A Checklist

- [x] Applied the 3 user adjustments to `docs/SPEC.md` and `BRAIN.md`.
- [x] Replaced v2 data/types with Spec v3 `src/data/*.json` (`entities`, `tools`, `upgrades`, `floor_pacing`, `economy`), `src/data/index.ts`, and `src/types/schema.ts` (`RunSaveData` v3).
- [x] Adapted `PlatformService` (`hold_the_door_v3`, UTF-8 byte cap check `<= 2048B`), `AudioService` (wall crack/smash, fuse pull, banana/foam, stack bank SFX), `RewardService`, and `EventBus`.
- [x] Implemented & TDD-verified 7 pure-TS `src/systems/` modules (`GridCollisionSystem`, `FloorBlueprintGenerator`, `EconomyManager`, `ShoulderStackSystem`, `TyrantAiSystem`, `AutoToolSystem`, `ExtractionStateMachine`).
- [x] Implemented `World3DAssets.ts`, `RubblePool3D.ts`, `gameSession.ts`, and updated `BootScene`, `MenuScene`, `ElevatorScene` (`World3D` diorama + drag joystick + edge chevrons), `HudScene` (`CLOSE [E]` dead-zone + `DEV QA` strip), and `ShopScene` (5 Arcade-Idle upgrades).
- [x] Fixed live-playtest polish items: `CLOSE [E]` vs expanded `DEV QA` vertical spacing (`y=1038`), outer foundation apron slab south of cab, `#game-container` flex double-offset centering, and calmer `ELEVATOR_PAD` cyan/emerald tint.
- [x] Verified `vitest run`, `tsc --noEmit`, `npm run build`, WCAG AA contrast, zero em dashes, zero `"FLOOR 50"` UI strings, and live browser smoke test.

## Next Steps (Paused: Awaiting Phase A Playtest Feedback)

- [ ] User playtests Phase A (`Floors 10` to `6`): movement feel, joystick responsiveness, vertical shoulder stacking, Tyrant wall-smashing, Banana stagger, and upgrade pacing.
- [ ] **Phase B (Full Vertical Slice: Floors 5 down to 1):**
  - [ ] Enable `30x30` `BRACKET_2` blueprints with localized `HAZARD_FIRE` / `HAZARD_STEAM` pockets cleared by Tier 10 `Super Foam Blower`.
  - [ ] Enable `NPC_MIMIC_01` Impostor-on-Your-Back (`1.8s+` twitch/giggle/`!` tell + `>= 108x108` `DROP [Q]` toss button + Elevator Ambush).
  - [ ] Enable `Floor 6 -> Floor 5` `SECOND_CHANCE` bracket offer and `Floor 1` Grand Lobby victory.
- [ ] **Milestone 2:** Final Brainrot Mascot-Horror `DESIGN.md`, custom textures/audio polish, and official YouTube Playables SDK Test Suite verification.
