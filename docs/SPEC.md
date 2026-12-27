# Technical Specification: Hold The Door! (Spec v3, Codename: FLOOR 50)

Single Source of Truth for the **Slanted Top-Down 3D Arcade-Idle Mascot-Horror Floor Extraction** pivot targeting **YouTube Playables** (HTML5/WebGL). This document supersedes Spec v2 (stationary gallery shooter).

> **Status:** Locked in documentation. Implementation in `src/` and `tests/` has **not** started yet and awaits user confirmation to begin **Phase A**.

## 1. Project Overview, Gen Alpha Pacing & Tech Stack

**Hold The Door!** (legacy working codename: `FLOOR 50`) is a slanted top-down 3D Arcade-Idle Mascot-Horror extraction game designed for short, high-dopamine **YouTube Playables** mobile and desktop sessions.

### Gen Alpha Pacing: 10 Spacious Multi-Room Floors (Not 50)

- The run descends **10 spacious multi-room floors**, from **Floor 10 (Penthouse Quarantine)** down to **Floor 1 (Grand Lobby)** (`startFloor: 10`, `phaseAVictoryFloor: 5`, `fullGameVictoryFloor: 0` in `src/data/economy.json`).
- Fewer, bigger floors replace 50 short repetitive rooms to keep Gen Alpha players curious and rewarded with meaningful exploration routes, visible Ring 3 jackpots behind glass, and multi-trip stack banking.
- Floor count stays 100% data-driven in `src/data/economy.json` and `src/data/floor_pacing.json` so expanding to `15` or `20` floors later requires zero code changes.

### Tech Stack & Constraints

- **Engine:** Phaser `4.3.0` built-in `World3D` (`this.add.world3D(360, 640, 720, 1280)`), Beam WebGL renderer with native WebGL context-loss recovery, Phaser 4 APIs only (guided by `.agents/skills/world3d/SKILL.md` and `.agents/skills/phaser4-core/SKILL.md`).
- **Language:** TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, zero `any`; ESLint v9 omitted in favor of strict `tsc --noEmit` + Vitest).
- **Bundler:** Vite `6` configured with `base: './'` and a dedicated `phaser` manual chunk for YouTube Playables relative asset paths.
- **Player-Facing Title Rule:** Use `"Hold The Door!"` exclusively in `index.html`, `BootScene`, `MenuScene`, `HudScene`, and `ShopScene`. Keep `"FLOOR 50"` strictly internal as legacy codename so starting on `Floor 10` does not confuse players.
- **Viewport:** Mobile-first portrait (`720x1280` logical resolution) using `Phaser.Scale.FIT` with `CENTER_BOTH`, playable via 1-thumb touch drag (mobile) and mouse/keyboard (desktop).
- **Zero External Runtime Dependencies:** Zero external CDN asset links, hosted fonts, analytics scripts, external audio files, or third-party ad SDKs at runtime. The single mandatory YouTube Playables host bridge (`https://www.youtube.com/game_api/v1`) loads in `index.html` `<head>` before the bundled module and degrades to `LocalMockAdapter` offline or on `localhost`.

## 2. Architecture, Repo Reuse (~40% Untouched) & Pure-TS Boundary

All grid collision, sliding circle-vs-tile movement, Ring 1/2/3 blueprint validation (`>= 2` loops), vertical shoulder stack math, Tyrant wall-smash AI, auto-tool cooldown logic, and floor extraction FSM run in **pure TypeScript under `src/systems/`** with zero Phaser GameObject imports so logic stays deterministic and Vitest-testable.

### Target Spec v3 Folder Structure

```text
src/
├── main.ts                       # [Keep] Phaser.Game bootstrap & PlatformService init
├── config/
│   └── gameConfig.ts             # [Keep] Viewport (720x1280), scale, render config, scenes
├── data/                         # [Adapt] Notion-export compatible SSOT JSON tables
│   ├── entities.json             # NPCs, Golden VIP, Mimic Impostor, Wall-Smashing Tyrant
│   ├── tools.json                # Tier 0 Banana Launcher, Tier 10 Super Foam Blower
│   ├── upgrades.json             # 5 Arcade-Idle upgrades using cost(n) = 20 + 8n + n^2
│   ├── floor_pacing.json         # Bracket 1 (Floors 10-6) & Bracket 2 (Floors 5-1)
│   ├── economy.json              # Tower floors, stack multipliers, save cap, timings
│   └── index.ts                  # Typed loader + startup invariant validation
├── types/
│   └── schema.ts                 # [Adapt] Strict TS interfaces & RunSaveData v3
├── services/                     # [Keep] Strategy Pattern platform & audio services
│   ├── PlatformService.ts        # YouTubePlayablesAdapter, LocalMockAdapter, <=2048B save
│   ├── RewardService.ts          # Standalone MVP hooks (REVIVE, SECOND_CHANCE, BONUS)
│   ├── AudioService.ts           # Procedural WebAudio synth + muted visual parity
│   └── EventBus.ts               # Typed pub/sub for diorama-to-HUD diegetic events
├── game/
│   └── gameSession.ts            # [Adapt] Shared runtime coordinator & HUD snapshot
├── systems/                      # [Replace/Adapt] Pure TS controllers (zero Phaser imports)
│   ├── GridCollisionSystem.ts    # TileType grid, sliding circle-vs-tile move, LOS helpers
│   ├── FloorBlueprintGenerator.ts # Ring 1/2/3 spacious blueprints (>= 2 BFS return loops)
│   ├── ShoulderStackSystem.ts    # Vertical stack, cap, drag, noise ring, banking, Mimic drop
│   ├── TyrantAiSystem.ts         # Mr. X patrol/pursue, 1.0s 3-beat wall smash, shortcuts
│   ├── AutoToolSystem.ts         # Cooldown auto-fire (Banana Launcher / Super Foam Blower)
│   ├── EconomyManager.ts         # Coins, cost(n) = 20 + 8n + n^2, 5 upgrade tracks, plating
│   └── ExtractionStateMachine.ts # Floor lifecycle FSM (Fuse unlock, banking, close, breach)
├── entities/                     # [Replace] Pooled World3D Mesh3D builders & rubble pool
│   ├── World3DAssets.ts          # Reusable primitive rigs (player, NPCs, Tyrant, Fuse, Vault)
│   └── RubblePool3D.ts           # Fixed pool (<= 24) tumbling addBox drywall chunks
└── scenes/
    ├── uiHelpers.ts              # [Keep] Phaser 4 SDF buttons (>= 88x88 logical, focus ring)
    ├── BootScene.ts              # [Keep] Minimal loader -> firstFrameReady()
    ├── PreloadScene.ts           # [Keep] Validate JSON & await loadData() barrier
    ├── MenuScene.ts              # [Adapt] Title -> gameReady(), Continue/New Run, DEV jump
    ├── ElevatorScene.ts          # [Replace] Phaser 4.3 World3D diorama + drag joystick
    ├── HudScene.ts               # [Adapt] Floor #, Coins, Stack mult, CLOSE [E], DROP [Q]
    └── ShopScene.ts              # [Adapt] Between-floor 5 Arcade-Idle upgrades & offers
```

