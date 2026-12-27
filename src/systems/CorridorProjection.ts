import type { CorridorGeometryConfig, LaneIndex } from '../types/schema';

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
  laneSpacing: number;
}

export interface EntityBounds {
  x: number;
  y: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  scale: number;
}

export const BASE_VISUAL_WIDTH = 100;
export const BASE_VISUAL_HEIGHT = 148;
export const MIN_ENTITY_SCALE = 0.25;

export function laneSpacingAtProgress(progress: number, geo: CorridorGeometryConfig): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return geo.vanishingLaneSpacingPx + (geo.nearLaneSpacingPx - geo.vanishingLaneSpacingPx) * clamped;
}

export function projectEntity(
  lane: LaneIndex,
  progress: number,
  geo: CorridorGeometryConfig,
): ProjectedPoint {
  const clamped = Math.max(0, Math.min(1, progress));
  const scale = MIN_ENTITY_SCALE + (1 - MIN_ENTITY_SCALE) * clamped;
  const laneSpacing = laneSpacingAtProgress(clamped, geo);
  return {
    x: geo.vanishingPointX + lane * laneSpacing,
    y: geo.vanishingPointY + (geo.doorThresholdY - geo.vanishingPointY) * clamped,
    scale,
    laneSpacing,
  };
}

/**
 * Returns logical 720x1280 AABB anchored at the entity's feet (x, y).
 * Monsters receive a generous 1.25x box with a 56px floor, while real NPCs
 * and unrevealed mimics use a tighter 0.85x core box to reduce unfair friendly fire.
 * Horizontal hit width is capped to 85% of lane spacing so far-depth lanes never overlap.
 */
export function getEntityBounds(
  lane: LaneIndex,
  progress: number,
  isMonsterTarget: boolean,
  geo: CorridorGeometryConfig,
): EntityBounds {
  const projected = projectEntity(lane, progress, geo);
  const visualW = BASE_VISUAL_WIDTH * projected.scale;
  const visualH = BASE_VISUAL_HEIGHT * projected.scale;

  const rawW = isMonsterTarget
    ? Math.max(visualW * geo.monsterHitboxWidthMult, geo.minFarMonsterHitboxPx)
    : visualW * geo.npcFriendlyFireHitboxWidthMult;
  const rawH = isMonsterTarget
    ? Math.max(visualH * geo.monsterHitboxWidthMult, geo.minFarMonsterHitboxPx)
    : visualH * 0.9;

  const width = Math.min(rawW, projected.laneSpacing * geo.maxLaneHitboxCoverageRatio);
  const height = rawH;

  return {
    x: projected.x,
    y: projected.y,
    left: projected.x - width * 0.5,
    right: projected.x + width * 0.5,
    top: projected.y - height,
    bottom: projected.y,
    width,
    height,
    scale: projected.scale,
  };
}

/**
 * Liang-Barsky slab intersection for a moving projectile segment against an AABB.
 * Prevents tunneling when fast projectiles (2000 px/s) span > 56px during 30 FPS spikes.
 * Returns normalized hit time t in [0, 1], or null if no intersection occurs.
 */
export function intersectSweptSegmentAABB(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  box: EntityBounds,
): number | null {
  const dx = x1 - x0;
  const dy = y1 - y0;

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x0 < box.left || x0 > box.right) {
      return null;
    }
  } else {
    const invDx = 1 / dx;
    let tx1 = (box.left - x0) * invDx;
    let tx2 = (box.right - x0) * invDx;
    if (tx1 > tx2) {
      const tmp = tx1;
      tx1 = tx2;
      tx2 = tmp;
    }
    tMin = Math.max(tMin, tx1);
    tMax = Math.min(tMax, tx2);
    if (tMin > tMax) {
      return null;
    }
  }

  if (Math.abs(dy) < 1e-8) {
    if (y0 < box.top || y0 > box.bottom) {
      return null;
    }
  } else {
    const invDy = 1 / dy;
    let ty1 = (box.top - y0) * invDy;
    let ty2 = (box.bottom - y0) * invDy;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
    }
    tMin = Math.max(tMin, ty1);
    tMax = Math.min(tMax, ty2);
    if (tMin > tMax) {
      return null;
    }
  }

  return tMin >= 0 && tMin <= 1 ? tMin : null;
}

export function computeSafeSlamProgress(
  effectiveDoorCloseMs: number,
  unkillableRushSec: number,
): number {
  if (unkillableRushSec <= 0) {
    return 0;
  }
  const closeSec = effectiveDoorCloseMs / 1000;
  return Math.max(0.1, Math.min(0.95, 1 - closeSec / unkillableRushSec));
}
