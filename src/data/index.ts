import entitiesRaw from './entities.json';
import weaponsRaw from './weapons.json';
import buffsRaw from './buffs.json';
import floorPacingRaw from './floor_pacing.json';
import economyRaw from './economy.json';
import type {
  BuffConfig,
  EconomyConfig,
  EntityConfig,
  FloorBracketConfig,
  WeaponConfig,
} from '../types/schema';

export interface GameDataBundle {
  entities: EntityConfig[];
  weapons: WeaponConfig[];
  buffs: BuffConfig[];
  floorPacing: FloorBracketConfig[];
  economy: EconomyConfig;
}

export const GAME_DATA: GameDataBundle = {
  entities: entitiesRaw as EntityConfig[],
  weapons: weaponsRaw as WeaponConfig[],
  buffs: buffsRaw as BuffConfig[],
  floorPacing: floorPacingRaw as FloorBracketConfig[],
  economy: economyRaw as EconomyConfig,
};

export function validateGameData(data: GameDataBundle = GAME_DATA): string[] {
  const errors: string[] = [];
  const entityMap = new Map<string, EntityConfig>();

  for (const entity of data.entities) {
    entityMap.set(entity.id, entity);
    if (entity.role === 'Monster_Unkillable' && 'moveSpeed' in entity) {
      errors.push(`${entity.id} must not define static moveSpeed.`);
    }
  }

  for (const bracket of data.floorPacing) {
    if (bracket.unkillableRushSec <= 0) {
      errors.push(`Bracket ${bracket.bracketName} must have unkillableRushSec > 0.`);
    }
    for (const id of bracket.allowedEntityIds) {
      const entity = entityMap.get(id);
      if (!entity) {
        errors.push(`Bracket ${bracket.bracketName} references unknown entity ${id}.`);
        continue;
      }
      if (entity.unlockFloor < bracket.floorEnd) {
        errors.push(
          `Entity ${id} (unlockFloor=${entity.unlockFloor}) is listed in ${bracket.bracketName} (${bracket.floorStart}-${bracket.floorEnd}).`,
        );
      }
    }
  }

  if (data.economy.corridorGeometry.vanishingLaneSpacingPx < 68) {
    errors.push('corridorGeometry.vanishingLaneSpacingPx must be >= 68.');
  }

  return errors;
}
