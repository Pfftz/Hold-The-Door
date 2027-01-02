import { GAME_DATA } from '../data';
import { ExtractionStateMachine } from '../systems/ExtractionStateMachine';
import { audioService } from '../services/AudioService';
import { eventBus, type HudSnapshot } from '../services/EventBus';
import { platformService } from '../services/PlatformService';

export const gameSession = new ExtractionStateMachine(GAME_DATA, {
  startFloor: GAME_DATA.economy.startFloor,
  targetVictoryFloor: GAME_DATA.economy.fullGameVictoryFloor,
});

export function wireGameSessionCallbacks(): void {
  gameSession.setCallbacks({
    onNpcPickedUp: (npc) => {
      audioService.playSfx('pickup');
      const label = npc.isGolden
        ? `GOLDEN VIP +${npc.coinReward}c BASE!`
        : `+${npc.displayName.toUpperCase()} STACKED`;
      eventBus.emit('BANNER_MESSAGE', {
        text: label,
        tone: npc.isGolden ? 'REWARD' : 'INFO',
      });
    },
    onChestCollected: (chest) => {
      audioService.playSfx('stack_bank');
      eventBus.emit('BANNER_MESSAGE', {
        text: `VAULT CHEST +${chest.coinReward}c (ALARM!)`,
        tone: 'REWARD',
      });
    },
    onFusePulled: () => {
      audioService.playSfx('fuse_pull');
      eventBus.emit('BANNER_MESSAGE', {
        text: 'FUSE PULLED! POWER OUT & LIFT OPEN!',
        tone: 'DANGER',
      });
    },
    onPowerOutage: () => {
      audioService.playSfx('power_outage');
      eventBus.emit('POWER_OUTAGE_TRIGGERED');
    },
    onStackBanked: (count, payout, multiplier) => {
      audioService.playSfx('stack_bank');
      eventBus.emit('STACK_BANKED', { count, payout, multiplier });
      eventBus.emit('BANNER_MESSAGE', {
        text: `BANKED ${count} (${multiplier.toFixed(1)}x) = +${payout}c`,
        tone: 'REWARD',
      });
    },
    onSuitPlatingAbsorbed: (remainingPlating) => {
      audioService.playSfx('shield_block');
      eventBus.emit('BANNER_MESSAGE', {
        text: `PLATING ABSORBED HIT! STACK SAFE (${remainingPlating} left)`,
        tone: 'WARN',
      });
    },
    onTopNpcKnockedOff: (displayName) => {
      audioService.playSfx('knock_off');
      eventBus.emit('BANNER_MESSAGE', {
        text: `${displayName.toUpperCase()} KNOCKED OFF!`,
        tone: 'DANGER',
      });
    },
    onSecondChanceUsed: () => {
      audioService.playSfx('breach_repel');
      eventBus.emit('BANNER_MESSAGE', {
        text: 'SECOND CHANCE! STALKER STAGGERED',
        tone: 'WARN',
      });
    },
    onRevivePromptNeeded: () => {
      platformService.addPauseReason('MODAL');
      eventBus.emit('REVIVE_MODAL_REQUESTED', {
        coins: gameSession.economy.getCoins(),
        reviveCoinCost: GAME_DATA.economy.reviveCoinCost,
        cleanSweepStreak: gameSession.getCleanSweepStreak(),
        reviveSweepStreakCost: GAME_DATA.economy.reviveSweepStreakCost,
      });
    },
    onWallTelegraphBeat: (col, row, beat, tile) => {
      audioService.playSfx(tile === 'GLASS_WALL' ? 'glass_shatter' : 'wall_crack');
      eventBus.emit('WALL_TELEGRAPH_BEAT', { col, row, beat, tile });
    },
    onWallBreached: (col, row, x, z, prevTile) => {
      audioService.playSfx(prevTile === 'GLASS_WALL' ? 'glass_shatter' : 'wall_smash');
      eventBus.emit('WALL_BREACHED', { col, row, x, z, prevTile });
      eventBus.emit('BANNER_MESSAGE', {
        text:
          prevTile === 'GLASS_WALL'
            ? 'GLASS SHATTERED!'
            : prevTile === 'SEC_DOOR_CLOSED'
              ? 'SECURITY DOOR RIPPED!'
              : prevTile === 'VAULT_DESK'
                ? 'DESK SMASHED!'
                : 'WALL SMASHED!',
        tone: 'DANGER',
      });
    },
    onLungeWindup: (x, z) => {
      audioService.playSfx('lunge_roar');
      eventBus.emit('TYRANT_LUNGE_WINDUP', { x, z });
      eventBus.emit('BANNER_MESSAGE', {
        text: 'LUNGE INCOMING! DASH [SPACE]!',
        tone: 'DANGER',
      });
    },
    onSecDoorSlammed: (col, row) => {
      audioService.playSfx('sec_door_slam');
      eventBus.emit('SEC_DOOR_SLAMMED', { col, row });
    },
    onDashStarted: () => {
      audioService.playSfx('dash_whoosh');
    },
    onDecoySpawned: (decoy) => {
      audioService.playSfx('decoy_toss');
      eventBus.emit('DECOY_SPAWNED', { x: decoy.x, z: decoy.z, durationSec: decoy.durationSec });
      eventBus.emit('BANNER_MESSAGE', {
        text: 'NOISE DECOY ACTIVE!',
        tone: 'INFO',
      });
    },
    onDecoyPing: (x, z) => {
      audioService.playSfx('decoy_ping');
      eventBus.emit('DECOY_PING', { x, z });
    },
    onExitLiftUnlocked: (x, z, edge) => {
      audioService.playSfx('exit_lift_unlock');
      eventBus.emit('EXIT_LIFT_UNLOCKED', { x, z, edge });
    },
    onTrapTelegraph: (trap) => {
      if (trap.type === 'TRAP_LOOSE_TILE') {
        audioService.playSfx('trap_creak');
      }
      eventBus.emit('TRAP_TELEGRAPH', {
        uid: trap.uid,
        type: trap.type,
        x: trap.x,
        z: trap.z,
      });
    },
    onTrapTriggered: (trap, target, callout) => {
      const sfx =
        trap.type === 'TRAP_CLOWN_MAT'
          ? 'trap_honk'
          : trap.type === 'TRAP_SOAP_SLIDE'
            ? 'trap_slip'
            : trap.type === 'TRAP_FAKE_VIP'
              ? 'trap_boing'
              : 'trap_creak';
      audioService.playSfx(sfx);
      eventBus.emit('TRAP_TRIGGERED', {
        uid: trap.uid,
        type: trap.type,
        target,
        x: trap.x,
        z: trap.z,
        callout,
      });
    },
    onTrapCountered: (trap, bonusCoins) => {
      audioService.playSfx(trap.type === 'TRAP_FAKE_VIP' ? 'trap_boing' : 'dash_whoosh');
      eventBus.emit('TRAP_COUNTERED', {
        uid: trap.uid,
        type: trap.type,
        x: trap.x,
        z: trap.z,
        bonusCoins,
      });
    },
    onMimicRevealed: (tellDurationSec) => {
      audioService.playSfx('mimic_giggle');
      eventBus.emit('MIMIC_REVEALED', { tellDurationSec });
      eventBus.emit('BANNER_MESSAGE', {
        text: 'MIMIC ON YOUR BACK! PRESS [F] TO DROP!',
        tone: 'DANGER',
      });
    },
    onMimicExposed: (x, z, bonusCoins) => {
      audioService.playSfx('mimic_expose');
      eventBus.emit('MIMIC_EXPOSED', { x, z, bonusCoins });
      eventBus.emit('BANNER_MESSAGE', {
        text: `MIMIC EXPOSED! +${bonusCoins}c`,
        tone: 'REWARD',
      });
    },
    onMimicAmbush: () => {
      audioService.playSfx('knock_off');
      eventBus.emit('MIMIC_AMBUSH');
      eventBus.emit('BANNER_MESSAGE', {
        text: 'MIMIC AMBUSH! STACK STUNNED!',
        tone: 'DANGER',
      });
    },
    onFloorSettled: (summary) => {
      audioService.playSfx('door_slam');
      if (summary.cleanSweep) {
        eventBus.emit('BANNER_MESSAGE', {
          text: `CLEAN SWEEP +${summary.bonusCoins}c!${summary.repairedPlating ? ' (+1 PLATE)' : ''}`,
          tone: 'REWARD',
        });
      }
    },
    onAutoSave: (save) => {
      void platformService.saveActiveRun(save);
      if (save.pendingShop && gameSession.getState() === 'SHOP_TRANSITION') {
        eventBus.emit('SHOP_OPEN_REQUESTED', { save });
      }
    },
    onRunEnded: (result) => {
      const finalScore = gameSession.economy.getTotalCoinsEarned();
      void platformService.clearActiveRun(finalScore).then(() => {
        const tier = gameSession.economy.getActiveToolTier();
        eventBus.emit('RUN_ENDED', {
          result,
          floorsCleared: gameSession.getFloorsCleared(),
          totalBankedNpcs: gameSession.getTotalBankedNpcs(),
          cleanSweeps: gameSession.getCleanSweepsTotal(),
          coins: gameSession.economy.getCoins(),
          totalCoinsEarned: finalScore,
          toolName: tier.name,
          toolLevel: gameSession.economy.getToolLevel(),
          bestScore: platformService.getCachedEnvelope().bestScore,
        });
      });
    },
  });
}

