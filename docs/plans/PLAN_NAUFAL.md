# Execution Plan: Naufal (Executor A)

**Scope:** Step 0 Shared Contract + Pure TypeScript World Generation, Non-Box Shapes, Dual Lifts, Hilarious Disruption Traps, Phase B Core Logic, and Vitest Verification.

> **Final art assets remain deferred to Milestone 2.** Keep all code inside `src/systems/` strictly free of Phaser GameObject imports so logic stays deterministic and Vitest-testable.

## 1. Git, Skills & Parallel Workflow

**Step 0 (Shared Contract + compile-safe stubs) is already implemented by Lead** on the integration branch (`src/types/schema.ts`, `src/services/EventBus.ts`, `src/data/*`, plus compile-safe stubs in `src/systems/GridCollisionSystem.ts`, `src/systems/FloorBlueprintGenerator.ts`, `src/systems/ExtractionStateMachine.ts`, and `src/game/gameSession.ts`).

1. Branch off the integration branch (`feat/phase-b-procedural-traps`) and run `npm install`.
2. Start **Task 1 immediately in parallel** with Ambagista. Your file scope does not overlap hers.
3. Optional but recommended: install **Antislop** for Codex / GPT so copy and code-comment hygiene match Lead's output:

```bash
codex plugin marketplace add miqdadbadjuber/anti-slop
codex plugin add antislop@anti-slop
```

   Fallback interactive picker (if not using Codex plugin commands):

```bash
npx antislop-ai
```

   Or install only the core and code-comment skills directly:

```bash
npx skills add miqdadbadjuber/anti-slop --skill antislop --skill antislop-code
```

| Access | Paths |
| --- | --- |
| **Allowed Files** | `src/systems/*`, `tests/*` |
| **Do Not Touch** | `src/entities/*`, `src/scenes/*`, `src/services/AudioService.ts`, `src/game/gameSession.ts`, `src/types/schema.ts`, `src/services/EventBus.ts`, `src/data/*` (unless a contract change is agreed with Lead) |

## 2. Step 0: Shared Contract Reference (Already Implemented)

### 2.1 `src/types/schema.ts`

Update and export these exact contracts:

- Add `'VOID'` to `TileType` (non-walkable empty abyss outside non-box building silhouettes).
- Add:

```ts
export type StageShape =
  | 'RECT'
  | 'L_SHAPE'
  | 'ZIGZAG'
  | 'H_WINGS'
  | 'U_COURTYARD';

export type LiftEdge = 'N' | 'S' | 'E' | 'W';

export interface LiftSpec {
  edge: LiftEdge;
  spawn: Vec2;
  padTiles: GridCell[];
  doorGateTiles: GridCell[];
  lobbyAnchor: GridCell; // walkable tile directly outside the door
}

export type TrapType =
  | 'TRAP_LOOSE_TILE'
  | 'TRAP_CLOWN_MAT'
  | 'TRAP_SOAP_SLIDE'
  | 'TRAP_FAKE_VIP';

export interface FloorTrapSpawn {
  uid: string;
  type: TrapType;
  col: number;
  row: number;
  x: number;
  z: number;
  state: 'ARMED' | 'TELEGRAPH' | 'TRIGGERED' | 'DISABLED';
  telegraphRemainingSec: number;
  cooldownSec: number;
}
```

- Extend `FloorBracketConfig`:
  - `trapCountMin: number;`
  - `trapCountMax: number;`
- Extend `EconomyConfig`:
  - `trapLooseSlowSec: number;`
  - `trapSoapSlideDistTiles: number;`
  - `trapSoapSlideDurationSec: number;`
  - `trapClownNoiseRadiusTiles: number;`
  - `trapFakeVipKnockbackTiles: number;`
  - `trapCounterBonusCoins: number;`

### 2.2 `src/services/EventBus.ts`

- Extend `HudSnapshot` with:
  - `stageShape: StageShape;`
  - `exitLiftEdge: LiftEdge;`
  - `mimicRevealed: boolean;`
  - `mimicTellRatio: number;`
  - `objectiveHint: string;`
