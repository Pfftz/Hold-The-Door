# Execution Plan: Ambagista (Executor B)

**Scope:** Phaser 4.3 `World3D` Non-Box Silhouettes, Dual Lifts, Trap Visuals & Comedy FX, HUD/Shop/Session Wiring, Procedural Comedy-Horror WebAudio, and Final Merge Playtest.

> **Final art assets remain deferred to Milestone 2.** Use procedural canvas textures and geometric `World3D` primitives only (zero external asset URLs, fonts, or audio files).

## 1. Prerequisites, Skills & Rules

**Step 0 (Shared Contract + compile-safe stubs) is already implemented by Lead** on the integration branch (`feat/phase-b-procedural-traps`). You can branch off it and start **Task 1 immediately in parallel** with Naufal.

1. **Install dependencies and copy the bundled Phaser 4.3 + `World3D` skills** (required because `.agents/skills/` is gitignored and will not come from `git clone`):

```bash
npm install
cp -r node_modules/phaser/skills .agents/skills
```

2. **Install Antislop plugin for Antigravity** (recommended so UI, copy, contrast, and code-comment checks match Lead's output):

```bash
agy plugin install https://github.com/miqdadbadjuber/anti-slop
```

   Fallback interactive picker:

```bash
npx antislop-ai
```

3. **Read mandatory Phaser 4 skills before editing Phaser code:**
   - `.agents/skills/phaser4-core/SKILL.md`
   - `.agents/skills/world3d/SKILL.md`
4. **Compile-safe Step 0 stubs already available from minute 1:**
   - `FloorBlueprint`: `bp.stageShape`, `bp.entryLift`, `bp.exitLift`, `bp.fuseCablePath`, `bp.exitCablePath`, `bp.traps`
   - `gameSession`: `gameSession.getTraps()`, `gameSession.isMimicRevealed()`, `gameSession.getMimicTellRatio()`, `gameSession.getObjectiveHint()`, `gameSession.requestDropMimic()`
5. **Hard technical invariants:**
   - Phaser 4.3 APIs only (never use removed Phaser 3 APIs like `createBitmapMask`, `PostFXPipeline`, legacy `setTintFill`).
   - Preserve the `this.renderer.type === Phaser.WEBGL` guard and explicit fallback notice card.
   - Floor decals and markings sit at `y >= 0.02` (or use `world.addDecal`) to prevent Z-fighting.
   - Reuse at most `2` active `Light3D` instances (`flashlightSpot`, `playerHaloLight`).
   - Reuse `RubblePool3D` (`<= 24` chunks) and GPU `addParticles` (zero per-frame mesh allocation/destroy).
6. **Antislop Mode 1 rules:**
   - Zero em dashes in player-facing copy or UI strings.
   - Exclusive player-facing title: `"Hold The Door!"` (never `"FLOOR 50"`).
   - WCAG AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text).
   - Tap targets: `>= 88x88` logical units (`>= 108x108` for primary actions including `CLOSE [E]` and `DROP MIMIC [F]`), with `stopPropagation` dead-zone padding.
   - Keep the top-right corner clear of YouTube Playables chrome.

| Access | Paths |
| --- | --- |
| **Allowed Files** | `src/entities/World3DAssets.ts`, `src/scenes/ElevatorScene.ts`, `src/scenes/HudScene.ts`, `src/scenes/ShopScene.ts`, `src/services/AudioService.ts`, `src/game/gameSession.ts` |
| **Do Not Touch** | `src/systems/*`, `src/data/*`, `tests/*` (owned by Naufal) |

## 2. Shared Contract Consumed (From Step 0)

You consume these types/events committed by Naufal in `src/types/schema.ts` and `src/services/EventBus.ts`:

- `TileType`: includes `'VOID'`.
- `StageShape`: `'RECT' | 'L_SHAPE' | 'ZIGZAG' | 'H_WINGS' | 'U_COURTYARD'`.
- `LiftEdge`: `'N' | 'S' | 'E' | 'W'` and `LiftSpec` (`edge`, `spawn`, `padTiles`, `doorGateTiles`, `lobbyAnchor`).
- `TrapType`: `'TRAP_LOOSE_TILE' | 'TRAP_CLOWN_MAT' | 'TRAP_SOAP_SLIDE' | 'TRAP_FAKE_VIP'` and `FloorTrapSpawn` (`uid`, `type`, `col`, `row`, `x`, `z`, `state`, `telegraphRemainingSec`, `cooldownSec`).
- `HudSnapshot` additions: `stageShape`, `exitLiftEdge`, `mimicRevealed`, `mimicTellRatio`, `objectiveHint`.
- `GameEventMap` additions:
  - `DROP_MIMIC_REQUESTED`
  - `EXIT_LIFT_UNLOCKED` (`{ x, z, edge }`)
  - `TRAP_TELEGRAPH` (`{ uid, type, x, z }`)
  - `TRAP_TRIGGERED` (`{ uid, type, target, x, z, callout }`)
  - `TRAP_COUNTERED` (`{ uid, type, x, z, bonusCoins }`)
  - `MIMIC_REVEALED` (`{ tellDurationSec }`)
  - `MIMIC_EXPOSED` (`{ x, z, bonusCoins }`)
  - `MIMIC_AMBUSH`