### Repo Reuse Inventory

| Bucket | Share | Files | Handling |
| --- | --- | --- | --- |
| **Keep Untouched** | ~40% | `PlatformService.ts`, `AudioService.ts`, `EventBus.ts`, `RewardService.ts`, `uiHelpers.ts`, `gameConfig.ts`, `BootScene.ts`, `PreloadScene.ts`, `main.ts`, `vite.config.ts`, `tsconfig.json`, `index.html` | Reuse directly. Only add tiny event/synth key extensions where Spec v3 adds new cues (wall crack, banana slip, foam blast, mimic giggle). |
| **Adapt Shell** | ~25% | `EconomyManager.ts`, `MenuScene.ts`, `HudScene.ts`, `ShopScene.ts`, `gameSession.ts`, `src/data/*.json`, `src/types/schema.ts` | Preserve scene/service wiring and Antislop UI helpers while updating fields for 5 Arcade-Idle upgrades, shoulder stack HUD, `CLOSE DOOR [E]`, and Phase B `DROP [Q]`. |
| **Replace (v2 -> v3)** | ~35% | `CorridorProjection.ts` -> `GridCollisionSystem.ts`; `SpawnDirector.ts` -> `FloorBlueprintGenerator.ts`; `ThreatSystem.ts` -> `TyrantAiSystem.ts`; `FloorStateMachine.ts` -> `ExtractionStateMachine.ts` + `ShoulderStackSystem.ts` + `AutoToolSystem.ts`; gallery `ElevatorScene.ts` -> `World3D` diorama `ElevatorScene.ts` | Pure-TS systems built and Vitest-tested first in Phase A. |

## 3. Phaser 4.3 `World3D` Diorama Presentation, Theme & Controls

### Strict WebGL Guard (Antislop R-27)

- `World3D` in Phaser `4.3.0` is **WebGL-only** and renders nothing under Canvas fallback.
- Before calling `this.add.world3D(360, 640, 720, 1280)`, `ElevatorScene` must check `this.renderer.type === Phaser.WEBGL`.
- If `false`, render an explicit WCAG AA error/notice card explaining that WebGL is required for the 3D diorama view (never fail silently to a blank canvas).

### Camera & Cutaway Wall Geometry

- **Camera Setup:** `world.camera.setPerspective(38, 0.5, 200)` with `world.createFollowControl({ target: playerRig, distance: 10.5, height: 14.5, lookHeight: 0.4, followRotation: false, lerp: 0.1 })`.
- **Cutaway Walls:** Full-height north, east, and west perimeter/interior walls (`height: 2.2`, `y: 1.1` middle anchor) keep rooms grounded; south-facing foreground walls use half-height cutaway blocks (`height: 0.65`, `y: 0.325`) so corridors, NPCs, and the Fuse cable remain legible on `360x640` portrait screens.
- **Mesh Anchor Rules (Phaser 4.3 `World3D`):** `addBox`, `addCylinder`, `addSphere`, `addCone`, and `addPlane` place by **middle** (`y = height / 2` to rest on `y = 0`). `addWall` places by **bottom** and is one-sided. Use `setScale` (not `setSize`) when scaling composite `addContainer` rigs.

### Brainrot Mascot-Horror Palette, Lighting & Z-Fighting Prevention

- **Lighting Trap Guard:** `World3D` ambient light defaults to pure white (`0xffffff`), hiding all 3D lights. Explicitly set:
  - `world.setAmbientColor(0x283040)`
  - `world.setDirectionalLight(-0.45, -1.0, -0.35, 0xfff2dd, 1.15)`
  - `world.setBackgroundColor(0x0b0f17)`
  - `world.setGlow()` reserved strictly for emissive accents (Tyrant eyes, glowing yellow Fuse cable, Golden NPC aura, Phase B fire/steam hazards).
