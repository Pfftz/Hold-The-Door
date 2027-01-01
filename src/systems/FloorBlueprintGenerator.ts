import type {
  FloorArchetype,
  FloorBracketConfig,
  FloorTrapSpawn,
  GridCell,
  LiftEdge,
  LiftSpec,
  NpcEntityConfig,
  StageShape,
  TileType,
  TrapType,
  Vec2,
} from '../types/schema';
import {
  findGridPath,
  getTileAt,
  hasLineOfSight,
  isDestructibleByTyrant,
  isTileInLift,
  setTileAt,
} from './GridCollisionSystem';

export interface FloorNpcSpawn {
  uid: string;
  entityId: string;
  displayName: string;
  role: NpcEntityConfig['role'];
  coinReward: number;
  isGolden: boolean;
  isMimic: boolean;
  colorHex: string;
  x: number;
  z: number;
  ring: 1 | 2 | 3;
}

export interface FloorChestSpawn {
  uid: string;
  coinReward: number;
  x: number;
  z: number;
  collected: boolean;
}

export interface FloorBlueprint {
  floorNumber: number;
  archetype: FloorArchetype;
  stageShape: StageShape;
  size: number;
  grid: TileType[][];
  entryLift: LiftSpec;
  exitLift: LiftSpec;
  elevatorSpawn: Vec2;
  elevatorPadTiles: GridCell[];
  doorGateTiles: GridCell[];
  doorGateRow: number;
  fusePos: Vec2;
  cablePath: GridCell[];
  fuseCablePath: GridCell[];
  exitCablePath: GridCell[];
  npcs: FloorNpcSpawn[];
  vaultChests: FloorChestSpawn[];
  traps: FloorTrapSpawn[];
  tyrantSpawn: Vec2;
  patrolWaypoints: Vec2[];
  roomCount: number;
  destructibleInteriorRatio: number;
  loopsVerified: boolean;
}

const ARCHETYPES: readonly FloorArchetype[] = [
  'CUBICLE_MAZE',
  'CENTRAL_ATRIUM',
  'VAULT_WINGS',
  'QUARANTINE_LAB',
];

const STAGE_SHAPES: readonly StageShape[] = [
  'RECT',
  'L_SHAPE',
  'ZIGZAG',
  'H_WINGS',
  'U_COURTYARD',
];

const LIFT_EDGES: readonly LiftEdge[] = ['N', 'S', 'E', 'W'];

const MIN_LIFT_MANHATTAN_DIST = 12;
const MIN_EXIT_FUSE_MANHATTAN_DIST = 8;
const MIN_TYRANT_ENTRY_MANHATTAN_DIST = 9;

function manhattan(a: GridCell, b: GridCell): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

export function pickStageShapeForFloor(floorNumber: number, runSeed: number): StageShape {
  const rng = mulberry32((runSeed * 15485863 + 1013904223) >>> 0);
  const shuffled = [...STAGE_SHAPES];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }
  const idx = ((floorNumber % shuffled.length) + shuffled.length) % shuffled.length;
  return shuffled[idx] ?? 'RECT';
}

function carveStageShapeVoid(grid: TileType[][], stageShape: StageShape): void {
  const size = grid.length;
  switch (stageShape) {
    case 'RECT':
      return;
    case 'L_SHAPE': {
      // Carve NE quadrant so north and east edges still retain wide flat segments.
      fillRect(grid, Math.floor(size * 0.68), 0, size - 1, Math.floor(size * 0.32), 'VOID');
      return;
    }
    case 'ZIGZAG': {
      // Carve opposite NW and SE corners.
      const cut = Math.floor(size * 0.28);
      fillRect(grid, 0, 0, cut, cut, 'VOID');
      fillRect(grid, size - 1 - cut, size - 1 - cut, size - 1, size - 1, 'VOID');
      return;
    }
    case 'H_WINGS': {
      // Carve shallow central notches on north and south edges.
      const c1 = Math.floor(size * 0.36);
      const c2 = Math.floor(size * 0.64);
      const depth = Math.floor(size * 0.16);
      fillRect(grid, c1, 0, c2, depth, 'VOID');
      fillRect(grid, c1, size - 1 - depth, c2, size - 1, 'VOID');
      return;
    }
    case 'U_COURTYARD': {
      // Carve central north courtyard recess leaving >= 9-tile arms on both sides.
      const c1 = Math.floor(size * 0.32);
      const c2 = Math.floor(size * 0.68);
      const depth = Math.floor(size * 0.22);
      fillRect(grid, c1, 0, c2, depth, 'VOID');
      return;
    }
  }
}

function isInteriorOrWalkable(tile: TileType): boolean {
  return tile !== 'VOID' && tile !== 'SOLID_CONCRETE';
}

function sealPerimeterWithConcrete(grid: TileType[][]): void {
  const size = grid.length;
  const toSeal: GridCell[] = [];
  const dirs: readonly GridCell[] = [
    { col: 0, row: -1 },
    { col: 1, row: 0 },
    { col: 0, row: 1 },
    { col: -1, row: 0 },
    { col: 1, row: -1 },
    { col: 1, row: 1 },
    { col: -1, row: 1 },
    { col: -1, row: -1 },
  ];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const t = getTileAt(grid, c, r);
      if (!isInteriorOrWalkable(t)) continue;
      if (r === 0 || r === size - 1 || c === 0 || c === size - 1) {
        toSeal.push({ col: c, row: r });
        continue;
      }
      for (const d of dirs) {
        const nc = c + d.col;
        const nr = r + d.row;
        if (nc < 0 || nc >= size || nr < 0 || nr >= size || getTileAt(grid, nc, nr) === 'VOID') {
          toSeal.push({ col: c, row: r });
          break;
        }
      }
    }
  }

  for (const cell of toSeal) {
    setTileAt(grid, cell.col, cell.row, 'SOLID_CONCRETE');
  }
}

interface LiftStampGeometry {
  edge: LiftEdge;
  anchor: number;
  spawn: Vec2;
  padTiles: GridCell[];
  doorGateTiles: GridCell[];
  wallTiles: GridCell[];
  lobbyTiles: GridCell[];
  lobbyAnchor: GridCell;
}

