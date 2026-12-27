import { GAME_DATA } from '../data';
import { ExtractionStateMachine } from '../systems/ExtractionStateMachine';
import { audioService } from '../services/AudioService';
import { eventBus, type HudSnapshot } from '../services/EventBus';
import { platformService } from '../services/PlatformService';

export const gameSession = new ExtractionStateMachine(GAME_DATA, {
  startFloor: GAME_DATA.economy.startFloor,
  targetVictoryFloor: GAME_DATA.economy.phaseAVictoryFloor,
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
        text: `VAULT CHEST +${chest.coinReward}c`,
        tone: 'REWARD',
      });
    },
    onFusePulled: () => {
      audioService.playSfx('fuse_pull');
      audioService.setThreatMode('CRITICAL');
      eventBus.emit('BANNER_MESSAGE', {
        text: 'FUSE PULLED! LIFT OPEN & TYRANT AWAKE!',
        tone: 'DANGER',
      });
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
        text: 'SECOND CHANCE! TYRANT STAGGERED',
        tone: 'WARN',
      });
    },
    onRevivePromptNeeded: () => {
      platformService.addPauseReason('MODAL');
      audioService.setThreatMode('OFF');
      eventBus.emit('REVIVE_MODAL_REQUESTED', {
        coins: gameSession.economy.getCoins(),
        reviveCoinCost: GAME_DATA.economy.reviveCoinCost,
        cleanSweepStreak: gameSession.getCleanSweepStreak(),
        reviveSweepStreakCost: GAME_DATA.economy.reviveSweepStreakCost,
      });
    },
    onWallTelegraphBeat: (col, row, beat) => {
      audioService.playSfx('wall_crack');
      eventBus.emit('WALL_TELEGRAPH_BEAT', { col, row, beat });
    },
    onWallBreached: (col, row, x, z) => {
      audioService.playSfx('wall_smash');
      eventBus.emit('WALL_BREACHED', { col, row, x, z });
      eventBus.emit('BANNER_MESSAGE', {
        text: 'WALL SMASHED! NEW SHORTCUT',
        tone: 'DANGER',
      });
    },
    onToolFired: (evt) => {
      audioService.playSfx(evt.toolId === 'TOOL_FOAM' ? 'synth_foam' : 'synth_banana');
      eventBus.emit('TOOL_FIRED', {
        toolId: evt.toolId,
        fromX: evt.fromX,
        fromZ: evt.fromZ,
        toX: evt.toX,
        toZ: evt.toZ,
      });
    },
    onFloorSettled: (summary) => {
      audioService.setThreatMode('OFF');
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
      audioService.setThreatMode('OFF');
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
  const tyrantDistTiles = Math.hypot(
    gameSession.tyrant.x - gameSession.playerX,
    gameSession.tyrant.z - gameSession.playerZ,
  );
  return {
    state: gameSession.getState(),
    floor: gameSession.getCurrentFloor(),
    targetVictoryFloor: gameSession.getTargetVictoryFloor(),
    bracketName: gameSession.getBracketForFloor().bracketName,
    coins: eco.getCoins(),
    stackCount,
    carryCap: eco.getCarryCap(),
    stackMultiplier: gameSession.stack.getPayoutMultiplier(stackCount),
    stackBaseCoins: gameSession.stack.getBaseCoins(),
    suitPlating: eco.getCurrentSuitPlating(),
    maxSuitPlating: eco.getMaxSuitPlating(),
    hasSecondChance: eco.getHasSecondChance(),
    toolName: tier.name,
    toolLevel: eco.getToolLevel(),
    toolCooldownSec: gameSession.tool.getCooldownRemainingSec(),
    toolReady: gameSession.tool.isReady(),
    fuseUnlocked: gameSession.isFuseUnlocked(),
    onElevatorPad: gameSession.isPlayerOnElevatorPad(),
    closeEnabled: gameSession.canCloseDoor(),
    doorCloseMs: eco.getEffectiveDoorCloseMs(),
    bankedNpcsThisFloor: gameSession.getBankedNpcsThisFloor(),
    totalRealNpcsOnFloor: gameSession.getTotalRealNpcsOnFloor(),
    cleanSweepStreak: gameSession.getCleanSweepStreak(),
    tyrantState: gameSession.tyrant.state,
    tyrantDistTiles,
    alarmSpeedMult: gameSession.tyrant.getAlarmSpeedMult(),
    paused: platformService.isPaused(),
  };
}