- **High-Contrast Silhouette Separation:**
  - Floors & Architecture: matte dark slate (`#1E2533` floor tiles), reinforced concrete pillars/outer walls (`#334155`), and lighter cracked-seam smashable drywall (`#475569`) so destructible walls read at a glance.
  - Brainrot Mascot NPCs: bright goofy shapes in high-contrast mint (`#34D399` Ballerina), cyan-sky (`#38BDF8` Panic Tungtung), and glowing gold (`#FBBF24` Golden VIP).
  - Wall-Smashing Tyrant: dark pitch-iron monolith (`#111318`) with stark emissive cyan-white / crimson eye slits (`setLighting(false)`, `setGlow(1)`). Zero fire-station hub and zero truck-driving intro; the **Elevator** is the moving base.
- **Z-Fighting Prevention:** Floor markings (yellow Fuse cable, pulsing green return chevrons, Elevator Pad outline, red noise ring, and wall-crack telegraphs) use `world.addDecal` or sit at `y >= 0.02` offset above floor planes. Never place coplanar box tops flush with floor planes.

### GPU Particles & Performance Budget

- Use `world.addParticles` (`explode(count, x, y, z)`) for drywall smash dust, Banana slip sparks, and Super Foam spray (`1` GPU draw call per emitter).
- Pool up to `24` tumbling `addBox` drywall chunks (`RubblePool3D`) for physical smash payoff without GC spikes.
- Cap un-tiled local `Light3D` emitters at `<= 2` active lights (or opt into `world.setTiledLights()` while monitoring `world.lightsDropped === 0`).

### 1-Thumb Mobile & Desktop Controls (Antislop R-03 & R-32)

- **Drag-Anywhere Virtual Joystick (Touch / Mouse):** Pressing and dragging anywhere on the gameplay viewport anchors a floating joystick ring (`deadzone = 12px`, `maxRadius = 72px` logical) for smooth 360-degree movement. Releasing stops movement cleanly.
- **Auto-Interact & Auto-Tool (Zero Extra Clutter):** Picking up NPCs, collecting Vault Chests, pulling the Ring 2 Fuse, and banking on the Elevator Pad trigger automatically on proximity radius. The Stun Tool auto-fires on cooldown when the Tyrant or a clearable hazard enters range.
- **Keyboard Accessibility (`R-32`):**
  - `WASD` or `Arrow` keys: 8-directional normalized movement.
  - `E` or `Enter`: trigger `CLOSE DOOR` when unlocked on the Elevator Pad, and confirm focused actions in Menu/Shop modals.
  - `Q` or `Space`: trigger `DROP` top stacked entity (active during Phase B Impostor defense).
  - `Escape`: Pause/Resume gameplay or dismiss modals.
- **Tap Targets (`R-03`):** Under `Phaser.Scale.FIT` at `360x640` CSS, every interactive button across all scenes measures `>= 88x88` logical units (`>= 44x44` CSS px). The primary `CLOSE DOOR [E]` button and Phase B `DROP [Q]` button measure `>= 108x108` logical units with `stopPropagation` dead-zone padding so button taps never hijack the floating joystick. Keep the top-right corner clear of YouTube Playables chrome.

## 4. Anti-Skip Extraction Loop, 3-Ring Blueprints & Vertical Shoulder Stack

### 3-Ring Spacious Multi-Room Blueprints (`FloorBlueprintGenerator`)

- **Tile Types:** `FLOOR`, `SOLID_CONCRETE` (outer perimeter + structural cores, never smashable), `DRYWALL` (interior partition walls, smashable by Tyrant into permanent `DRYWALL_RUBBLE`), `DRYWALL_RUBBLE` (walkable shortcut for both player and Tyrant), `GLASS_WALL` (blocks movement, lets players see Ring 3 Golden NPCs and Vault Chests from early rings), `ELEVATOR_PAD` (walkable for player; **strictly non-walkable for Tyrant**), `DOOR_GATE` (walkable for player only when open; **strictly non-walkable for Tyrant** so it stops at the outer threshold and never enters the cab to body-block), `HAZARD_FIRE` (Phase B), `HAZARD_STEAM` (Phase B).
- **Ring 1 (Elevator Safe Lobby):** Center-south spawn zone. Doors lock immediately after the player steps off `ELEVATOR_PAD` (`EXPLORING_LOCKED`). Holds `1` to `2` starter NPCs and the bright yellow **Floor Power Cable** leading directly toward Ring 2 (zero blind key-hunts).
- **Ring 2 (Mandatory Fuse Wing):** Holds `2` to `3` NPCs and the **Elevator Fuse**. Stepping within `1.4` tiles auto-pulls it (`0.35s` spark/snap), shifting to `EXTRACTION_UNLOCKED`: elevator doors open, the floor cable turns into pulsing **green return chevrons**, and the **Extraction Alarm** awakens the Wall-Smashing Tyrant.
- **Ring 3 (Outer Glass Corner Vaults):** Visible through `GLASS_WALL` panes from early exploration; contains `1` to `2` **Golden VIP NPCs** (`60c` base) and `1` to `2` **Vault Chests** (`40c` instant pickup).
- **Loop Invariant (BFS Validator):** Every generated floor must pass a deterministic BFS check guaranteeing **`>= 2` independent loopable return paths** from the Ring 2 Fuse room and every Ring 3 Vault room back to `ELEVATOR_PAD` around `SOLID_CONCRETE` pillars. In Bracket 2, `>= 1` path from Ring 1 to Ring 2 Fuse must also be completely hazard-free even before Tool Level 10.

