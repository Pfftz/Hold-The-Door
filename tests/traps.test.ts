import { describe, expect, it } from 'vitest';
import economyJson from '../src/data/economy.json';
import { TrapSystem } from '../src/systems/TrapSystem';
import { getTileAt } from '../src/systems/GridCollisionSystem';
import type { EconomyConfig, FloorTrapSpawn, TileType } from '../src/types/schema';

const economy = economyJson as EconomyConfig;

function makeOpenGrid(width = 12, height = 12): TileType[][] {
  const grid: TileType[][] = [];
  for (let row = 0; row < height; row++) {
    const line: TileType[] = [];
    for (let col = 0; col < width; col++) {
      const isBorder =
        row === 0 || row === height - 1 || col === 0 || col === width - 1;
      line.push(isBorder ? 'SOLID_CONCRETE' : 'FLOOR');
    }
    grid.push(line);
  }
  return grid;
}

function makeTrap(
  type: FloorTrapSpawn['type'],
  col = 5,
  row = 5,
  uid = `trap_${type}`,
): FloorTrapSpawn {
  return {
    uid,
    type,
    col,
    row,
    x: col + 0.5,
    z: row + 0.5,
    state: 'ARMED',
    telegraphRemainingSec: 0,
    cooldownSec: 0,
  };
}

