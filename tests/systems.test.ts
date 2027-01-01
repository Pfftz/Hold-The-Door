import { describe, expect, it } from 'vitest';
import { GAME_DATA, validateGameData } from '../src/data';
import { getUtf8ByteLength } from '../src/services/PlatformService';
import { EconomyManager } from '../src/systems/EconomyManager';
import { ExtractionStateMachine } from '../src/systems/ExtractionStateMachine';
import {
  generateFloorBlueprint,
  pickStageShapeForFloor,
  stampLiftOnEdge,
} from '../src/systems/FloorBlueprintGenerator';
import { GadgetSystem } from '../src/systems/GadgetSystem';
import {
  findGridPath,
  getTileAt,
  hasLineOfSight,
  isCellWalkableWithLifts,
  isDestructibleByTyrant,
  isTileInLift,
  isTileInList,
  isTileWalkable,
  resolveCircleGridMove,
  setTileAt,
} from '../src/systems/GridCollisionSystem';
import { ShoulderStackSystem } from '../src/systems/ShoulderStackSystem';
import { TyrantAiSystem } from '../src/systems/TyrantAiSystem';
import type {
  LiftEdge,
  LiftSpec,
  NpcEntityConfig,
  StageShape,
  TileType,
  TyrantEntityConfig,
} from '../src/types/schema';