### Physical Vertical Shoulder Stack (`ShoulderStackSystem`)

- Rescued NPCs stack **vertically** atop the player's shoulders/back (`y` step `+0.75` units per stacked `Mesh3D` rig with subtle movement sway) up to `carryCap` (`2` base, upgradeable to `6` via `UPG_CARRY`). This replaces a trailing conga line for crisp `360x640` portrait legibility and zero doorway corner-snags.
- **Super-Linear Elevator Pad Banking:** Stepping onto `ELEVATOR_PAD` once `EXTRACTION_UNLOCKED` is active automatically deposits every carried real NPC in a staggered coin cascade:
  - `1` NPC = **`1.0x`** sum of base NPC rewards
  - `2` NPCs = **`1.5x`**
  - `3` NPCs = **`2.5x`**
  - `4+` NPCs = **`4.0x`** (`Math.round(baseSum * multiplier)`)
- **Multi-Trip Greed Choice:** Banking on `ELEVATOR_PAD` does **not** force-end the floor. Players choose to tap **`CLOSE DOOR [E]`** to extract safely OR run back out into Ring 3 to pull another high-multiplier stack while the awakened Tyrant smashes walls toward them.
- **Carry Tension:**
  - Move speed drag: `-5%` per carried NPC, hard-capped at **`-15%`** (reached at `3+` carried NPCs).
  - Expanding **Red Noise Ring:** `radiusTiles = 3.5 + 1.8 * carriedCount`, rendered cleanly on the floor decal layer, drawing the Tyrant directly toward the player.

### Non-Fatal Swipe & Breach Rules (Suit Plating Priority)

1. If the Tyrant lands a melee swipe while `currentSuitPlating > 0`: **Suit Plating absorbs FIRST**. Consume `1` active Suit Plating charge, preserve the player's entire `carriedStack` and stack multiplier intact, and grant `1.0s` of i-frames (`swipeIFramesSec: 1.0`) plus a `0.6s` `+20%` adrenaline slip-past speed burst (`swipeAdrenalineBoostMult: 1.2`).
2. Else if `currentSuitPlating === 0` and `carriedStack.length > 0`: **non-fatal knock-off**. The top stacked NPC is knocked off and flees/despawns (reducing the unbanked stack multiplier), and the player gains `1.0s` of i-frames plus the `0.6s` `+20%` adrenaline speed burst.
3. Else (`currentSuitPlating === 0` and `carriedStack.length === 0`): transition to **`BREACH_CRITICAL`**. If the player owns `Second_Chance`, auto-consume it; otherwise prompt `RewardService.requestReward('REVIVE')` (max `1` per run). A successful save staggers/repels the Tyrant for `3.0s`, grants `1.5s` i-frames, and resumes exploration. Declining or exhausting Revive -> `GAME_OVER`.

### Elevator Pad & Door Closing Fairness

- `ELEVATOR_PAD` tiles inside the cab and `DOOR_GATE` threshold tiles are **non-walkable for the Tyrant** at all times. The Tyrant stops at the outer `DOOR_GATE` threshold and can swipe players lingering in the doorway during `EXTRACTION_UNLOCKED`, never entering the cab to body-block.
- The instant the player triggers `CLOSE DOOR [E]` while on `ELEVATOR_PAD` (`DOOR_CLOSING`), lock the threshold against all Tyrant swipes so buzzer-beater closes feel fair and responsive.

### `ExtractionStateMachine` Floor Lifecycle

1. **`ELEVATOR_ARRIVING` (`500ms`):** Doors open on the new floor; `CLOSE DOOR` disabled; player spawns on `ELEVATOR_PAD`.
2. **`EXPLORING_LOCKED`:** Once the player steps off the pad (threshold `1.3` tiles outside door line), doors lock shut. Player explores Ring 1 -> Ring 2 guided by the yellow cable. Tyrant remains in `DORMANT_PATROL` far from spawn (or distant eerie footsteps off-screen).
3. **`EXTRACTION_UNLOCKED`:** Triggered when Ring 2 Elevator Fuse is pulled. Doors open, green return chevrons light up, Tyrant enters `PURSUING` with Extraction Alarm active. Stepping on `ELEVATOR_PAD` banks any carried NPCs (checking Phase B Impostor ambush first) and enables **`CLOSE DOOR [E]`**.
4. **`DOOR_CLOSING` (`500ms` base; `-70ms` per `UPG_WINCH_RADAR` stack -> `220ms` min):** Seals doors safely once player taps `CLOSE DOOR` while standing on `ELEVATOR_PAD`. Executes atomic floor settlement:
   - Awards **`+40c` Clean Sweep Bonus** if every real NPC on the floor was banked (and increments `cleanSweepStreak`).
   - Auto-repairs **`1` broken Suit Plating charge** (up to owned `maxSuitPlating`).
   - Decrements `currentFloor -= 1`.
   - Sets `pendingBracketOfferId = 'SECOND_CHANCE'` once when crossing from Bracket 1 (`Floor 6`) into Bracket 2 (`Floor 5`).
   - If `currentFloor === targetVictoryFloor` (`5` in Phase A, `0` in Phase B full run): clears auto-save and transitions to `VICTORY`.
   - Else saves compact `RunSaveData` (`schemaVersion: 3`, `pendingShop: true`) and opens `SHOP_TRANSITION`.
