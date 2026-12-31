import entitiesRaw from './entities.json';
import toolsRaw from './tools.json';
import upgradesRaw from './upgrades.json';
import floorPacingRaw from './floor_pacing.json';
import economyRaw from './economy.json';
import type {
  EconomyConfig,
  EntityConfig,
  FloorBracketConfig,
  ToolConfig,
  UpgradeConfig,
  UpgradeId,
} from '../types/schema';

export interface GameDataBundle {
  entities: EntityConfig[];
  tools: ToolConfig[];
  upgrades: UpgradeConfig[];
  floorPacing: FloorBracketConfig[];
  economy: EconomyConfig;
}

export const GAME_DATA: GameDataBundle = {
  entities: entitiesRaw as EntityConfig[],
  tools: toolsRaw as ToolConfig[],
  upgrades: upgradesRaw as UpgradeConfig[],
  floorPacing: floorPacingRaw as FloorBracketConfig[],
  economy: economyRaw as EconomyConfig,
};

const REQUIRED_UPGRADES: readonly UpgradeId[] = [
  'UPG_SPEED',
  'UPG_CARRY',
  'UPG_TOOL',
  'UPG_SHIELD',
  'UPG_WINCH_RADAR',
];

export function validateGameData(data: GameDataBundle = GAME_DATA): string[] {
  const errors: string[] = [];
  const entityMap = new Map<string, EntityConfig>();

  for (const entity of data.entities) {
    entityMap.set(entity.id, entity);
  }

  for (const bracket of data.floorPacing) {
    if (bracket.gridSize < 20) {
      errors.push(`Bracket ${bracket.bracketId} gridSize must be >= 20.`);
    }
    if (bracket.trapCountMin < 0 || bracket.trapCountMax < bracket.trapCountMin) {
      errors.push(
        `Bracket ${bracket.bracketId} trapCountMin/Max must satisfy 0 <= min <= max.`,
      );
    }
    for (const id of bracket.allowedEntityIds) {
      const entity = entityMap.get(id);
      if (!entity) {
        errors.push(`Bracket ${bracket.bracketId} references unknown entity ${id}.`);
        continue;
      }
      if (entity.unlockFloor < bracket.floorEnd) {
        errors.push(
          `Entity ${id} (unlockFloor=${entity.unlockFloor}) cannot appear in ${bracket.bracketId}.`,
        );
      }
    }
  }

  if (!data.tools.some((t) => t.tierLevel === 0)) {
    errors.push('tools.json must define a tierLevel 0 starter tool.');
  }

  for (const upgId of REQUIRED_UPGRADES) {
    if (!data.upgrades.some((u) => u.id === upgId)) {
      errors.push(`upgrades.json missing required upgrade ${upgId}.`);
    }
  }

  if (data.economy.maxSaveBytes > 2048) {
    errors.push('economy.maxSaveBytes must be <= 2048 for YouTube Playables compliance.');
  }

  if (data.economy.startFloor <= data.economy.phaseAVictoryFloor) {
    errors.push('economy.startFloor must be > economy.phaseAVictoryFloor.');
  }

  const trapValues: Array<[string, number]> = [
    ['trapLooseSlowSec', data.economy.trapLooseSlowSec],
    ['trapSoapSlideDistTiles', data.economy.trapSoapSlideDistTiles],
    ['trapSoapSlideDurationSec', data.economy.trapSoapSlideDurationSec],
    ['trapClownNoiseRadiusTiles', data.economy.trapClownNoiseRadiusTiles],
    ['trapFakeVipKnockbackTiles', data.economy.trapFakeVipKnockbackTiles],
    ['trapCounterBonusCoins', data.economy.trapCounterBonusCoins],
  ];
  for (const [key, value] of trapValues) {
    if (value <= 0) {
      errors.push(`economy.${key} must be > 0.`);
    }
  }

  return errors;
}
