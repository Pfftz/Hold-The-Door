# AGENTS.md: Hold The Door! (Spec v3, Codename: FLOOR 50)

Operational rules, architectural boundaries, and tooling profile for coding agents working in this repository.

## 1. Project Identity & Constraints

- **Title:** Hold The Door! (legacy codename: FLOOR 50), a **Slanted Top-Down 3D Arcade-Idle Mascot-Horror Floor Extraction** game targeting **YouTube Playables** (HTML5/WebGL).
- **Tower Pacing (Gen Alpha YouTube Playables):** **10 spacious multi-room floors** (`Floor 10` Penthouse down to `Floor 1` Grand Lobby; `28x28` to `30x30` tile blueprints with `8-12` rooms). Do not revert to 50 short repetitive levels.
- **Engine & Build:** Phaser `4.3.0` built-in **`World3D`** (`this.add.world3D`, Beam WebGL renderer with context-loss recovery, Phaser 4 APIs only), TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, zero `any`), Vite `6` (`base: './'` for YouTube Playables relative paths).
- **Phaser 4 & World3D Skills Requirement:** Before writing or modifying Phaser scene/entity code, read `.agents/skills/phaser4-core/SKILL.md` and `.agents/skills/world3d/SKILL.md` (or under `node_modules/phaser/skills/`) plus companion skills they name. Never use removed Phaser 3 APIs (`createBitmapMask`, `PostFXPipeline`, legacy `setTintFill` signatures). Guard every `this.add.world3D` call with `this.renderer.type === Phaser.WEBGL` and render a clear fallback notice if WebGL is unavailable.
- **Viewport & Input:** Mobile-first portrait `720x1280` logical resolution using `Phaser.Scale.FIT` with `CENTER_BOTH`. Supports drag-anywhere virtual joystick touch (mobile) and mouse/`WASD`/Arrows keyboard (desktop).
- **Zero External Runtime Dependencies:** Zero external CDN asset links, hosted font links, analytics scripts, external audio files, or third-party ad SDKs at runtime. Bundle all assets, scripts, and data locally.
- **Authoritative Spec:** Read `docs/SPEC.md` (Spec v3) before modifying gameplay mechanics, formulas, or JSON schemas.

## 2. Architectural Separation Boundaries

Keep rendering, pure logic, platform services, and static balance data strictly separated:

- `src/data/*.json`: Single Source of Truth balance tables (Spec v3 target: `entities`, `tools`, `upgrades`, `floor_pacing`, `economy`; Notion-export compatible). Do not hardcode balance constants inside scenes, entities, or systems.
- `src/types/schema.ts`: Strict TypeScript interfaces matching `src/data/` and integer-only `RunSaveData` (`schemaVersion: 3`, `<= 2048` bytes UTF-8; never serialize floor grids or entity coordinates).
- `src/systems/`: Pure TypeScript game logic controllers (Spec v3 target: `GridCollisionSystem`, `FloorBlueprintGenerator`, `ShoulderStackSystem`, `TyrantAiSystem`, `AutoToolSystem`, `EconomyManager`, `ExtractionStateMachine`). Keep zero direct Phaser GameObject imports here so logic remains deterministic and Vitest-testable.
- `src/services/`: Strategy Pattern abstractions (`PlatformService` with `YouTubePlayablesAdapter` and `LocalMockAdapter`, `RewardService`, procedural `AudioService`, and typed `EventBus`). Keep ~40% of existing repository infrastructure intact.
- `src/entities/`: Pooled Phaser `World3D` mesh builders and fixed rubble pools (do not allocate or destroy meshes inside hot update loops; cap pooled debris chunks `<= 24`).
- `src/scenes/`: Thin Phaser rendering and 2D HUD/input orchestration (`BootScene`, `PreloadScene`, `MenuScene`, `ElevatorScene` mounting `World3D` diorama + drag joystick, `HudScene`, `ShopScene`).

## 3. Coding & Security Standards

- **TypeScript Strictness:** Enable `strict`, `noImplicitAny`, `strictNullChecks`, `noUnusedLocals`, `noUnusedParameters`, and `noUncheckedIndexedAccess`. Avoid `any` and unsafe casts. ESLint v9 is omitted by author decision; rely on `tsc --noEmit` + `vitest run` + `vite build`.
- **Security & Secrets:** Never commit `.env` files or credentials. Verify `.gitignore` excludes `.env`, `.env.*` (except `!.env*.example`), `node_modules/`, `dist/`, `graphify-out/`, `.graphify/`, and `.agents/skills/`.
- **YouTube Playables Compliance:** Include `<script src="https://www.youtube.com/game_api/v1"></script>` in `index.html` before the bundled entry script (required host SDK bridge; degrades to `LocalMockAdapter` offline or on `localhost`). Guard every `window.ytgame` access behind `PlatformService` (`typeof window.ytgame !== 'undefined' && Boolean(window.ytgame.IN_PLAYABLES_ENV)`). Trigger `firstFrameReady()` in `BootScene`, await `loadData()` before any `saveData()`, assert serialized save payload `<= 2048` bytes, and trigger `gameReady()` once `MenuScene` is interactive. Sync `isAudioEnabled()`, `onAudioEnabledChange`, `onPause`, and `onResume` cleanly.
- **Code Comments (`antislop-code`):** Write comments only to explain non-obvious invariants, math formulas, or platform quirks. Do not write narrating comments that restate the next line of code.
- **No Patch Scripts:** Edit source files directly instead of running external scripts that rewrite source or styles via string replacement.

