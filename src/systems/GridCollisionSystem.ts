import type { GridCell, LiftSpec, TileType, Vec2, WalkActor } from '../types/schema';

export interface LiftWalkContext {
  entryLift?: LiftSpec;
  exitLift?: LiftSpec;
  entryLiftLocked?: boolean;
  fuseUnlocked?: boolean;
}

export function isTileInList(
  col: number,
  row: number,
  cells: readonly GridCell[],
): boolean {
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell && cell.col === col && cell.row === row) {
      return true;
    }
  }
  return false;
}

export function isTileInLift(
  col: number,
  row: number,
  lift: LiftSpec,
): boolean {
  return (
    isTileInList(col, row, lift.padTiles) ||
    isTileInList(col, row, lift.doorGateTiles)
  );
}

export function isDestructibleByTyrant(tile: TileType): boolean {
  return (
    tile === 'DRYWALL' ||
    tile === 'GLASS_WALL' ||
    tile === 'VAULT_DESK' ||
    tile === 'SEC_DOOR_CLOSED'
  );
}

export function isTileWalkable(
  tile: TileType,
  actor: WalkActor,
  doorGateOpen: boolean,
  isVaulting = false,
): boolean {
  switch (tile) {
    case 'FLOOR':
    case 'DRYWALL_RUBBLE':
    case 'SEC_DOOR_OPEN':
    case 'HAZARD_FIRE':
    case 'HAZARD_STEAM':
      return true;
    case 'VAULT_DESK':
      // Player can vault over desks during Adrenaline Dash; Tyrant must smash them.
      return actor === 'PLAYER' && isVaulting;
    case 'ELEVATOR_PAD':
      // Tyrant is strictly barred from entering the elevator cab.
      return actor === 'PLAYER';
    case 'DOOR_GATE':
      return actor === 'PLAYER' ? doorGateOpen : false;
    case 'SOLID_CONCRETE':
    case 'VOID':
    case 'DRYWALL':
    case 'GLASS_WALL':
    case 'SEC_DOOR_CLOSED':
      return false;
  }
}

export function isCellWalkableWithLifts(
  tile: TileType,
  col: number,
  row: number,
  actor: WalkActor,
  doorGateOpen: boolean,
  isVaulting = false,
  liftContext?: LiftWalkContext,
): boolean {
  if (!liftContext) {
    return isTileWalkable(tile, actor, doorGateOpen, isVaulting);
  }

  const { entryLift, exitLift, entryLiftLocked, fuseUnlocked } = liftContext;

  if (entryLift) {
    if (isTileInList(col, row, entryLift.padTiles)) {
      if (actor === 'TYRANT') return false;
      return isTileWalkable(tile, actor, doorGateOpen, isVaulting);
    }
    if (isTileInList(col, row, entryLift.doorGateTiles)) {
      if (actor === 'TYRANT') return false;
      if (entryLiftLocked) return false;
      return isTileWalkable(tile, actor, true, isVaulting);
    }
  }

  if (exitLift) {
    if (isTileInList(col, row, exitLift.padTiles)) {
      if (actor === 'TYRANT') return false;
      return isTileWalkable(tile, actor, doorGateOpen, isVaulting);
    }
    if (isTileInList(col, row, exitLift.doorGateTiles)) {
      if (actor === 'TYRANT') return false;
      if (!fuseUnlocked) return false;
      return isTileWalkable(tile, actor, true, isVaulting);
    }
  }

  return isTileWalkable(tile, actor, doorGateOpen, isVaulting);
}

export function getTileAt(grid: TileType[][], col: number, row: number): TileType {
  const rowData = grid[row];
  if (!rowData) {
    return 'SOLID_CONCRETE';
  }
  return rowData[col] ?? 'SOLID_CONCRETE';
}

export function getTileAtWorld(grid: TileType[][], x: number, z: number): TileType {
  return getTileAt(grid, Math.floor(x), Math.floor(z));
}