function buildLiftGeometry(size: number, edge: LiftEdge, anchor: number): LiftStampGeometry {
  const padTiles: GridCell[] = [];
  const doorGateTiles: GridCell[] = [];
  const wallTiles: GridCell[] = [];
  const lobbyTiles: GridCell[] = [];

  if (edge === 'N') {
    for (let c = anchor - 2; c <= anchor + 2; c++) {
      wallTiles.push({ col: c, row: 0 });
    }
    for (let r = 1; r <= 3; r++) {
      wallTiles.push({ col: anchor - 2, row: r });
      wallTiles.push({ col: anchor + 2, row: r });
    }
    for (let c = anchor - 1; c <= anchor + 1; c++) {
      doorGateTiles.push({ col: c, row: 3 });
      for (let r = 1; r <= 2; r++) {
        padTiles.push({ col: c, row: r });
      }
      for (let r = 4; r <= 5; r++) {
        lobbyTiles.push({ col: c, row: r });
      }
    }
    return {
      edge,
      anchor,
      spawn: { x: anchor + 0.5, z: 2.0 },
      padTiles,
      doorGateTiles,
      wallTiles,
      lobbyTiles,
      lobbyAnchor: { col: anchor, row: 4 },
    };
  }

  if (edge === 'S') {
    const gateRow = size - 4;
    for (let c = anchor - 2; c <= anchor + 2; c++) {
      wallTiles.push({ col: c, row: size - 1 });
    }
    for (let r = gateRow; r <= size - 2; r++) {
      wallTiles.push({ col: anchor - 2, row: r });
      wallTiles.push({ col: anchor + 2, row: r });
    }
    for (let c = anchor - 1; c <= anchor + 1; c++) {
      doorGateTiles.push({ col: c, row: gateRow });
      for (let r = gateRow + 1; r <= size - 2; r++) {
        padTiles.push({ col: c, row: r });
      }
      for (let r = gateRow - 2; r <= gateRow - 1; r++) {
        lobbyTiles.push({ col: c, row: r });
      }
    }
    return {
      edge,
      anchor,
      spawn: { x: anchor + 0.5, z: size - 2.0 },
      padTiles,
      doorGateTiles,
      wallTiles,
      lobbyTiles,
      lobbyAnchor: { col: anchor, row: gateRow - 1 },
    };
  }

  if (edge === 'W') {
    for (let r = anchor - 2; r <= anchor + 2; r++) {
      wallTiles.push({ col: 0, row: r });
    }
    for (let c = 1; c <= 3; c++) {
      wallTiles.push({ col: c, row: anchor - 2 });
      wallTiles.push({ col: c, row: anchor + 2 });
    }
    for (let r = anchor - 1; r <= anchor + 1; r++) {
      doorGateTiles.push({ col: 3, row: r });
      for (let c = 1; c <= 2; c++) {
        padTiles.push({ col: c, row: r });
      }
      for (let c = 4; c <= 5; c++) {
        lobbyTiles.push({ col: c, row: r });
      }
    }
    return {
      edge,
      anchor,
      spawn: { x: 2.0, z: anchor + 0.5 },
      padTiles,
      doorGateTiles,
      wallTiles,
      lobbyTiles,
      lobbyAnchor: { col: 4, row: anchor },
    };
  }

  // 'E'
  const gateCol = size - 4;
  for (let r = anchor - 2; r <= anchor + 2; r++) {
    wallTiles.push({ col: size - 1, row: r });
  }
  for (let c = gateCol; c <= size - 2; c++) {
    wallTiles.push({ col: c, row: anchor - 2 });
    wallTiles.push({ col: c, row: anchor + 2 });
  }
  for (let r = anchor - 1; r <= anchor + 1; r++) {
    doorGateTiles.push({ col: gateCol, row: r });
    for (let c = gateCol + 1; c <= size - 2; c++) {
      padTiles.push({ col: c, row: r });
    }
    for (let c = gateCol - 2; c <= gateCol - 1; c++) {
      lobbyTiles.push({ col: c, row: r });
    }
  }
  return {
    edge,
    anchor,
    spawn: { x: size - 2.0, z: anchor + 0.5 },
    padTiles,
    doorGateTiles,
    wallTiles,
    lobbyTiles,
    lobbyAnchor: { col: gateCol - 1, row: anchor },
  };
}

function isLiftGeometryValid(grid: TileType[][], geom: LiftStampGeometry): boolean {
  const size = grid.length;
  const inBounds = (c: number, r: number) => c >= 0 && c < size && r >= 0 && r < size;
  const allLiftCells = [
    ...geom.wallTiles,
    ...geom.padTiles,
    ...geom.doorGateTiles,
    ...geom.lobbyTiles,
  ];
  for (const cell of allLiftCells) {
    if (!inBounds(cell.col, cell.row)) return false;
    if (getTileAt(grid, cell.col, cell.row) === 'VOID') return false;
  }

  // Ensure clearing lobbyTiles to FLOOR never exposes a walkable tile adjacent to VOID or border,
  // and never places a lift apron directly against an interior SOLID_CONCRETE pillar.
  for (const cell of geom.lobbyTiles) {
    if (cell.col <= 0 || cell.col >= size - 1 || cell.row <= 0 || cell.row >= size - 1) {
      return false;
    }
    if (getTileAt(grid, cell.col, cell.row) === 'SOLID_CONCRETE') {
      return false;
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nc = cell.col + dc;
        const nr = cell.row + dr;
        if (!inBounds(nc, nr) || getTileAt(grid, nc, nr) === 'VOID') {
          return false;
        }
      }
    }
  }

  // Ensure the tile row/col immediately past the 2-tile lobby apron is not completely walled off
  // by SOLID_CONCRETE/VOID so players always have a clean corridor straight out of the lift.
  const centerGate = geom.doorGateTiles[1]!;
  const stepX = Math.sign(geom.lobbyAnchor.col - centerGate.col);
  const stepZ = Math.sign(geom.lobbyAnchor.row - centerGate.row);
  const apronEndCol = geom.lobbyAnchor.col + stepX;
  const apronEndRow = geom.lobbyAnchor.row + stepZ;
  const beyondCol = apronEndCol + stepX;
  const beyondRow = apronEndRow + stepZ;
  let openBeyondCount = 0;
  for (let offset = -1; offset <= 1; offset++) {
    const checkCol = beyondCol + (stepX === 0 ? offset : 0);
    const checkRow = beyondRow + (stepZ === 0 ? offset : 0);
    if (!inBounds(checkCol, checkRow)) continue;
    const t = getTileAt(grid, checkCol, checkRow);
    if (t !== 'VOID' && t !== 'SOLID_CONCRETE') {
      openBeyondCount += 1;
    }
  }
  if (openBeyondCount < 2) {
    return false;
  }
  const directAheadTile = getTileAt(grid, beyondCol, beyondRow);
  if (directAheadTile === 'VOID' || directAheadTile === 'SOLID_CONCRETE') {
    return false;
  }

  return true;
}

function findValidLiftAnchors(grid: TileType[][], edge: LiftEdge): number[] {
  const size = grid.length;
  const valid: number[] = [];
  for (let anchor = 3; anchor <= size - 4; anchor++) {
    const geom = buildLiftGeometry(size, edge, anchor);
    if (isLiftGeometryValid(grid, geom)) {
      valid.push(anchor);
    }
  }
  return valid;
}

export function stampLiftOnEdge(
  grid: TileType[][],
  edge: LiftEdge,
  anchorOffset = 0,
): LiftSpec {
  const size = grid.length;
  const validAnchors = findValidLiftAnchors(grid, edge);
  if (validAnchors.length === 0) {
    throw new Error(`No valid perimeter segment found for lift on edge ${edge}`);
  }

  const target = Math.floor(size / 2) + anchorOffset;
  let chosen = validAnchors[0]!;
  let bestDist = Math.abs(chosen - target);
  for (let i = 1; i < validAnchors.length; i++) {
    const candidate = validAnchors[i]!;
    const d = Math.abs(candidate - target);
    if (d < bestDist) {
      bestDist = d;
      chosen = candidate;
    }
  }

  const geom = buildLiftGeometry(size, edge, chosen);
  for (const c of geom.wallTiles) {
    setTileAt(grid, c.col, c.row, 'SOLID_CONCRETE');
  }
  for (const c of geom.padTiles) {
    setTileAt(grid, c.col, c.row, 'ELEVATOR_PAD');
  }
  for (const c of geom.doorGateTiles) {
    setTileAt(grid, c.col, c.row, 'DOOR_GATE');
  }
  for (const c of geom.lobbyTiles) {
    setTileAt(grid, c.col, c.row, 'FLOOR');
  }

  // Clear any destructible partition sitting immediately past the center of the lobby apron
  // so players never walk straight out of a lift into a drywall/glass/desk blocker.
  const centerGate = geom.doorGateTiles[1]!;
  const stepX = Math.sign(geom.lobbyAnchor.col - centerGate.col);
  const stepZ = Math.sign(geom.lobbyAnchor.row - centerGate.row);
  const clearCol = geom.lobbyAnchor.col + stepX * 2;
  const clearRow = geom.lobbyAnchor.row + stepZ * 2;
  const aheadTile = getTileAt(grid, clearCol, clearRow);
  if (aheadTile !== 'VOID' && aheadTile !== 'SOLID_CONCRETE') {
    setTileAt(grid, clearCol, clearRow, 'FLOOR');
  }

  return {
    edge,
    spawn: geom.spawn,
    padTiles: geom.padTiles,
    doorGateTiles: geom.doorGateTiles,
    lobbyAnchor: geom.lobbyAnchor,
  };
}

