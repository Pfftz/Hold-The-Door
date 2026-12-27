import { GAME_DATA } from '../data';
import { FloorStateMachine } from '../systems/FloorStateMachine';
import { platformService } from '../services/PlatformService';
import { audioService } from '../services/AudioService';
import { eventBus, type HudSnapshot } from '../services/EventBus';

export const gameSession = new FloorStateMachine(GAME_DATA, {
  startFloor: GAME_DATA.economy.startFloor,
  targetVictoryFloor: GAME_DATA.economy.milestoneVictoryFloor,
});

export function wireGameSessionCallbacks(): void {
  gameSession.setCallbacks({
    onThreatEvents: (events) => {
      const threat = gameSession.getThreat();
      if (events.includes('THREAT_WARNING')) {
        audioService.setThreatMode('WARNING');
        eventBus.emit('THREAT_WARNING', { threat });
      }
      if (events.includes('THREAT_CRITICAL')) {
        audioService.setThreatMode('CRITICAL');
        eventBus.emit('THREAT_CRITICAL', { threat });
      }
      if (events.includes('THREAT_MAX')) {
        audioService.setThreatMode('CRITICAL');
        eventBus.emit('THREAT_MAX', { threat });
        eventBus.emit('BANNER_MESSAGE', {
          text: 'THREAT 100%: STALKER INBOUND! CLOSE DOOR!',
          tone: 'DANGER',
        });
      }
    },
    onEntityRescued: (entity) => {
      audioService.playSfx('pickup');
      const label =
        entity.role === 'NPC_Ammo'
          ? `+${entity.ammoReward} AMMO  +${entity.coinReward}c`
          : entity.role === 'NPC_Treasure'
            ? `INF AMMO 10s! +${entity.coinReward}c`
            : `RESCUED +${entity.coinReward}c`;
      eventBus.emit('BANNER_MESSAGE', { text: label, tone: 'REWARD' });
    },
    onEntityLeftBehind: () => {
      eventBus.emit('BANNER_MESSAGE', {
        text: 'LEFT BEHIND: STREAK RESET',
        tone: 'WARN',
      });
    },
    onFloorSettled: (summary) => {
      audioService.setThreatMode('OFF');
      if (summary.emptySlam) {
        audioService.playSfx('empty_slam');
        eventBus.emit('BANNER_MESSAGE', {
          text: summary.bannerText ?? 'EMPTY SLAM: SHOP LOCKED',
          tone: 'DANGER',
        });
        return;
      }
      audioService.playSfx('door_slam');
      if (summary.bannerText) {
        eventBus.emit('BANNER_MESSAGE', { text: summary.bannerText, tone: 'REWARD' });
      }
    },
    onBreachRepelledByKnife: () => {
      audioService.playSfx('breach_repel');
      eventBus.emit('BANNER_MESSAGE', {
        text: 'KNIFE REPEL! MONSTERS FROZEN',
        tone: 'WARN',
      });
    },
    onRevivePromptNeeded: () => {
      platformService.addPauseReason('MODAL');
      audioService.setThreatMode('OFF');
      eventBus.emit('REVIVE_MODAL_REQUESTED', {
        coins: gameSession.economy.getCoins(),
        reviveCoinCost: GAME_DATA.economy.reviveCoinCost,
        perfectFloorStreak: gameSession.getPerfectFloorStreak(),
        reviveStreakCost: GAME_DATA.economy.reviveStreakCost,
      });
    },
    onInfinityAmmoTriggered: (durationSec) => {
      eventBus.emit('BANNER_MESSAGE', {
        text: `INFINITY AMMO ACTIVE (${durationSec}s)`,
        tone: 'REWARD',
      });
    },
    onAutoSave: (save) => {
      void platformService.saveActiveRun(save);
      if (save.pendingShop && gameSession.getState() === 'SHOP_TRANSITION') {
        eventBus.emit('SHOP_OPEN_REQUESTED', { save });
      }
    },
    onRunEnded: (result) => {
      audioService.setThreatMode('OFF');
      const finalScore = gameSession.economy.getTotalCoinsEarned();
      void platformService.clearActiveRun(finalScore).then(() => {
        const tier = gameSession.economy.getWeaponTier();
        eventBus.emit('RUN_ENDED', {
          result,
          floorsCleared: gameSession.getFloorsCleared(),
          totalRescued: gameSession.getTotalRescued(),
          emptySlamCount: gameSession.getEmptySlamCount(),
          coins: gameSession.economy.getCoins(),
          totalCoinsEarned: finalScore,
          weaponName: tier.name,
          weaponLevel: gameSession.economy.getWeaponLevel(),
          bestScore: platformService.getCachedEnvelope().bestScore,
        });
      });
    },
  });
}

export function buildHudSnapshot(): HudSnapshot {
  const state = gameSession.getState();
  const bracket = gameSession.getBracketForFloor();
  const tier = gameSession.economy.getWeaponTier();
  return {
    state,
    floor: gameSession.getCurrentFloor(),
    bracketName: bracket.bracketName,
    threat: gameSession.getThreat(),
    ammo: gameSession.economy.getAmmo(),
    maxAmmo: gameSession.economy.getMaxAmmo(),
    infinityAmmoSec: gameSession.economy.getInfinityAmmoRemainingSec(),
    coins: gameSession.economy.getCoins(),
    weaponLevel: gameSession.economy.getWeaponLevel(),
    weaponName: tier.name,
    pelletDamage: gameSession.economy.getPelletDamage(),
    killBountyMult: gameSession.threat.getKillBountyMultiplier(),
    shieldStacks: gameSession.economy.getShieldStacks(),
    silencerFloors: gameSession.economy.getBuffFloorsRemaining('BUFF_SILENCER'),
    motorStacks: gameSession.economy.getMotorStacks(),
    hasKnife: gameSession.economy.hasKnife(),
    doorCloseMs: gameSession.economy.getEffectiveDoorCloseMs(),
    perfectFloorStreak: gameSession.getPerfectFloorStreak(),
    emptySlamStreak: gameSession.getEmptySlamStreak(),
    rescuedThisFloor: gameSession.getRescuedRealNpcsOnFloor(),
    totalRescued: gameSession.getTotalRescued(),
    pendingSpawns: gameSession.spawnDirector.getPendingSpawns().length,
    rushSec: bracket.unkillableRushSec,
    closeEnabled:
      state === 'PHASE_1_RESCUE' ||
      state === 'PHASE_2_PUSH_LUCK' ||
      state === 'PHASE_3_UNKILLABLE_RUSH',
    paused: platformService.isPaused(),
  };
}