- Add to `GameEventMap`:
  - `DROP_MIMIC_REQUESTED: void;`
  - `EXIT_LIFT_UNLOCKED: { x: number; z: number; edge: LiftEdge };`
  - `TRAP_TELEGRAPH: { uid: string; type: TrapType; x: number; z: number };`
  - `TRAP_TRIGGERED: { uid: string; type: TrapType; target: 'PLAYER' | 'TYRANT'; x: number; z: number; callout: string };`
  - `TRAP_COUNTERED: { uid: string; type: TrapType; x: number; z: number; bonusCoins: number };`
  - `MIMIC_REVEALED: { tellDurationSec: number };`
  - `MIMIC_EXPOSED: { x: number; z: number; bonusCoins: number };`
  - `MIMIC_AMBUSH: void;`

### 2.3 `src/data/floor_pacing.json`, `src/data/economy.json`, `src/data/index.ts`

- In `src/data/floor_pacing.json`:
  - `BRACKET_1` (Floors 10-6): add `"trapCountMin": 2, "trapCountMax": 3`.
  - `BRACKET_2` (Floors 5-1): add `"trapCountMin": 4, "trapCountMax": 5`.
- In `src/data/economy.json`: add numeric trap constants matching `EconomyConfig`:
  - `trapLooseSlowSec`: `0.9`
  - `trapSoapSlideDistTiles`: `2.5`
  - `trapSoapSlideDurationSec`: `0.35`
  - `trapClownNoiseRadiusTiles`: `12`
  - `trapFakeVipKnockbackTiles`: `1.5`
  - `trapCounterBonusCoins`: `15`
- Validate the new fields on startup in `src/data/index.ts`.

### 2.4 Locked Keybinding Conflict Rule

- `DECOY` remains on **`Q`**.
- `DASH` remains on **`Space`**.
- `CLOSE` / `SLAM` remains on **`E`** (or `Enter`).
- Mimic Drop uses **`F`** (with `R` alias). Do not bind Mimic Drop to `Q` or `Space`.

## 3. Core Pure-TS Tasks

### Task 1: `VOID` Tile & Dual-Lift Collision (`src/systems/GridCollisionSystem.ts`)

- Treat `'VOID'` as:
  - Non-walkable for both `'PLAYER'` and `'TYRANT'` (even while `isVaulting === true`).
  - Non-destructible (`isDestructibleByTyrant('VOID') === false`).
  - LOS-blocking in `hasLineOfSight`.
- Add a clean helper (for example `isTileInList(col, row, cells)`) or lift-aware walkability check so:
  - The Tyrant can never enter **either** `entryLift` or `exitLift` (`padTiles` or `doorGateTiles`).
  - The player can pass `exitLift.doorGateTiles` only after `fuseUnlocked === true`.
  - The player's `entryLift.doorGateTiles` lock permanently once the player steps off the entry cab.

### Task 2: Non-Box Shapes, Dual Lifts & Trap Placement (`src/systems/FloorBlueprintGenerator.ts`)

1. **Non-Box `StageShape` Masking:**
   - Generate a seeded `StageShape` (`'RECT'`, `'L_SHAPE'`, `'ZIGZAG'`, `'H_WINGS'`, `'U_COURTYARD'`) per floor, permuted per run so back-to-back floors never repeat the same shape.
   - Carve exterior cut-outs as `'VOID'`, then auto-ring every walkable/interior tile touching `'VOID'` or the grid border with `'SOLID_CONCRETE'` perimeter walls.
2. **Perimeter Lift Stamping Helper:**
   - Replace the hardcoded south-center cab stamp with `stampLiftOnEdge(grid, edge, anchorOffset)` supporting `'N'`, `'S'`, `'E'`, and `'W'` perimeter segments (3-tile wide `DOOR_GATE` + 3x2 `ELEVATOR_PAD` recessed into a valid flat perimeter segment).
   - Pick `entryLift` on a seeded edge.
   - Pick `exitLift` on a **different edge** (`entryLift.edge !== exitLift.edge`), at least **`>= 12` Manhattan tiles** away from `entryLift`, and **`>= 8` tiles** away from `fusePos`.