### Locked Keybinding Rule

- `DECOY` stays on **`Q`**.
- `DASH` stays on **`Space`**.
- `CLOSE` / `SLAM` stays on **`E`** (or `Enter`).
- Mimic Drop uses **`F`** (with `R` alias) so it never conflicts with existing `Q` / `Space` bindings.

## 3. Implementation Tasks

### Task 1: Procedural Textures & `World3D` Props (`src/entities/World3DAssets.ts`)

1. **Procedural canvas textures:**
   - Traps: `tex_trap_loose`, `tex_trap_clown`, `tex_trap_soap`, `tex_trap_fake_vip`.
   - Bracket 2 hazards: `tex_hazard_fire`, `tex_hazard_steam`.
2. **`createTrapRig3D(world, trap)`:**
   - `TRAP_LOOSE_TILE`: slightly recessed/cracked slate plate that tilts and shakes during `TELEGRAPH`.
   - `TRAP_CLOWN_MAT`: bright red/yellow checkered rubber mat with raised center horn button.
   - `TRAP_SOAP_SLIDE`: glossy cyan floor decal (`y >= 0.02`) plus tiny yellow caution cone.
   - `TRAP_FAKE_VIP`: flat cardboard Golden VIP silhouette on a tiny spring base (subtle side-wobble micro-tell up close; pops/flips back on trigger).
3. **Directional Dual Lift Visuals:**
   - Entry Lift: dim amber while arriving, sparking/dead red after player steps out and it locks permanently.
   - Exit Lift: dark unpowered metal while locked, bright glowing emerald cab + beacon once `fuseUnlocked === true`.
   - Orient frames and doors properly for `'N'`, `'S'`, `'E'`, and `'W'` perimeter edges.
4. **Shoulder Mimic Tell Visual:**
   - Purple-crimson glitch tint + frantic side-to-side wobble + floating `!` indicator on the player's top stack slot when `mimicRevealed === true`.

### Task 2: Non-Box Diorama, Dual Lifts, Cables & Trap FX (`src/scenes/ElevatorScene.ts`)

1. **Non-Box Silhouette Rendering:**
   - Skip creating floor/wall meshes for `'VOID'` tiles so `L_SHAPE`, `ZIGZAG`, `H_WINGS`, and `U_COURTYARD` silhouettes read cleanly over the dark `0x0b0f17` abyss.
2. **Smart South-Facing Cutaway Walls:**
   - Instead of assuming a square perimeter, apply half-height cutaway geometry (`height: 0.65`, `y: 0.325`) to any `SOLID_CONCRETE` or `DRYWALL` wall that has a walkable tile directly to its **north** (`row - 1`) and `'VOID'` or open exterior to its **south** (`row + 1`).
3. **Dual Lift Doors & Dual Cable Paths:**
   - Animate both `entryLift` and `exitLift` sliding doors along their correct axis (`X`-slide for N/S lifts, `Z`-slide for E/W lifts).
   - Before Fuse pull: illuminate glowing yellow **`fuseCablePath`** (`entry -> Fuse`).
   - On Fuse pull / Power Outage: dim yellow cable, illuminate pulsing emerald **`exitCablePath`** (`Fuse -> exitLift`), and show a subtle green edge-of-screen **`EXIT LIFT`** directional chevron so players can orient in the dark without unfair guessing.
4. **Trap Feedback & Comedy Callouts:**
   - Animate trap telegraphs, soap-slide sparks, clown-mat expanding noise ring decal, and cardboard Fake VIP burst chunks (reusing `RubblePool3D` and GPU `addParticles`, zero per-frame allocations).
   - Render crisp floating world-projected callouts: `"WHOA!"`, `"HONK!!"`, `"SLIP!"`, `"CARDBOARD?!"`, `"NICE TRY! +15c"`, `"EXPOSED! +35c"`.