export function isOnTileType(
  grid: TileType[][],
  x: number,
  z: number,
  target: TileType,
): boolean {
  return getTileAtWorld(grid, x, z) === target;
}

export function setTileAt(
  grid: TileType[][],
  col: number,
  row: number,
  tile: TileType,
): boolean {
  const rowData = grid[row];
  if (!rowData || col < 0 || col >= rowData.length) {
    return false;
  }
  rowData[col] = tile;
  return true;
}

export function hasLineOfSight(
  grid: TileType[][],
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  seeThroughGlass = true,
): boolean {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  if (dist < 0.05) {
    return true;
  }
  const steps = Math.ceil(dist / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tile = getTileAtWorld(grid, x1 + (x2 - x1) * t, z1 + (z2 - z1) * t);
    if (
      tile === 'SOLID_CONCRETE' ||
      tile === 'VOID' ||
      tile === 'DRYWALL' ||
      tile === 'SEC_DOOR_CLOSED'
    ) {
      return false;
    }
    if (!seeThroughGlass && tile === 'GLASS_WALL') {
      return false;
    }
  }
  return true;
}

function resolveCircleVsTileOverlaps(
  grid: TileType[][],
  x: number,
  z: number,
  radius: number,
  actor: WalkActor,
  doorGateOpen: boolean,
  isVaulting: boolean,
  liftContext?: LiftWalkContext,
): Vec2 {
  let outX = x;
  let outZ = z;
  const minCol = Math.floor(outX - radius) - 1;
  const maxCol = Math.floor(outX + radius) + 1;
  const minRow = Math.floor(outZ - radius) - 1;
  const maxRow = Math.floor(outZ + radius) + 1;

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const tile = getTileAt(grid, col, row);
      if (
        isCellWalkableWithLifts(
          tile,
          col,
          row,
          actor,
          doorGateOpen,
          isVaulting,
          liftContext,
        )
      ) {
        continue;
      }

      const closestX = Math.max(col, Math.min(outX, col + 1));
      const closestZ = Math.max(row, Math.min(outZ, row + 1));
      const diffX = outX - closestX;
      const diffZ = outZ - closestZ;
      const distSq = diffX * diffX + diffZ * diffZ;

      if (distSq >= radius * radius) {
        continue;
      }

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        outX += (diffX / dist) * push;
        outZ += (diffZ / dist) * push;
      } else {
        const penLeft = Math.abs(outX - col);
        const penRight = Math.abs(col + 1 - outX);
        const penTop = Math.abs(outZ - row);
        const penBottom = Math.abs(row + 1 - outZ);
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);
        if (minPen === penLeft) outX = col - radius;
        else if (minPen === penRight) outX = col + 1 + radius;
        else if (minPen === penTop) outZ = row - radius;
        else outZ = row + 1 + radius;
      }
    }
  }

  return { x: outX, z: outZ };
}

export function resolveCircleGridMove(
  grid: TileType[][],
  x: number,
  z: number,
  dx: number,
  dz: number,
  radius: number,
  actor: WalkActor,
  doorGateOpen: boolean,
  isVaulting = false,
  liftContext?: LiftWalkContext,
): Vec2 {
  const maxDelta = Math.max(Math.abs(dx), Math.abs(dz));
  const steps = Math.max(1, Math.ceil(maxDelta / 0.22));
  const stepX = dx / steps;
  const stepZ = dz / steps;

  let curX = x;
  let curZ = z;

  for (let i = 0; i < steps; i++) {
    const afterX = resolveCircleVsTileOverlaps(
      grid,
      curX + stepX,
      curZ,
      radius,
      actor,
      doorGateOpen,
      isVaulting,
      liftContext,
    );
    curX = afterX.x;
    curZ = afterX.z;

    const afterZ = resolveCircleVsTileOverlaps(
      grid,
      curX,
      curZ + stepZ,
      radius,
      actor,
      doorGateOpen,
      isVaulting,
      liftContext,
    );
    curX = afterZ.x;
    curZ = afterZ.z;
  }

  return { x: curX, z: curZ };
}