## 4. MCP Execution & Tool Routing Profile

Always inspect connected MCP servers at session start and route tasks by tool purpose:

| Task Type | Primary Tool | Rule |
|---|---|---|
| Official syntax, SDK signatures, package configs | `context7` | Mandatory first stop for Vite, Phaser 4, TypeScript, and Vitest. Never guess SDK methods from memory. Read local `phaser4-core` and `world3d` skills before editing Phaser code. |
| Architecture, schemas, FSM transitions, multi-file refactors | `sequential-thinking` | Run at least 3 focused thinking steps before writing code. |
| Literal stack traces and obscure build/runtime errors | `exa` | Query the exact error message or minimal reproduction context for GitHub issues and fixes. |
| Unchosen third-party services outside `context7` | `parallel-search` + `exa` | Skip stack-comparison searches when the stack is already decided (Phaser, Vite, TS). |
| Live n8n workflows | `n8n` | Read-only inspection by default. Never execute, activate, deactivate, update, or delete live workflows without explicit user confirmation. |

### Local CLI Optimizers

- **RTK (`rtk`):** Prefix routine shell commands with `rtk` (for example, `rtk git status`) to compress terminal output. Rules live in `.agents/rules/antigravity-rtk-rules.md`.
- **Graphify (`graphify`):** Run locally only after core `src/` modules exist and pass build checks. Confirm `graphify-out/` and `.graphify/` remain ignored in `.gitignore` and never show up untracked in `rtk git status`.

### Chaining Protocols

- **Protocol A (New Feature / SDK Integration):** `context7` -> `sequential-thinking` (3+ steps) -> Write Code -> `vitest run` + `tsc --noEmit` + `npm run build`.
- **Protocol B (Breaking Bug / Build Failure):** `exa` (if trace is non-obvious) -> `sequential-thinking` -> Patch Code -> `vitest run` + `tsc --noEmit` + build check.
- **Protocol C (Open Tech Stack Selection):** `parallel-search` -> `exa` -> `sequential-thinking` (skip for pre-decided Phaser/Vite/TS stack).

## 5. Current Phase & Antislop Enforcement

- **Current Repository State:** **Spec v3 Pivot is locked in `docs/SPEC.md` and `BRAIN.md`**, awaiting user confirmation before modifying `src/` for **Phase A (`Floors 10` down to `6`)**. Current `src/` and `tests/` still contain the verified v2 stationary prototype untouched until Phase A begins.
- **Antislop Mode:** Mode 1 (DURING planning and execution). Enforce zero em dashes (R-02), WCAG AA contrast `>= 4.5:1` for normal text and `3:1` for large text (R-25), minimum `44x44px` physical CSS tap targets (`>= 88x88` logical units in `720x1280` `Phaser.Scale.FIT`, `>= 108x108` for `CLOSE DOOR [E]` and Phase B `DROP [Q]`, R-03), zero dead interactive controls (R-26), explicit loading/empty/error/WebGL-fallback/end states (R-27), and non-conflicting keyboard operation (`WASD`/Arrows, `E`/`Enter`, `Q`/`Space`, `Escape`, R-32).
- **Phase A / B Greybox Scope:** Phase A uses Phaser `4.3.0` `World3D` geometric primitives with high-contrast Brainrot Mascot-Horror silhouettes (bright mint/cyan/gold NPCs vs pitch-iron Tyrant) so gameplay feel can be playtested before Phase B escalations and Milestone 2 final art (`DESIGN.md`).

<!-- antislop:start -->
## antislop
Mode: Mode 1 (DURING planning and execution).
Visual Scope: Spec v3 Phase A uses intentional World3D geometric greybox primitives; full mascot-horror DESIGN.md is deferred to Milestone 2.
For UI, copy, accessibility, mobile layout, or code comments work, apply the installed Antislop skills:
- Core filter: `/Users/nomina/.gemini/config/plugins/antislop/skills/antislop/SKILL.md`
- UI / visual: `/Users/nomina/.gemini/config/plugins/antislop/skills/antislop-ui/SKILL.md`
- Copy & text: `/Users/nomina/.gemini/config/plugins/antislop/skills/antislop-copywriting/SKILL.md`
- People & contrast: `/Users/nomina/.gemini/config/plugins/antislop/skills/antislop-human/SKILL.md`
- Mobile / responsive: `/Users/nomina/.gemini/config/plugins/antislop/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `/Users/nomina/.gemini/config/plugins/antislop/skills/antislop-code/SKILL.md`
<!-- antislop:end -->
