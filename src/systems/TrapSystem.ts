import type {
  EconomyConfig,
  FloorTrapSpawn,
  GridCell,
  TileType,
  TrapType,
  Vec2,
} from '../types/schema';
import {
  getTileAt,
  resolveCircleGridMove,
  setTileAt,
  type LiftWalkContext,
} from './GridCollisionSystem';

export type TrapTarget = 'PLAYER' | 'TYRANT';

export interface TrapTelegraphEvent {
  uid: string;
  type: TrapType;
  x: number;
  z: number;
}

export interface TrapTriggeredEvent {
  uid: string;
  type: TrapType;
  target: TrapTarget;
  x: number;
  z: number;
  callout: string;
  noiseRadiusTiles: number;
}

export interface TrapCounteredEvent {
  uid: string;
  type: TrapType;
  x: number;
  z: number;
  bonusCoins: number;
  callout: string;
}

export interface ActivePlayerSlide {
  dirX: number;
  dirZ: number;
  speedTilesPerSec: number;
  remainingSec: number;
}

export interface TrapPlayerInput {
  x: number;
  z: number;
  facingX: number;
  facingZ: number;
  isDashing: boolean;
  radiusTiles?: number;
  doorGateOpen?: boolean;
  liftContext?: LiftWalkContext;
}

export interface TrapTyrantInput {
  x: number;
  z: number;
  radiusTiles?: number;
  active?: boolean;
}

export interface TrapTickResult {
  playerSlowSec: number;
  playerSlowMult: number;
  popTopNpcToCrawler: boolean;
  playerSlideActive: boolean;
  playerSlideDelta: Vec2;
  playerNextPos: Vec2 | null;
  playerKnockbackDelta: Vec2;
  noisePulses: Array<{ x: number; z: number; radiusTiles: number }>;
  bonusCoins: number;
  tyrantStumbleSec: number;
  tyrantStaggerSec: number;
  tyrantHonkStallSec: number;
  telegraphs: TrapTelegraphEvent[];
  triggers: TrapTriggeredEvent[];
  counters: TrapCounteredEvent[];
}

export interface DisableWithinResult {
  disabledTrapUids: string[];
  clearedHazardTiles: GridCell[];
}

const LOOSE_TILE_TELEGRAPH_SEC = 0.35;
const LOOSE_TILE_SLOW_MULT = 0.45;
const LOOSE_TILE_TYRANT_STUMBLE_SEC = 0.8;

const CLOWN_MAT_STARTLE_SLOW_SEC = 0.35;
const CLOWN_MAT_STARTLE_SLOW_MULT = 0.65;
const CLOWN_MAT_TYRANT_STALL_SEC = 0.45;

const SOAP_SLIDE_TYRANT_STAGGER_SEC = 1.1;

const DEFAULT_TRIGGER_RADIUS_TILES = 0.6;
const DEFAULT_TRAP_COOLDOWN_SEC = 4.0;

function normalizeDir(x: number, z: number, fallbackX = 0, fallbackZ = 1): Vec2 {
  const len = Math.hypot(x, z);
  if (len > 1e-6) {
    return { x: x / len, z: z / len };
  }
  return { x: fallbackX, z: fallbackZ };
}

function isWithinTrap(
  x: number,
  z: number,
  trap: FloorTrapSpawn,
  radius: number,
): boolean {
  return Math.hypot(x - trap.x, z - trap.z) <= radius;
}

export class TrapSystem {
  private readonly economy: EconomyConfig;
  private traps: FloorTrapSpawn[];
  private activeSlide: ActivePlayerSlide | null = null;

  constructor(economy: EconomyConfig, traps: FloorTrapSpawn[] = []) {
    this.economy = economy;
    this.traps = traps.map((t) => ({ ...t }));
  }

  public getTraps(): readonly FloorTrapSpawn[] {
    return this.traps;
  }

  public getActiveSlide(): ActivePlayerSlide | null {
    return this.activeSlide ? { ...this.activeSlide } : null;
  }

  public clearActiveSlide(): void {
    this.activeSlide = null;
  }

  public reset(traps: FloorTrapSpawn[]): void {
    this.traps = traps.map((t) => ({ ...t }));
    this.activeSlide = null;
  }

