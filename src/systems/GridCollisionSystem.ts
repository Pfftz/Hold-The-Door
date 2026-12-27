import type { GridCell, TileType, Vec2, WalkActor } from '../types/schema';

export function isTileWalkable(
  tile: TileType,
  actor: WalkActor,
  doorGateOpen: boolean,
): boolean {
  switch (tile) {
    case 'FLOOR':
    case 'DRYWALL_RUBBLE':
    case 'HAZARD_FIRE':
    case 'HAZARD_STEAM':
      return true;
    case 'ELEVATOR_PAD':
      // Tyrant is strictly barred from entering the elevator cab.
      return actor === 'PLAYER';
    case 'DOOR_GATE':
      return actor === 'PLAYER' ? doorGateOpen : false;
    case 'SOLID_CONCRETE':
    case 'DRYWALL':
    case 'GLASS_WALL':
      return false;
  }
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

function resolveCircleVsTileOverlaps(
  grid: TileType[][],
  x: number,
  z: number,
  radius: number,
  actor: WalkActor,
  doorGateOpen: boolean,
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
      if (isTileWalkable(tile, actor, doorGateOpen)) {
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

/**
 * Axis-separated sub-stepped circle-vs-tile collision for snag-free corner sliding.
 */
export function resolveCircleGridMove(
  grid: TileType[][],
  x: number,
  z: number,
  dx: number,
  dz: number,
  radius: number,
  actor: WalkActor,
  doorGateOpen: boolean,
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
    );
    curX = afterZ.x;
    curZ = afterZ.z;
  }

  return { x: curX, z: curZ };
}

export interface PathSearchOptions {
  actor: WalkActor;
  doorGateOpen: boolean;
  drywallCost?: number | null;
  blockedCellPredicate?: (col: number, row: number) => boolean;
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

  dist[startIdx] = 0;
  const queue: number[] = [startIdx];

  while (queue.length > 0) {
    let bestPos = 0;
    let bestIdx = queue[0] ?? -1;
    let bestDist = dist[bestIdx] ?? Infinity;

    if (options.drywallCost != null && queue.length > 1) {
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
      if (!isTileWalkable(tile, options.actor, options.doorGateOpen)) {
        if (tile === 'DRYWALL' && options.drywallCost != null) {
          stepCost = options.drywallCost;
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