5. **`SHOP_TRANSITION`:** Opens `ShopScene` for the 5 Arcade-Idle upgrades + bracket `SECOND_CHANCE` offer. Clicking **Next Floor** saves `pendingShop: false` and transitions to `ELEVATOR_ARRIVING`.
6. **`BREACH_CRITICAL` -> `GAME_OVER` / `VICTORY`:** Clears run auto-save on terminal end and shows real run summary (`Floors Cleared`, `NPCs Banked`, `Clean Sweeps`, `Coins Earned`, `Tool Tier`) with functional **New Run** and **Menu** actions.

## 5. Wall-Smashing Tyrant AI, Evolving Auto-Tools & Phase B Escalations

### `TyrantAiSystem` (Mr. X Wall-Smasher)

- **States:** `DORMANT_PATROL`, `PURSUING`, `WALL_TELEGRAPH`, `WALL_BREACH`, `STAGGERED`, `SWIPE_RECOVERY`.
- **Smart Wall-Smash Pathing:** Respects outer walls and `SOLID_CONCRETE` structural cores, but evaluates interior `DRYWALL` tiles as smashable shortcuts whenever breaching straight through saves `>= 3.5` tiles versus walking around.
- **Crisp `1.0s` 3-Beat Telegraph:**
  - Beat 1 (`0.00s`): Glowing crimson fracture crack decal appears on the `DRYWALL` face + low concrete crunch synth.
  - Beat 2 (`0.45s`): GPU dust puff + fracture pulse + louder snap synth.
  - Beat 3 (`1.00s`): **BREACH!** Tile permanently converts to walkable `DRYWALL_RUBBLE` (open to both player and Tyrant for the remainder of the floor), GPU dust explodes, and pooled `addBox` rubble chunks tumble across the floor.
- **Off-Screen Fairness (`100%` Muted Parity):** Targets player or noise pulses; whenever the Tyrant is outside the camera frustum, render an edge-of-screen directional danger chevron pulsing crimson with a **`>= 2.0s`** lead-in before melee contact.
- **Anti-Stall Structural Alarm:** Post-Fuse elapsed time ramps Tyrant move speed smoothly from `1.0x` (`4.4` tiles/s) to `1.22x` (`5.37` tiles/s) over `45s`, keeping infinite circle-kiting costly while keeping door escapes exhilarating.

### Evolving Absurd Auto-Stun Tools (`AutoToolSystem` & `tools.json`)

Auto-fires on cooldown when the Tyrant or a clearable Bracket 2 hazard enters `triggerRadiusTiles` (no manual fire button needed):

| Tier | `UPG_TOOL` Level | Name | Stagger Effect | Hazard Clear | Cooldown Curve |
| --- | --- | --- | --- | --- | --- |
| Tier 0 | `0` to `9` | **Banana Launcher** | Slips and staggers Tyrant for **`1.5s`** (+ `0.5s` `0.6x` recovery slow). Never kills. | No | `4200ms - 180ms * level` (floor `2400ms` at Lv9) |
| Tier 10 | `10+` | **Super Foam Blower** | Staggers Tyrant for **`1.7s`** + **`1.1`-tile knockback** impulse away from player (+ `0.6s` `0.55x` slow). Never kills. | **Yes:** extinguishes `HAZARD_FIRE` and `HAZARD_STEAM` pockets permanently | `2200ms - 80ms * (level - 10)` (floor `1800ms`) |

### Phase B Bracket 2 Escalations (`Floors 5` down to `1` Only)

Deferred until after user playtests Phase A and approves the core loop:

1. **Localized Hazard Pockets (`HAZARD_FIRE` / `HAZARD_STEAM`):**
   - `2` to `3` compact hazard clusters placed on non-chokepoint tiles (`FloorBlueprintGenerator` guarantees a hazard-free Ring 1 -> Ring 2 Fuse path).
   - Tier 10 **Super Foam Blower** clears pockets permanently on proximity auto-fire to unlock fast Ring 3 Vault shortcuts.
   - Touching an active pocket applies the same non-fatal hit rule (knocks off top carried NPC or `1` Suit Plating, plus `1.0s` i-frames and pushback).
2. **Impostor-on-Your-Back (`NPC_MIMIC_01`):**
   - Spawns disguised as a normal survivor (`mimicChancePct: 20` on Bracket 2 floors).
   - Stacks normally onto the player's vertical shoulder stack. After `2.0s` carried, triggers an unmistakable **`1.8s+` shoulder tell**: purple-crimson glitch tint, frantic side-to-side mesh twitch, floating `!` billboard badge, and synth giggle (`100%` legible when muted), illuminating the `>= 108x108` **`DROP [Q]`** HUD button.
   - Tapping **`DROP [Q]`** (or pressing `Q` / `Space`) tosses the top entity behind the player (`0.4s` arc). Dropping a revealed/hidden Impostor bursts it harmlessly on the floor for a **`+35c` `EXPOSED!` bounty chip**. Dropping a real NPC sets them gently on the floor tile, re-collectible after `1.0s`.
   - Entering `ELEVATOR_PAD` while still carrying an active Impostor triggers an **Elevator Ambush**: the Impostor bursts, scaring off the unbanked stack (`0c` banked for that trip) and dealing `1` non-fatal hit (`1` Suit Plating absorbed, or `BREACH_CRITICAL` if `0` plating remains).

## 6. Economy Calibration & 5 Arcade-Idle Upgrades

