import { describe, expect, it } from 'vitest';
import { GAME_DATA, validateGameData } from '../src/data';
import { getUtf8ByteLength } from '../src/services/PlatformService';
import { EconomyManager } from '../src/systems/EconomyManager';
import { ExtractionStateMachine } from '../src/systems/ExtractionStateMachine';
import { generateFloorBlueprint } from '../src/systems/FloorBlueprintGenerator';
import { GadgetSystem } from '../src/systems/GadgetSystem';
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

describe('Spec v3.1 Data & Economy Calibration', () => {
  it('passes runtime validation cleanly', () => {
    expect(validateGameData(GAME_DATA)).toEqual([]);
  });

  it('matches cost(n) = 20 + 8n + n^2 with cumulative Lv0->10 = 845c', () => {
    const eco = new EconomyManager(GAME_DATA);
    let total = 0;
    for (let n = 0; n < 10; n++) {
      total += eco.getUpgradeCost(n);
    }
    expect(total).toBe(845);
  });

  it('evolves UPG_TOOL from Noise Decoy (Lv0-9) to Flash-Decoy (Lv10+)', () => {
    const eco = new EconomyManager(GAME_DATA);
    expect(eco.getActiveToolTier(0).name).toBe('Noise Decoy');
    expect(eco.getActiveToolTier(9).name).toBe('Noise Decoy');
    expect(eco.getActiveToolTier(10).name).toBe('Flash-Decoy');
    expect(eco.getActiveToolTier(10).clearsHazards).toBe(true);
  });
});

describe('Procedural Floor Archetypes & 75%+ Destructible Interiors', () => {
  it('generates distinct procedural archetypes across Floors 10..6 with >= 75% destructibles and valid loops', () => {
    const archetypes = new Set<string>();
    for (let floor = 10; floor >= 6; floor--) {
      const bp = generateFloorBlueprint(floor, BRACKET_1, NPC_CONFIGS, 40, 2026);
      archetypes.add(bp.archetype);
      expect(bp.size).toBe(28);
      expect(bp.loopsVerified).toBe(true);
      expect(bp.destructibleInteriorRatio).toBeGreaterThanOrEqual(0.75);
      expect(bp.npcs.length).toBe(6);
      expect(bp.vaultChests.length).toBe(1);
    }
    expect(archetypes.size).toBe(4);
  });

  it('bars Tyrant from ELEVATOR_PAD and DOOR_GATE even when open (Adjustment #2)', () => {
    expect(isTileWalkable('ELEVATOR_PAD', 'PLAYER', true)).toBe(true);
    expect(isTileWalkable('ELEVATOR_PAD', 'TYRANT', true)).toBe(false);
    expect(isTileWalkable('DOOR_GATE', 'PLAYER', true)).toBe(true);
    expect(isTileWalkable('DOOR_GATE', 'TYRANT', true)).toBe(false);
  });

  it('allows player to vault over VAULT_DESK ONLY during Adrenaline Dash', () => {
    expect(isTileWalkable('VAULT_DESK', 'PLAYER', true, false)).toBe(false);
    expect(isTileWalkable('VAULT_DESK', 'PLAYER', true, true)).toBe(true);
    expect(isTileWalkable('VAULT_DESK', 'TYRANT', true, true)).toBe(false);

    const grid: TileType[][] = Array.from({ length: 6 }, () =>
      Array.from({ length: 6 }, () => 'FLOOR' as TileType),
    );
    setTileAt(grid, 2, 2, 'VAULT_DESK');
    const blocked = resolveCircleGridMove(grid, 1.5, 2.5, 1.2, 0, 0.35, 'PLAYER', true, false);
    const vaulted = resolveCircleGridMove(grid, 1.5, 2.5, 1.2, 0, 0.35, 'PLAYER', true, true);
    expect(blocked.x).toBeLessThan(2.0);
    expect(vaulted.x).toBeGreaterThan(2.4);
  });
});

