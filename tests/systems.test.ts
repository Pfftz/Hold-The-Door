import { describe, expect, it } from 'vitest';
import { GAME_DATA, validateGameData } from '../src/data';
import { getUtf8ByteLength } from '../src/services/PlatformService';
import { AutoToolSystem } from '../src/systems/AutoToolSystem';
import { EconomyManager } from '../src/systems/EconomyManager';
import { ExtractionStateMachine } from '../src/systems/ExtractionStateMachine';
import { generateFloorBlueprint } from '../src/systems/FloorBlueprintGenerator';
import {
  isTileWalkable,
  resolveCircleGridMove,
  setTileAt,
} from '../src/systems/GridCollisionSystem';
import { ShoulderStackSystem } from '../src/systems/ShoulderStackSystem';
import { TyrantAiSystem } from '../src/systems/TyrantAiSystem';
import type { NpcEntityConfig, TileType, TyrantEntityConfig } from '../src/types/schema';

const NPC_CONFIGS = GAME_DATA.entities.filter(
  (e): e is NpcEntityConfig => e.role !== 'Monster_Tyrant',
);
const TYRANT_CONFIG = GAME_DATA.entities.find(
  (e): e is TyrantEntityConfig => e.role === 'Monster_Tyrant',
)!;
const BRACKET_1 = GAME_DATA.floorPacing[0]!;

describe('Spec v3 JSON Data & Economy Calibration', () => {
  it('passes runtime data validation cleanly', () => {
    expect(validateGameData(GAME_DATA)).toEqual([]);
  });

  it('matches cost(n) = 20 + 8n + n^2 with cumulative Lv0->10 = 845c', () => {
    const eco = new EconomyManager(GAME_DATA);
    let total = 0;
    for (let n = 0; n < 10; n++) {
      total += eco.getUpgradeCost(n);
    }
    expect(total).toBe(845);
    expect(eco.getUpgradeCost(0)).toBe(20);
    expect(eco.getUpgradeCost(9)).toBe(173);
  });

  it('evolves UPG_TOOL from Banana Launcher (Lv0-9) to Super Foam Blower (Lv10+)', () => {
    const eco = new EconomyManager(GAME_DATA);
    expect(eco.getActiveToolTier(0).name).toBe('Banana Launcher');
    expect(eco.getActiveToolTier(9).name).toBe('Banana Launcher');
    expect(eco.getActiveToolTier(10).name).toBe('Super Foam Blower');
    expect(eco.getActiveToolTier(12).clearsHazards).toBe(true);
  });

  it('auto-grants +1 Suit Plating on upgrade purchase and repairs +1 on floor clear', () => {
    const eco = new EconomyManager(GAME_DATA);
    eco.addCoins(500);
    expect(eco.purchaseUpgrade('UPG_SHIELD')).toBe(true);
    expect(eco.getMaxSuitPlating()).toBe(1);
    expect(eco.getCurrentSuitPlating()).toBe(1);
    expect(eco.consumeSuitPlating()).toBe(true);
    expect(eco.getCurrentSuitPlating()).toBe(0);
    eco.repairOneSuitPlatingOnFloorClear();
    expect(eco.getCurrentSuitPlating()).toBe(1);
  });
});

describe('GridCollisionSystem & Elevator Cab Rules (Adjustment #2)', () => {
  it('bars Tyrant from ELEVATOR_PAD and DOOR_GATE even when doors are open', () => {
    expect(isTileWalkable('ELEVATOR_PAD', 'PLAYER', true)).toBe(true);
    expect(isTileWalkable('ELEVATOR_PAD', 'PLAYER', false)).toBe(true);
    expect(isTileWalkable('ELEVATOR_PAD', 'TYRANT', true)).toBe(false);
    expect(isTileWalkable('ELEVATOR_PAD', 'TYRANT', false)).toBe(false);

    expect(isTileWalkable('DOOR_GATE', 'PLAYER', true)).toBe(true);
    expect(isTileWalkable('DOOR_GATE', 'PLAYER', false)).toBe(false);
    expect(isTileWalkable('DOOR_GATE', 'TYRANT', true)).toBe(false);
    expect(isTileWalkable('DOOR_GATE', 'TYRANT', false)).toBe(false);
  });

  it('slides smoothly along concrete corners without snagging', () => {
    const grid: TileType[][] = Array.from({ length: 6 }, () =>
      Array.from({ length: 6 }, () => 'FLOOR' as TileType),
    );
    setTileAt(grid, 3, 2, 'SOLID_CONCRETE');
    const moved = resolveCircleGridMove(grid, 2.55, 2.5, 0.8, 0.4, 0.35, 'PLAYER', true);
    expect(moved.x).toBeLessThanOrEqual(2.66);
    expect(moved.z).toBeGreaterThan(2.8);
  });
});