function liftFootprintOverlaps(a: LiftStampGeometry, b: LiftStampGeometry): boolean {
  const seen = new Set<string>();
  for (const c of [...a.wallTiles, ...a.padTiles, ...a.doorGateTiles, ...a.lobbyTiles]) {
    seen.add(`${c.col},${c.row}`);
  }
  for (const c of [...b.wallTiles, ...b.padTiles, ...b.doorGateTiles, ...b.lobbyTiles]) {
    if (seen.has(`${c.col},${c.row}`)) return true;
  }
  return false;
}

function pickDualLiftConfigs(
  grid: TileType[][],
  rng: () => number,
): { entryEdge: LiftEdge; entryAnchor: number; exitEdge: LiftEdge; exitAnchor: number } {
  const size = grid.length;
  const anchorsByEdge: Record<LiftEdge, number[]> = {
    N: findValidLiftAnchors(grid, 'N'),
    S: findValidLiftAnchors(grid, 'S'),
    E: findValidLiftAnchors(grid, 'E'),
    W: findValidLiftAnchors(grid, 'W'),
  };

  const pairs: Array<[LiftEdge, LiftEdge]> = [];
  for (const e1 of LIFT_EDGES) {
    for (const e2 of LIFT_EDGES) {
      if (e1 === e2) continue;
      if (anchorsByEdge[e1].length === 0 || anchorsByEdge[e2].length === 0) continue;
      pairs.push([e1, e2]);
    }
  }

  // Shuffle pairs deterministically.
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pairs[i]!;
    pairs[i] = pairs[j]!;
    pairs[j] = tmp;
  }

  for (const [entryEdge, exitEdge] of pairs) {
    const entryAnchors = [...anchorsByEdge[entryEdge]];
    const exitAnchors = [...anchorsByEdge[exitEdge]];
    // Shuffle anchors so lifts don't always hug centerCol.
    for (let i = entryAnchors.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = entryAnchors[i]!;
      entryAnchors[i] = entryAnchors[j]!;
      entryAnchors[j] = tmp;
    }
    for (let i = exitAnchors.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = exitAnchors[i]!;
      exitAnchors[i] = exitAnchors[j]!;
      exitAnchors[j] = tmp;
    }

    for (const ea of entryAnchors) {
      const gEntry = buildLiftGeometry(size, entryEdge, ea);
      for (const xa of exitAnchors) {
        const gExit = buildLiftGeometry(size, exitEdge, xa);
        if (liftFootprintOverlaps(gEntry, gExit)) continue;
        if (manhattan(gEntry.lobbyAnchor, gExit.lobbyAnchor) >= MIN_LIFT_MANHATTAN_DIST) {
          return {
            entryEdge,
            entryAnchor: ea,
            exitEdge,
            exitAnchor: xa,
          };
        }
      }
    }
  }

  throw new Error('Failed to find valid dual lift placement satisfying Manhattan >= 12');
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fillRect(
  grid: TileType[][],
  c1: number,
  r1: number,
  c2: number,
  r2: number,
  tile: TileType,
): void {
  const minC = Math.min(c1, c2);
  const maxC = Math.max(c1, c2);
  const minR = Math.min(r1, r2);
  const maxR = Math.max(r1, r2);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      setTileAt(grid, c, r, tile);
    }
  }
}

export function pickArchetypeForFloor(floorNumber: number, runSeed: number): FloorArchetype {
  const rng = mulberry32(runSeed * 7919);
  const shuffled = [...ARCHETYPES];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }
  const idx = Math.abs(floorNumber) % shuffled.length;
  return shuffled[idx] ?? 'CUBICLE_MAZE';
}

function mirrorHorizontal(grid: TileType[][]): void {
  const size = grid.length;
  for (let r = 0; r < size; r++) {
    const row = grid[r];
    if (!row) continue;
    for (let c = 0; c < Math.floor(size / 2); c++) {
      const opp = size - 1 - c;
      const tmp = row[c]!;
      row[c] = row[opp]!;
      row[opp] = tmp;
    }
  }
}

function carveDoor(
  grid: TileType[][],
  c: number,
  r: number,
  horizontal: boolean,
  asSecDoor: boolean,
): void {
  const t: TileType = asSecDoor ? 'SEC_DOOR_OPEN' : 'FLOOR';
  setTileAt(grid, c, r, t);
  if (horizontal) {
    setTileAt(grid, c + 1, r, asSecDoor ? 'FLOOR' : 'FLOOR');
  } else {
    setTileAt(grid, c, r + 1, asSecDoor ? 'FLOOR' : 'FLOOR');
  }
}

function buildCubicleMaze(grid: TileType[][], size: number, rng: () => number): {
  fuseCell: GridCell;
  vaultCell: GridCell;
  ring1Spot: GridCell;
  ring2Spots: GridCell[];
  ring3NpcSpot: GridCell;
  patrol: GridCell[];
} {
  const cMid = Math.floor(size / 2);
  // Staggered drywall partitions with open side loops and security doors.
  fillRect(grid, 1, 8, 10, 8, 'DRYWALL');
  fillRect(grid, 17, 8, size - 2, 8, 'DRYWALL');
  fillRect(grid, 1, 16, 10, 16, 'DRYWALL');
  fillRect(grid, 17, 16, size - 2, 16, 'DRYWALL');
  fillRect(grid, 9, 1, 9, 19, 'DRYWALL');
  fillRect(grid, 18, 1, 18, 19, 'DRYWALL');

  // Four 1x1 concrete structural anchors (minimal indestructible interior).
  setTileAt(grid, 9, 8, 'SOLID_CONCRETE');
  setTileAt(grid, 18, 8, 'SOLID_CONCRETE');
  setTileAt(grid, 9, 16, 'SOLID_CONCRETE');
  setTileAt(grid, 18, 16, 'SOLID_CONCRETE');

  // Office cubicle desks players can vault over during Dash.
  for (let r = 10; r <= 14; r += 2) {
    fillRect(grid, 11, r, 12, r, 'VAULT_DESK');
    fillRect(grid, 15, r, 16, r, 'VAULT_DESK');
  }
  fillRect(grid, 3, 11, 5, 11, 'VAULT_DESK');
  fillRect(grid, 22, 11, 24, 11, 'VAULT_DESK');
  fillRect(grid, 4, 19, 6, 19, 'VAULT_DESK');
  fillRect(grid, 21, 19, 23, 19, 'VAULT_DESK');

  // Glass vault corners visible from Ring 2.
  fillRect(grid, 2, 8, 5, 8, 'GLASS_WALL');
  fillRect(grid, 9, 3, 9, 5, 'GLASS_WALL');
  fillRect(grid, size - 6, 8, size - 3, 8, 'GLASS_WALL');

  carveDoor(grid, 6, 8, true, true);
  carveDoor(grid, 20, 8, true, true);
  carveDoor(grid, 6, 16, true, true);
  carveDoor(grid, 20, 16, true, true);
  carveDoor(grid, 9, 6, false, false);
  carveDoor(grid, 9, 12, false, false);
  carveDoor(grid, 18, 6, false, false);
  carveDoor(grid, 18, 12, false, false);
  carveDoor(grid, 13, 8, true, false);
  carveDoor(grid, 13, 16, true, false);

  const fuseEast = rng() > 0.5;
  return {
    fuseCell: fuseEast ? { col: 23, row: 13 } : { col: 4, row: 13 },
    vaultCell: { col: 4, row: 3 },
    ring1Spot: { col: cMid - 2, row: 20 },
    ring2Spots: [
      { col: 13, row: 12 },
      { col: fuseEast ? 4 : 23, row: 13 },
      { col: 4, row: 20 },
    ],
    ring3NpcSpot: { col: 23, row: 3 },
    patrol: [
      { col: 4, row: 4 },
      { col: 14, row: 4 },
      { col: 23, row: 4 },
    ],
  };
}