describe('GadgetSystem (Adrenaline Dash/Vault + Manual Noise Decoy)', () => {
  it('consumes decoy charges, scales with UPG_TOOL, and refills on new floor', () => {
    const eco = new EconomyManager(GAME_DATA);
    const gadgets = new GadgetSystem(eco, GAME_DATA.economy);
    const grid: TileType[][] = Array.from({ length: 12 }, () =>
      Array.from({ length: 12 }, () => 'FLOOR' as TileType),
    );
    expect(gadgets.getMaxDecoyCharges()).toBe(2);
    const d1 = gadgets.triggerDecoy(4, 4, 0, grid, true);
    expect(d1).not.toBeNull();
    expect(gadgets.getDecoyCharges()).toBe(1);
    expect(gadgets.isDecoyReady()).toBe(false);

    gadgets.update(1.3);
    expect(gadgets.isDecoyReady()).toBe(true);

    eco.setUpgradeLevelForTest('UPG_TOOL', 8);
    gadgets.resetForFloor();
    expect(gadgets.getMaxDecoyCharges()).toBe(5);
    expect(gadgets.getDecoyCharges()).toBe(5);
  });

  it('throws backward at idle heading and stops at blocking tiles without spending unavailable charges', () => {
    const eco = new EconomyManager(GAME_DATA);
    const gadgets = new GadgetSystem(eco, GAME_DATA.economy);
    const grid: TileType[][] = Array.from({ length: 12 }, () =>
      Array.from({ length: 12 }, () => 'FLOOR' as TileType),
    );
    const idle = gadgets.triggerDecoy(5.5, 5.5, Math.PI / 4, grid, true);
    expect(idle).not.toBeNull();
    expect(idle!.x).toBeLessThan(5.5);
    expect(idle!.z).toBeLessThan(5.5);
    expect(gadgets.getDecoyCharges()).toBe(1);

    gadgets.update(1.3);
    grid[5]![4] = 'SOLID_CONCRETE';
    const stopped = gadgets.triggerDecoy(5.5, 5.5, Math.PI / 2, grid, true);
    expect(stopped).not.toBeNull();
    expect(stopped!.x).toBeLessThan(5.5);
    expect(stopped!.z).toBeCloseTo(5.5);
    expect(gadgets.getDecoyCharges()).toBe(0);
    expect(gadgets.triggerDecoy(5.5, 5.5, 0, grid, true)).toBeNull();
    expect(gadgets.getDecoyCharges()).toBe(0);
  });
  it('reduces Dash/Vault cooldown with UPG_SPEED', () => {
    const eco = new EconomyManager(GAME_DATA);
    const gadgets = new GadgetSystem(eco, GAME_DATA.economy);
    const baseCd = gadgets.getEffectiveDashMaxCooldownSec();
    eco.setUpgradeLevelForTest('UPG_SPEED', 4);
    expect(gadgets.getEffectiveDashMaxCooldownSec()).toBeLessThan(baseCd);
    expect(gadgets.triggerDash()).toBe(true);
    expect(gadgets.isDashing()).toBe(true);
    expect(gadgets.isDashReady()).toBe(false);
  });
});