describe('FloorBlueprintGenerator (Floors 10..6)', () => {
  it('generates valid 28x28 blueprints with >= 2 BFS-verified return loops', () => {
    for (let floor = 10; floor >= 6; floor--) {
      const bp = generateFloorBlueprint(floor, BRACKET_1, NPC_CONFIGS, 40, 4242);
      expect(bp.size).toBe(28);
      expect(bp.loopsVerified).toBe(true);
      expect(bp.npcs.length).toBe(6);
      expect(bp.vaultChests.length).toBe(1);
      expect(bp.cablePath.length).toBeGreaterThan(4);
      expect(bp.roomCount).toBeGreaterThanOrEqual(8);
    }
  });
});

describe('ShoulderStackSystem', () => {
  it('enforces super-linear multipliers (1.0x, 1.5x, 2.5x, 4.0x), drag cap, and noise ring', () => {
    const stack = new ShoulderStackSystem(GAME_DATA.economy);
    const makeNpc = (i: number, coins = 25) => ({
      uid: `n${i}`,
      entityId: 'NPC_BAL_01',
      displayName: 'Ballerina',
      role: 'NPC_Normal' as const,
      coinReward: coins,
      isGolden: false,
      isMimic: false,
      colorHex: '#34D399',
    });

    expect(stack.getPayoutMultiplier(1)).toBe(1.0);
    expect(stack.getPayoutMultiplier(2)).toBe(1.5);
    expect(stack.getPayoutMultiplier(3)).toBe(2.5);
    expect(stack.getPayoutMultiplier(4)).toBe(4.0);
    expect(stack.getPayoutMultiplier(6)).toBe(4.0);

    expect(stack.getSpeedMultiplier(0)).toBe(1.0);
    expect(stack.getSpeedMultiplier(1)).toBeCloseTo(0.95);
    expect(stack.getSpeedMultiplier(3)).toBeCloseTo(0.85);
    expect(stack.getSpeedMultiplier(5)).toBeCloseTo(0.85);

    expect(stack.getNoiseRadiusTiles(0)).toBeCloseTo(3.5);
    expect(stack.getNoiseRadiusTiles(2)).toBeCloseTo(7.1);

    stack.pushNpc(makeNpc(1, 25), 4);
    stack.pushNpc(makeNpc(2, 25), 4);
    stack.pushNpc(makeNpc(3, 25), 4);
    stack.pushNpc(makeNpc(4, 60), 4);
    expect(stack.canPickUp(4)).toBe(false);

    const banked = stack.bankAll();
    expect(banked.baseCoins).toBe(135);
    expect(banked.multiplier).toBe(4.0);
    expect(banked.payoutCoins).toBe(540);
    expect(stack.getCount()).toBe(0);
  });
});

describe('TyrantAiSystem & AutoToolSystem', () => {
  it('completes 1.0s 3-beat drywall telegraph and creates permanent DRYWALL_RUBBLE shortcut', () => {
    const grid: TileType[][] = Array.from({ length: 10 }, () =>
      Array.from({ length: 10 }, () => 'FLOOR' as TileType),
    );
    for (let r = 0; r < 10; r++) {
      setTileAt(grid, 0, r, 'SOLID_CONCRETE');
      setTileAt(grid, 9, r, 'SOLID_CONCRETE');
      setTileAt(grid, 5, r, 'DRYWALL');
    }
    for (let c = 0; c < 10; c++) {
      setTileAt(grid, c, 0, 'SOLID_CONCRETE');
      setTileAt(grid, c, 9, 'SOLID_CONCRETE');
    }
    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    tyrant.spawn({ x: 4.5, z: 4.5 }, [], BRACKET_1);
    tyrant.awaken();

    const beats: number[] = [];
    let breached = false;
    for (let i = 0; i < 40; i++) {
      tyrant.update(0.05, grid, 9, 7.5, 4.5, 5, true, false, {
        onTelegraphBeat: (_c, _r, beat) => beats.push(beat),
        onWallBreached: () => {
          breached = true;
        },
      });
      if (breached) break;
    }
    expect(beats).toContain(1);
    expect(beats).toContain(2);
    expect(breached).toBe(true);
    expect(grid[4]?.[5]).toBe('DRYWALL_RUBBLE');
    expect(isTileWalkable(grid[4]![5]!, 'PLAYER', true)).toBe(true);
  });

  it('auto-fires Banana Launcher within range and staggers Tyrant for 1.5s', () => {
    const eco = new EconomyManager(GAME_DATA);
    const tool = new AutoToolSystem(eco);
    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    const grid: TileType[][] = Array.from({ length: 10 }, () =>
      Array.from({ length: 10 }, () => 'FLOOR' as TileType),
    );
    tyrant.spawn({ x: 5.5, z: 4.5 }, [], BRACKET_1);
    tyrant.awaken();

    const fired = tool.update(0.05, 3.0, 4.5, tyrant, grid, true);
    expect(fired?.toolId).toBe('TOOL_BANANA');
    expect(tyrant.state).toBe('STAGGERED');
    expect(tool.isReady()).toBe(false);
  });

  it('stops Tyrant outside DOOR_GATE when player stands on ELEVATOR_PAD', () => {
    const bp = generateFloorBlueprint(10, BRACKET_1, NPC_CONFIGS, 40, 999);
    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    tyrant.spawn({ x: 14.5, z: bp.doorGateRow - 2.5 }, [], BRACKET_1);
    tyrant.awaken();
    for (let i = 0; i < 60; i++) {
      tyrant.update(0.05, bp.grid, bp.doorGateRow, 14.5, bp.doorGateRow + 1.5, 5, true, false);
    }
    expect(tyrant.z).toBeLessThan(bp.doorGateRow);
  });
});

