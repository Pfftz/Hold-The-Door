import type {
  FloorArchetype,
  FloorBracketConfig,
  FloorTrapSpawn,
  GridCell,
  LiftSpec,
  NpcEntityConfig,
  StageShape,
  TileType,
  Vec2,
} from '../types/schema';
import {
  findGridPath,
  getTileAt,
  isDestructibleByTyrant,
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

function measureDestructibleRatio(grid: TileType[][], doorGateRow: number): number {
  const size = grid.length;
  let totalObstacles = 0;
  let destructible = 0;
  for (let r = 1; r < doorGateRow; r++) {
    for (let c = 1; c < size - 1; c++) {
      const t = getTileAt(grid, c, r);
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
  const rng = mulberry32((runSeed * 31337 + floorNumber * 104729) >>> 0);
  const flipX = rng() > 0.5;

  const grid: TileType[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 'FLOOR' as TileType),
  );

  // Outer perimeter concrete shell.
  fillRect(grid, 0, 0, size - 1, 0, 'SOLID_CONCRETE');
  fillRect(grid, 0, size - 1, size - 1, size - 1, 'SOLID_CONCRETE');
  fillRect(grid, 0, 0, 0, size - 1, 'SOLID_CONCRETE');
  fillRect(grid, size - 1, 0, size - 1, size - 1, 'SOLID_CONCRETE');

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

  const centerCol = Math.floor(size / 2);
  const doorGateRow = size - 4;
  const cabLeft = centerCol - 2;
  const cabRight = centerCol + 2;

  // Stamp Elevator Cab after mirror so it stays consistently south-center.
  fillRect(grid, cabLeft, doorGateRow, cabRight, size - 1, 'SOLID_CONCRETE');
  const elevatorPadTiles: GridCell[] = [];
  const doorGateTiles: GridCell[] = [];
  for (let c = centerCol - 1; c <= centerCol + 1; c++) {
    setTileAt(grid, c, doorGateRow, 'DOOR_GATE');
    doorGateTiles.push({ col: c, row: doorGateRow });
    for (let r = doorGateRow + 1; r <= size - 2; r++) {
      setTileAt(grid, c, r, 'ELEVATOR_PAD');
      elevatorPadTiles.push({ col: c, row: r });
    }
  }
  fillRect(grid, centerCol - 3, doorGateRow - 3, centerCol + 3, doorGateRow - 1, 'FLOOR');

  const fuseCell = ensureWalkableCell(grid, mirrorCell(plan.fuseCell), {
    col: centerCol,
    row: doorGateRow - 6,
  });
  const vaultCell = ensureWalkableCell(grid, mirrorCell(plan.vaultCell), {
    col: 4,
    row: 4,
  });
  const ring1Spot = ensureWalkableCell(grid, mirrorCell(plan.ring1Spot), {
    col: centerCol - 2,
    row: doorGateRow - 3,
  });
  const ring3NpcSpot = ensureWalkableCell(grid, mirrorCell(plan.ring3NpcSpot), {
    col: size - 5,
    row: 4,
  });

  const cableStart: GridCell = { col: centerCol, row: doorGateRow - 1 };
  const cableRes = findGridPath(grid, cableStart, fuseCell, {
    actor: 'PLAYER',
    doorGateOpen: true,
    destructibleCosts: { DRYWALL: 20, GLASS_WALL: 20, VAULT_DESK: 20 },
  });
  const cablePath = cableRes ? cableRes.path : [cableStart, fuseCell];

  const normalPool = entities.filter((e) => e.role === 'NPC_Normal');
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
      cell: ensureWalkableCell(grid, mirrorCell(s), fuseCell),
      ring: 2 as const,
    })),
    { cell: ring3NpcSpot, ring: 3 },
  ];

  for (let i = 0; i < bracket.normalNpcCount; i++) {
    const slot = plannedNormals[i % plannedNormals.length]!;
    const cfg = pickNormal(i);
    npcs.push({
      uid: `fl${floorNumber}_npc_${i}`,
      entityId: cfg.id,
      displayName: cfg.displayName,
      role: cfg.role,
      coinReward: cfg.coinReward,
      isGolden: false,
      isMimic: false,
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
    const mc = ensureWalkableCell(grid, mirrorCell(pt), vaultCell);
    return { x: mc.col + 0.5, z: mc.row + 0.5 };
  });

  // Spawn Stalker near the Ring 3 Vault patrol opposite the elevator lobby.
  const tyrantStart = patrolWaypoints[0] ?? { x: vaultCell.col + 0.5, z: vaultCell.row + 0.5 };

  const loopsVerified = validateBlueprintLoops(grid, cableStart, fuseCell, vaultCell);
  const destructibleInteriorRatio = measureDestructibleRatio(grid, doorGateRow);

  const legacyLift: LiftSpec = {
    edge: 'S',
    spawn: { x: centerCol + 0.5, z: doorGateRow + 1.6 },
    padTiles: elevatorPadTiles,
    doorGateTiles,
    lobbyAnchor: cableStart,
  };

  return {
    floorNumber,
    archetype,
    stageShape: 'RECT',
    size,
    grid,
    entryLift: legacyLift,
    exitLift: legacyLift,
    elevatorSpawn: { ...legacyLift.spawn },
    elevatorPadTiles,
    doorGateTiles,
    doorGateRow,
    fusePos: { x: fuseCell.col + 0.5, z: fuseCell.row + 0.5 },
    cablePath,
    fuseCablePath: cablePath,
    exitCablePath: [...cablePath].reverse(),
    npcs,
    vaultChests,
    traps: [],
    tyrantSpawn: { ...tyrantStart },
    patrolWaypoints,
    roomCount: 9,
    destructibleInteriorRatio,
    loopsVerified,
  };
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

export function validateBlueprintLoops(
  grid: TileType[][],
  lobbyGate: GridCell,
  fuseCell: GridCell,
  vaultCell: GridCell,
): boolean {
  const walkOpts = { actor: 'PLAYER' as const, doorGateOpen: true };
  const fusePath = findGridPath(grid, fuseCell, lobbyGate, walkOpts);
  const vaultPath = findGridPath(grid, vaultCell, lobbyGate, walkOpts);
  if (!fusePath || !vaultPath) {
    return false;
  }

  // Block a mid-point along the shortest fuse path to confirm an alternate loop route exists.
  const midIdx = Math.floor(fusePath.path.length / 2);
  const mid = fusePath.path[midIdx];
  if (!mid || mid.row >= lobbyGate.row - 1) {
    return true;
  }
  const alt = findGridPath(grid, fuseCell, lobbyGate, {
    actor: 'PLAYER',
    doorGateOpen: true,
    blockedCellPredicate: (c, r) => c === mid.col && r === mid.row,
  });
  return alt !== null || findGridPath(grid, fuseCell, lobbyGate, {
    actor: 'PLAYER',
    doorGateOpen: true,
    destructibleCosts: { DRYWALL: 3, GLASS_WALL: 2, VAULT_DESK: 2, SEC_DOOR_CLOSED: 4 },
    blockedCellPredicate: (c, r) => c === mid.col && r === mid.row,
  }) !== null;
}