### Upgrade Formula & Anti-Skip Payout Math

- Shared upgrade formula across all 5 tracks: **`cost(n) = 20 + (8 * n) + (n * n)`**, where `n` starts at `0`.
- Cumulative Level `0 -> 10` cost for `UPG_TOOL` (`Super Foam Blower` evolution) = **`845` coins** (`20+29+40+53+68+85+104+125+148+173`).
- **Why Exploring Beats Skipping (Bracket 1, Floors 10 to 6):**
  - *Timid skipper* (grabs 2 starter NPCs near Fuse, slams exit immediately): `(25 + 25) * 1.5 = 75c/floor` (`~375c` across 5 floors; cannot evolve tool).
  - *Greedy explorer* (clears 4 to 5 Normal NPCs + 1 to 2 Golden VIPs + 1 Vault Chest using `1.5x` / `2.5x` / `4.0x` stacks + `+40c` Clean Sweep): `~235c` on Floor 10 (cap 2), `~308c` on Floor 9 (cap 3), up to `520c+` on a single 4-stack run! Across Floors 10 to 6 that totals **`~1,150c - 1,600c`**, letting active players unlock **`Super Foam Blower` (Lv10, `845c`)** right around the Floor 6 -> Floor 5 Bracket 2 transition alongside early `Sneakers`, `Back Brace`, and `Suit Plating` upgrades.

### 5 Arcade-Idle Upgrade Tracks (`upgrades.json`)

| ID | Display Name | Max Level | Per-Level Effect |
| --- | --- | --- | --- |
| `UPG_SPEED` | **Sneakers** | `8` | `+6%` base move speed (`5.2 -> 7.7` tiles/s). |
| `UPG_CARRY` | **Back Brace** | `4` | `+1` max vertical shoulder stack (`2 -> 6` carried NPCs). |
| `UPG_TOOL` | **Stun Tool** | `15` | Reduces auto-fire cooldown & widens trigger radius (`+0.15` tiles/lv); **evolves at Lv10** from Banana Launcher to Super Foam Blower. |
| `UPG_SHIELD` | **Suit Plating** | `3` | `+1` max Suit Plating slot (`0 -> 3`), grants `+1` immediate active plate, and auto-repairs `1` broken plate on every floor clear. |
| `UPG_WINCH_RADAR` | **Winch & Radar** | `4` | `-70ms` door close time (`500 -> 220ms`) and activates **Golden Radar** edge chevrons (`Lv1+` Golden VIPs, `Lv2+` Vault Chests, `Lv3+` early Impostor warning). |

## 7. Platform, Procedural WebAudio, Reward & `<= 2048B` Save Compliance

- **`PlatformService` (`YouTubePlayablesAdapter` / `LocalMockAdapter`):** Detect `typeof window.ytgame !== 'undefined' && Boolean(window.ytgame.IN_PLAYABLES_ENV)`. Keep `firstFrameReady()` in `BootScene`, `loadData()` barrier in `PreloadScene` before any `saveData()`, idempotent `gameReady()` in `MenuScene`, `sendScore({ value })` on best run score, and pause-reason stack (`PLATFORM | MODAL | USER`).
- **Hard Save Payload Budget (`MAX_SAVE_BYTES = 2048`):** `RunSaveData` (`schemaVersion: 3`) stores **only compact integers, upgrade level integers, and booleans** (`< 350` bytes UTF-8). Never serialize `TileType[][]` grids, mesh state, or entity coordinates. `PlatformService.saveData` must verify `new TextEncoder().encode(json).byteLength <= 2048`.
- **`AudioService`:** Procedural WebAudio synth with zero external files, lazy gesture unlock, automatic `suspend()` on pause/hidden tab, and `100%` visual-only muted parity (overhead/beacon pulse, edge danger chevrons, crack decals, floating `!` mimic badge).
- **`RewardService`:** Standalone MVP interface supporting:
  - `'REVIVE'` (max `1` per run on `BREACH_CRITICAL`: `100c` or `2+` Clean Sweep Streak)
  - `'SECOND_CHANCE'` (bracket offer at `Floor 6 -> Floor 5`: `200c`, or free on `2+` Clean Sweeps)
  - `'BONUS_COINS'` (optional post-floor bonus hook for future platform integration)

## 8. Reconciled JSON Data Schemas (`src/data/`) & `RunSaveData` v3

### `entities.json`

```json
[
  {
    "id": "NPC_BAL_01",
    "displayName": "Ballerina",
    "role": "NPC_Normal",
    "coinReward": 25,
    "stackWeight": 1,
    "isGolden": false,
    "isMimic": false,
    "mimicTellDelaySec": null,
    "mimicTellDurationSec": null,
    "unlockFloor": 10,
    "colorHex": "#34D399"
  },
  {
    "id": "NPC_TUNG_01",
    "displayName": "Panic Tungtung",
    "role": "NPC_Normal",
    "coinReward": 25,
    "stackWeight": 1,
    "isGolden": false,
    "isMimic": false,
    "mimicTellDelaySec": null,
    "mimicTellDurationSec": null,
    "unlockFloor": 10,
    "colorHex": "#38BDF8"
  },
  {
    "id": "NPC_GOLD_01",
    "displayName": "Golden VIP",
    "role": "NPC_Golden",
    "coinReward": 60,
    "stackWeight": 1,
    "isGolden": true,
    "isMimic": false,
    "mimicTellDelaySec": null,
    "mimicTellDurationSec": null,
    "unlockFloor": 10,
    "colorHex": "#FBBF24"
  },
  {
    "id": "NPC_MIMIC_01",
    "displayName": "Impostor Runner",
    "role": "NPC_Mimic",
    "coinReward": 35,
    "stackWeight": 1,
    "isGolden": false,
    "isMimic": true,
    "mimicTellDelaySec": 2.0,
    "mimicTellDurationSec": 1.8,
    "unlockFloor": 5,
    "colorHex": "#F472B6"
  },
  {
    "id": "MON_TYRANT_01",
    "displayName": "The Wall-Smasher",
    "role": "Monster_Tyrant",
    "baseSpeedTilesPerSec": 4.4,
    "alarmMaxSpeedMult": 1.22,
    "alarmRampDurationSec": 45,
    "wallTelegraphSec": 1.0,
    "shortcutSavingsTiles": 3.5,
    "swipeRangeTiles": 1.15,
    "swipeRecoverySec": 1.1,
    "unlockFloor": 10,
    "colorHex": "#111318",
    "eyeGlowHex": "#22D3EE"
  }
]
```