describe('Unpredictable Stalker AI (Decoy, Lunge, Glass/Door Smash)', () => {
  it('redirects aggressively toward active Manual Noise Decoy', () => {
    const grid: TileType[][] = Array.from({ length: 14 }, () =>
      Array.from({ length: 14 }, () => 'FLOOR' as TileType),
    );
    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    tyrant.spawn({ x: 3.5, z: 3.5 }, [], BRACKET_1);
    tyrant.awaken();

    const decoy = {
      x: 10.5,
      z: 3.5,
      remainingSec: 3.5,
      durationSec: 3.5,
      lureRadiusTiles: 10.5,
      pingTimerSec: 0.5,
      clearsHazards: false,
      blindSec: 0,
    };
    tyrant.update(0.05, grid, 13, 3.5, 10.5, 0, 0, 3.0, true, false, decoy, false);
    expect(tyrant.state).toBe('INVESTIGATE_DECOY');
    expect(tyrant.x).toBeGreaterThan(3.5);
  });

  it('triggers Hallway Lunge windup -> lunge along clear sightline', () => {
    const grid: TileType[][] = Array.from({ length: 16 }, () =>
      Array.from({ length: 16 }, () => 'FLOOR' as TileType),
    );
    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    tyrant.spawn({ x: 2.5, z: 5.5 }, [], BRACKET_1);
    tyrant.awaken();

    let sawWindup = false;
    for (let i = 0; i < 65; i++) {
      tyrant.update(0.05, grid, 15, 11.5, 5.5, 0, 0, 3.0, true, true, null, false, {
        onLungeWindup: () => {
          sawWindup = true;
        },
      });
      if (tyrant.state === 'LUNGING') break;
    }
    expect(sawWindup).toBe(true);
    expect(tyrant.state).toBe('LUNGING');
  });

  it('smashes slammed SEC_DOOR_CLOSED into DRYWALL_RUBBLE after 1.4s door-rip telegraph', () => {
    const grid: TileType[][] = Array.from({ length: 10 }, () =>
      Array.from({ length: 10 }, () => 'FLOOR' as TileType),
    );
    for (let r = 0; r < 10; r++) {
      setTileAt(grid, 0, r, 'SOLID_CONCRETE');
      setTileAt(grid, 9, r, 'SOLID_CONCRETE');
      setTileAt(grid, 5, r, 'SOLID_CONCRETE');
    }
    for (let c = 0; c < 10; c++) {
      setTileAt(grid, c, 0, 'SOLID_CONCRETE');
      setTileAt(grid, c, 9, 'SOLID_CONCRETE');
    }
    setTileAt(grid, 5, 4, 'SEC_DOOR_CLOSED');

    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    tyrant.spawn({ x: 4.4, z: 4.5 }, [], BRACKET_1);
    tyrant.awaken();

    let prevBreached: TileType | null = null;
    for (let i = 0; i < 45; i++) {
      tyrant.update(0.05, grid, 9, 7.5, 4.5, 0, 0, 3.0, true, true, null, false, {
        onWallBreached: (_c, _r, _x, _z, prev) => {
          prevBreached = prev;
        },
      });
      if (prevBreached) break;
    }
    expect(prevBreached).toBe('SEC_DOOR_CLOSED');
    expect(grid[4]?.[5]).toBe('DRYWALL_RUBBLE');
    expect(tyrant.getLastLoudPing()).not.toBeNull();
  });

  it('stops Tyrant outside DOOR_GATE when player stands on ELEVATOR_PAD', () => {
    const bp = generateFloorBlueprint(10, BRACKET_1, NPC_CONFIGS, 40, 999);
    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    tyrant.spawn({ x: 14.5, z: bp.doorGateRow - 2.5 }, [], BRACKET_1);
    tyrant.awaken();
    for (let i = 0; i < 60; i++) {
      tyrant.update(0.05, bp.grid, bp.doorGateRow, 14.5, bp.doorGateRow + 1.5, 0, 0, 3.0, true, true, null, false);
    }
    expect(tyrant.z).toBeLessThan(bp.doorGateRow);
  });
});