  public disableWithin(
    x: number,
    z: number,
    radius: number,
    grid: TileTypeGrid,
  ): DisableWithinResult {
    const disabledTrapUids: string[] = [];
    const clearedHazardTiles: GridCell[] = [];

    for (let i = 0; i < this.traps.length; i++) {
      const trap = this.traps[i];
      if (!trap || trap.state === 'DISABLED') {
        continue;
      }
      if (Math.hypot(trap.x - x, trap.z - z) <= radius) {
        trap.state = 'DISABLED';
        trap.telegraphRemainingSec = 0;
        trap.cooldownSec = 0;
        disabledTrapUids.push(trap.uid);
      }
    }

    const minCol = Math.floor(x - radius);
    const maxCol = Math.ceil(x + radius);
    const minRow = Math.floor(z - radius);
    const maxRow = Math.ceil(z + radius);

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (Math.hypot(col + 0.5 - x, row + 0.5 - z) > radius) {
          continue;
        }
        const tile = getTileAt(grid, col, row);
        if (tile === 'HAZARD_FIRE' || tile === 'HAZARD_STEAM') {
          if (setTileAt(grid, col, row, 'FLOOR')) {
            clearedHazardTiles.push({ col, row });
          }
        }
      }
    }

    return { disabledTrapUids, clearedHazardTiles };
  }

  public update(
    dt: number,
    grid: TileTypeGrid,
    player: TrapPlayerInput,
    tyrant?: TrapTyrantInput,
  ): TrapTickResult {
    const result: TrapTickResult = {
      playerSlowSec: 0,
      playerSlowMult: 1,
      popTopNpcToCrawler: false,
      playerSlideActive: false,
      playerSlideDelta: { x: 0, z: 0 },
      playerNextPos: null,
      playerKnockbackDelta: { x: 0, z: 0 },
      noisePulses: [],
      bonusCoins: 0,
      tyrantStumbleSec: 0,
      tyrantStaggerSec: 0,
      tyrantHonkStallSec: 0,
      telegraphs: [],
      triggers: [],
      counters: [],
    };

    if (dt <= 0) {
      return result;
    }

    const playerRadius = player.radiusTiles ?? this.economy.playerRadiusTiles;
    const doorGateOpen = player.doorGateOpen ?? false;
    const tyrantActive = tyrant?.active ?? true;
    const tyrantTriggerRadius = tyrant?.radiusTiles ?? DEFAULT_TRIGGER_RADIUS_TILES;
    const playerTriggerRadius = DEFAULT_TRIGGER_RADIUS_TILES;

    let currentPlayerX = player.x;
    let currentPlayerZ = player.z;

    for (let i = 0; i < this.traps.length; i++) {
      const trap = this.traps[i];
      if (!trap || trap.state === 'DISABLED') {
        continue;
      }

      if (trap.state === 'TRIGGERED') {
        trap.cooldownSec = Math.max(0, trap.cooldownSec - dt);
        if (trap.cooldownSec <= 0) {
          trap.state = 'ARMED';
          trap.telegraphRemainingSec = 0;
        }
        continue;
      }

      const playerOnTrap = isWithinTrap(
        currentPlayerX,
        currentPlayerZ,
        trap,
        playerTriggerRadius,
      );
      const tyrantOnTrap =
        tyrant !== undefined &&
        tyrantActive &&
        isWithinTrap(tyrant.x, tyrant.z, trap, tyrantTriggerRadius);

      if (tyrantOnTrap && this.handleTyrantTrap(trap, result)) {
        continue;
      }

      if (trap.type === 'TRAP_LOOSE_TILE') {
        this.updateLooseTile(trap, dt, playerOnTrap, player.isDashing, result);
        continue;
      }

      if (!playerOnTrap) {
        continue;
      }

      switch (trap.type) {
        case 'TRAP_CLOWN_MAT': {
          if (player.isDashing) {
            break;
          }
          const radius = this.economy.trapClownNoiseRadiusTiles;
          result.noisePulses.push({ x: trap.x, z: trap.z, radiusTiles: radius });
          result.playerSlowSec = Math.max(
            result.playerSlowSec,
            CLOWN_MAT_STARTLE_SLOW_SEC,
          );
          result.playerSlowMult = Math.min(
            result.playerSlowMult,
            CLOWN_MAT_STARTLE_SLOW_MULT,
          );
          result.triggers.push({
            uid: trap.uid,
            type: trap.type,
            target: 'PLAYER',
            x: trap.x,
            z: trap.z,
            callout: 'HONK! HONK!',
            noiseRadiusTiles: radius,
          });
          trap.state = 'TRIGGERED';
          trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
          break;
        }

        case 'TRAP_SOAP_SLIDE': {
          if (player.isDashing) {
            break;
          }
          const dir = normalizeDir(player.facingX, player.facingZ);
          const duration = Math.max(0.05, this.economy.trapSoapSlideDurationSec);
          const speed = this.economy.trapSoapSlideDistTiles / duration;
          this.activeSlide = {
            dirX: dir.x,
            dirZ: dir.z,
            speedTilesPerSec: speed,
            remainingSec: duration,
          };
          result.triggers.push({
            uid: trap.uid,
            type: trap.type,
            target: 'PLAYER',
            x: trap.x,
            z: trap.z,
            callout: 'WHOA! SOAP!',
            noiseRadiusTiles: 0,
          });
          trap.state = 'TRIGGERED';
          trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
          break;
        }

        case 'TRAP_FAKE_VIP': {
          if (player.isDashing) {
            const bonus = this.economy.trapCounterBonusCoins;
            result.bonusCoins += bonus;
            result.counters.push({
              uid: trap.uid,
              type: trap.type,
              x: trap.x,
              z: trap.z,
              bonusCoins: bonus,
              callout: 'NICE TRY!',
            });
            trap.state = 'DISABLED';
            trap.cooldownSec = 0;
            trap.telegraphRemainingSec = 0;
            break;
          }

          const fallbackDir = normalizeDir(-player.facingX, -player.facingZ);
          const pushDir = normalizeDir(
            currentPlayerX - trap.x,
            currentPlayerZ - trap.z,
            fallbackDir.x,
            fallbackDir.z,
          );
          const dist = this.economy.trapFakeVipKnockbackTiles;
          const pushed = resolveCircleGridMove(
            grid,
            currentPlayerX,
            currentPlayerZ,
            pushDir.x * dist,
            pushDir.z * dist,
            playerRadius,
            'PLAYER',
            doorGateOpen,
            false,
            player.liftContext,
          );
          result.playerKnockbackDelta.x += pushed.x - currentPlayerX;
          result.playerKnockbackDelta.z += pushed.z - currentPlayerZ;
          currentPlayerX = pushed.x;
          currentPlayerZ = pushed.z;
          result.playerNextPos = { x: currentPlayerX, z: currentPlayerZ };

          const radius = this.economy.trapClownNoiseRadiusTiles;
          result.noisePulses.push({ x: trap.x, z: trap.z, radiusTiles: radius });
          result.triggers.push({
            uid: trap.uid,
            type: trap.type,
            target: 'PLAYER',
            x: trap.x,
            z: trap.z,
            callout: 'BAITED!',
            noiseRadiusTiles: radius,
          });
          trap.state = 'TRIGGERED';
          trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
          break;
        }
      }
    }

    if (this.activeSlide) {
      const stepDt = Math.min(dt, this.activeSlide.remainingSec);
      const rawDx = this.activeSlide.dirX * this.activeSlide.speedTilesPerSec * stepDt;
      const rawDz = this.activeSlide.dirZ * this.activeSlide.speedTilesPerSec * stepDt;
      const slid = resolveCircleGridMove(
        grid,
        currentPlayerX,
        currentPlayerZ,
        rawDx,
        rawDz,
        playerRadius,
        'PLAYER',
        doorGateOpen,
        false,
        player.liftContext,
      );
      result.playerSlideActive = true;
      result.playerSlideDelta = {
        x: slid.x - currentPlayerX,
        z: slid.z - currentPlayerZ,
      };
      currentPlayerX = slid.x;
      currentPlayerZ = slid.z;
      result.playerNextPos = { x: currentPlayerX, z: currentPlayerZ };

      this.activeSlide.remainingSec -= stepDt;
      if (this.activeSlide.remainingSec <= 1e-6) {
        this.activeSlide = null;
      }
    }

    return result;
  }

  private updateLooseTile(
    trap: FloorTrapSpawn,
    dt: number,
    playerOnTrap: boolean,
    isDashing: boolean,
    result: TrapTickResult,
  ): void {
    if (trap.state === 'ARMED') {
      if (!playerOnTrap || isDashing) {
        return;
      }
      trap.state = 'TELEGRAPH';
      trap.telegraphRemainingSec = LOOSE_TILE_TELEGRAPH_SEC;
      result.telegraphs.push({
        uid: trap.uid,
        type: trap.type,
        x: trap.x,
        z: trap.z,
      });
      return;
    }

    if (trap.state === 'TELEGRAPH') {
      trap.telegraphRemainingSec -= dt;
      if (trap.telegraphRemainingSec > 0) {
        return;
      }
      if (playerOnTrap && !isDashing) {
        result.playerSlowSec = Math.max(
          result.playerSlowSec,
          this.economy.trapLooseSlowSec,
        );
        result.playerSlowMult = Math.min(
          result.playerSlowMult,
          LOOSE_TILE_SLOW_MULT,
        );
        result.popTopNpcToCrawler = true;
        result.triggers.push({
          uid: trap.uid,
          type: trap.type,
          target: 'PLAYER',
          x: trap.x,
          z: trap.z,
          callout: 'CREAK! SNAP!',
          noiseRadiusTiles: 0,
        });
        trap.state = 'TRIGGERED';
        trap.telegraphRemainingSec = 0;
        trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
      } else {
        trap.state = 'ARMED';
        trap.telegraphRemainingSec = 0;
      }
    }
  }

  private handleTyrantTrap(
    trap: FloorTrapSpawn,
    result: TrapTickResult,
  ): boolean {
    switch (trap.type) {
      case 'TRAP_LOOSE_TILE':
        result.tyrantStumbleSec = Math.max(
          result.tyrantStumbleSec,
          LOOSE_TILE_TYRANT_STUMBLE_SEC,
        );
        result.triggers.push({
          uid: trap.uid,
          type: trap.type,
          target: 'TYRANT',
          x: trap.x,
          z: trap.z,
          callout: 'STUMBLE!',
          noiseRadiusTiles: 0,
        });
        trap.state = 'TRIGGERED';
        trap.telegraphRemainingSec = 0;
        trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
        return true;

      case 'TRAP_CLOWN_MAT': {
        const radius = this.economy.trapClownNoiseRadiusTiles;
        result.tyrantHonkStallSec = Math.max(
          result.tyrantHonkStallSec,
          CLOWN_MAT_TYRANT_STALL_SEC,
        );
        result.noisePulses.push({ x: trap.x, z: trap.z, radiusTiles: radius });
        result.triggers.push({
          uid: trap.uid,
          type: trap.type,
          target: 'TYRANT',
          x: trap.x,
          z: trap.z,
          callout: 'HONK!',
          noiseRadiusTiles: radius,
        });
        trap.state = 'TRIGGERED';
        trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
        return true;
      }

      case 'TRAP_SOAP_SLIDE':
        result.tyrantStaggerSec = Math.max(
          result.tyrantStaggerSec,
          SOAP_SLIDE_TYRANT_STAGGER_SEC,
        );
        result.triggers.push({
          uid: trap.uid,
          type: trap.type,
          target: 'TYRANT',
          x: trap.x,
          z: trap.z,
          callout: 'SLIPPED!',
          noiseRadiusTiles: 0,
        });
        trap.state = 'TRIGGERED';
        trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
        return true;

      case 'TRAP_FAKE_VIP':
        result.triggers.push({
          uid: trap.uid,
          type: trap.type,
          target: 'TYRANT',
          x: trap.x,
          z: trap.z,
          callout: 'BONK!',
          noiseRadiusTiles: 0,
        });
        trap.state = 'TRIGGERED';
        trap.cooldownSec = DEFAULT_TRAP_COOLDOWN_SEC;
        return true;
    }
  }
}

type TileTypeGrid = TileType[][];