### `tools.json`

```json
[
  {
    "tierLevel": 0,
    "id": "TOOL_BANANA",
    "name": "Banana Launcher",
    "baseCooldownMs": 4200,
    "cooldownStepMs": 180,
    "minCooldownMs": 2400,
    "baseTriggerRadiusTiles": 3.5,
    "radiusStepTiles": 0.15,
    "staggerDurationSec": 1.5,
    "postStaggerSlowMult": 0.6,
    "postStaggerSlowSec": 0.5,
    "knockbackTiles": 0,
    "clearsHazards": false,
    "sfxKey": "synth_banana_slip",
    "description": "Auto-drops slippery bananas that stagger the Tyrant for 1.5s."
  },
  {
    "tierLevel": 10,
    "id": "TOOL_FOAM",
    "name": "Super Foam Blower",
    "baseCooldownMs": 2200,
    "cooldownStepMs": 80,
    "minCooldownMs": 1800,
    "baseTriggerRadiusTiles": 4.8,
    "radiusStepTiles": 0.15,
    "staggerDurationSec": 1.7,
    "postStaggerSlowMult": 0.55,
    "postStaggerSlowSec": 0.6,
    "knockbackTiles": 1.1,
    "clearsHazards": true,
    "sfxKey": "synth_foam_blast",
    "description": "Staggers + knocks back the Tyrant AND clears fire/steam hazard pockets."
  }
]
```

### `upgrades.json`

```json
[
  {
    "id": "UPG_SPEED",
    "displayName": "Sneakers",
    "effectType": "Move_Speed",
    "maxLevel": 8,
    "perLevelBonus": 0.06,
    "unit": "pct_speed",
    "summary": "+6% move speed per level"
  },
  {
    "id": "UPG_CARRY",
    "displayName": "Back Brace",
    "effectType": "Carry_Cap",
    "maxLevel": 4,
    "perLevelBonus": 1,
    "unit": "npc_slots",
    "summary": "+1 vertical shoulder stack slot (2 to 6)"
  },
  {
    "id": "UPG_TOOL",
    "displayName": "Stun Tool",
    "effectType": "Auto_Tool",
    "maxLevel": 15,
    "perLevelBonus": 1,
    "unit": "tool_level",
    "summary": "Faster auto-stun + reach; evolves to Super Foam Blower at Lv10"
  },
  {
    "id": "UPG_SHIELD",
    "displayName": "Suit Plating",
    "effectType": "Suit_Plating",
    "maxLevel": 3,
    "perLevelBonus": 1,
    "unit": "plating_slots",
    "summary": "+1 armor slot (auto-repairs 1 plate every cleared floor)"
  },
  {
    "id": "UPG_WINCH_RADAR",
    "displayName": "Winch & Radar",
    "effectType": "Winch_Radar",
    "maxLevel": 4,
    "perLevelBonus": 70,
    "unit": "ms_door_close",
    "summary": "-70ms door close + Golden VIP / Vault edge radar"
  }
]
```

### `floor_pacing.json`

```json
[
  {
    "bracketId": "BRACKET_1",
    "bracketName": "Penthouse Quarantine (10-6)",
    "floorStart": 10,
    "floorEnd": 6,
    "gridSize": 28,
    "roomCountMin": 8,
    "roomCountMax": 10,
    "normalNpcCount": 5,
    "goldenNpcCount": 1,
    "vaultChestCount": 1,
    "hazardPocketCount": 0,
    "mimicChancePct": 0,
    "tyrantSpeedMult": 1.0,
    "drywallBreakRatio": 0.45,
    "allowedEntityIds": ["NPC_BAL_01", "NPC_TUNG_01", "NPC_GOLD_01", "MON_TYRANT_01"]
  },
  {
    "bracketId": "BRACKET_2",
    "bracketName": "Lower Containment (5-1)",
    "floorStart": 5,
    "floorEnd": 1,
    "gridSize": 30,
    "roomCountMin": 9,
    "roomCountMax": 12,
    "normalNpcCount": 5,
    "goldenNpcCount": 2,
    "vaultChestCount": 2,
    "hazardPocketCount": 3,
    "mimicChancePct": 20,
    "tyrantSpeedMult": 1.1,
    "drywallBreakRatio": 0.5,
    "allowedEntityIds": ["NPC_BAL_01", "NPC_TUNG_01", "NPC_GOLD_01", "NPC_MIMIC_01", "MON_TYRANT_01"]
  }
]
```