describe('ExtractionStateMachine (Power Outage, Adjustments #1 & #2, Save Budget)', () => {
  it('rescues arriving crawler only from the front cab row and banks through delivery logic', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 903 });
    fsm.economy.setUpgradeLevelForTest('UPG_SHIELD', 2);
    fsm.economy.consumeSuitPlating();
    fsm.stack.pushNpc({ uid: 'crawl-front', entityId: 'NPC_BAL_01', displayName: 'Ballerina', role: 'NPC_Normal', coinReward: 25, isGolden: false, isMimic: false, colorHex: '#34D399' }, 3);
    fsm.forceSwipeForTest();
    fsm.forcePullFuseForTest();
    const gate = fsm.getBlueprint().doorGateRow;
    fsm.playerX = fsm.getBlueprint().elevatorSpawn.x;
    fsm.playerZ = gate + 1.5;
    fsm.update(0.01, 0, 0);
    expect(fsm.getCrawlingNpcs()).toHaveLength(0);
    expect(fsm.getBankedNpcsThisFloor()).toBe(1);
    expect(fsm.economy.getCoins()).toBe(25);
    expect(fsm.economy.getCurrentSuitPlating()).toBe(1);
  });

  it('does not bank a crawler from the back row of the elevator', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 904 });
    fsm.stack.pushNpc({ uid: 'crawl-back', entityId: 'NPC_BAL_01', displayName: 'Ballerina', role: 'NPC_Normal', coinReward: 25, isGolden: false, isMimic: false, colorHex: '#34D399' }, 3);
    fsm.forceSwipeForTest();
    fsm.forcePullFuseForTest();
    const crawler = fsm.getCrawlingNpcs()[0]!;
    crawler.z = fsm.getBlueprint().doorGateRow + 1.5;
    fsm.playerZ = fsm.getBlueprint().doorGateRow + 2.5;
    fsm.update(0.01, 0, 0);
    expect(fsm.getCrawlingNpcs()).toHaveLength(1);
    expect(fsm.getBankedNpcsThisFloor()).toBe(0);
  });

  it('does not let a pursuing Stalker swipe through the rear elevator row', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 906 });
    fsm.forcePullFuseForTest();
    const gate = fsm.getBlueprint().doorGateRow;
    fsm.playerX = fsm.getBlueprint().elevatorSpawn.x;
    fsm.playerZ = gate + 2.5;
    fsm.tyrant.x = fsm.playerX;
    fsm.tyrant.z = gate - 0.2;
    fsm.tyrant.state = 'PURSUING';
    fsm.update(0.01, 0, 0);
    expect(fsm.getState()).not.toBe('BREACH_CRITICAL');
  });

  it('snatches an eligible crawler by direct contact before front-row rescue', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 907 });
    fsm.economy.setUpgradeLevelForTest('UPG_SHIELD', 1);
    fsm.economy.consumeSuitPlating();
    fsm.stack.pushNpc({ uid: 'crawl-contact', entityId: 'NPC_BAL_01', displayName: 'Ballerina', role: 'NPC_Normal', coinReward: 25, isGolden: false, isMimic: false, colorHex: '#34D399' }, 3);
    fsm.forceSwipeForTest();
    fsm.forcePullFuseForTest();
    const crawler = fsm.getCrawlingNpcs()[0]!;
    const gate = fsm.getBlueprint().doorGateRow;
    crawler.x = 14.5;
    crawler.z = gate + 0.62;
    crawler.ageSec = 1;
    fsm.playerX = 14.5;
    fsm.playerZ = gate + 2.5;
    fsm.tyrant.x = 14.5;
    fsm.tyrant.z = gate + 0.7;
    fsm.tyrant.state = 'PURSUING';
    fsm.update(0.01, 0, 0);
    expect(fsm.getCrawlingNpcs()).toHaveLength(0);
    expect(fsm.getBankedNpcsThisFloor()).toBe(0);
  });

  it('publishes the dislodged survivor as a timed crawler', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 902 });
    fsm.stack.pushNpc({ uid: 'crawl-1', entityId: 'NPC_BAL_01', displayName: 'Ballerina', role: 'NPC_Normal', coinReward: 25, isGolden: false, isMimic: false, colorHex: '#34D399' }, 3);
    fsm.forceSwipeForTest();
    expect(fsm.getCrawlingNpcs()).toEqual([expect.objectContaining({ npc: expect.objectContaining({ uid: 'crawl-1' }), remainingSec: 7 })]);
  });

  it('triggers Power Outage when Ring 2 Fuse is pulled', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
      runSeed: 321,
    });
    expect(fsm.isPowerOutage()).toBe(false);
    fsm.forcePullFuseForTest();
    expect(fsm.isPowerOutage()).toBe(true);
    expect(fsm.isFuseUnlocked()).toBe(true);
    expect(fsm.getState()).toBe('EXTRACTION_UNLOCKED');
  });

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

    fsm.forceSwipeForTest();
    expect(fsm.economy.getCurrentSuitPlating()).toBe(0);
    expect(fsm.stack.getCount()).toBe(1);

    fsm.forceSwipeForTest();
    expect(fsm.stack.getCount()).toBe(0);
    expect(fsm.getState()).not.toBe('BREACH_CRITICAL');

    fsm.forceSwipeForTest();
    expect(fsm.getState()).toBe('BREACH_CRITICAL');
  });

  it('repairs one suit plate on the first delivered survivor, not floor settlement', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 123 });
    fsm.economy.setUpgradeLevelForTest('UPG_SHIELD', 2);
    fsm.economy.consumeSuitPlating();
    const survivor = fsm.getRemainingNpcs()[0]!;
    fsm.stack.pushNpc({ uid: survivor.uid, entityId: survivor.entityId, displayName: survivor.displayName, role: survivor.role, coinReward: survivor.coinReward, isGolden: survivor.isGolden, isMimic: survivor.isMimic, colorHex: survivor.colorHex }, fsm.economy.getCarryCap());
    fsm.forcePullFuseForTest();
    fsm.warpToElevatorPadForQa();
    expect(fsm.economy.getCurrentSuitPlating()).toBe(2);
    expect(fsm.getBankedNpcsThisFloor()).toBe(1);
    fsm.forceSwipeForTest();
    expect(fsm.economy.getCurrentSuitPlating()).toBe(1);
  });

  it('spends the plating repair opportunity on first bank even at cap', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 124 });
    fsm.economy.setUpgradeLevelForTest('UPG_SHIELD', 1);
    fsm.stack.pushNpc({ uid: 'a', entityId: 'NPC_BAL_01', displayName: 'Ballerina', role: 'NPC_Normal', coinReward: 25, isGolden: false, isMimic: false, colorHex: '#34D399' }, fsm.economy.getCarryCap());
    fsm.forcePullFuseForTest();
    fsm.warpToElevatorPadForQa();
    expect(fsm.economy.getCurrentSuitPlating()).toBe(1);
    fsm.economy.consumeSuitPlating();
    fsm.stack.pushNpc({ uid: 'b', entityId: 'NPC_BAL_01', displayName: 'Ballerina', role: 'NPC_Normal', coinReward: 25, isGolden: false, isMimic: false, colorHex: '#34D399' }, fsm.economy.getCarryCap());
    fsm.warpToElevatorPadForQa();
    expect(fsm.economy.getCurrentSuitPlating()).toBe(0);
  });

  it('does not repair plating on an empty floor clear', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, { startFloor: 10, targetVictoryFloor: 5, runSeed: 125 });
    fsm.economy.setUpgradeLevelForTest('UPG_SHIELD', 2);
    fsm.economy.consumeSuitPlating();
    fsm.forcePullFuseForTest();
    fsm.warpToElevatorPadForQa();
    expect(fsm.triggerCloseDoor()).toBe(true);
    for (let i = 0; i < 10; i++) fsm.update(0.05, 0, 0);
    expect(fsm.economy.getCurrentSuitPlating()).toBe(1);
  });

  it('locks threshold against Tyrant swipes immediately on DOOR_CLOSING (Adjustment #2)', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
      runSeed: 123,
    });
    fsm.forcePullFuseForTest();
    fsm.warpToElevatorPadForQa();
    fsm.tyrant.x = fsm.playerX;
    fsm.tyrant.z = fsm.getBlueprint().doorGateRow - 0.5;
    fsm.tyrant.state = 'PURSUING';

    expect(fsm.triggerCloseDoor()).toBe(true);
    for (let i = 0; i < 6; i++) {
      fsm.update(0.05, 0, 0);
    }
    expect(fsm.getState()).not.toBe('BREACH_CRITICAL');
    expect(fsm.getState()).not.toBe('GAME_OVER');
  });

  it('calculates super-linear shoulder stack multipliers and stays <= 2048B save budget', () => {
    const stack = new ShoulderStackSystem(GAME_DATA.economy);
    expect(stack.getPayoutMultiplier(1)).toBe(1.0);
    expect(stack.getPayoutMultiplier(2)).toBe(1.5);
    expect(stack.getPayoutMultiplier(3)).toBe(2.5);
    expect(stack.getPayoutMultiplier(4)).toBe(4.0);

    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
      runSeed: 111,
    });
    const bytes = getUtf8ByteLength(
      JSON.stringify({ schemaVersion: 3, bestScore: 99999, activeRun: fsm.buildSaveData(true) }),
    );
    expect(bytes).toBeLessThanOrEqual(2048);
  });
});
