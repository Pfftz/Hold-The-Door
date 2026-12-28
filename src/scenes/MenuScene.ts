import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { gameSession } from '../game/gameSession';
import { audioService } from '../services/AudioService';
import { platformService } from '../services/PlatformService';
import { createUiButton, type UiButton } from './uiHelpers';

export class MenuScene extends Phaser.Scene {
  private buttons: UiButton[] = [];
  private focusedIndex = 0;

  constructor() {
    super('MenuScene');
  }

  public create(): void {
    this.buttons = [];
    this.focusedIndex = 0;
    platformService.clearPauseReasons(['PLATFORM', 'MODAL', 'USER']);

    const { width, height } = this.scale;
    const envelope = platformService.getCachedEnvelope();
    const loadWarning = platformService.getLastLoadWarning();

    this.add.rectangle(width / 2, height / 2, width, height, 0x090b10);

    this.add
      .rectangle(width / 2, height / 2, 650, 1180, 0x141923)
      .setStrokeStyle(4, 0x334155)
      .setRounded(18);
    this.add
      .rectangle(width / 2, 232, 540, 152, 0x0f172a)
      .setStrokeStyle(3, 0x38bdf8)
      .setRounded(12);

    this.add
      .text(width / 2, 214, 'Hold The Door!', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '54px',
        fontStyle: 'bold',
        color: '#F8FAFC',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, 272, 'QUARANTINE EXTRACTION', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#FBBF24',
      })
      .setOrigin(0.5);

    this.add
      .text(
        width / 2,
        368,
        'Phase A.3 Extraction Prototype (Floors 10 to 6)\nPull the Fuse (lights out!). Rescue survivors. Dash, vault desks & toss decoys.',
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '19px',
          color: '#CBD5E1',
          align: 'center',
          lineSpacing: 8,
          wordWrap: { width: 540 },
        },
      )
      .setOrigin(0.5);

    const statusY = 472;
    this.add
      .rectangle(width / 2, statusY, 540, 98, 0x0f172a)
      .setStrokeStyle(2, loadWarning ? 0xfbbf24 : 0x334155)
      .setRounded(10);

    const saveMsg = loadWarning
      ? loadWarning
      : envelope.activeRun
        ? `Active Run: Floor ${envelope.activeRun.currentFloor} | ${envelope.activeRun.coins}c | Best: ${envelope.bestScore}c`
        : `No active descent saved | Best Score: ${envelope.bestScore}c`;

    this.add
      .text(width / 2, statusY, saveMsg, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '19px',
        color: loadWarning ? '#FDE68A' : '#E2E8F0',
        align: 'center',
        wordWrap: { width: 500 },
      })
      .setOrigin(0.5);

    let nextY = 598;

    if (envelope.activeRun) {
      const saved = envelope.activeRun;
      const continueBtn = createUiButton(this, {
        x: width / 2,
        y: nextY,
        width: 480,
        height: 94,
        label: `CONTINUE FLOOR ${saved.currentFloor}`,
        sublabel: saved.pendingShop ? 'Resume in elevator shop' : `Banked: ${saved.totalBankedNpcs} NPCs`,
        fillColor: 0x0c4a6e,
        borderColor: 0x38bdf8,
        fontSize: 24,
        onPress: () => {
          gameSession.hydrateFromSave(saved);
          this.launchGame(saved.pendingShop);
        },
      });
      this.buttons.push(continueBtn);
      nextY += 116;
    }

    const newRunBtn = createUiButton(this, {
      x: width / 2,
      y: nextY,
      width: 480,
      height: 94,
      label: 'NEW DESCENT (FLOOR 10)',
      sublabel: 'Phase A Target: Clear Floor 6',
      fillColor: 0x9f1239,
      borderColor: 0xfb7185,
      fontSize: 24,
      onPress: () => {
        gameSession.startNewRun(GAME_DATA.economy.startFloor);
        void platformService.clearActiveRun(envelope.bestScore);
        this.launchGame(false);
      },
    });
    this.buttons.push(newRunBtn);
    nextY += 116;

    const audioBtn = createUiButton(this, {
      x: width / 2,
      y: nextY,
      width: 480,
      height: 88,
      label: platformService.isAudioEnabled() ? 'AUDIO: ON' : 'AUDIO: OFF',
      sublabel: platformService.canToggleLocalAudio()
        ? 'Tap to toggle local WebAudio synth'
        : 'Synced with YouTube Playables',
      fillColor: 0x1e2636,
      borderColor: 0x64748b,
      fontSize: 20,
      onPress: () => {
        if (platformService.canToggleLocalAudio()) {
          const enabled = platformService.toggleLocalAudio();
          audioBtn.setLabels(
            enabled ? 'AUDIO: ON' : 'AUDIO: OFF',
            'Tap to toggle local WebAudio synth',
          );
        }
      },
    });
    this.buttons.push(audioBtn);
    nextY += 112;

    if (import.meta.env.DEV) {
      const qaBtn = createUiButton(this, {
        x: width / 2,
        y: nextY,
        width: 480,
        height: 88,
        label: 'QA: JUMP TO FLOOR 6 (+900c)',
        sublabel: 'DEV only: test upgrades & Phase A finish',
        fillColor: 0x451a03,
        borderColor: 0xfbbf24,
        textColor: '#FDE68A',
        fontSize: 19,
        onPress: () => {
          gameSession.startNewRun(6, 900);
          this.launchGame(false);
        },
      });
      this.buttons.push(qaBtn);
    }

    this.add
      .text(
        width / 2,
        1120,
        'Drag / WASD: Move  |  Space: Dash & Vault  |  Q: Noise Decoy\nE / Enter: Slam Door or Close Lift  |  Esc: Pause',
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '16px',
          color: '#CBD5E1',
          align: 'center',
          lineSpacing: 8,
        },
      )
      .setOrigin(0.5);

    this.updateFocusRing();

    const unsubAudio = platformService.subscribeAudioEnabled((enabled) => {
      audioBtn.setLabels(
        enabled ? 'AUDIO: ON' : 'AUDIO: OFF',
        platformService.canToggleLocalAudio()
          ? 'Tap to toggle local WebAudio synth'
          : 'Synced with YouTube Playables',
      );
    });

    const onKeyDown = (event: KeyboardEvent) => {
      audioService.unlockOnGesture();
      if (event.key === 'ArrowDown' || event.key === 'Tab') {
        event.preventDefault();
        this.focusedIndex = (this.focusedIndex + 1) % this.buttons.length;
        this.updateFocusRing();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.focusedIndex = (this.focusedIndex - 1 + this.buttons.length) % this.buttons.length;
        this.updateFocusRing();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.buttons[this.focusedIndex]?.trigger();
      }
    };

    this.input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, onKeyDown);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubAudio();
      this.input.keyboard?.off(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, onKeyDown);
    });

    platformService.gameReady();
  }

  private updateFocusRing(): void {
    this.buttons.forEach((btn, idx) => btn.setFocused(idx === this.focusedIndex));
  }

  private launchGame(openShopImmediately: boolean): void {
    this.scene.start('ElevatorScene', { openShopImmediately });
    this.scene.launch('HudScene');
  }
}