function buildCentralAtrium(grid: TileType[][], size: number, rng: () => number): {
  fuseCell: GridCell;
  vaultCell: GridCell;
  ring1Spot: GridCell;
  ring2Spots: GridCell[];
  ring3NpcSpot: GridCell;
  patrol: GridCell[];
} {
  const cMid = Math.floor(size / 2);
  // Central glass courtyard surrounded by walkways and 4 outer corner rooms.
  fillRect(grid, 8, 7, 19, 16, 'GLASS_WALL');
  fillRect(grid, 9, 8, 18, 15, 'FLOOR');

  // Atrium planters / benches (vaultable desks).
  fillRect(grid, 11, 10, 12, 10, 'VAULT_DESK');
  fillRect(grid, 15, 10, 16, 10, 'VAULT_DESK');
  fillRect(grid, 11, 13, 12, 13, 'VAULT_DESK');
  fillRect(grid, 15, 13, 16, 13, 'VAULT_DESK');

  // 4 concrete corner columns framing atrium.
  setTileAt(grid, 8, 7, 'SOLID_CONCRETE');
  setTileAt(grid, 19, 7, 'SOLID_CONCRETE');
  setTileAt(grid, 8, 16, 'SOLID_CONCRETE');
  setTileAt(grid, 19, 16, 'SOLID_CONCRETE');

  // Enter atrium from all 4 sides.
  carveDoor(grid, cMid - 1, 7, true, false);
  carveDoor(grid, cMid - 1, 16, true, true);
  carveDoor(grid, 8, 11, false, false);
  carveDoor(grid, 19, 11, false, false);

  // Outer wing walls framing NE/NW corner chambers.
  fillRect(grid, 1, 6, 6, 6, 'DRYWALL');
  fillRect(grid, 21, 6, size - 2, 6, 'DRYWALL');
  fillRect(grid, 6, 1, 6, 4, 'GLASS_WALL');
  fillRect(grid, 21, 1, 21, 4, 'GLASS_WALL');
  carveDoor(grid, 3, 6, true, true);
  carveDoor(grid, 23, 6, true, true);
  carveDoor(grid, 6, 3, false, false);
  carveDoor(grid, 21, 3, false, false);

  fillRect(grid, 3, 12, 4, 12, 'VAULT_DESK');
  fillRect(grid, 23, 12, 24, 12, 'VAULT_DESK');

  const fuseNorth = rng() > 0.5;
  return {
    fuseCell: fuseNorth ? { col: cMid, row: 11 } : { col: 3, row: 14 },
    vaultCell: { col: 24, row: 3 },
    ring1Spot: { col: cMid + 2, row: 20 },
    ring2Spots: [
      { col: 3, row: 10 },
      { col: 24, row: 10 },
      { col: cMid, row: 4 },
    ],
    ring3NpcSpot: { col: 3, row: 3 },
    patrol: [
      { col: 14, row: 4 },
      { col: 23, row: 9 },
      { col: 4, row: 9 },
    ],
  };
}

function buildVaultWings(grid: TileType[][], size: number, rng: () => number): {
  fuseCell: GridCell;
  vaultCell: GridCell;
  ring1Spot: GridCell;
  ring2Spots: GridCell[];
  ring3NpcSpot: GridCell;
  patrol: GridCell[];
} {
  const cMid = Math.floor(size / 2);
  // Twin double-wall executive suites with central runway and bypass corridors.
  fillRect(grid, 11, 1, 11, 17, 'DRYWALL');
  fillRect(grid, 16, 1, 16, 17, 'DRYWALL');
  fillRect(grid, 1, 10, 10, 10, 'DRYWALL');
  fillRect(grid, 17, 10, size - 2, 10, 'DRYWALL');
  fillRect(grid, 4, 5, 10, 5, 'GLASS_WALL');
  fillRect(grid, 17, 5, 23, 5, 'GLASS_WALL');

  setTileAt(grid, 11, 10, 'SOLID_CONCRETE');
  setTileAt(grid, 16, 10, 'SOLID_CONCRETE');
  setTileAt(grid, 11, 17, 'SOLID_CONCRETE');
  setTileAt(grid, 16, 17, 'SOLID_CONCRETE');

  // Vault reception counters along central runway.
  fillRect(grid, 13, 14, 14, 14, 'VAULT_DESK');
  fillRect(grid, 13, 8, 14, 8, 'VAULT_DESK');
  fillRect(grid, 5, 14, 7, 14, 'VAULT_DESK');
  fillRect(grid, 20, 14, 22, 14, 'VAULT_DESK');

  carveDoor(grid, 11, 3, false, false);
  carveDoor(grid, 16, 3, false, false);
  carveDoor(grid, 11, 12, false, true);
  carveDoor(grid, 16, 12, false, true);
  carveDoor(grid, 2, 10, true, false);
  carveDoor(grid, 24, 10, true, false);
  carveDoor(grid, 6, 10, true, true);
  carveDoor(grid, 20, 10, true, true);
  carveDoor(grid, 7, 5, true, false);
  carveDoor(grid, 19, 5, true, false);

  const leftFuse = rng() > 0.5;
  return {
    fuseCell: leftFuse ? { col: 5, row: 16 } : { col: 22, row: 16 },
    vaultCell: { col: 6, row: 2 },
    ring1Spot: { col: cMid - 3, row: 20 },
    ring2Spots: [
      { col: leftFuse ? 22 : 5, row: 16 },
      { col: 14, row: 11 },
      { col: 23, row: 12 },
    ],
    ring3NpcSpot: { col: 21, row: 2 },
    patrol: [
      { col: 14, row: 3 },
      { col: 21, row: 7 },
      { col: 6, row: 7 },
    ],
  };
}

function buildQuarantineLab(grid: TileType[][], size: number, rng: () => number): {
  fuseCell: GridCell;
  vaultCell: GridCell;
  ring1Spot: GridCell;
  ring2Spots: GridCell[];
  ring3NpcSpot: GridCell;
  patrol: GridCell[];
} {
  const cMid = Math.floor(size / 2);
  // 4 staggered containment lab pods around wide loop corridors.
  const pods: Array<[number, number, number, number]> = [
    [3, 3, 9, 8],
    [18, 3, 24, 8],
    [3, 12, 9, 17],
    [18, 12, 24, 17],
  ];
  for (const [c1, r1, c2, r2] of pods) {
    fillRect(grid, c1, r1, c2, r2, 'DRYWALL');
    fillRect(grid, c1 + 1, r1 + 1, c2 - 1, r2 - 1, 'FLOOR');
    setTileAt(grid, c1, r1, 'GLASS_WALL');
    setTileAt(grid, c2, r1, 'GLASS_WALL');
    carveDoor(grid, c1 + 2, r2, true, true);
    carveDoor(grid, c1 + 2, r1, true, false);
  }
  setTileAt(grid, 9, 8, 'SOLID_CONCRETE');
  setTileAt(grid, 18, 8, 'SOLID_CONCRETE');
  setTileAt(grid, 9, 17, 'SOLID_CONCRETE');
  setTileAt(grid, 18, 17, 'SOLID_CONCRETE');

  // Lab benches bridging central cross-corridor.
  fillRect(grid, 12, 7, 15, 7, 'VAULT_DESK');
  fillRect(grid, 12, 13, 15, 13, 'VAULT_DESK');
  fillRect(grid, 12, 18, 15, 18, 'VAULT_DESK');
  // Keep vertical walkways flanking benches open.
  setTileAt(grid, 11, 7, 'FLOOR');
  setTileAt(grid, 16, 7, 'FLOOR');
  setTileAt(grid, 11, 13, 'FLOOR');
  setTileAt(grid, 16, 13, 'FLOOR');

  const topFuse = rng() > 0.5;
  return {
    fuseCell: topFuse ? { col: 14, row: 4 } : { col: 6, row: 14 },
    vaultCell: { col: 21, row: 5 },
    ring1Spot: { col: cMid + 1, row: 21 },
    ring2Spots: [
      { col: 6, row: 5 },
      { col: 21, row: 14 },
      { col: 14, row: 10 },
    ],
    ring3NpcSpot: { col: 6, row: 15 },
    patrol: [
      { col: 14, row: 5 },
      { col: 25, row: 10 },
      { col: 2, row: 10 },
    ],
  };
}