describe('TrapSystem', () => {
  describe('TRAP_LOOSE_TILE', () => {
    it('telegraphs for 0.35s then slows (0.45x for 0.9s) and pops top NPC if still on tile', () => {
      const grid = makeOpenGrid();
      const trap = makeTrap('TRAP_LOOSE_TILE', 5, 5);
      const sys = new TrapSystem(economy, [trap]);

      const start = sys.update(0.05, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: false,
      });
      expect(start.telegraphs).toHaveLength(1);
      expect(start.triggers).toHaveLength(0);
      expect(sys.getTraps()[0]?.state).toBe('TELEGRAPH');

      const mid = sys.update(0.2, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: false,
      });
      expect(mid.triggers).toHaveLength(0);

      const trigger = sys.update(0.15, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: false,
      });
      expect(trigger.triggers).toHaveLength(1);
      expect(trigger.triggers[0]?.target).toBe('PLAYER');
      expect(trigger.playerSlowSec).toBeCloseTo(economy.trapLooseSlowSec);
      expect(trigger.playerSlowMult).toBeCloseTo(0.45);
      expect(trigger.popTopNpcToCrawler).toBe(true);
      expect(sys.getTraps()[0]?.state).toBe('TRIGGERED');
    });

    it('re-arms harmlessly if player steps off before telegraph completes', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_LOOSE_TILE', 5, 5)]);

      sys.update(0.05, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: false,
      });
      const escaped = sys.update(0.4, grid, {
        x: 7.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: false,
      });

      expect(escaped.triggers).toHaveLength(0);
      expect(escaped.popTopNpcToCrawler).toBe(false);
      expect(sys.getTraps()[0]?.state).toBe('ARMED');
    });

    it('is avoided completely when dashing', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_LOOSE_TILE', 5, 5)]);

      const res = sys.update(0.1, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: true,
      });

      expect(res.telegraphs).toHaveLength(0);
      expect(res.triggers).toHaveLength(0);
      expect(sys.getTraps()[0]?.state).toBe('ARMED');
    });

    it('causes Stalker stumble for 0.8s', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_LOOSE_TILE', 5, 5)]);

      const res = sys.update(
        0.05,
        grid,
        { x: 2.5, z: 2.5, facingX: 1, facingZ: 0, isDashing: false },
        { x: 5.5, z: 5.5 },
      );

      expect(res.tyrantStumbleSec).toBeCloseTo(0.8);
      expect(res.triggers[0]?.target).toBe('TYRANT');
      expect(sys.getTraps()[0]?.state).toBe('TRIGGERED');
    });
  });

  describe('TRAP_CLOWN_MAT', () => {
    it('emits instant honk, 12-tile noise ring, and 0.35s startle slow', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_CLOWN_MAT', 5, 5)]);

      const res = sys.update(0.05, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 0,
        facingZ: 1,
        isDashing: false,
      });

      expect(res.triggers).toHaveLength(1);
      expect(res.noisePulses).toEqual([
        { x: 5.5, z: 5.5, radiusTiles: economy.trapClownNoiseRadiusTiles },
      ]);
      expect(res.playerSlowSec).toBeCloseTo(0.35);
      expect(res.playerSlowMult).toBeLessThan(1);
    });

    it('lets dashing player pass cleanly without triggering', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_CLOWN_MAT', 5, 5)]);

      const res = sys.update(0.05, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 0,
        facingZ: 1,
        isDashing: true,
      });

      expect(res.triggers).toHaveLength(0);
      expect(res.noisePulses).toHaveLength(0);
      expect(res.playerSlowSec).toBe(0);
      expect(sys.getTraps()[0]?.state).toBe('ARMED');
    });

    it('stalls and honks when Stalker steps on it', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_CLOWN_MAT', 5, 5)]);

      const res = sys.update(
        0.05,
        grid,
        { x: 2.5, z: 2.5, facingX: 1, facingZ: 0, isDashing: false },
        { x: 5.5, z: 5.5 },
      );

      expect(res.tyrantHonkStallSec).toBeGreaterThan(0);
      expect(res.triggers[0]?.target).toBe('TYRANT');
      expect(res.noisePulses).toHaveLength(1);
    });
  });

  describe('TRAP_SOAP_SLIDE', () => {
    it('slides player incrementally per frame totaling 2.5 tiles over 0.35s', () => {
      const grid = makeOpenGrid(16, 12);
      const sys = new TrapSystem(economy, [makeTrap('TRAP_SOAP_SLIDE', 4, 5)]);

      let x = 4.5;
      const z = 5.5;
      const dt = 0.05;
      let totalDx = 0;

      for (let i = 0; i < 7; i++) {
        const res = sys.update(dt, grid, {
          x,
          z,
          facingX: 1,
          facingZ: 0,
          isDashing: false,
        });
        expect(res.playerSlideActive).toBe(true);
        // Must advance incrementally per frame, never teleporting full 2.5 tiles in 1 tick.
        expect(res.playerSlideDelta.x).toBeGreaterThan(0);
        expect(res.playerSlideDelta.x).toBeLessThan(0.5);
        totalDx += res.playerSlideDelta.x;
        x = res.playerNextPos?.x ?? x;
      }

      expect(totalDx).toBeCloseTo(economy.trapSoapSlideDistTiles, 2);
      expect(sys.getActiveSlide()).toBeNull();
    });

    it('clamps soap slide against walls via resolveCircleGridMove', () => {
      const grid = makeOpenGrid(12, 12);
      grid[5]![7] = 'SOLID_CONCRETE';
      const sys = new TrapSystem(economy, [makeTrap('TRAP_SOAP_SLIDE', 5, 5)]);

      let x = 5.5;
      const z = 5.5;
      const wallEdge = 7 - economy.playerRadiusTiles;

      for (let i = 0; i < 7; i++) {
        const res = sys.update(0.05, grid, {
          x,
          z,
          facingX: 1,
          facingZ: 0,
          isDashing: false,
        });
        x = res.playerNextPos?.x ?? x;
        expect(x).toBeLessThanOrEqual(wallEdge + 1e-4);
      }
      expect(x).toBeCloseTo(wallEdge, 2);
    });

    it('allows dashing player through without spinout', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_SOAP_SLIDE', 5, 5)]);

      const res = sys.update(0.05, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: true,
      });

      expect(res.playerSlideActive).toBe(false);
      expect(sys.getActiveSlide()).toBeNull();
      expect(sys.getTraps()[0]?.state).toBe('ARMED');
    });

    it('staggers Stalker for 1.1s on slip', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_SOAP_SLIDE', 5, 5)]);

      const res = sys.update(
        0.05,
        grid,
        { x: 2.5, z: 2.5, facingX: 1, facingZ: 0, isDashing: false },
        { x: 5.5, z: 5.5 },
      );

      expect(res.tyrantStaggerSec).toBeCloseTo(1.1);
      expect(res.triggers[0]?.target).toBe('TYRANT');
    });
  });

  describe('TRAP_FAKE_VIP', () => {
    it('knocks player back 1.5 tiles (wall-clamped) and raises noise alert', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_FAKE_VIP', 5, 5)]);

      const res = sys.update(0.05, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: false,
      });

      expect(res.triggers).toHaveLength(1);
      expect(res.noisePulses).toEqual([
        { x: 5.5, z: 5.5, radiusTiles: economy.trapClownNoiseRadiusTiles },
      ]);
      expect(
        Math.hypot(res.playerKnockbackDelta.x, res.playerKnockbackDelta.z),
      ).toBeCloseTo(economy.trapFakeVipKnockbackTiles, 2);
      expect(res.playerKnockbackDelta.x).toBeLessThan(0);
    });

    it('awards +15c NICE TRY! and disables trap when dashed through', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_FAKE_VIP', 5, 5)]);

      const res = sys.update(0.05, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: true,
      });

      expect(res.bonusCoins).toBe(economy.trapCounterBonusCoins);
      expect(res.counters).toHaveLength(1);
      expect(res.counters[0]?.callout).toBe('NICE TRY!');
      expect(sys.getTraps()[0]?.state).toBe('DISABLED');
    });

    it('is harmlessly knocked down by Stalker with no stun or stagger', () => {
      const grid = makeOpenGrid();
      const sys = new TrapSystem(economy, [makeTrap('TRAP_FAKE_VIP', 5, 5)]);

      const res = sys.update(
        0.05,
        grid,
        { x: 2.5, z: 2.5, facingX: 1, facingZ: 0, isDashing: false },
        { x: 5.5, z: 5.5 },
      );

      expect(res.tyrantStumbleSec).toBe(0);
      expect(res.tyrantStaggerSec).toBe(0);
      expect(res.tyrantHonkStallSec).toBe(0);
      expect(res.triggers[0]?.target).toBe('TYRANT');
    });
  });

  describe('disableWithin (Lv10 Flash-Decoy synergy)', () => {
    it('permanently disables traps and clears HAZARD_FIRE/HAZARD_STEAM within radius', () => {
      const grid = makeOpenGrid();
      grid[5]![6] = 'HAZARD_FIRE';
      grid[4]![5] = 'HAZARD_STEAM';
      grid[9]![9] = 'HAZARD_FIRE';

      const inside = makeTrap('TRAP_SOAP_SLIDE', 5, 5, 'inside');
      const outside = makeTrap('TRAP_CLOWN_MAT', 10, 10, 'outside');
      const sys = new TrapSystem(economy, [inside, outside]);

      const cleared = sys.disableWithin(5.5, 5.5, 2.5, grid);

      expect(cleared.disabledTrapUids).toEqual(['inside']);
      expect(cleared.clearedHazardTiles).toHaveLength(2);
      expect(getTileAt(grid, 6, 5)).toBe('FLOOR');
      expect(getTileAt(grid, 5, 4)).toBe('FLOOR');
      expect(getTileAt(grid, 9, 9)).toBe('HAZARD_FIRE');
      expect(sys.getTraps().find((t) => t.uid === 'inside')?.state).toBe(
        'DISABLED',
      );
      expect(sys.getTraps().find((t) => t.uid === 'outside')?.state).toBe(
        'ARMED',
      );

      // Even after long cooldown time, disabled trap must never re-arm.
      sys.update(10, grid, {
        x: 5.5,
        z: 5.5,
        facingX: 1,
        facingZ: 0,
        isDashing: false,
      });
      expect(sys.getTraps().find((t) => t.uid === 'inside')?.state).toBe(
        'DISABLED',
      );
    });
  });
});
