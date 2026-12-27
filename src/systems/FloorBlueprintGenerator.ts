import type {
  FloorBracketConfig,
  GridCell,
  NpcEntityConfig,
  TileType,
  Vec2,
} from '../types/schema';
import { findGridPath, getTileAt, setTileAt } from './GridCollisionSystem';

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
  size: number;
  grid: TileType[][];
  elevatorSpawn: Vec2;
  elevatorPadTiles: GridCell[];
  doorGateTiles: GridCell[];
  doorGateRow: number;
  fusePos: Vec2;
  cablePath: GridCell[];
  npcs: FloorNpcSpawn[];
  vaultChests: FloorChestSpawn[];
  tyrantSpawn: Vec2;
  patrolWaypoints: Vec2[];
  roomCount: number;
  loopsVerified: boolean;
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
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      setTileAt(grid, c, r, tile);
    }
  }
}

export function generateFloorBlueprint(
  floorNumber: number,
  bracket: FloorBracketConfig,
  entities: readonly NpcEntityConfig[],
  vaultChestCoins: number,
  runSeed = 1337,
): FloorBlueprint {
  const size = Math.max(24, bracket.gridSize);
  const rng = mulberry32(runSeed * 31 + floorNumber * 997);

  const grid: TileType[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 'FLOOR' as TileType),
  );

  // Outer perimeter concrete shell.
  fillRect(grid, 0, 0, size - 1, 0, 'SOLID_CONCRETE');
  fillRect(grid, 0, size - 1, size - 1, size - 1, 'SOLID_CONCRETE');
  fillRect(grid, 0, 0, 0, size - 1, 'SOLID_CONCRETE');
  fillRect(grid, size - 1, 0, size - 1, size - 1, 'SOLID_CONCRETE');

  const centerCol = Math.floor(size / 2);
  const doorGateRow = size - 4;
  const cabLeft = centerCol - 2;
  const cabRight = centerCol + 2;

  // Elevator cab framing at south-center; cab interior is non-walkable for Tyrant.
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

  // Partition lines forming 9 wing rooms + Ring 1 Lobby + Elevator Cab (10+ spaces).
  const vWall1 = Math.floor(size * 0.32);
  const vWall2 = size - 1 - vWall1;
  const hWall1 = Math.floor(size * 0.30);
  const hWall2 = Math.floor(size * 0.60);

  fillRect(grid, vWall1, 1, vWall1, hWall2 + 5, 'DRYWALL');
  fillRect(grid, vWall2, 1, vWall2, hWall2 + 5, 'DRYWALL');
  fillRect(grid, 1, hWall1, size - 2, hWall1, 'DRYWALL');
  fillRect(grid, 1, hWall2, size - 2, hWall2, 'DRYWALL');

  // Anchor intersections with indestructible concrete so Tyrant cannot flatten the whole floor.
  const anchorPoints: GridCell[] = [
    { col: vWall1, row: hWall1 },
    { col: vWall2, row: hWall1 },
    { col: vWall1, row: hWall2 },
    { col: vWall2, row: hWall2 },
    { col: vWall1, row: hWall2 + 5 },
    { col: vWall2, row: hWall2 + 5 },
  ];
  for (const pt of anchorPoints) {
    setTileAt(grid, pt.col, pt.row, 'SOLID_CONCRETE');
  }

  // Structural 2x2 concrete pillars inside central corridors for juking and sightline breaks.
  const midRow = Math.floor((hWall1 + hWall2) / 2);
  fillRect(grid, centerCol - 1, midRow - 1, centerCol, midRow, 'SOLID_CONCRETE');
  fillRect(grid, vWall1 - 4, hWall2 + 2, vWall1 - 3, hWall2 + 3, 'SOLID_CONCRETE');
  fillRect(grid, vWall2 + 3, hWall2 + 2, vWall2 + 4, hWall2 + 3, 'SOLID_CONCRETE');

  // Carve wide 2-tile doorways ensuring multiple independent loops across every wing.
  const openDoor = (c: number, r: number, horizontal: boolean) => {
    setTileAt(grid, c, r, 'FLOOR');
    if (horizontal) {
      setTileAt(grid, c + 1, r, 'FLOOR');
    } else {
      setTileAt(grid, c, r + 1, 'FLOOR');
    }
  };

  // Ring 1 Lobby <-> West / Center / East Ring 2 connectors.
  openDoor(Math.floor(vWall1 / 2), hWall2, true);
  openDoor(centerCol - 1, hWall2, true);
  openDoor(vWall2 + Math.floor((size - 1 - vWall2) / 2) - 1, hWall2, true);
  openDoor(vWall1, hWall2 + 2, false);
  openDoor(vWall2, hWall2 + 2, false);

  // Mid-ring horizontal connectors (West <-> Center <-> East).
  openDoor(vWall1, hWall1 + 3, false);
  openDoor(vWall2, hWall1 + 3, false);
  openDoor(vWall1, hWall2 - 3, false);
  openDoor(vWall2, hWall2 - 3, false);

  // Ring 3 Vault glass windows (NW and NE corners) so Golden VIPs gleam visibly from Ring 2.
  fillRect(grid, 2, hWall1, 4, hWall1, 'GLASS_WALL');
  fillRect(grid, size - 5, hWall1, size - 3, hWall1, 'GLASS_WALL');
  fillRect(grid, vWall1, 2, vWall1, 3, 'GLASS_WALL');
  fillRect(grid, vWall2, 2, vWall2, 3, 'GLASS_WALL');

  // Two distinct open escape doors per Ring 3 Vault room (loop invariant).
  openDoor(vWall1 - 3, hWall1, true);
  openDoor(vWall1, hWall1 - 3, false);
  openDoor(vWall2 + 2, hWall1, true);
  openDoor(vWall2, hWall1 - 3, false);
  openDoor(centerCol - 1, hWall1, true);

  // Guarantee central Ring 1 lobby stays clear directly outside DOOR_GATE.
  fillRect(grid, centerCol - 3, doorGateRow - 3, centerCol + 3, doorGateRow - 1, 'FLOOR');

  const nwCenter: GridCell = { col: Math.floor(vWall1 / 2), row: Math.floor(hWall1 / 2) };
  const neCenter: GridCell = {
    col: Math.floor((vWall2 + size - 1) / 2),
    row: Math.floor(hWall1 / 2),
  };
  const ncCenter: GridCell = { col: centerCol, row: Math.floor(hWall1 / 2) };
  const mwCenter: GridCell = {
    col: Math.floor(vWall1 / 2),
    row: Math.floor((hWall1 + hWall2) / 2),
  };
  const meCenter: GridCell = {
    col: Math.floor((vWall2 + size - 1) / 2),
    row: Math.floor((hWall1 + hWall2) / 2),
  };
  const mcNorth: GridCell = { col: centerCol, row: hWall1 + 2 };
  const swLobby: GridCell = { col: vWall1 - 2, row: doorGateRow - 2 };
  const seLobby: GridCell = { col: vWall2 + 2, row: doorGateRow - 2 };
  const lobbyNorthLeft: GridCell = { col: centerCol - 3, row: hWall2 + 2 };
  const lobbyNorthRight: GridCell = { col: centerCol + 3, row: hWall2 + 2 };

  // Select Ring 2 Fuse wing deterministically per floor.
  const fuseCandidates: GridCell[] = [ncCenter, mwCenter, meCenter];
  const fuseCell = fuseCandidates[Math.floor(rng() * fuseCandidates.length)] ?? ncCenter;
  setTileAt(grid, fuseCell.col, fuseCell.row, 'FLOOR');
  const fusePos: Vec2 = { x: fuseCell.col + 0.5, z: fuseCell.row + 0.5 };

  const cableStart: GridCell = { col: centerCol, row: doorGateRow - 1 };
  const cableResult = findGridPath(grid, cableStart, fuseCell, {
    actor: 'PLAYER',
    doorGateOpen: true,
  });
  const cablePath = cableResult ? cableResult.path : [cableStart, fuseCell];

  const normalPool = entities.filter((e) => e.role === 'NPC_Normal');
  const goldenConfig = entities.find((e) => e.role === 'NPC_Golden');
  const pickNormal = (idx: number): NpcEntityConfig => {
    const fallback: NpcEntityConfig = {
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
    return normalPool[idx % Math.max(1, normalPool.length)] ?? fallback;
  };

  const normalSpots: Array<{ cell: GridCell; ring: 1 | 2 | 3 }> = [
    { cell: lobbyNorthLeft, ring: 1 },
    { cell: lobbyNorthRight, ring: 1 },
    { cell: { col: mcNorth.col + 2, row: mcNorth.row }, ring: 2 },
    { cell: swLobby, ring: 2 },
    { cell: seLobby, ring: 2 },
    { cell: { col: mwCenter.col, row: mwCenter.row + 2 }, ring: 2 },
    { cell: { col: meCenter.col, row: meCenter.row + 2 }, ring: 2 },
  ];

  const npcs: FloorNpcSpawn[] = [];
  for (let i = 0; i < bracket.normalNpcCount; i++) {
    const spot = normalSpots[i % normalSpots.length] ?? { cell: lobbyNorthLeft, ring: 1 };
    const cfg = pickNormal(i);
    const safeCell = ensureWalkableCell(grid, spot.cell, fuseCell);
    npcs.push({
      uid: `fl${floorNumber}_npc_${i}`,
      entityId: cfg.id,
      displayName: cfg.displayName,
      role: cfg.role,
      coinReward: cfg.coinReward,
      isGolden: false,
      isMimic: false,
      colorHex: cfg.colorHex,
      x: safeCell.col + 0.5,
      z: safeCell.row + 0.5,
      ring: spot.ring,
    });
  }

  const vaultCells: GridCell[] = [nwCenter, neCenter];
  const goldCfg: NpcEntityConfig = goldenConfig ?? {
    id: 'NPC_GOLD_01',
    displayName: 'Golden VIP',
    role: 'NPC_Golden',
    coinReward: 60,
    stackWeight: 1,
    isGolden: true,
    isMimic: false,
    mimicTellDelaySec: null,
    mimicTellDurationSec: null,
    unlockFloor: 10,
    colorHex: '#FBBF24',
  };

  for (let g = 0; g < bracket.goldenNpcCount; g++) {
    const raw = vaultCells[g % vaultCells.length] ?? nwCenter;
    const safeCell = ensureWalkableCell(grid, { col: raw.col - 1, row: raw.row }, fuseCell);
    npcs.push({
      uid: `fl${floorNumber}_gold_${g}`,
      entityId: goldCfg.id,
      displayName: goldCfg.displayName,
      role: 'NPC_Golden',
      coinReward: goldCfg.coinReward,
      isGolden: true,
      isMimic: false,
      colorHex: goldCfg.colorHex,
      x: safeCell.col + 0.5,
      z: safeCell.row + 0.5,
      ring: 3,
    });
  }

  const vaultChests: FloorChestSpawn[] = [];
  for (let c = 0; c < bracket.vaultChestCount; c++) {
    const raw = vaultCells[(c + 1) % vaultCells.length] ?? neCenter;
    const safeCell = ensureWalkableCell(grid, { col: raw.col + 1, row: raw.row + 1 }, fuseCell);
    vaultChests.push({
      uid: `fl${floorNumber}_chest_${c}`,
      coinReward: vaultChestCoins,
      x: safeCell.col + 0.5,
      z: safeCell.row + 0.5,
      collected: false,
    });
  }

  // Place Tyrant far north, opposite the Fuse room so early Ring 1 feels safe.
  const tyrantCell =
    fuseCell.col < centerCol
      ? { col: neCenter.col, row: neCenter.row }
      : fuseCell.col > centerCol
        ? { col: nwCenter.col, row: nwCenter.row }
        : { col: nwCenter.col, row: nwCenter.row };
  const tyrantSafe = ensureWalkableCell(grid, tyrantCell, ncCenter);

  const loopsVerified = validateBlueprintLoops(
    grid,
    cableStart,
    fuseCell,
    vaultCells,
    [
      { col: vWall1, row: hWall1 - 3 },
      { col: vWall2, row: hWall1 - 3 },
      { col: centerCol - 1, row: hWall2 },
    ],
  );

  return {
    floorNumber,
    size,
    grid,
    elevatorSpawn: { x: centerCol + 0.5, z: doorGateRow + 1.6 },
    elevatorPadTiles,
    doorGateTiles,
    doorGateRow,
    fusePos,
    cablePath,
    npcs,
    vaultChests,
    tyrantSpawn: { x: tyrantSafe.col + 0.5, z: tyrantSafe.row + 0.5 },
    patrolWaypoints: [
      { x: nwCenter.col + 0.5, z: nwCenter.row + 0.5 },
      { x: ncCenter.col + 0.5, z: ncCenter.row + 0.5 },
      { x: neCenter.col + 0.5, z: neCenter.row + 0.5 },
    ],
    roomCount: 10,
    loopsVerified,
  };
}