3. **Dual Cable Paths:**
   - `fuseCablePath`: BFS path from `entryLift.lobbyAnchor` to `fuseCell` (rendered yellow before Fuse pull).
   - `exitCablePath`: BFS path from `fuseCell` to `exitLift.lobbyAnchor` (rendered pulsing emerald after Fuse pull so players can navigate to the new exit lift in Power Outage without blind wandering).
4. **BFS Loop Validator Upgrade:**
   - Update `validateBlueprintLoops` to verify **`>= 2` independent return loops** for:
     1. `entryLift.lobbyAnchor` <-> `fuseCell`
     2. `fuseCell` <-> `exitLift.lobbyAnchor`
     3. `vaultCell` <-> `exitLift.lobbyAnchor`
   - If a random shape or interior partition pinches any loop, punch an automatic `SEC_DOOR_OPEN` or `DRYWALL` relief doorway and re-verify.
5. **Procedural Trap Placement:**
   - Spawn `trapCountMin..trapCountMax` `FloorTrapSpawn` entries on interior `FLOOR` tiles.
   - Strictly exclude lift pads, lift lobbies (radius 3), fuse tile, NPC/chest spawns, and single-tile chokepoints.
6. **Bracket 2 (`Floors 5-1`) Spawns:**
   - Enable `NPC_MIMIC_01` selection (`mimicChancePct: 20` on `BRACKET_2`, disguised as a normal survivor until carried).
   - Enable localized `HAZARD_FIRE` and `HAZARD_STEAM` pockets while preserving at least 1 hazard-free `entry -> fuse` path.
7. **Blueprint Shape Export:**
   - Expose `stageShape`, `entryLift`, `exitLift`, `fuseCablePath`, `exitCablePath`, and `traps` on `FloorBlueprint`.

### Task 3: Hilarious Disruption Trap System (New: `src/systems/TrapSystem.ts`)

Build a pure-TS controller managing 4 non-instakill *Cat Mario*-inspired Mascot-Horror disruption traps (every trap has a readable micro-tell, Dash counterplay, Stalker interaction, and Lv10 Flash-Decoy clearing):

| Trap Type | Normal Player Trigger | Dash Counterplay | Stalker Interaction |
| --- | --- | --- | --- |
| **`TRAP_LOOSE_TILE`** (Wobbly Trapdoor) | `0.35s` wobble creak (`TELEGRAPH`). Still on tile at end: `0.9s` `0.45x` slow + pops top carried NPC into crawling state (Suit Plating preserved). | Dashing over it avoids trigger completely. | Stalker stumbles for `0.8s`. |
| **`TRAP_CLOWN_MAT`** (Prank Horn Mat) | Instant honk + `12`-tile noise ring pulling Stalker toward that tile + `0.35s` startle slow. | Dashing vaults cleanly over it. | Stalker honks/stalls briefly if hit. |
| **`TRAP_SOAP_SLIDE`** (Wet Floor Soap Spill) | Launches player into `0.35s` uncontrolled `2.5`-tile slide along facing vector (clamped via `resolveCircleGridMove`, never clips walls). | Dashing slides past cleanly or avoids spinout. | Stalker slips into **`1.1s` `STAGGERED`** (rewards baiting!). |
| **`TRAP_FAKE_VIP`** (Spring Cardboard Cutout) | Looks like a Golden VIP until close. Walking into it springs cardboard knockback (`1.5` tiles) + loud laugh/noise alert. | Dashing through smashes the prank for **`+15c` (`"NICE TRY!"`)**. | Ignores or knocks down harmlessly. |

- **Lv10 Flash-Decoy Synergy:** Detonating a `Lv10` `Flash-Decoy` (`clearsHazards: true`) permanently sets traps to `'DISABLED'` and clears `HAZARD_FIRE` / `HAZARD_STEAM` tiles within its blast radius.

### Task 4: Dual Lift Lifecycle, Tyrant, Traps & Phase B Core

Files: `src/systems/ExtractionStateMachine.ts`, `src/systems/TyrantAiSystem.ts`, `src/systems/ShoulderStackSystem.ts`