### `economy.json`

```json
{
  "startFloor": 10,
  "phaseAVictoryFloor": 5,
  "fullGameVictoryFloor": 0,
  "maxSaveBytes": 2048,
  "baseMoveSpeedTilesPerSec": 5.2,
  "playerRadiusTiles": 0.38,
  "npcPickupRadiusTiles": 1.25,
  "fusePullRadiusTiles": 1.4,
  "fusePullDurationSec": 0.35,
  "baseCarryCap": 2,
  "stackMultipliers": [1.0, 1.5, 2.5, 4.0],
  "carrySpeedPenaltyPerNpc": 0.05,
  "maxCarrySpeedPenalty": 0.15,
  "baseNoiseRadiusTiles": 3.5,
  "noiseRadiusPerCarriedNpc": 1.8,
  "upgradeCostBase": 20,
  "upgradeCostLinear": 8,
  "upgradeCostQuad": 1,
  "cleanSweepBonusCoins": 40,
  "vaultChestCoins": 40,
  "mimicExposeBonusCoins": 35,
  "swipeIFramesSec": 1.0,
  "swipeAdrenalineBoostMult": 1.2,
  "swipeAdrenalineDurationSec": 0.6,
  "tyrantTelegraphSec": 1.0,
  "offscreenLeadInSec": 2.0,
  "elevatorArriveDurationMs": 500,
  "doorCloseBaseMs": 500,
  "doorWinchReductionPerLevelMs": 70,
  "doorCloseMinMs": 220,
  "secondChanceOfferCost": 200,
  "secondChanceFreeSweepStreak": 2,
  "reviveCoinCost": 100,
  "reviveSweepStreakCost": 2,
  "reviveMaxPerRun": 1,
  "joystickDeadzonePx": 12,
  "joystickMaxRadiusPx": 72,
  "maxRubblePool": 24,
  "maxActivePointLights": 2
}
```

### `RunSaveData` Contract (`schemaVersion: 3`)

All fields are compact integers or booleans (`< 350` bytes UTF-8; never store grid maps or entity lists):

```ts
export interface RunSaveData {
  schemaVersion: 3;
  currentFloor: number;
  coins: number;
  bestCoins: number;
  upgradeSpeed: number;
  upgradeCarry: number;
  upgradeTool: number;
  upgradeShield: number;
  upgradeWinchRadar: number;
  currentSuitPlating: number;
  hasSecondChance: boolean;
  reviveUsedThisRun: boolean;
  cleanSweepStreak: number;
  totalBankedNpcs: number;
  offeredBracketTwoOffer: boolean;
  pendingBracketOffer: boolean;
  pendingShop: boolean;
}
```

## 9. Phased Execution Roadmap & Delivery Gates (Anti-Bloat)

### Phase A: Core Fun Playtest Gate (`Floors 10` down to `6`, `phaseAVictoryFloor = 5`)

- Implement pure-TS `src/systems/` (`GridCollisionSystem`, `FloorBlueprintGenerator`, `ShoulderStackSystem`, `TyrantAiSystem`, `AutoToolSystem`, `EconomyManager`, `ExtractionStateMachine`) with deterministic Vitest unit tests (`>= 2` BFS loops verified, stack multiplier math, drywall telegraph/rubble shortcut, non-fatal swipe knock-off, `<= 2048B` save assertion).
- Implement Phaser `4.3.0` `World3D` diorama greybox in `ElevatorScene.ts` (`WebGL` guard + Canvas fallback notice, cutaway south walls, glowing yellow Fuse cable, green return chevrons, vertical shoulder stack meshes, Wall-Smashing Tyrant with `1.0s` 3-beat crack/dust/glow + pooled rubble chunks, Tier 0 Banana Launcher stagger, off-screen chevron lead-in).
- Adapt `MenuScene`, `HudScene` (`>= 108x108` `CLOSE DOOR [E]`, stack multiplier badge, Suit Plating pips, DEV QA jump/coin toggles), and `ShopScene` (5 Arcade-Idle upgrades with `cost(n) = 20 + 8n + n^2`).
- Pass Vitest, `tsc --noEmit`, `npm run build`, Antislop Mode 1 checks (zero em dashes, WCAG AA contrast, `>= 88x88` tap targets, keyboard parity), and live browser playtest.
- **HARD PLAYTEST GATE:** Pause after Phase A so the user can playtest movement feel, vertical shoulder stacking, and Tyrant wall-smashing before starting Phase B.

### Phase B: Full Vertical Slice (`Floors 5` down to `1`, `fullGameVictoryFloor = 0`)

- Enable `30x30` Bracket 2 blueprints with localized `HAZARD_FIRE` and `HAZARD_STEAM` pockets cleared permanently by **Tier 10 Super Foam Blower** (plus `1.1`-tile Tyrant knockback).
- Enable **Impostor-on-Your-Back** (`NPC_MIMIC_01`) with `1.8s+` shoulder twitch/giggle/`!` tell and `>= 108x108` **`DROP [Q]`** toss mechanic + Elevator Ambush check.
- Enable `Floor 6 -> Floor 5` `SECOND_CHANCE` offer and complete 10-floor Penthouse-to-Grand-Lobby victory flow.

### Milestone 2: Final Art & Platform Certification Backlog

- Author Brainrot Mascot-Horror `DESIGN.md`, custom 3D/billboard textures, optional recorded audio assets, and verify inside the official YouTube Playables SDK Test Suite.