function ensureWalkableCell(grid: TileType[][], cell: GridCell, fallback: GridCell): GridCell {
  const tile = getTileAt(grid, cell.col, cell.row);
  if (tile === 'FLOOR' || tile === 'DRYWALL_RUBBLE') {
    return cell;
  }
  const offsets: readonly GridCell[] = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 },
  ];
  for (const off of offsets) {
    const nc = cell.col + off.col;
    const nr = cell.row + off.row;
    if (getTileAt(grid, nc, nr) === 'FLOOR') {
      return { col: nc, row: nr };
    }
  }
  return fallback;
}

/**
 * Verifies every key destination has >= 2 independent loopable return routes to DOOR_GATE.
 */
export function validateBlueprintLoops(
  grid: TileType[][],
  lobbyGate: GridCell,
  fuseCell: GridCell,
  vaultCells: readonly GridCell[],
  chokeDoorways: readonly GridCell[],
): boolean {
  const targets = [fuseCell, ...vaultCells];
  for (const target of targets) {
    const basePath = findGridPath(grid, target, lobbyGate, {
      actor: 'PLAYER',
      doorGateOpen: true,
    });
    if (!basePath) {
      return false;
    }

    for (const choke of chokeDoorways) {
      if (
        Math.abs(choke.col - target.col) <= 1 &&
        Math.abs(choke.row - target.row) <= 1
      ) {
        continue;
      }
      const altPath = findGridPath(grid, target, lobbyGate, {
        actor: 'PLAYER',
        doorGateOpen: true,
        blockedCellPredicate: (col, row) =>
          (col === choke.col || col === choke.col + 1) &&
          (row === choke.row || row === choke.row + 1),
      });
      if (!altPath) {
        return false;
      }
    }
  }
  return true;
}