describe('ExtractionStateMachine (Adjustments #1 & #2 & Save Budget)', () => {
  it('enforces Suit Plating FIRST, then top-NPC knock-off, then BREACH_CRITICAL (Adjustment #1)', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
      runSeed: 555,
    });
    fsm.economy.setUpgradeLevelForTest('UPG_SHIELD', 1);
    fsm.economy.setUpgradeLevelForTest('UPG_CARRY', 1);
    fsm.stack.pushNpc(
      {
        uid: 'a',
        entityId: 'NPC_BAL_01',
        displayName: 'Ballerina',
        role: 'NPC_Normal',
        coinReward: 25,
        isGolden: false,
        isMimic: false,
        colorHex: '#34D399',
      },
      3,
    );

    // Swipe 1: Suit Plating absorbs FIRST; carried stack preserved intact.
    fsm.forceSwipeForTest();
    expect(fsm.economy.getCurrentSuitPlating()).toBe(0);
    expect(fsm.stack.getCount()).toBe(1);
    expect(fsm.getPlayerIFramesSec()).toBeCloseTo(1.0);

    // Swipe 2: 0 Plating, 1 carried NPC -> knocks off top NPC (still non-fatal).
    fsm.forceSwipeForTest();
    expect(fsm.stack.getCount()).toBe(0);
    expect(fsm.getState()).not.toBe('BREACH_CRITICAL');

    // Swipe 3: 0 Plating, 0 carried NPC -> triggers BREACH_CRITICAL.
    fsm.forceSwipeForTest();
    expect(fsm.getState()).toBe('BREACH_CRITICAL');
  });

  it('locks threshold against Tyrant swipes immediately on DOOR_CLOSING (Adjustment #2)', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
      runSeed: 123,
    });
    fsm.forcePullFuseForTest();
    fsm.warpToElevatorPadForQa();
    expect(fsm.canCloseDoor()).toBe(true);

    // Place Tyrant right at the outer DOOR_GATE edge within swipe range.
    fsm.tyrant.x = fsm.playerX;
    fsm.tyrant.z = fsm.getBlueprint().doorGateRow - 0.5;
    fsm.tyrant.state = 'PURSUING';

    expect(fsm.triggerCloseDoor()).toBe(true);
    expect(fsm.getState()).toBe('DOOR_CLOSING');

    for (let i = 0; i < 6; i++) {
      fsm.update(0.05, 0, 0);
    }
    expect(fsm.getState()).not.toBe('BREACH_CRITICAL');
    expect(fsm.getState()).not.toBe('GAME_OVER');
  });

  it('supports multi-trip pad banking without auto-ending and reaches Phase A VICTORY after Floor 6', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 6,
      targetVictoryFloor: 5,
      runSeed: 777,
    });
    fsm.forcePullFuseForTest();
    fsm.stack.pushNpc(
      {
        uid: 'x1',
        entityId: 'NPC_BAL_01',
        displayName: 'Ballerina',
        role: 'NPC_Normal',
        coinReward: 25,
        isGolden: false,
        isMimic: false,
        colorHex: '#34D399',
      },
      2,
    );
    fsm.warpToElevatorPadForQa();
    expect(fsm.economy.getCoins()).toBe(25);
    expect(fsm.getState()).toBe('EXTRACTION_UNLOCKED');

    expect(fsm.triggerCloseDoor()).toBe(true);
    for (let i = 0; i < 15; i++) {
      fsm.update(0.05, 0, 0);
    }
    expect(fsm.getState()).toBe('VICTORY');
    expect(fsm.getCurrentFloor()).toBe(5);
  });

  it('keeps RunSaveData v3 compact and strictly <= 2048 UTF-8 bytes', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
    });
    const save = fsm.buildSaveData(true);
    expect(save.schemaVersion).toBe(3);
    const bytes = getUtf8ByteLength(JSON.stringify({ schemaVersion: 3, bestScore: 99999, activeRun: save }));
    expect(bytes).toBeLessThanOrEqual(2048);
    expect(bytes).toBeLessThan(500);
  });
});