function isPerimeterConcreteSeal(
  grid: TileType[][],
  col: number,
  row: number,
  entryLift: LiftSpec,
  exitLift: LiftSpec,
): boolean {
  const size = grid.length;
  if (col <= 0 || col >= size - 1 || row <= 0 || row >= size - 1) return true;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nc = col + dc;
      const nr = row + dr;
      if (getTileAt(grid, nc, nr) === 'VOID') return true;
      if (isTileInLift(nc, nr, entryLift) || isTileInLift(nc, nr, exitLift)) return true;
    }
  }
  return false;
}

function measureDestructibleRatio(
  grid: TileType[][],
  entryLift: LiftSpec,
  exitLift: LiftSpec,
): number {
  const size = grid.length;
  let totalObstacles = 0;
  let destructible = 0;
  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      const t = getTileAt(grid, c, r);
      if (t === 'VOID' || t === 'ELEVATOR_PAD' || t === 'DOOR_GATE') continue;
      if (t === 'SOLID_CONCRETE' && isPerimeterConcreteSeal(grid, c, r, entryLift, exitLift)) {
        continue;
      }
      if (t === 'SOLID_CONCRETE' || isDestructibleByTyrant(t) || t === 'SEC_DOOR_OPEN') {
        totalObstacles += 1;
        if (isDestructibleByTyrant(t) || t === 'SEC_DOOR_OPEN') {
          destructible += 1;
        }
      }
    }
  }
  return totalObstacles === 0 ? 1 : destructible / totalObstacles;
}