1. **Dual Lift Lifecycle:**
   - Spawn player on `blueprint.entryLift.spawn`.
   - Stepping outside `entryLift` locks its gate permanently (`entryLift` never re-opens and never accepts banking or `CLOSE DOOR`).
   - Pulling the Ring 2 Fuse unlocks **`blueprint.exitLift`**, fires `onExitLiftUnlocked`, and triggers Power Outage.
   - Banking and `CLOSE DOOR [E]` activate **only** on `exitLift.padTiles`. Preserve the existing `DOOR_CLOSING` swipe-lock fairness rule.
   - Keep `ELEVATOR_PAD` and `DOOR_GATE` strictly non-walkable for the Tyrant on **both** lifts.
2. **Trap Integration:**
   - Tick `TrapSystem` in `ExtractionStateMachine.update()`.
   - Apply slow, slide impulse (clamped by `resolveCircleGridMove`), knockback, top-NPC crawler pop, and noise pulses cleanly.
   - Pass Stalker position into `TrapSystem` so baiting the Stalker into traps works deterministically.
   - Wire callbacks: `onExitLiftUnlocked`, `onTrapTelegraph`, `onTrapTriggered`, `onTrapCountered`.
3. **Phase B Impostor-on-Your-Back (`NPC_MIMIC_01`):**
   - Track carried Mimic timers (`mimicTellDelaySec: 2.0`, `mimicTellDurationSec: 1.8`).
   - Fire `onMimicRevealed` when the tell starts and expose `isMimicRevealed()` + `getMimicTellRatio()` for the HUD.
   - Implement `requestDropMimic()` (called by `DROP [F]`): tosses the top stacked entity.
     - If Mimic: bursts harmlessly for **`+35c`** (`onMimicExposed`).
     - If real NPC: sets them down gently as a re-collectible crawler.
   - Stepping onto `exitLift.padTiles` while carrying an un-dropped Mimic triggers **`onMimicAmbush`**: scares off the unbanked stack (`0c` banked this trip) and applies 1 non-fatal hit respecting **Suit Plating priority FIRST**.
4. **Bracket 2 Transition & Victory:**
   - Trigger `SECOND_CHANCE` bracket offer once when crossing from Floor 6 to Floor 5.
   - Confirm `VICTORY` triggers cleanly when clearing Floor 1 (`currentFloor === 0`) when `targetVictoryFloor === 0`.
   - Confirm `RunSaveData` stays integer/boolean-only (`<= 2048` bytes UTF-8, zero grids/coordinates serialized).

## 4. Tests & Done Gate

Update `tests/systems.test.ts` and add `tests/traps.test.ts`:

- Multi-seed test (20+ seeds) covering all 5 `StageShape` values:
  - Every walkable tile adjacent to `'VOID'` or border is properly sealed by `'SOLID_CONCRETE'`.
  - `entryLift.edge !== exitLift.edge` and Manhattan distance `>= 12`.
  - `loopsVerified === true` for `entry <-> fuse`, `fuse <-> exit`, and `vault <-> exit`.
- Dual lift rules:
  - `entryLift` rejects banking and `CLOSE DOOR`.
  - `exitLift` accepts banking and `CLOSE DOOR` only after Fuse pull.
  - Tyrant cannot enter either `entryLift` or `exitLift`.
- All 4 trap types: normal trigger effect, Dash counterplay (`TRAP_FAKE_VIP` grants `+15c`), Stalker slip/stumble, and `Lv10` `Flash-Decoy` permanently disables traps and clears hazard tiles.
- Phase B Mimic: reveal timer -> `requestDropMimic()` awards `+35c`, real NPC safe drop, Elevator Ambush on `exitLift` respecting Suit Plating priority.
- Progression: `Floor 6 -> 5` `SECOND_CHANCE` offer triggers once; clearing Floor 1 triggers `VICTORY`; serialized `RunSaveData <= 2048` bytes.

**Verification command (must pass 100% green before handoff/merge):**

```bash
npx tsc --noEmit && npx vitest run
```