export interface PathSearchOptions {
  actor: WalkActor;
  doorGateOpen: boolean;
  destructibleCosts?: Partial<Record<TileType, number>>;
  blockedCellPredicate?: (col: number, row: number) => boolean;
  liftContext?: LiftWalkContext;
}

export interface PathSearchResult {
  path: GridCell[];
  cost: number;
}

const CARDINAL_DIRS: readonly GridCell[] = [
  { col: 0, row: -1 },
  { col: 1, row: 0 },
  { col: 0, row: 1 },
  { col: -1, row: 0 },
];

export function findGridPath(
  grid: TileType[][],
  start: GridCell,
  goal: GridCell,
  options: PathSearchOptions,
): PathSearchResult | null {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  if (width === 0 || height === 0) {
    return null;
  }
  if (start.col === goal.col && start.row === goal.row) {
    return { path: [{ col: start.col, row: start.row }], cost: 0 };
  }

  const total = width * height;
  const dist = new Float64Array(total);
  dist.fill(Infinity);
  const parent = new Int32Array(total);
  parent.fill(-1);

  const toIdx = (col: number, row: number) => row * width + col;
  const startIdx = toIdx(start.col, start.row);
  const goalIdx = toIdx(goal.col, goal.row);
  if (startIdx < 0 || startIdx >= total || goalIdx < 0 || goalIdx >= total) {
    return null;
  }

  const weighted = options.destructibleCosts !== undefined;
  dist[startIdx] = 0;
  const queue: number[] = [startIdx];

  while (queue.length > 0) {
    let bestIdx = queue[0] ?? -1;
    let bestDist = dist[bestIdx] ?? Infinity;

    if (weighted && queue.length > 1) {
      let bestPos = 0;
      for (let i = 1; i < queue.length; i++) {
        const candidate = queue[i] ?? -1;
        const d = dist[candidate] ?? Infinity;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = candidate;
          bestPos = i;
        }
      }
      queue.splice(bestPos, 1);
    } else {
      queue.shift();
    }

    if (bestIdx === goalIdx) {
      break;
    }

    const col = bestIdx % width;
    const row = Math.floor(bestIdx / width);

    for (const dir of CARDINAL_DIRS) {
      const nc = col + dir.col;
      const nr = row + dir.row;
      if (nc < 0 || nc >= width || nr < 0 || nr >= height) {
        continue;
      }
      if (options.blockedCellPredicate && options.blockedCellPredicate(nc, nr)) {
        continue;
      }

      const tile = getTileAt(grid, nc, nr);
      let stepCost = 1;
      if (
        !isCellWalkableWithLifts(
          tile,
          nc,
          nr,
          options.actor,
          options.doorGateOpen,
          false,
          options.liftContext,
        )
      ) {
        const overrideCost = options.destructibleCosts?.[tile];
        if (overrideCost !== undefined) {
          stepCost = overrideCost;
        } else {
          continue;
        }
      }

      const nextIdx = toIdx(nc, nr);
      const nextDist = bestDist + stepCost;
      if (nextDist < (dist[nextIdx] ?? Infinity)) {
        dist[nextIdx] = nextDist;
        parent[nextIdx] = bestIdx;
        queue.push(nextIdx);
      }
    }
  }

  const finalCost = dist[goalIdx] ?? Infinity;
  if (!Number.isFinite(finalCost)) {
    return null;
  }

  const path: GridCell[] = [];
  let cursor = goalIdx;
  while (cursor !== -1) {
    path.push({ col: cursor % width, row: Math.floor(cursor / width) });
    if (cursor === startIdx) {
      break;
    }
    cursor = parent[cursor] ?? -1;
  }
  path.reverse();

  return { path, cost: finalCost };
}