export function generateFloorBlueprint(
  floorNumber: number,
  bracket: FloorBracketConfig,
  entities: readonly NpcEntityConfig[],
  vaultChestCoins: number,
  runSeed = 1337,
): FloorBlueprint {
  const size = Math.max(28, bracket.gridSize);
  const archetype = pickArchetypeForFloor(floorNumber, runSeed);
  const stageShape = pickStageShapeForFloor(floorNumber, runSeed);
  const rng = mulberry32((runSeed * 31337 + floorNumber * 104729) >>> 0);
  const flipX = rng() > 0.5;

  const grid: TileType[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 'FLOOR' as TileType),
  );

  let plan: ReturnType<typeof buildCubicleMaze>;
  switch (archetype) {
    case 'CUBICLE_MAZE':
      plan = buildCubicleMaze(grid, size, rng);
      break;
    case 'CENTRAL_ATRIUM':
      plan = buildCentralAtrium(grid, size, rng);
      break;
    case 'VAULT_WINGS':
      plan = buildVaultWings(grid, size, rng);
      break;
    case 'QUARANTINE_LAB':
      plan = buildQuarantineLab(grid, size, rng);
      break;
  }

  const mirrorCell = (cell: GridCell): GridCell =>
    flipX ? { col: size - 1 - cell.col, row: cell.row } : { ...cell };

  if (flipX) {
    mirrorHorizontal(grid);
  }

  // Carve StageShape VOID cutouts and seal every adjacent interior/walkable tile with SOLID_CONCRETE.
  carveStageShapeVoid(grid, stageShape);
  sealPerimeterWithConcrete(grid);

  const centerCol = Math.floor(size / 2);
  const liftChoice = pickDualLiftConfigs(grid, rng);
  const entryLift = stampLiftOnEdge(grid, liftChoice.entryEdge, liftChoice.entryAnchor - centerCol);
  const exitLift = stampLiftOnEdge(grid, liftChoice.exitEdge, liftChoice.exitAnchor - centerCol);

  const elevatorPadTiles = exitLift.padTiles;
  const doorGateTiles = exitLift.doorGateTiles;
  const doorGateRow = exitLift.doorGateTiles[0]?.row ?? size - 4;

  const findNearestWalkable = (
    preferred: GridCell,
    minDistFromCell?: { cell: GridCell; minDist: number },
  ): GridCell => {
    const isValid = (c: number, r: number): boolean => {
      const t = getTileAt(grid, c, r);
      if (t !== 'FLOOR' && t !== 'DRYWALL_RUBBLE' && t !== 'SEC_DOOR_OPEN') return false;
      if (isTileInLift(c, r, entryLift) || isTileInLift(c, r, exitLift)) return false;
      if (minDistFromCell && manhattan({ col: c, row: r }, minDistFromCell.cell) < minDistFromCell.minDist) {
        return false;
      }
      return true;
    };

    if (isValid(preferred.col, preferred.row)) return preferred;

    let best: GridCell | null = null;
    let bestScore = Infinity;
    for (let r = 1; r < size - 1; r++) {
      for (let c = 1; c < size - 1; c++) {
        if (!isValid(c, r)) continue;
        const score = manhattan({ col: c, row: r }, preferred);
        if (score < bestScore) {
          bestScore = score;
          best = { col: c, row: r };
        }
      }
    }
    return best ?? entryLift.lobbyAnchor;
  };

  const fuseCell = findNearestWalkable(mirrorCell(plan.fuseCell), {
    cell: exitLift.lobbyAnchor,
    minDist: MIN_EXIT_FUSE_MANHATTAN_DIST,
  });
  const vaultCell = findNearestWalkable(mirrorCell(plan.vaultCell));
  const ring1Spot = findNearestWalkable(mirrorCell(plan.ring1Spot));
  const ring3NpcSpot = findNearestWalkable(mirrorCell(plan.ring3NpcSpot));

  const entryAnchor = entryLift.lobbyAnchor;
  const exitAnchor = exitLift.lobbyAnchor;

  ensureBlueprintLoops(
    grid,
    entryAnchor,
    fuseCell,
    vaultCell,
    exitAnchor,
    entryLift,
    exitLift,
  );

  const interiorWalkOpts = {
    actor: 'PLAYER' as const,
    doorGateOpen: false,
    blockedCellPredicate: (c: number, r: number) => !isWalkableInteriorTile(getTileAt(grid, c, r)),
  };

  const fuseCableRes = findGridPath(grid, entryAnchor, fuseCell, interiorWalkOpts);
  const fuseCablePath = fuseCableRes ? fuseCableRes.path : [entryAnchor];

  const exitCableRes = findGridPath(grid, fuseCell, exitAnchor, interiorWalkOpts);
  const exitCablePath = exitCableRes ? exitCableRes.path : [fuseCell];
  const cablePath = fuseCablePath;

  const normalPool = entities.filter((e) => e.role === 'NPC_Normal');
  const mimicCfg = entities.find((e) => e.id === 'NPC_MIMIC_01' || e.role === 'NPC_Mimic') ?? null;
  const allowMimic =
    bracket.mimicChancePct > 0 &&
    mimicCfg !== null &&
    (bracket.allowedEntityIds.length === 0 || bracket.allowedEntityIds.includes(mimicCfg.id));
  const goldCfg = entities.find((e) => e.role === 'NPC_Golden') ?? {
    id: 'NPC_GOLD_01',
    displayName: 'Golden VIP',
    role: 'NPC_Golden' as const,
    coinReward: 60,
    stackWeight: 1,
    isGolden: true,
    isMimic: false,
    mimicTellDelaySec: null,
    mimicTellDurationSec: null,
    unlockFloor: 10,
    colorHex: '#FBBF24',
  };

  const pickNormal = (idx: number): NpcEntityConfig =>
    normalPool[idx % Math.max(1, normalPool.length)] ?? {
      id: 'NPC_BAL_01',
      displayName: 'Ballerina',
      role: 'NPC_Normal',
      coinReward: 25,
      stackWeight: 1,
      isGolden: false,
      isMimic: false,
      mimicTellDelaySec: null,
      mimicTellDurationSec: null,
      unlockFloor: 10,
      colorHex: '#34D399',
    };

  const npcs: FloorNpcSpawn[] = [];
  const plannedNormals: Array<{ cell: GridCell; ring: 1 | 2 | 3 }> = [
    { cell: ring1Spot, ring: 1 },
    ...plan.ring2Spots.map((s) => ({
      cell: findNearestWalkable(mirrorCell(s)),
      ring: 2 as const,
    })),
    { cell: ring3NpcSpot, ring: 3 },
  ];

  for (let i = 0; i < bracket.normalNpcCount; i++) {
    const slot = plannedNormals[i % plannedNormals.length]!;
    const cfg = pickNormal(i);
    const spawnAsMimic = allowMimic && rng() * 100 < bracket.mimicChancePct;
    npcs.push({
      uid: `fl${floorNumber}_npc_${i}`,
      entityId: spawnAsMimic && mimicCfg ? mimicCfg.id : cfg.id,
      // Disguise mimic with the normal survivor's visual identity and name.
      displayName: cfg.displayName,
      role: spawnAsMimic ? 'NPC_Mimic' : cfg.role,
      coinReward: spawnAsMimic && mimicCfg ? mimicCfg.coinReward : cfg.coinReward,
      isGolden: false,
      isMimic: spawnAsMimic,
      colorHex: cfg.colorHex,
      x: slot.cell.col + 0.5,
      z: slot.cell.row + 0.5,
      ring: slot.ring,
    });
  }

  for (let g = 0; g < bracket.goldenNpcCount; g++) {
    const gCell = ensureWalkableCell(
      grid,
      { col: vaultCell.col + (g === 0 ? 0 : 1), row: vaultCell.row },
      vaultCell,
    );
    npcs.push({
      uid: `fl${floorNumber}_gold_${g}`,
      entityId: goldCfg.id,
      displayName: goldCfg.displayName,
      role: 'NPC_Golden',
      coinReward: goldCfg.coinReward,
      isGolden: true,
      isMimic: false,
      colorHex: goldCfg.colorHex,
      x: gCell.col + 0.5,
      z: gCell.row + 0.5,
      ring: 3,
    });
  }

  const vaultChests: FloorChestSpawn[] = [];
  for (let c = 0; c < bracket.vaultChestCount; c++) {
    const cCell = ensureWalkableCell(
      grid,
      { col: vaultCell.col + (c === 0 ? 1 : -1), row: vaultCell.row + 1 },
      vaultCell,
    );
    vaultChests.push({
      uid: `fl${floorNumber}_chest_${c}`,
      coinReward: vaultChestCoins,
      x: cCell.col + 0.5,
      z: cCell.row + 0.5,
      collected: false,
    });
  }

  const patrolWaypoints: Vec2[] = plan.patrol.map((pt) => {
    const mc = findNearestWalkable(mirrorCell(pt));
    return { x: mc.col + 0.5, z: mc.row + 0.5 };
  });

  // Pick a safe Tyrant spawn far from entryLift.lobbyAnchor with no direct LOS (even through glass).
  const isSafeTyrantSpawn = (cell: GridCell, checkGlass: boolean): boolean => {
    const t = getTileAt(grid, cell.col, cell.row);
    if (t !== 'FLOOR' && t !== 'DRYWALL_RUBBLE' && t !== 'SEC_DOOR_OPEN') return false;
    if (isTileInLift(cell.col, cell.row, entryLift) || isTileInLift(cell.col, cell.row, exitLift)) {
      return false;
    }
    if (manhattan(cell, entryAnchor) < MIN_TYRANT_ENTRY_MANHATTAN_DIST) return false;
    if (
      hasLineOfSight(
        grid,
        cell.col + 0.5,
        cell.row + 0.5,
        entryAnchor.col + 0.5,
        entryAnchor.row + 0.5,
        checkGlass,
      )
    ) {
      return false;
    }
    return true;
  };

  let tyrantSpawnCell: GridCell | null = null;
  for (const pt of patrolWaypoints) {
    const candidate = { col: Math.floor(pt.x), row: Math.floor(pt.z) };
    if (isSafeTyrantSpawn(candidate, true)) {
      tyrantSpawnCell = candidate;
      break;
    }
  }
  if (!tyrantSpawnCell) {
    let bestDist = -1;
    for (let r = 1; r < size - 1; r++) {
      for (let c = 1; c < size - 1; c++) {
        const candidate = { col: c, row: r };
        if (!isSafeTyrantSpawn(candidate, true)) continue;
        const d = manhattan(candidate, entryAnchor);
        if (d > bestDist) {
          bestDist = d;
          tyrantSpawnCell = candidate;
        }
      }
    }
  }
  if (!tyrantSpawnCell) {
    let bestDist = -1;
    for (let r = 1; r < size - 1; r++) {
      for (let c = 1; c < size - 1; c++) {
        const candidate = { col: c, row: r };
        if (!isSafeTyrantSpawn(candidate, false)) continue;
        const d = manhattan(candidate, entryAnchor);
        if (d > bestDist) {
          bestDist = d;
          tyrantSpawnCell = candidate;
        }
      }
    }
  }
  const tyrantStart: Vec2 = tyrantSpawnCell
    ? { x: tyrantSpawnCell.col + 0.5, z: tyrantSpawnCell.row + 0.5 }
    : patrolWaypoints[0] ?? { x: vaultCell.col + 0.5, z: vaultCell.row + 0.5 };

  const traps = spawnFloorTraps(
    grid,
    floorNumber,
    bracket,
    entryLift,
    exitLift,
    fuseCell,
    npcs,
    vaultChests,
    tyrantStart,
    rng,
  );

  if (bracket.hazardPocketCount > 0) {
    placeHazardPockets(
      grid,
      bracket.hazardPocketCount,
      entryLift,
      exitLift,
      fuseCell,
      vaultCell,
      fuseCablePath,
      npcs,
      vaultChests,
      traps,
      rng,
    );
  }

  const loopsVerified = validateBlueprintLoops(
    grid,
    entryAnchor,
    fuseCell,
    vaultCell,
    exitAnchor,
  );
  enforceStrictLiftIntegrity(grid, entryLift);
  enforceStrictLiftIntegrity(grid, exitLift);
  const destructibleInteriorRatio = measureDestructibleRatio(grid, entryLift, exitLift);

  return {
    floorNumber,
    archetype,
    stageShape,
    size,
    grid,
    entryLift,
    exitLift,
    elevatorSpawn: { ...exitLift.spawn },
    elevatorPadTiles,
    doorGateTiles,
    doorGateRow,
    fusePos: { x: fuseCell.col + 0.5, z: fuseCell.row + 0.5 },
    cablePath,
    fuseCablePath,
    exitCablePath,
    npcs,
    vaultChests,
    traps,
    tyrantSpawn: { ...tyrantStart },
    patrolWaypoints,
    roomCount: 9,
    destructibleInteriorRatio,
    loopsVerified,
  };
}

const TRAP_TYPES: readonly TrapType[] = [
  'TRAP_LOOSE_TILE',
  'TRAP_CLOWN_MAT',
  'TRAP_SOAP_SLIDE',
  'TRAP_FAKE_VIP',
];

function isWalkableInteriorTile(tile: TileType): boolean {
  return (
    tile === 'FLOOR' ||
    tile === 'DRYWALL_RUBBLE' ||
    tile === 'SEC_DOOR_OPEN' ||
    tile === 'HAZARD_FIRE' ||
    tile === 'HAZARD_STEAM'
  );
}