const NPC_CONFIGS = GAME_DATA.entities.filter(
  (e): e is NpcEntityConfig => e.role !== 'Monster_Tyrant',
);
const TYRANT_CONFIG = GAME_DATA.entities.find(
  (e): e is TyrantEntityConfig => e.role === 'Monster_Tyrant',
)!;
const BRACKET_1 = GAME_DATA.floorPacing[0]!;
const BRACKET_2 = GAME_DATA.floorPacing[1]!;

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

  it('treats VOID as non-walkable (even while vaulting), indestructible, and LOS-blocking', () => {
    expect(isTileWalkable('VOID', 'PLAYER', true, false)).toBe(false);
    expect(isTileWalkable('VOID', 'PLAYER', true, true)).toBe(false);
    expect(isTileWalkable('VOID', 'TYRANT', true, false)).toBe(false);
    expect(isTileWalkable('VOID', 'TYRANT', true, true)).toBe(false);
    expect(isDestructibleByTyrant('VOID')).toBe(false);

    const grid: TileType[][] = Array.from({ length: 6 }, () =>
      Array.from({ length: 6 }, () => 'FLOOR' as TileType),
    );
    setTileAt(grid, 2, 2, 'VOID');

    expect(hasLineOfSight(grid, 0.5, 2.5, 4.5, 2.5, true)).toBe(false);
    expect(hasLineOfSight(grid, 0.5, 2.5, 4.5, 2.5, false)).toBe(false);

    const playerMove = resolveCircleGridMove(grid, 1.5, 2.5, 1.5, 0, 0.35, 'PLAYER', true, true);
    const tyrantMove = resolveCircleGridMove(grid, 1.5, 2.5, 1.5, 0, 0.35, 'TYRANT', true, true);
    expect(playerMove.x).toBeLessThan(2.0);
    expect(tyrantMove.x).toBeLessThan(2.0);
  });

  it('enforces lift-aware walkability for entryLift and exitLift via isTileInList/isTileInLift', () => {
    const entryLift: LiftSpec = {
      edge: 'W',
      spawn: { x: 1.5, z: 2.5 },
      padTiles: [{ col: 1, row: 2 }],
      doorGateTiles: [{ col: 2, row: 2 }],
      lobbyAnchor: { col: 3, row: 2 },
    };
    const exitLift: LiftSpec = {
      edge: 'E',
      spawn: { x: 6.5, z: 2.5 },
      padTiles: [{ col: 6, row: 2 }],
      doorGateTiles: [{ col: 5, row: 2 }],
      lobbyAnchor: { col: 4, row: 2 },
    };

    expect(isTileInList(1, 2, entryLift.padTiles)).toBe(true);
    expect(isTileInList(2, 2, entryLift.padTiles)).toBe(false);
    expect(isTileInList(0, 0, [])).toBe(false);
    expect(isTileInLift(1, 2, entryLift)).toBe(true);
    expect(isTileInLift(2, 2, entryLift)).toBe(true);
    expect(isTileInLift(3, 2, entryLift)).toBe(false);

    // Tyrant is barred from all padTiles and doorGateTiles of both lifts even on FLOOR/open gate.
    for (const tile of ['FLOOR', 'ELEVATOR_PAD', 'DOOR_GATE'] as TileType[]) {
      expect(
        isCellWalkableWithLifts(tile, 1, 2, 'TYRANT', true, false, {
          entryLift,
          exitLift,
          entryLiftLocked: false,
          fuseUnlocked: true,
        }),
      ).toBe(false);
      expect(
        isCellWalkableWithLifts(tile, 2, 2, 'TYRANT', true, false, {
          entryLift,
          exitLift,
          entryLiftLocked: false,
          fuseUnlocked: true,
        }),
      ).toBe(false);
      expect(
        isCellWalkableWithLifts(tile, 5, 2, 'TYRANT', true, false, {
          entryLift,
          exitLift,
          entryLiftLocked: false,
          fuseUnlocked: true,
        }),
      ).toBe(false);
      expect(
        isCellWalkableWithLifts(tile, 6, 2, 'TYRANT', true, false, {
          entryLift,
          exitLift,
          entryLiftLocked: false,
          fuseUnlocked: true,
        }),
      ).toBe(false);
    }

    // Player may cross exitLift.doorGateTiles ONLY after fuseUnlocked === true.
    expect(
      isCellWalkableWithLifts('DOOR_GATE', 5, 2, 'PLAYER', true, false, {
        entryLift,
        exitLift,
        entryLiftLocked: true,
        fuseUnlocked: false,
      }),
    ).toBe(false);
    expect(
      isCellWalkableWithLifts('DOOR_GATE', 5, 2, 'PLAYER', false, false, {
        entryLift,
        exitLift,
        entryLiftLocked: true,
        fuseUnlocked: true,
      }),
    ).toBe(true);

    // Player may cross entryLift.doorGateTiles while not left; locked permanently after leaving.
    expect(
      isCellWalkableWithLifts('DOOR_GATE', 2, 2, 'PLAYER', false, false, {
        entryLift,
        exitLift,
        entryLiftLocked: false,
        fuseUnlocked: false,
      }),
    ).toBe(true);
    expect(
      isCellWalkableWithLifts('DOOR_GATE', 2, 2, 'PLAYER', true, false, {
        entryLift,
        exitLift,
        entryLiftLocked: true,
        fuseUnlocked: true,
      }),
    ).toBe(false);

    // Player can stand on lift pads when tile is ELEVATOR_PAD or FLOOR, never VOID.
    expect(
      isCellWalkableWithLifts('ELEVATOR_PAD', 1, 2, 'PLAYER', false, false, {
        entryLift,
        exitLift,
        entryLiftLocked: true,
        fuseUnlocked: false,
      }),
    ).toBe(true);
    expect(
      isCellWalkableWithLifts('VOID', 1, 2, 'PLAYER', true, true, {
        entryLift,
        exitLift,
        entryLiftLocked: false,
        fuseUnlocked: true,
      }),
    ).toBe(false);

    // Movement and pathfinding honor liftContext.
    const grid: TileType[][] = Array.from({ length: 5 }, () =>
      Array.from({ length: 8 }, () => 'FLOOR' as TileType),
    );
    setTileAt(grid, 1, 2, 'ELEVATOR_PAD');
    setTileAt(grid, 2, 2, 'DOOR_GATE');
    setTileAt(grid, 5, 2, 'DOOR_GATE');
    setTileAt(grid, 6, 2, 'ELEVATOR_PAD');

    const blockedExit = resolveCircleGridMove(grid, 4.5, 2.5, 1.5, 0, 0.35, 'PLAYER', true, false, {
      entryLift,
      exitLift,
      entryLiftLocked: true,
      fuseUnlocked: false,
    });
    const openExit = resolveCircleGridMove(grid, 4.5, 2.5, 1.5, 0, 0.35, 'PLAYER', false, false, {
      entryLift,
      exitLift,
      entryLiftLocked: true,
      fuseUnlocked: true,
    });
    expect(blockedExit.x).toBeLessThan(5.0);
    expect(openExit.x).toBeGreaterThan(5.4);

    const lockedEntry = resolveCircleGridMove(grid, 3.5, 2.5, -1.5, 0, 0.35, 'PLAYER', true, false, {
      entryLift,
      exitLift,
      entryLiftLocked: true,
      fuseUnlocked: true,
    });
    expect(lockedEntry.x).toBeGreaterThan(3.0);

    const tyrantPath = findGridPath(
      grid,
      { col: 4, row: 2 },
      { col: 6, row: 2 },
      {
        actor: 'TYRANT',
        doorGateOpen: true,
        liftContext: {
          entryLift,
          exitLift,
          entryLiftLocked: false,
          fuseUnlocked: true,
        },
      },
    );
    expect(tyrantPath).toBeNull();
  });

  it('permutes StageShape per run with no consecutive repeats and covers all 5 shapes', () => {
    const expectedShapes = new Set<StageShape>([
      'RECT',
      'L_SHAPE',
      'ZIGZAG',
      'H_WINGS',
      'U_COURTYARD',
    ]);
    for (let seed = 1; seed <= 10; seed++) {
      const seen = new Set<StageShape>();
      let prev: StageShape | null = null;
      for (let floor = 10; floor >= 6; floor--) {
        const shape = pickStageShapeForFloor(floor, seed * 37);
        expect(shape).not.toBe(prev);
        prev = shape;
        seen.add(shape);
      }
      expect(seen).toEqual(expectedShapes);
    }
  });

  it('stamps lifts on N/S/E/W avoiding VOID without hardcoding centerCol', () => {
    const size = 28;
    const makeGrid = (): TileType[][] => {
      const g: TileType[][] = Array.from({ length: size }, () =>
        Array.from({ length: size }, () => 'FLOOR' as TileType),
      );
      // Put perimeter concrete and block center on all 4 edges with VOID.
      for (let i = 0; i < size; i++) {
        setTileAt(g, i, 0, 'SOLID_CONCRETE');
        setTileAt(g, i, size - 1, 'SOLID_CONCRETE');
        setTileAt(g, 0, i, 'SOLID_CONCRETE');
        setTileAt(g, size - 1, i, 'SOLID_CONCRETE');
      }
      for (let i = 10; i <= 17; i++) {
        setTileAt(g, i, 0, 'VOID');
        setTileAt(g, i, 1, 'VOID');
        setTileAt(g, i, size - 1, 'VOID');
        setTileAt(g, i, size - 2, 'VOID');
        setTileAt(g, 0, i, 'VOID');
        setTileAt(g, 1, i, 'VOID');
        setTileAt(g, size - 1, i, 'VOID');
        setTileAt(g, size - 2, i, 'VOID');
      }
      return g;
    };

    const assertLiftSealed = (grid: TileType[][], lift: LiftSpec) => {
      expect(lift.padTiles).toHaveLength(6);
      expect(lift.doorGateTiles).toHaveLength(3);
      for (const p of lift.padTiles) {
        expect(getTileAt(grid, p.col, p.row)).toBe('ELEVATOR_PAD');
      }
      for (const g of lift.doorGateTiles) {
        expect(getTileAt(grid, g.col, g.row)).toBe('DOOR_GATE');
      }
      expect(getTileAt(grid, lift.lobbyAnchor.col, lift.lobbyAnchor.row)).toBe('FLOOR');

      const centerGate = lift.doorGateTiles[1]!;
      const expectedLobby =
        lift.edge === 'N'
          ? { col: centerGate.col, row: centerGate.row + 1 }
          : lift.edge === 'S'
            ? { col: centerGate.col, row: centerGate.row - 1 }
            : lift.edge === 'W'
              ? { col: centerGate.col + 1, row: centerGate.row }
              : { col: centerGate.col - 1, row: centerGate.row };
      expect(lift.lobbyAnchor).toEqual(expectedLobby);

      // Every non-pad, non-gate, non-lobby neighbor of any pad tile must be SOLID_CONCRETE.
      for (const p of lift.padTiles) {
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nc = p.col + dc;
          const nr = p.row + dr;
          if (isTileInLift(nc, nr, lift)) continue;
          expect(getTileAt(grid, nc, nr)).toBe('SOLID_CONCRETE');
        }
      }
    };

    for (const edge of ['N', 'S', 'E', 'W'] as LiftEdge[]) {
      const grid = makeGrid();
      const lift = stampLiftOnEdge(grid, edge, 0);
      assertLiftSealed(grid, lift);
      // Must have shifted away from blocked center (col/row 14).
      const centerGate = lift.doorGateTiles[1]!;
      const anchorCoord = edge === 'N' || edge === 'S' ? centerGate.col : centerGate.row;
      expect(anchorCoord < 10 || anchorCoord > 17).toBe(true);
    }
  });

  it('satisfies perimeter sealing, dual-lift geometry, distances, and tyrant LOS invariants across 25+ seeds', () => {
    const shapesSeen = new Set<StageShape>();
    const assertLiftValid = (grid: TileType[][], lift: LiftSpec) => {
      expect(lift.padTiles).toHaveLength(6);
      expect(lift.doorGateTiles).toHaveLength(3);
      for (const p of lift.padTiles) {
        expect(getTileAt(grid, p.col, p.row)).toBe('ELEVATOR_PAD');
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nc = p.col + dc;
          const nr = p.row + dr;
          if (isTileInLift(nc, nr, lift)) continue;
          expect(getTileAt(grid, nc, nr)).toBe('SOLID_CONCRETE');
        }
      }
      const centerGate = lift.doorGateTiles[1]!;
      const outX = Math.sign(lift.lobbyAnchor.col - centerGate.col);
      const outZ = Math.sign(lift.lobbyAnchor.row - centerGate.row);
      for (const g of lift.doorGateTiles) {
        expect(getTileAt(grid, g.col, g.row)).toBe('DOOR_GATE');
        const frontCol = g.col + outX;
        const frontRow = g.row + outZ;
        expect(getTileAt(grid, frontCol, frontRow)).toBe('FLOOR');
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nc = g.col + dc;
          const nr = g.row + dr;
          if (isTileInLift(nc, nr, lift)) continue;
          if (nc === frontCol && nr === frontRow) continue;
          expect(getTileAt(grid, nc, nr)).toBe('SOLID_CONCRETE');
        }
      }
      expect(getTileAt(grid, lift.lobbyAnchor.col, lift.lobbyAnchor.row)).toBe('FLOOR');
      const beyondTile = getTileAt(
        grid,
        lift.lobbyAnchor.col + outX * 2,
        lift.lobbyAnchor.row + outZ * 2,
      );
      expect(beyondTile).not.toBe('VOID');
      expect(beyondTile).not.toBe('SOLID_CONCRETE');
      const distGateToLobby =
        Math.abs(centerGate.col - lift.lobbyAnchor.col) +
        Math.abs(centerGate.row - lift.lobbyAnchor.row);
      expect(distGateToLobby).toBe(1);
    };

    for (let s = 1; s <= 25; s++) {
      const floor = 10 - (s % 5);
      const seed = s * 97 + 13;
      const bp = generateFloorBlueprint(floor, BRACKET_1, NPC_CONFIGS, 40, seed);
      shapesSeen.add(bp.stageShape);

      // Every walkable/interior tile adjacent to VOID or border must be sealed with SOLID_CONCRETE.
      for (let r = 0; r < bp.size; r++) {
        for (let c = 0; c < bp.size; c++) {
          const t = getTileAt(bp.grid, c, r);
          if (
            t === 'VOID' ||
            t === 'SOLID_CONCRETE' ||
            t === 'ELEVATOR_PAD' ||
            t === 'DOOR_GATE'
          ) {
            continue;
          }
          expect(c).toBeGreaterThan(0);
          expect(c).toBeLessThan(bp.size - 1);
          expect(r).toBeGreaterThan(0);
          expect(r).toBeLessThan(bp.size - 1);
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              expect(getTileAt(bp.grid, c + dc, r + dr)).not.toBe('VOID');
            }
          }
        }
      }

      assertLiftValid(bp.grid, bp.entryLift);
      assertLiftValid(bp.grid, bp.exitLift);
      expect(bp.entryLift.edge).not.toBe(bp.exitLift.edge);

      const liftDist =
        Math.abs(bp.entryLift.lobbyAnchor.col - bp.exitLift.lobbyAnchor.col) +
        Math.abs(bp.entryLift.lobbyAnchor.row - bp.exitLift.lobbyAnchor.row);
      expect(liftDist).toBeGreaterThanOrEqual(12);

      const fuseCell = { col: Math.floor(bp.fusePos.x), row: Math.floor(bp.fusePos.z) };
      const exitFuseDist =
        Math.abs(bp.exitLift.lobbyAnchor.col - fuseCell.col) +
        Math.abs(bp.exitLift.lobbyAnchor.row - fuseCell.row);
      expect(exitFuseDist).toBeGreaterThanOrEqual(8);

      const tyrantCell = { col: Math.floor(bp.tyrantSpawn.x), row: Math.floor(bp.tyrantSpawn.z) };
      const tyrantEntryDist =
        Math.abs(tyrantCell.col - bp.entryLift.lobbyAnchor.col) +
        Math.abs(tyrantCell.row - bp.entryLift.lobbyAnchor.row);
      expect(tyrantEntryDist).toBeGreaterThanOrEqual(9);
      expect(
        hasLineOfSight(
          bp.grid,
          bp.tyrantSpawn.x,
          bp.tyrantSpawn.z,
          bp.entryLift.lobbyAnchor.col + 0.5,
          bp.entryLift.lobbyAnchor.row + 0.5,
          true,
        ),
      ).toBe(false);

      expect(bp.loopsVerified).toBe(true);
    }

    expect(shapesSeen.size).toBe(5);
  });

  it('verifies cable paths, strict >=2 independent return loops, non-chokepoint trap spawns, and Bracket 2 mimics/hazards across 25 seeds', () => {
    const isInteriorWalkable = (t: TileType): boolean =>
      t === 'FLOOR' ||
      t === 'DRYWALL_RUBBLE' ||
      t === 'SEC_DOOR_OPEN' ||
      t === 'HAZARD_FIRE' ||
      t === 'HAZARD_STEAM';

    const assertContiguousInteriorPath = (
      grid: TileType[][],
      path: Array<{ col: number; row: number }>,
      start: { col: number; row: number },
      goal: { col: number; row: number },
    ) => {
      expect(path.length).toBeGreaterThanOrEqual(2);
      expect(path[0]).toEqual(start);
      expect(path[path.length - 1]).toEqual(goal);
      for (let i = 0; i < path.length; i++) {
        const cell = path[i]!;
        const tile = getTileAt(grid, cell.col, cell.row);
        expect(isInteriorWalkable(tile)).toBe(true);
        expect(tile).not.toBe('VOID');
        expect(tile).not.toBe('SOLID_CONCRETE');
        if (i > 0) {
          const prev = path[i - 1]!;
          const step = Math.abs(cell.col - prev.col) + Math.abs(cell.row - prev.row);
          expect(step).toBe(1);
        }
      }
    };

    const assertTrapsValid = (
      bp: ReturnType<typeof generateFloorBlueprint>,
      minCount: number,
      maxCount: number,
    ) => {
      expect(bp.traps.length).toBeGreaterThanOrEqual(minCount);
      expect(bp.traps.length).toBeLessThanOrEqual(maxCount);

      const fuseCell = { col: Math.floor(bp.fusePos.x), row: Math.floor(bp.fusePos.z) };
      const occupied = new Set<string>([`${fuseCell.col},${fuseCell.row}`]);
      for (const npc of bp.npcs) {
        occupied.add(`${Math.floor(npc.x)},${Math.floor(npc.z)}`);
      }
      for (const chest of bp.vaultChests) {
        occupied.add(`${Math.floor(chest.x)},${Math.floor(chest.z)}`);
      }

      const seenTrapCells = new Set<string>();
      for (const trap of bp.traps) {
        const key = `${trap.col},${trap.row}`;
        expect(seenTrapCells.has(key)).toBe(false);
        seenTrapCells.add(key);

        expect(getTileAt(bp.grid, trap.col, trap.row)).toBe('FLOOR');
        expect(isTileInLift(trap.col, trap.row, bp.entryLift)).toBe(false);
        expect(isTileInLift(trap.col, trap.row, bp.exitLift)).toBe(false);
        expect(occupied.has(key)).toBe(false);

        const entryCheb = Math.max(
          Math.abs(trap.col - bp.entryLift.lobbyAnchor.col),
          Math.abs(trap.row - bp.entryLift.lobbyAnchor.row),
        );
        const exitCheb = Math.max(
          Math.abs(trap.col - bp.exitLift.lobbyAnchor.col),
          Math.abs(trap.row - bp.exitLift.lobbyAnchor.row),
        );
        expect(entryCheb).toBeGreaterThan(3);
        expect(exitCheb).toBeGreaterThan(3);

        // Not a single-tile chokepoint.
        const n = isInteriorWalkable(getTileAt(bp.grid, trap.col, trap.row - 1));
        const s = isInteriorWalkable(getTileAt(bp.grid, trap.col, trap.row + 1));
        const w = isInteriorWalkable(getTileAt(bp.grid, trap.col - 1, trap.row));
        const e = isInteriorWalkable(getTileAt(bp.grid, trap.col + 1, trap.row));
        const openCount = (n ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0) + (e ? 1 : 0);
        expect(openCount).toBeGreaterThanOrEqual(3);
        expect(n || s).toBe(true);
        expect(w || e).toBe(true);
      }
    };

    const assertIndependentLoop = (
      grid: TileType[][],
      start: { col: number; row: number },
      goal: { col: number; row: number },
    ) => {
      const primary = findGridPath(grid, start, goal, {
        actor: 'PLAYER',
        doorGateOpen: false,
        blockedCellPredicate: (c, r) => !isInteriorWalkable(getTileAt(grid, c, r)),
      });
      expect(primary).not.toBeNull();
      if (!primary || primary.path.length <= 2) return;
      const mid = primary.path[Math.floor(primary.path.length / 2)]!;
      const alt = findGridPath(grid, start, goal, {
        actor: 'PLAYER',
        doorGateOpen: false,
        blockedCellPredicate: (c, r) =>
          (c === mid.col && r === mid.row) || !isInteriorWalkable(getTileAt(grid, c, r)),
      });
      expect(alt).not.toBeNull();
    };

    // Bracket 1 (Floors 10..6) across 25 seeds.
    for (let s = 1; s <= 25; s++) {
      const floor = 10 - ((s - 1) % 5);
      const bp = generateFloorBlueprint(floor, BRACKET_1, NPC_CONFIGS, 40, s * 131 + 7);
      const fuseCell = { col: Math.floor(bp.fusePos.x), row: Math.floor(bp.fusePos.z) };
      const vaultNpc = bp.npcs.find((n) => n.isGolden);
      const vaultCell = vaultNpc
        ? { col: Math.floor(vaultNpc.x), row: Math.floor(vaultNpc.z) }
        : fuseCell;

      expect(bp.stageShape).toBeDefined();
      expect(bp.entryLift).toBeDefined();
      expect(bp.exitLift).toBeDefined();
      expect(bp.loopsVerified).toBe(true);
      assertContiguousInteriorPath(bp.grid, bp.fuseCablePath, bp.entryLift.lobbyAnchor, fuseCell);
      assertContiguousInteriorPath(bp.grid, bp.exitCablePath, fuseCell, bp.exitLift.lobbyAnchor);
      assertIndependentLoop(bp.grid, bp.entryLift.lobbyAnchor, fuseCell);
      assertIndependentLoop(bp.grid, fuseCell, bp.exitLift.lobbyAnchor);
      assertIndependentLoop(bp.grid, vaultCell, bp.exitLift.lobbyAnchor);
      assertTrapsValid(bp, BRACKET_1.trapCountMin, BRACKET_1.trapCountMax);
      expect(bp.npcs.some((n) => n.isMimic)).toBe(false);
    }

    // Bracket 2 (Floors 5..1) across 25 seeds.
    const normalDisplayNames = new Set(
      NPC_CONFIGS.filter((e) => e.role === 'NPC_Normal').map((e) => e.displayName),
    );
    const normalColors = new Set(
      NPC_CONFIGS.filter((e) => e.role === 'NPC_Normal').map((e) => e.colorHex),
    );
    let totalMimics = 0;

    for (let s = 1; s <= 25; s++) {
      const floor = 5 - ((s - 1) % 5);
      const bp = generateFloorBlueprint(floor, BRACKET_2, NPC_CONFIGS, 60, s * 211 + 19);
      const fuseCell = { col: Math.floor(bp.fusePos.x), row: Math.floor(bp.fusePos.z) };

      expect(bp.size).toBe(30);
      expect(bp.loopsVerified).toBe(true);
      assertContiguousInteriorPath(bp.grid, bp.fuseCablePath, bp.entryLift.lobbyAnchor, fuseCell);
      assertContiguousInteriorPath(bp.grid, bp.exitCablePath, fuseCell, bp.exitLift.lobbyAnchor);
      assertTrapsValid(bp, BRACKET_2.trapCountMin, BRACKET_2.trapCountMax);

      // Verify hazard pockets exist and leave >= 1 hazard-free entry -> fuse path.
      let hazardTileCount = 0;
      for (let r = 0; r < bp.size; r++) {
        for (let c = 0; c < bp.size; c++) {
          const t = getTileAt(bp.grid, c, r);
          if (t === 'HAZARD_FIRE' || t === 'HAZARD_STEAM') {
            hazardTileCount += 1;
            expect(c).toBeGreaterThan(0);
            expect(c).toBeLessThan(bp.size - 1);
            expect(r).toBeGreaterThan(0);
            expect(r).toBeLessThan(bp.size - 1);
          }
        }
      }
      expect(hazardTileCount).toBeGreaterThanOrEqual(BRACKET_2.hazardPocketCount);

      const safeEntryToFuse = findGridPath(bp.grid, bp.entryLift.lobbyAnchor, fuseCell, {
        actor: 'PLAYER',
        doorGateOpen: false,
        blockedCellPredicate: (c, r) => {
          const t = getTileAt(bp.grid, c, r);
          return t !== 'FLOOR' && t !== 'DRYWALL_RUBBLE' && t !== 'SEC_DOOR_OPEN';
        },
      });
      expect(safeEntryToFuse).not.toBeNull();

      for (const npc of bp.npcs) {
        if (npc.isMimic) {
          totalMimics += 1;
          expect(npc.entityId).toBe('NPC_MIMIC_01');
          expect(npc.role).toBe('NPC_Mimic');
          expect(normalDisplayNames.has(npc.displayName)).toBe(true);
          expect(normalColors.has(npc.colorHex)).toBe(true);
        }
      }
    }

    expect(totalMimics).toBeGreaterThan(0);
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

  it('keeps entryLift.doorGateTiles unlocked while full player collider overlaps padTiles or doorGateTiles across N/S/E/W', () => {
    const circleIntersectsCell = (
      x: number,
      z: number,
      radius: number,
      col: number,
      row: number,
    ): boolean => {
      const closestX = Math.max(col, Math.min(x, col + 1));
      const closestZ = Math.max(row, Math.min(z, row + 1));
      const dx = x - closestX;
      const dz = z - closestZ;
      return dx * dx + dz * dz < radius * radius;
    };

    const circleTouchesLift = (
      x: number,
      z: number,
      radius: number,
      lift: LiftSpec,
    ): boolean =>
      lift.padTiles.some((c) => circleIntersectsCell(x, z, radius, c.col, c.row)) ||
      lift.doorGateTiles.some((c) => circleIntersectsCell(x, z, radius, c.col, c.row));

    const foundSeeds = new Map<LiftEdge, number>();
    for (let seed = 1; seed <= 400 && foundSeeds.size < 4; seed++) {
      const bp = generateFloorBlueprint(10, BRACKET_1, NPC_CONFIGS, 40, seed);
      if (!foundSeeds.has(bp.entryLift.edge)) {
        foundSeeds.set(bp.entryLift.edge, seed);
      }
    }
    expect(foundSeeds.size).toBe(4);

    const radius = GAME_DATA.economy.playerRadiusTiles;
    for (const edge of ['N', 'S', 'E', 'W'] as LiftEdge[]) {
      const seed = foundSeeds.get(edge)!;
      const fsm = new ExtractionStateMachine(GAME_DATA, {
        startFloor: 10,
        targetVictoryFloor: 5,
        runSeed: seed,
      });
      const entry = fsm.getBlueprint().entryLift;

      // Must spawn at entryLift.spawn.
      expect(fsm.playerX).toBeCloseTo(entry.spawn.x, 3);
      expect(fsm.playerZ).toBeCloseTo(entry.spawn.z, 3);

      const targetX = entry.lobbyAnchor.col + 0.5;
      const targetZ = entry.lobbyAnchor.row + 0.5;
      const rawDx = targetX - entry.spawn.x;
      const rawDz = targetZ - entry.spawn.z;
      const len = Math.hypot(rawDx, rawDz) || 1;
      const dirX = rawDx / len;
      const dirZ = rawDz / len;

      let leftLift = false;
      for (let step = 0; step < 80; step++) {
        const touchingBefore = circleTouchesLift(fsm.playerX, fsm.playerZ, radius, entry);
        if (touchingBefore) {
          expect(fsm.isDoorGateOpen()).toBe(true);
          expect(fsm.getState()).toBe('ELEVATOR_ARRIVING');
        }
        fsm.update(0.02, dirX, dirZ);
        const touchingAfter = circleTouchesLift(fsm.playerX, fsm.playerZ, radius, entry);
        if (!touchingAfter) {
          leftLift = true;
          expect(fsm.getState()).toBe('EXPLORING_LOCKED');
          expect(fsm.isDoorGateOpen()).toBe(false);
          break;
        }
      }
      expect(leftLift).toBe(true);

      // Once locked permanently, walking back toward entryLift.doorGateTiles must be blocked.
      for (let step = 0; step < 60; step++) {
        fsm.update(0.02, -dirX, -dirZ);
      }
      expect(circleTouchesLift(fsm.playerX, fsm.playerZ, radius - 1e-3, entry)).toBe(false);
    }
  });

  it('enforces dual-lift lifecycle: exit blocked before fuse, unlocks on fuse, no banking on entryLift, and Tyrant registerNoise', () => {
    let unlockedEdge: LiftEdge | null = null;
    let outageFired = false;
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
      runSeed: 707,
    });
    fsm.setCallbacks({
      onExitLiftUnlocked: (_x, _z, edge) => {
        unlockedEdge = edge;
      },
      onPowerOutage: () => {
        outageFired = true;
      },
    });
    const bp = fsm.getBlueprint();
    expect(fsm.isPlayerOnExitLiftPad()).toBe(false);
    expect(fsm.canCloseDoor()).toBe(false);

    // Even if placed on exitLift.spawn before fuse pull, pad check and close door must stay false.
    fsm.playerX = bp.exitLift.spawn.x;
    fsm.playerZ = bp.exitLift.spawn.z;
    expect(fsm.isPlayerOnExitLiftPad()).toBe(false);
    expect(fsm.canCloseDoor()).toBe(false);
    expect(fsm.triggerCloseDoor()).toBe(false);

    // Pulling fuse unlocks exitLift and triggers Power Outage.
    fsm.forcePullFuseForTest();
    expect(unlockedEdge).toBe(bp.exitLift.edge);
    expect(outageFired).toBe(true);
    expect(fsm.isPlayerOnExitLiftPad()).toBe(true);
    expect(fsm.canCloseDoor()).toBe(true);

    // Standing on entryLift.padTiles after fuse pull must NEVER bank or allow closing door.
    fsm.stack.pushNpc(
      {
        uid: 'entry-no-bank',
        entityId: 'NPC_BAL_01',
        displayName: 'Ballerina',
        role: 'NPC_Normal',
        coinReward: 25,
        isGolden: false,
        isMimic: false,
        colorHex: '#34D399',
      },
      fsm.economy.getCarryCap(),
    );
    fsm.playerX = bp.entryLift.spawn.x;
    fsm.playerZ = bp.entryLift.spawn.z;
    fsm.update(0.02, 0, 0);
    expect(fsm.isPlayerOnExitLiftPad()).toBe(false);
    expect(fsm.canCloseDoor()).toBe(false);
    expect(fsm.getBankedNpcsThisFloor()).toBe(0);
    expect(fsm.stack.getCount()).toBe(1);

    // Tyrant registerNoise wakes PATROL_GUARD and sets lastLoudPing.
    const tyrant = new TyrantAiSystem(TYRANT_CONFIG);
    tyrant.spawn({ x: 5.5, z: 5.5 }, [], BRACKET_1);
    expect(tyrant.state).toBe('PATROL_GUARD');
    tyrant.registerNoise(10.5, 5.5, 12);
    expect(tyrant.state).toBe('PURSUING');
    expect(tyrant.getLastLoudPing()).not.toBeNull();
  });

  it('integrates TrapSystem in update(): telegraph, trigger, dash counter, soap slide, Tyrant stagger, and Flash-Decoy clearing', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 10,
      targetVictoryFloor: 5,
      runSeed: 808,
    });
    // Exit entry lift to enter EXPLORING_LOCKED.
    const entry = fsm.getBlueprint().entryLift;
    const dx = entry.lobbyAnchor.col + 0.5 - entry.spawn.x;
    const dz = entry.lobbyAnchor.row + 0.5 - entry.spawn.z;
    const len = Math.hypot(dx, dz) || 1;
    for (let i = 0; i < 60 && fsm.getState() === 'ELEVATOR_ARRIVING'; i++) {
      fsm.update(0.03, dx / len, dz / len);
    }
    expect(fsm.getState()).toBe('EXPLORING_LOCKED');

    const telegraphs: string[] = [];
    const triggers: Array<{ target: string; callout: string }> = [];
    const counters: number[] = [];
    fsm.setCallbacks({
      onTrapTelegraph: (trap) => telegraphs.push(trap.uid),
      onTrapTriggered: (_trap, target, callout) => triggers.push({ target, callout }),
      onTrapCountered: (_trap, bonusCoins) => counters.push(bonusCoins),
    });

    const bp = fsm.getBlueprint();
    const testCell = bp.entryLift.lobbyAnchor;
    const tx = testCell.col + 0.5;
    const tz = testCell.row + 0.5;

    // Reset traps with controlled fixtures covering loose tile, soap slide, clown mat, and fake VIP.
    fsm.traps.reset([
      {
        uid: 't-loose',
        type: 'TRAP_LOOSE_TILE',
        col: testCell.col,
        row: testCell.row,
        x: tx,
        z: tz,
        state: 'ARMED',
        telegraphRemainingSec: 0,
        cooldownSec: 0,
      },
      {
        uid: 't-fake',
        type: 'TRAP_FAKE_VIP',
        col: testCell.col,
        row: testCell.row,
        x: tx + 10,
        z: tz + 10,
        state: 'ARMED',
        telegraphRemainingSec: 0,
        cooldownSec: 0,
      },
      {
        uid: 't-soap',
        type: 'TRAP_SOAP_SLIDE',
        col: testCell.col,
        row: testCell.row,
        x: tx + 20,
        z: tz + 20,
        state: 'ARMED',
        telegraphRemainingSec: 0,
        cooldownSec: 0,
      },
    ]);

    // Push an NPC so loose tile pops it to crawler.
    fsm.stack.pushNpc(
      {
        uid: 'trap-pop',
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
    fsm.playerX = tx;
    fsm.playerZ = tz;
    fsm.update(0.05, 0, 0);
    expect(telegraphs).toContain('t-loose');
    for (let i = 0; i < 10; i++) {
      fsm.update(0.05, 0, 0);
    }
    expect(triggers.some((e) => e.target === 'PLAYER' && e.callout === 'CREAK! SNAP!')).toBe(true);
    expect(fsm.stack.getCount()).toBe(0);
    expect(fsm.getCrawlingNpcs()).toHaveLength(1);

    // Dash counter on TRAP_FAKE_VIP awards bonusCoins.
    const coinsBefore = fsm.economy.getCoins();
    fsm.playerX = tx + 10;
    fsm.playerZ = tz + 10;
    expect(fsm.triggerDash()).toBe(true);
    fsm.update(0.05, 0, 0);
    expect(counters).toEqual([GAME_DATA.economy.trapCounterBonusCoins]);
    expect(fsm.economy.getCoins()).toBe(coinsBefore + GAME_DATA.economy.trapCounterBonusCoins);

    // Tyrant stepping on TRAP_SOAP_SLIDE gets staggered.
    fsm.tyrant.x = tx + 20;
    fsm.tyrant.z = tz + 20;
    fsm.tyrant.state = 'PURSUING';
    fsm.update(0.05, 0, 0);
    expect(fsm.tyrant.state).toBe('STAGGERED');
    expect(triggers.some((e) => e.target === 'TYRANT' && e.callout === 'SLIPPED!')).toBe(true);

    // Flash-Decoy (UPG_TOOL Lv10, clearsHazards: true) disables nearby traps and clears hazards.
    fsm.economy.setUpgradeLevelForTest('UPG_TOOL', 10);
    fsm.gadgets.resetForFloor();
    fsm.traps.reset([
      {
        uid: 't-clear',
        type: 'TRAP_CLOWN_MAT',
        col: testCell.col,
        row: testCell.row,
        x: tx,
        z: tz,
        state: 'ARMED',
        telegraphRemainingSec: 0,
        cooldownSec: 0,
      },
    ]);
    setTileAt(bp.grid, testCell.col, testCell.row, 'HAZARD_FIRE');
    fsm.playerX = tx;
    fsm.playerZ = tz;
    expect(fsm.triggerDecoy()).toBe(true);
    fsm.update(0.05, 0, 0);
    expect(fsm.getTraps()[0]?.state).toBe('DISABLED');
    expect(getTileAt(bp.grid, testCell.col, testCell.row)).toBe('FLOOR');
  });

  it('handles Phase B NPC_MIMIC_01 reveal timing, getMimicTellRatio(), DROP [F], and non-fatal ambush', () => {
    let revealDuration: number | null = null;
    let exposedBonus = 0;
    let ambushCount = 0;
    let platingAbsorbedCount = 0;

    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 5,
      targetVictoryFloor: 0,
      runSeed: 909,
    });
    fsm.setCallbacks({
      onMimicRevealed: (dur) => {
        revealDuration = dur;
      },
      onMimicExposed: (_x, _z, bonus) => {
        exposedBonus = bonus;
      },
      onMimicAmbush: () => {
        ambushCount += 1;
      },
      onSuitPlatingAbsorbed: () => {
        platingAbsorbedCount += 1;
      },
    });

    // Leave entry lift first.
    const entry = fsm.getBlueprint().entryLift;
    const dx = entry.lobbyAnchor.col + 0.5 - entry.spawn.x;
    const dz = entry.lobbyAnchor.row + 0.5 - entry.spawn.z;
    const len = Math.hypot(dx, dz) || 1;
    for (let i = 0; i < 60 && fsm.getState() === 'ELEVATOR_ARRIVING'; i++) {
      fsm.update(0.03, dx / len, dz / len);
    }

    // Carry a mimic NPC.
    const mimicNpc = {
      uid: 'mimic-1',
      entityId: 'NPC_MIMIC_01',
      displayName: 'Ballerina',
      role: 'NPC_Mimic' as const,
      coinReward: 25,
      isGolden: false,
      isMimic: true,
      colorHex: '#34D399',
    };
    fsm.stack.pushNpc(mimicNpc, 3);

    // Before 2.0s: not revealed, tell ratio === 0.
    for (let i = 0; i < 38; i++) {
      fsm.update(0.05, 0, 0); // 1.90s
    }
    expect(fsm.isMimicRevealed()).toBe(false);
    expect(fsm.getMimicTellRatio()).toBe(0);
    expect(revealDuration).toBeNull();

    // Cross 2.0s: revealed!
    for (let i = 0; i < 2; i++) {
      fsm.update(0.05, 0, 0); // 2.00s
    }
    expect(fsm.isMimicRevealed()).toBe(true);
    expect(revealDuration).toBe(1.8);

    // At 2.90s (0.90s since reveal): ratio must be ~0.5, NOT 2.9 / 1.8.
    for (let i = 0; i < 18; i++) {
      fsm.update(0.05, 0, 0); // 2.90s
    }
    expect(fsm.getMimicTellRatio()).toBeCloseTo(0.5, 2);

    // DROP [F] on Mimic -> +35c + onMimicExposed.
    expect(fsm.requestDropMimic()).toBe(true);
    expect(exposedBonus).toBe(35);
    expect(fsm.economy.getCoins()).toBe(35);
    expect(fsm.isMimicRevealed()).toBe(false);
    expect(fsm.getMimicTellRatio()).toBe(0);

    // DROP [F] on real NPC -> safe crawler, 0c bonus.
    fsm.stack.pushNpc(
      {
        uid: 'real-drop',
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
    expect(fsm.requestDropMimic()).toBe(true);
    expect(fsm.economy.getCoins()).toBe(35);
    expect(fsm.getCrawlingNpcs()).toHaveLength(1);

    // Entering exitLift.padTiles with Mimic -> onMimicAmbush (0c banked + non-fatal hit prioritizing Suit Plating).
    fsm.economy.setUpgradeLevelForTest('UPG_SHIELD', 1);
    fsm.stack.pushNpc(mimicNpc, 3);
    fsm.forcePullFuseForTest();
    fsm.warpToElevatorPadForQa();
    expect(ambushCount).toBe(1);
    expect(platingAbsorbedCount).toBe(1);
    expect(fsm.economy.getCurrentSuitPlating()).toBe(0);
    expect(fsm.getBankedNpcsThisFloor()).toBe(0);
    expect(fsm.economy.getCoins()).toBe(35);
    expect(fsm.getState()).not.toBe('BREACH_CRITICAL');

    // Second ambush with 0 Suit Plating must still be non-fatal!
    fsm.stack.pushNpc(mimicNpc, 3);
    fsm.warpToElevatorPadForQa();
    expect(ambushCount).toBe(2);
    expect(fsm.getState()).not.toBe('BREACH_CRITICAL');
    expect(fsm.getState()).not.toBe('GAME_OVER');
  });

  it('offers SECOND_CHANCE once on Floor 6 -> 5, triggers VICTORY after Floor 1, and keeps RunSaveData <= 2048B', () => {
    const fsm = new ExtractionStateMachine(GAME_DATA, {
      startFloor: 6,
      targetVictoryFloor: 0,
      runSeed: 605,
    });
    const clearCurrentFloor = () => {
      fsm.forcePullFuseForTest();
      fsm.warpToElevatorPadForQa();
      expect(fsm.triggerCloseDoor()).toBe(true);
      for (let i = 0; i < 20 && fsm.getState() === 'DOOR_CLOSING'; i++) {
        fsm.update(0.05, 0, 0);
      }
    };

    // Floor 6 -> 5: pendingBracketOffer turns true exactly once.
    clearCurrentFloor();
    expect(fsm.getCurrentFloor()).toBe(5);
    expect(fsm.buildSaveData(true).offeredBracketTwoOffer).toBe(true);
    expect(fsm.buildSaveData(true).pendingBracketOffer).toBe(true);

    // Next floors 5 -> 4 -> 3 -> 2 -> 1 -> 0 (VICTORY).
    for (let f = 5; f >= 2; f--) {
      fsm.startNextFloorFromShop();
      clearCurrentFloor();
      expect(fsm.getState()).toBe('SHOP_TRANSITION');
      expect(fsm.getCurrentFloor()).toBe(f - 1);
    }

    fsm.startNextFloorFromShop();
    expect(fsm.getCurrentFloor()).toBe(1);
    clearCurrentFloor();
    expect(fsm.getCurrentFloor()).toBe(0);
    expect(fsm.getTargetVictoryFloor()).toBe(0);
    expect(fsm.getState()).toBe('VICTORY');

    const save = fsm.buildSaveData(false);
    for (const val of Object.values(save)) {
      const ok =
        typeof val === 'boolean' || (typeof val === 'number' && Number.isInteger(val));
      expect(ok).toBe(true);
    }
    const bytes = getUtf8ByteLength(
      JSON.stringify({ schemaVersion: 3, bestScore: 99999, activeRun: save }),
    );
    expect(bytes).toBeLessThanOrEqual(2048);
  });
});