export function buildHudSnapshot(): HudSnapshot {
  const eco = gameSession.economy;
  const tier = eco.getActiveToolTier();
  const stackCount = gameSession.stack.getCount();
  const bp = gameSession.getBlueprint();
  const tyrantDistTiles = Math.hypot(
    gameSession.tyrant.x - gameSession.playerX,
    gameSession.tyrant.z - gameSession.playerZ,
  );
  return {
    state: gameSession.getState(),
    floor: gameSession.getCurrentFloor(),
    targetVictoryFloor: gameSession.getTargetVictoryFloor(),
    archetype: bp.archetype,
    stageShape: bp.stageShape,
    exitLiftEdge: bp.exitLift.edge,
    mimicRevealed: gameSession.isMimicRevealed(),
    mimicTellRatio: gameSession.getMimicTellRatio(),
    objectiveHint: gameSession.getObjectiveHint(),
    bracketName: gameSession.getBracketForFloor().bracketName,
    coins: eco.getCoins(),
    stackCount,
    carryCap: eco.getCarryCap(),
    stackMultiplier: gameSession.stack.getPayoutMultiplier(stackCount),
    stackBaseCoins: gameSession.stack.getBaseCoins(),
    suitPlating: eco.getCurrentSuitPlating(),
    maxSuitPlating: eco.getMaxSuitPlating(),
    hasSecondChance: eco.getHasSecondChance(),
    dashCooldownSec: gameSession.gadgets.getDashCooldownSec(),
    dashReady: gameSession.gadgets.isDashReady(),
    decoyCharges: gameSession.gadgets.getDecoyCharges(),
    maxDecoyCharges: gameSession.gadgets.getMaxDecoyCharges(),
    decoyCooldownSec: gameSession.gadgets.getDecoyCooldownSec(),
    decoyReady: gameSession.gadgets.isDecoyReady(),
    decoyTierName: tier.name,
    toolLevel: eco.getToolLevel(),
    powerOutage: gameSession.isPowerOutage(),
    fuseUnlocked: gameSession.isFuseUnlocked(),
    onElevatorPad: gameSession.isPlayerOnElevatorPad(),
    nearOpenSecDoor: gameSession.findNearestOpenSecDoor() !== null,
    closeEnabled: gameSession.canCloseDoor(),
    doorCloseMs: eco.getEffectiveDoorCloseMs(),
    bankedNpcsThisFloor: gameSession.getBankedNpcsThisFloor(),
    totalRealNpcsOnFloor: gameSession.getTotalRealNpcsOnFloor(),
    cleanSweepStreak: gameSession.getCleanSweepStreak(),
    tyrantState: gameSession.tyrant.state,
    tyrantDistTiles,
    alarmSpeedMult: gameSession.tyrant.getAlarmSpeedMult(),
    dreadIntensity: gameSession.getDreadIntensity(),
    paused: platformService.isPaused(),
  };
}