function isSingleTileChokepoint(grid: TileType[][], col: number, row: number): boolean {
  const walkN = isWalkableInteriorTile(getTileAt(grid, col, row - 1));
  const walkS = isWalkableInteriorTile(getTileAt(grid, col, row + 1));
  const walkW = isWalkableInteriorTile(getTileAt(grid, col - 1, row));
  const walkE = isWalkableInteriorTile(getTileAt(grid, col + 1, row));
  const count = (walkN ? 1 : 0) + (walkS ? 1 : 0) + (walkW ? 1 : 0) + (walkE ? 1 : 0);
  if (count < 3) return true;
  if (!walkN && !walkS) return true;
  if (!walkW && !walkE) return true;
  return false;
}

function chebyshev(a: GridCell, b: GridCell): number {
  return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
}

function spawnFloorTraps(
  grid: TileType[][],
  floorNumber: number,
  bracket: FloorBracketConfig,
  entryLift: LiftSpec,
  exitLift: LiftSpec,
  fuseCell: GridCell,
  npcs: readonly FloorNpcSpawn[],
  vaultChests: readonly FloorChestSpawn[],
  tyrantSpawn: Vec2,
  rng: () => number,
): FloorTrapSpawn[] {
  const minCount = Math.max(0, bracket.trapCountMin);
  const maxCount = Math.max(minCount, bracket.trapCountMax);
  const targetCount = minCount + Math.floor(rng() * (maxCount - minCount + 1));
  if (targetCount === 0) return [];

  const size = grid.length;
  const occupied = new Set<string>();
  occupied.add(`${fuseCell.col},${fuseCell.row}`);
  for (const npc of npcs) {
    occupied.add(`${Math.floor(npc.x)},${Math.floor(npc.z)}`);
  }
  for (const chest of vaultChests) {
    occupied.add(`${Math.floor(chest.x)},${Math.floor(chest.z)}`);
  }
  occupied.add(`${Math.floor(tyrantSpawn.x)},${Math.floor(tyrantSpawn.z)}`);

  const candidates: GridCell[] = [];
  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      if (getTileAt(grid, c, r) !== 'FLOOR') continue;
      if (occupied.has(`${c},${r}`)) continue;
      if (isTileInLift(c, r, entryLift) || isTileInLift(c, r, exitLift)) continue;
      if (isPerimeterConcreteSeal(grid, c, r, entryLift, exitLift)) continue;
      const cell = { col: c, row: r };
      if (chebyshev(cell, entryLift.lobbyAnchor) <= 3) continue;
      if (chebyshev(cell, exitLift.lobbyAnchor) <= 3) continue;
      if (isSingleTileChokepoint(grid, c, r)) continue;
      candidates.push(cell);
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i]!;
    candidates[i] = candidates[j]!;
    candidates[j] = tmp;
  }

  const chosen: GridCell[] = [];
  for (const cell of candidates) {
    if (chosen.length >= targetCount) break;
    if (chosen.some((prev) => manhattan(prev, cell) < 2)) continue;
    chosen.push(cell);
  }
  if (chosen.length < targetCount) {
    const usedKeys = new Set(chosen.map((c) => `${c.col},${c.row}`));
    for (const cell of candidates) {
      if (chosen.length >= targetCount) break;
      const key = `${cell.col},${cell.row}`;
      if (usedKeys.has(key)) continue;
      usedKeys.add(key);
      chosen.push(cell);
    }
  }

  return chosen.map((cell, i) => ({
    uid: `fl${floorNumber}_trap_${i}`,
    type: TRAP_TYPES[i % TRAP_TYPES.length] ?? 'TRAP_LOOSE_TILE',
    col: cell.col,
    row: cell.row,
    x: cell.col + 0.5,
    z: cell.row + 0.5,
    state: 'ARMED',
    telegraphRemainingSec: 0,
    cooldownSec: 0,
  }));
}

function placeHazardPockets(
  grid: TileType[][],
  pocketCount: number,
  entryLift: LiftSpec,
  exitLift: LiftSpec,
  fuseCell: GridCell,
  vaultCell: GridCell,
  safeEntryToFusePath: readonly GridCell[],
  npcs: readonly FloorNpcSpawn[],
  vaultChests: readonly FloorChestSpawn[],
  traps: readonly FloorTrapSpawn[],
  rng: () => number,
): void {
  const size = grid.length;
  const protectedCells = new Set<string>();
  for (const c of safeEntryToFusePath) {
    protectedCells.add(`${c.col},${c.row}`);
  }
  protectedCells.add(`${fuseCell.col},${fuseCell.row}`);
  protectedCells.add(`${vaultCell.col},${vaultCell.row}`);
  for (const npc of npcs) {
    protectedCells.add(`${Math.floor(npc.x)},${Math.floor(npc.z)}`);
  }
  for (const chest of vaultChests) {
    protectedCells.add(`${Math.floor(chest.x)},${Math.floor(chest.z)}`);
  }
  for (const trap of traps) {
    protectedCells.add(`${trap.col},${trap.row}`);
  }

  const isEligibleHazardTile = (c: number, r: number): boolean => {
    if (c <= 0 || c >= size - 1 || r <= 0 || r >= size - 1) return false;
    if (getTileAt(grid, c, r) !== 'FLOOR') return false;
    if (protectedCells.has(`${c},${r}`)) return false;
    if (isTileInLift(c, r, entryLift) || isTileInLift(c, r, exitLift)) return false;
    if (isPerimeterConcreteSeal(grid, c, r, entryLift, exitLift)) return false;
    const cell = { col: c, row: r };
    if (chebyshev(cell, entryLift.lobbyAnchor) <= 2) return false;
    if (chebyshev(cell, exitLift.lobbyAnchor) <= 2) return false;
    return true;
  };

  const candidates: GridCell[] = [];
  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      if (isEligibleHazardTile(c, r)) {
        candidates.push({ col: c, row: r });
      }
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i]!;
    candidates[i] = candidates[j]!;
    candidates[j] = tmp;
  }

  const cardinalOffsets: readonly GridCell[] = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 },
  ];

  let placed = 0;
  const usedAnchors: GridCell[] = [];
  for (const anchor of candidates) {
    if (placed >= pocketCount) break;
    if (usedAnchors.some((u) => manhattan(u, anchor) < 4)) continue;
    const hazardType: TileType =
      placed % 2 === 0 ? 'HAZARD_FIRE' : 'HAZARD_STEAM';
    setTileAt(grid, anchor.col, anchor.row, hazardType);
    usedAnchors.push(anchor);

    // Optionally expand pocket by 1 adjacent safe FLOOR tile.
    for (const off of cardinalOffsets) {
      const nc = anchor.col + off.col;
      const nr = anchor.row + off.row;
      if (isEligibleHazardTile(nc, nr)) {
        setTileAt(grid, nc, nr, hazardType);
        break;
      }
    }
    placed += 1;
  }
}

function isSafeInteriorPartitionCandidate(
  grid: TileType[][],
  col: number,
  row: number,
  entryLift: LiftSpec,
  exitLift: LiftSpec,
): boolean {
  const size = grid.length;
  if (col <= 0 || col >= size - 1 || row <= 0 || row >= size - 1) return false;
  const tile = getTileAt(grid, col, row);
  if (
    tile !== 'DRYWALL' &&
    tile !== 'GLASS_WALL' &&
    tile !== 'SEC_DOOR_CLOSED' &&
    tile !== 'VAULT_DESK'
  ) {
    return false;
  }
  if (isTileInLift(col, row, entryLift) || isTileInLift(col, row, exitLift)) {
    return false;
  }
  if (isPerimeterConcreteSeal(grid, col, row, entryLift, exitLift)) {
    return false;
  }
  return true;
}