5. **Mimic Drop Keyboard Binding:**
   - Wire `F` and `R` keys to emit `DROP_MIMIC_REQUESTED` without disrupting `WASD`/Arrows, `E`/`Enter`, `Q`, `Space`, or `Escape`.

### Task 3: Session Glue, HUD & Shop (`src/game/gameSession.ts`, `src/scenes/HudScene.ts`, `src/scenes/ShopScene.ts`)

1. **`src/game/gameSession.ts`:**
   - Switch `targetVictoryFloor` from `GAME_DATA.economy.phaseAVictoryFloor` (`5`) to **`GAME_DATA.economy.fullGameVictoryFloor` (`0`)** so the full 10-floor run (`Floor 10 -> Floor 1`) is playable.
   - Wire all new `ExtractionCallbacks` (`onExitLiftUnlocked`, `onTrapTelegraph`, `onTrapTriggered`, `onTrapCountered`, `onMimicRevealed`, `onMimicExposed`, `onMimicAmbush`) to `audioService` and `eventBus`.
   - Populate `stageShape`, `exitLiftEdge`, `mimicRevealed`, `mimicTellRatio`, and `objectiveHint` in `buildHudSnapshot()`.
2. **`src/scenes/HudScene.ts`:**
   - Update top HUD badge to display `FL {n} · {SHAPE}` (for example `FL 9 · ZIGZAG`).
   - Add concise dynamic objective pill (`FIND FUSE` -> `FIND NEW EXIT LIFT!` -> `GET TO EXIT & HOLD DOOR!`).
   - Add pulsing purple **`DROP MIMIC [F]`** button (`>= 108x108` logical tap target, WCAG AA contrast, `stopPropagation` dead-zone) visible only when `mimicRevealed === true`.
   - Verify zero overlap with the 3-button bottom-right thumb arc (`DECOY [Q]`, `DASH [SPC]`, `CLOSE/SLAM [E]`) and clear top-right corner.
3. **`src/scenes/ShopScene.ts`:**
   - Verify the `Floor 6 -> Floor 5` `SECOND_CHANCE` bracket offer card renders cleanly with `>= 88x88` logical tap targets and keyboard confirm support.
   - Verify the `Floor 1` Grand Lobby `VICTORY` screen displays run stats cleanly.

### Task 4: Procedural Comedy-Horror WebAudio (`src/services/AudioService.ts`)

Add procedural WebAudio cues (zero external files, `100%` muted visual parity) to `SfxId` and `dispatchSfx`:

- `'trap_creak'`: wooden groan pitch drop
- `'trap_honk'`: dual-tone clown horn squawk
- `'trap_slip'`: rising slide-whistle sweep
- `'trap_boing'`: spring wobble sine-FM twang
- `'mimic_giggle'`: fast arpeggiated eerie chirp
- `'mimic_expose'`: crisp pop + coin chime
- `'exit_lift_unlock'`: heavy mechanical relay clunk + power-up hum

## 4. Merge & Final Verification Gate (With Naufal)

After merging Naufal's and Ambagista's work into `feat/phase-b-procedural-traps`:

1. **Automated checks (must pass cleanly):**
   ```bash
   npx tsc --noEmit && npx vitest run && npm run build
   ```
   - Confirm `0` TypeScript errors, all Vitest suites green, and `dist/assets/index-*.js` remains compact for YouTube Playables.
2. **Antislop & compliance check:**
   - Zero em dashes in UI copy, `"Hold The Door!"` only, WCAG AA contrast, `>= 88x88` (`>= 108x108` primary action) logical tap targets, WebGL fallback notice intact, and `RunSaveData <= 2048 B`.
3. **5-minute live browser playtest:**
   - Floors `10 -> 9 -> 8` visibly change stage silhouette (`VOID` cutouts clean, no foreground wall blocking corridors).
   - Leaving Entry Lift locks it permanently; pulling the Fuse kills power and lights an emerald path to a **different Exit Lift** on another wall.
   - All 4 traps trigger funny disruptions (never instant-death), Dash counters them (`TRAP_FAKE_VIP` yields `+15c`), and baiting the Stalker into a Soap Spill staggers it.
   - Jumping to Floor 5 (Bracket 2) spawns `NPC_MIMIC_01` (`DROP [F]` exposes it for `+35c`), shows `SECOND_CHANCE` offer at Floor 6 -> 5, and clearing Floor 1 reaches the Grand Lobby `VICTORY` screen with `0` console errors.
4. **Update docs after verification:** update `BRAIN.md`, `CHANGELOG.md`, and bring `docs/SPEC.md` up to date.