function carveInteriorReliefLoop(
  grid: TileType[][],
  start: GridCell,
  goal: GridCell,
  blockedCell: GridCell | null,
  entryLift: LiftSpec,
  exitLift: LiftSpec,
): boolean {
  const relief = findGridPath(grid, start, goal, {
    actor: 'PLAYER',
    doorGateOpen: false,
    destructibleCosts: {
      SEC_DOOR_CLOSED: 18,
      DRYWALL: 24,
      GLASS_WALL: 26,
      VAULT_DESK: 32,
    },
    blockedCellPredicate: (c, r) => {
      if (blockedCell && c === blockedCell.col && r === blockedCell.row) return true;
      const t = getTileAt(grid, c, r);
      if (isWalkableInteriorTile(t)) return false;
      return !isSafeInteriorPartitionCandidate(grid, c, r, entryLift, exitLift);
    },
  });

  if (!relief) return false;

  let carvedAny = false;
  for (const cell of relief.path) {
    const t = getTileAt(grid, cell.col, cell.row);
    if (isWalkableInteriorTile(t)) continue;
    if (!isSafeInteriorPartitionCandidate(grid, cell.col, cell.row, entryLift, exitLift)) {
      continue;
    }
    setTileAt(grid, cell.col, cell.row, t === 'VAULT_DESK' ? 'FLOOR' : 'SEC_DOOR_OPEN');
    carvedAny = true;
  }
  return carvedAny;
}

function ensureBlueprintLoops(
  grid: TileType[][],
  entryLobby: GridCell,
  fuseCell: GridCell,
  vaultCell: GridCell,
  exitLobby: GridCell,
  entryLift: LiftSpec,
  exitLift: LiftSpec,
): void {
  const pairs: ReadonlyArray<[GridCell, GridCell]> = [
    [entryLobby, fuseCell],
    [fuseCell, exitLobby],
    [vaultCell, exitLobby],
  ];

  const interiorWalkOpts = {
    actor: 'PLAYER' as const,
    doorGateOpen: false,
    blockedCellPredicate: (c: number, r: number) => !isWalkableInteriorTile(getTileAt(grid, c, r)),
  };

  for (let pass = 0; pass < 4; pass++) {
    let repaired = false;
    for (const [start, goal] of pairs) {
      const primary = findGridPath(grid, start, goal, interiorWalkOpts);
      if (!primary) {
        if (carveInteriorReliefLoop(grid, start, goal, null, entryLift, exitLift)) {
          repaired = true;
        }
        continue;
      }

      const mid = pickLoopTestMidpoint(primary.path, start, goal);
      if (!mid) continue;

      const alt = findGridPath(grid, start, goal, {
        actor: 'PLAYER',
        doorGateOpen: false,
        blockedCellPredicate: (c, r) =>
          (c === mid.col && r === mid.row) || !isWalkableInteriorTile(getTileAt(grid, c, r)),
      });
      if (!alt) {
        if (carveInteriorReliefLoop(grid, start, goal, mid, entryLift, exitLift)) {
          repaired = true;
        }
      }
    }
    if (!repaired) break;
  }
}

function pickLoopTestMidpoint(
  path: readonly GridCell[],
  start: GridCell,
  goal: GridCell,
): GridCell | null {
  if (path.length <= 2) return null;
  const midIdx = Math.floor(path.length / 2);
  const mid = path[midIdx];
  if (!mid) return null;
  if (
    (mid.col === start.col && mid.row === start.row) ||
    (mid.col === goal.col && mid.row === goal.row)
  ) {
    return null;
  }
  return mid;
}

function ensureWalkableCell(grid: TileType[][], cell: GridCell, fallback: GridCell): GridCell {
  const tile = getTileAt(grid, cell.col, cell.row);
  if (tile === 'FLOOR' || tile === 'DRYWALL_RUBBLE' || tile === 'SEC_DOOR_OPEN') {
    return cell;
  }
  const offsets: readonly GridCell[] = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 },
    { col: 1, row: 1 },
    { col: -1, row: 1 },
    { col: 1, row: -1 },
    { col: -1, row: -1 },
  ];
  for (const off of offsets) {
    const nc = cell.col + off.col;
    const nr = cell.row + off.row;
    const t = getTileAt(grid, nc, nr);
    if (t === 'FLOOR' || t === 'DRYWALL_RUBBLE' || t === 'SEC_DOOR_OPEN') {
      return { col: nc, row: nr };
    }
  }
  return fallback;
}

function hasIndependentLoopPair(
  grid: TileType[][],
  start: GridCell,
  goal: GridCell,
): boolean {
  const walkOpts = {
    actor: 'PLAYER' as const,
    doorGateOpen: false,
    blockedCellPredicate: (c: number, r: number) => !isWalkableInteriorTile(getTileAt(grid, c, r)),
  };
  const primary = findGridPath(grid, start, goal, walkOpts);
  if (!primary) return false;

  const mid = pickLoopTestMidpoint(primary.path, start, goal);
  if (!mid) return true;

  const alt = findGridPath(grid, start, goal, {
    actor: 'PLAYER',
    doorGateOpen: false,
    blockedCellPredicate: (c, r) =>
      (c === mid.col && r === mid.row) || !isWalkableInteriorTile(getTileAt(grid, c, r)),
  });
  return alt !== null;
}

function enforceStrictLiftIntegrity(grid: TileType[][], lift: LiftSpec): void {
  const dirs: readonly GridCell[] = [
    { col: 0, row: -1 },
    { col: 1, row: 0 },
    { col: 0, row: 1 },
    { col: -1, row: 0 },
  ];

  // Restore exact padTiles and doorGateTiles.
  for (const p of lift.padTiles) {
    setTileAt(grid, p.col, p.row, 'ELEVATOR_PAD');
  }
  for (const g of lift.doorGateTiles) {
    setTileAt(grid, g.col, g.row, 'DOOR_GATE');
  }

  // Seal every non-lift orthogonal neighbor of padTiles with SOLID_CONCRETE (back + both sides).
  for (const p of lift.padTiles) {
    for (const d of dirs) {
      const nc = p.col + d.col;
      const nr = p.row + d.row;
      if (isTileInLift(nc, nr, lift)) continue;
      setTileAt(grid, nc, nr, 'SOLID_CONCRETE');
    }
  }

  // Direction facing outward from doorGateTiles into the floor interior.
  const centerGate = lift.doorGateTiles[1];
  if (!centerGate) return;
  const outX = Math.sign(lift.lobbyAnchor.col - centerGate.col);
  const outZ = Math.sign(lift.lobbyAnchor.row - centerGate.row);

  for (const g of lift.doorGateTiles) {
    // Open the front tile directly facing into the floor lobby.
    const frontCol = g.col + outX;
    const frontRow = g.row + outZ;
    const frontTile = getTileAt(grid, frontCol, frontRow);
    if (frontTile !== 'FLOOR') {
      setTileAt(grid, frontCol, frontRow, 'FLOOR');
    }

    // Seal every other non-lift orthogonal neighbor (both sides of the doorway frame).
    for (const d of dirs) {
      const nc = g.col + d.col;
      const nr = g.row + d.row;
      if (isTileInLift(nc, nr, lift)) continue;
      if (nc === frontCol && nr === frontRow) continue;
      setTileAt(grid, nc, nr, 'SOLID_CONCRETE');
    }
  }

  setTileAt(grid, lift.lobbyAnchor.col, lift.lobbyAnchor.row, 'FLOOR');
}

export function validateBlueprintLoops(
  grid: TileType[][],
  entryLobby: GridCell,
  fuseCell: GridCell,
  vaultCell: GridCell,
  exitLobby: GridCell = entryLobby,
): boolean {
  return (
    hasIndependentLoopPair(grid, entryLobby, fuseCell) &&
    hasIndependentLoopPair(grid, fuseCell, exitLobby) &&
    hasIndependentLoopPair(grid, vaultCell, exitLobby)
  );
}
