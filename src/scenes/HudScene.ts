import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { buildHudSnapshot } from '../game/gameSession';
import { eventBus, type HudSnapshot } from '../services/EventBus';
import { platformService } from '../services/PlatformService';
import { createUiButton, type UiButton } from './uiHelpers';

export class HudScene extends Phaser.Scene {
  private floorText!: Phaser.GameObjects.Text;
  private coinsText!: Phaser.GameObjects.Text;
  private stackText!: Phaser.GameObjects.Text;
  private plateText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private closeBtn!: UiButton;
  private dashBtn!: UiButton;
  private decoyBtn!: UiButton;
  private dropMimicBtn!: UiButton;
  private dropMimicGuard!: Phaser.GameObjects.Container;
  private pauseBtn!: UiButton;

  private bannerContainer!: Phaser.GameObjects.Container;
  private bannerBg!: Phaser.GameObjects.Rectangle;
  private bannerText!: Phaser.GameObjects.Text;
  private bannerTimerSec = 0;

  private pauseOverlay!: Phaser.GameObjects.Container;
  private reviveOverlay!: Phaser.GameObjects.Container;
  private reviveDetails!: Phaser.GameObjects.Text;
  private reviveCoinsBtn!: UiButton;
  private reviveStreakBtn!: UiButton;

  private endOverlay!: Phaser.GameObjects.Container;
  private endTitle!: Phaser.GameObjects.Text;
  private endSummary!: Phaser.GameObjects.Text;

  private devExpanded = false;
  private devPanel!: Phaser.GameObjects.Container;
  private devTelemetryText!: Phaser.GameObjects.Text;

  private unsubs: Array<() => void> = [];

  constructor() {
    super('HudScene');
  }

  public create(): void {
    this.unsubs = [];
    this.bannerTimerSec = 0;
    this.devExpanded = false;

    this.buildTopBar();
    this.buildActionArc();
    this.buildBanner();
    this.buildPauseOverlay();
    this.buildReviveOverlay();
    this.buildEndOverlay();
    if (import.meta.env.DEV) {
      this.buildDevStrip();
    }

    this.bindEvents();
    this.applySnapshot(buildHudSnapshot());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const unsub of this.unsubs) {
        unsub();
      }
      this.unsubs = [];
    });
  }

  public override update(time: number, deltaMs: number): void {
    if (this.bannerTimerSec > 0) {
      this.bannerTimerSec -= deltaMs / 1000;
      if (this.bannerTimerSec <= 0) {
        this.bannerContainer.setVisible(false);
      }
    }
    if (this.dropMimicBtn?.container.visible) {
      const pulse = 1 + Math.sin(time * 0.012) * 0.05;
      this.dropMimicBtn.container.setScale(pulse);
    }
  }

  private buildTopBar(): void {
    this.add
      .rectangle(292, 74, 560, 124, 0x141923, 0.94)
      .setStrokeStyle(2, 0x334155)
      .setRounded(10);

    this.floorText = this.add.text(30, 24, 'FLOOR 10', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#F8FAFC',
    });

    this.coinsText = this.add.text(220, 26, '0c', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '24px',
      fontStyle: 'bold',
      color: '#FBBF24',
    });

    this.stackText = this.add.text(30, 60, 'STACK 0/2', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#34D399',
    });

    this.plateText = this.add.text(270, 62, 'PLATE 0/0', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#38BDF8',
    });

    this.statusText = this.add.text(30, 96, 'Pull Ring 2 Fuse', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '16px',
      color: '#E2E8F0',
    });

    this.pauseBtn = createUiButton(this, {
      x: 642,
      y: 132,
      width: 112,
      height: 88,
      label: 'PAUSE',
      sublabel: '[ESC]',
      fillColor: 0x1e2636,
      borderColor: 0x64748b,
      fontSize: 18,
      onPress: () => this.togglePause(),
    });
  }

  private buildActionArc(): void {
    // Swallowing dead-zone around the 3-button arc keeps thumb taps off the virtual joystick.
    const guard = this.add.container(572, 986).setSize(288, 290).setInteractive();
    guard.on(
      Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
      },
    );

    this.decoyBtn = createUiButton(this, {
      x: 632,
      y: 882,
      width: 114,
      height: 114,
      label: 'DECOY\n[Q]',
      sublabel: '2/2',
      fillColor: 0x451a03,
      borderColor: 0xf97316,
      textColor: '#FDE68A',
      fontSize: 18,
      radius: 14,
      onPress: () => {
        eventBus.emit('DECOY_REQUESTED');
      },
    });

    this.dashBtn = createUiButton(this, {
      x: 486,
      y: 1054,
      width: 114,
      height: 114,
      label: 'DASH\n[SPC]',
      sublabel: 'READY',
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      fontSize: 18,
      radius: 14,
      onPress: () => {
        eventBus.emit('DASH_REQUESTED');
      },
    });

    this.closeBtn = createUiButton(this, {
      x: 632,
      y: 1030,
      width: 132,
      height: 132,
      label: 'PULL\nFUSE',
      sublabel: '500ms',
      fillColor: 0x9f1239,
      borderColor: 0xfb7185,
      fontSize: 20,
      radius: 14,
      onPress: () => {
        eventBus.emit('CLOSE_DOOR_REQUESTED');
      },
    });

    this.dropMimicGuard = this.add.container(118, 1030).setSize(184, 144).setInteractive().setVisible(false);
    this.dropMimicGuard.on(
      Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
      },
    );

    this.dropMimicBtn = createUiButton(this, {
      x: 118,
      y: 1030,
      width: 156,
      height: 114,
      label: 'DROP\nMIMIC [F]',
      sublabel: 'EXPOSE!',
      fillColor: 0x581c87,
      borderColor: 0xe879f9,
      textColor: '#FAE8FF',
      fontSize: 18,
      radius: 14,
      onPress: () => {
        eventBus.emit('DROP_MIMIC_REQUESTED');
      },
    });
    this.dropMimicBtn.container.setVisible(false);
  }

  private buildBanner(): void {
    this.bannerContainer = this.add.container(360, 214).setVisible(false).setDepth(100);
    this.bannerBg = this.add
      .rectangle(0, 0, 620, 62, 0x090b10, 0.94)
      .setStrokeStyle(3, 0xfbbf24)
      .setRounded(10);
    this.bannerText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#FDE68A',
        align: 'center',
        wordWrap: { width: 590 },
      })
      .setOrigin(0.5);
    this.bannerContainer.add([this.bannerBg, this.bannerText]);
  }

  private buildPauseOverlay(): void {
    this.pauseOverlay = this.add.container(0, 0).setVisible(false).setDepth(300);
    const dim = this.add.rectangle(360, 640, 720, 1280, 0x090b10, 0.84).setInteractive();
    const card = this.add
      .rectangle(360, 610, 520, 420, 0x141923)
      .setStrokeStyle(4, 0x38bdf8)
      .setRounded(16);
    const title = this.add
      .text(360, 466, 'PAUSED', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#F8FAFC',
      })
      .setOrigin(0.5);
    const resumeBtn = createUiButton(this, {
      x: 360,
      y: 590,
      width: 380,
      height: 92,
      label: 'RESUME',
      sublabel: 'Continue extraction',
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      onPress: () => {
        platformService.removePauseReason('USER');
        this.pauseOverlay.setVisible(false);
      },
    });
    const quitBtn = createUiButton(this, {
      x: 360,
      y: 706,
      width: 380,
      height: 92,
      label: 'QUIT TO MENU',
      sublabel: 'Progress saves between floors',
      fillColor: 0x9f1239,
      borderColor: 0xfb7185,
      onPress: () => {
        this.pauseOverlay.setVisible(false);
        eventBus.emit('QUIT_TO_MENU_REQUESTED');
      },
    });
    this.pauseOverlay.add([dim, card, title, resumeBtn.container, quitBtn.container]);
  }

  private buildReviveOverlay(): void {
    this.reviveOverlay = this.add.container(0, 0).setVisible(false).setDepth(350);
    const dim = this.add.rectangle(360, 640, 720, 1280, 0x090b10, 0.88).setInteractive();
    const card = this.add
      .rectangle(360, 620, 560, 540, 0x141923)
      .setStrokeStyle(4, 0xe11d48)
      .setRounded(16);
    const title = this.add
      .text(360, 412, 'BREACH CRITICAL!', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#FDA4AF',
      })
      .setOrigin(0.5);
    this.reviveDetails = this.add
      .text(360, 474, 'One revive available this run.', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        color: '#E2E8F0',
        align: 'center',
        wordWrap: { width: 490 },
      })
      .setOrigin(0.5);

    this.reviveCoinsBtn = createUiButton(this, {
      x: 360,
      y: 568,
      width: 440,
      height: 88,
      label: `REVIVE (${GAME_DATA.economy.reviveCoinCost}c)`,
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      onPress: () => {
        this.reviveOverlay.setVisible(false);
        eventBus.emit('REVIVE_MODAL_RESOLVED', { choice: 'COINS' });
      },
    });
    this.reviveStreakBtn = createUiButton(this, {
      x: 360,
      y: 676,
      width: 440,
      height: 88,
      label: `USE ${GAME_DATA.economy.reviveSweepStreakCost}+ SWEEP STREAK`,
      fillColor: 0x451a03,
      borderColor: 0xfbbf24,
      textColor: '#FDE68A',
      onPress: () => {
        this.reviveOverlay.setVisible(false);
        eventBus.emit('REVIVE_MODAL_RESOLVED', { choice: 'STREAK' });
      },
    });
    const declineBtn = createUiButton(this, {
      x: 360,
      y: 786,
      width: 440,
      height: 88,
      label: 'END RUN',
      fillColor: 0x9f1239,
      borderColor: 0xfb7185,
      onPress: () => {
        this.reviveOverlay.setVisible(false);
        eventBus.emit('REVIVE_MODAL_RESOLVED', { choice: 'DECLINE' });
      },
    });

    this.reviveOverlay.add([
      dim,
      card,
      title,
      this.reviveDetails,
      this.reviveCoinsBtn.container,
      this.reviveStreakBtn.container,
      declineBtn.container,
    ]);
  }

  private buildEndOverlay(): void {
    this.endOverlay = this.add.container(0, 0).setVisible(false).setDepth(400);
    const dim = this.add.rectangle(360, 640, 720, 1280, 0x090b10, 0.9).setInteractive();
    const card = this.add
      .rectangle(360, 620, 560, 560, 0x141923)
      .setStrokeStyle(4, 0xfbbf24)
      .setRounded(16);
    this.endTitle = this.add
      .text(360, 412, 'RUN ENDED', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#FBBF24',
      })
      .setOrigin(0.5);
    this.endSummary = this.add
      .text(360, 540, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '21px',
        color: '#F8FAFC',
        align: 'center',
        lineSpacing: 10,
      })
      .setOrigin(0.5);

    const newRunBtn = createUiButton(this, {
      x: 360,
      y: 706,
      width: 420,
      height: 90,
      label: 'NEW RUN (FLOOR 10)',
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      onPress: () => {
        this.endOverlay.setVisible(false);
        eventBus.emit('NEW_RUN_REQUESTED', { startFloor: GAME_DATA.economy.startFloor });
      },
    });
    const menuBtn = createUiButton(this, {
      x: 360,
      y: 816,
      width: 420,
      height: 88,
      label: 'MAIN MENU',
      fillColor: 0x1e2636,
      borderColor: 0x64748b,
      onPress: () => {
        this.endOverlay.setVisible(false);
        eventBus.emit('QUIT_TO_MENU_REQUESTED');
      },
    });

    this.endOverlay.add([
      dim,
      card,
      this.endTitle,
      this.endSummary,
      newRunBtn.container,
      menuBtn.container,
    ]);
  }

  private buildDevStrip(): void {
    const toggleBtn = createUiButton(this, {
      x: 78,
      y: 1200,
      width: 118,
      height: 88,
      label: 'DEV QA',
      fillColor: 0x451a03,
      borderColor: 0xfbbf24,
      textColor: '#FDE68A',
      fontSize: 17,
      onPress: () => {
        this.devExpanded = !this.devExpanded;
        this.devPanel.setVisible(this.devExpanded);
      },
    });
    toggleBtn.container.setDepth(200);

    this.devPanel = this.add.container(430, 1200).setVisible(false).setDepth(200);
    const bg = this.add
      .rectangle(0, 0, 556, 112, 0x090b10, 0.96)
      .setStrokeStyle(2, 0xfbbf24)
      .setRounded(10);
    this.devTelemetryText = this.add
      .text(-266, -38, '', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#FDE68A',
        lineSpacing: 4,
      })
      .setOrigin(0, 0);

    const addCoinsBtn = createUiButton(this, {
      x: 20,
      y: 0,
      width: 96,
      height: 88,
      label: '+500c',
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      fontSize: 16,
      onPress: () => eventBus.emit('DEV_ACTION', { action: 'ADD_COINS_500' }),
    });
    const toFuseBtn = createUiButton(this, {
      x: 122,
      y: 0,
      width: 96,
      height: 88,
      label: 'TO\nFUSE',
      fillColor: 0x064e3b,
      borderColor: 0x34d399,
      fontSize: 15,
      onPress: () => eventBus.emit('DEV_ACTION', { action: 'WARP_TO_FUSE' }),
    });
    const toPadBtn = createUiButton(this, {
      x: 224,
      y: 0,
      width: 96,
      height: 88,
      label: 'TO\nPAD',
      fillColor: 0x1e2636,
      borderColor: 0xfbbf24,
      fontSize: 15,
      onPress: () => eventBus.emit('DEV_ACTION', { action: 'WARP_TO_PAD' }),
    });
    this.devPanel.add([
      bg,
      this.devTelemetryText,
      addCoinsBtn.container,
      toFuseBtn.container,
      toPadBtn.container,
    ]);
  }

  private bindEvents(): void {
    this.unsubs.push(
      eventBus.on('HUD_SNAPSHOT', (snap) => {
        this.applySnapshot(snap);
      }),
    );

    this.unsubs.push(
      eventBus.on('BANNER_MESSAGE', ({ text, tone }) => {
        const stroke =
          tone === 'DANGER'
            ? 0xe11d48
            : tone === 'REWARD'
              ? 0x34d399
              : tone === 'WARN'
                ? 0xfbbf24
                : 0x38bdf8;
        const color =
          tone === 'DANGER'
            ? '#FDA4AF'
            : tone === 'REWARD'
              ? '#A7F3D0'
              : tone === 'WARN'
                ? '#FDE68A'
                : '#E0F2FE';
        this.bannerBg.setStrokeStyle(3, stroke);
        this.bannerText.setText(text).setColor(color);
        this.bannerContainer.setVisible(true);
        this.bannerTimerSec = 1.65;
      }),
    );

    this.unsubs.push(
      eventBus.on('PAUSE_TOGGLE_REQUESTED', () => {
        if (!this.reviveOverlay.visible && !this.endOverlay.visible) {
          this.togglePause();
        }
      }),
    );

    this.unsubs.push(
      eventBus.on('REVIVE_MODAL_REQUESTED', (payload) => {
        this.reviveDetails.setText(
          `Coins: ${payload.coins}c  |  Sweep Streak: ${payload.cleanSweepStreak}\nStagger Stalker for 3.0s to recover (1x/run).`,
        );
        this.reviveCoinsBtn.setEnabled(payload.coins >= payload.reviveCoinCost);
        this.reviveStreakBtn.setEnabled(payload.cleanSweepStreak >= payload.reviveSweepStreakCost);
        this.reviveOverlay.setVisible(true);
      }),
    );

    this.unsubs.push(
      eventBus.on('RUN_ENDED', (payload) => {
        this.endTitle
          .setText(payload.result === 'VICTORY' ? 'GRAND LOBBY CLEARED!' : 'EXTRACTION FAILED')
          .setColor(payload.result === 'VICTORY' ? '#34D399' : '#FDA4AF');
        this.endSummary.setText(
          `Floors Cleared: ${payload.floorsCleared}\nNPCs Banked: ${payload.totalBankedNpcs}\nClean Sweeps: ${payload.cleanSweeps}\nCoins Earned: ${payload.totalCoinsEarned}c  (Best: ${payload.bestScore}c)\nGear: LV${payload.toolLevel} ${payload.toolName}`,
        );
        this.endOverlay.setVisible(true);
      }),
    );
  }

  private togglePause(): void {
    if (this.scene.isActive('ShopScene')) {
      return;
    }
    const nextVisible = !this.pauseOverlay.visible;
    this.pauseOverlay.setVisible(nextVisible);
    if (nextVisible) {
      platformService.addPauseReason('USER');
    } else {
      platformService.removePauseReason('USER');
    }
    this.pauseBtn.setLabels(nextVisible ? 'RESUME' : 'PAUSE', '[ESC]');
  }

  private applySnapshot(snap: HudSnapshot): void {
    this.floorText.setText(`FL ${snap.floor} · ${snap.stageShape}`);
    this.coinsText.setText(`${snap.coins}c`);

    const multStr = snap.stackCount > 0 ? ` (${snap.stackMultiplier.toFixed(1)}x)` : '';
    this.stackText
      .setText(`STACK ${snap.stackCount}/${snap.carryCap}${multStr}`)
      .setColor(snap.stackCount >= 3 ? '#FDE68A' : '#34D399');

    this.plateText
      .setText(`PLATE ${snap.suitPlating}/${snap.maxSuitPlating}`)
      .setColor(snap.suitPlating > 0 ? '#38BDF8' : '#CBD5E1');

    this.statusText
      .setText(`${snap.objectiveHint} (${snap.bankedNpcsThisFloor}/${snap.totalRealNpcsOnFloor})`)
      .setColor(
        snap.mimicRevealed
          ? '#F5D0FE'
          : snap.fuseUnlocked
            ? '#34D399'
            : '#FDE68A',
      );

    const showDrop = snap.mimicRevealed && !snap.paused;
    this.dropMimicBtn.container.setVisible(showDrop);
    this.dropMimicGuard.setVisible(showDrop);
    this.dropMimicBtn.setEnabled(showDrop);

    this.dashBtn.setEnabled(snap.dashReady && !snap.paused);
    this.dashBtn.setLabels(
      'DASH\n[SPC]',
      snap.dashReady ? 'VAULT' : `${snap.dashCooldownSec.toFixed(1)}s`,
    );

    this.decoyBtn.setEnabled(snap.decoyReady && !snap.paused);
    this.decoyBtn.setLabels(
      'DECOY\n[Q]',
      snap.decoyCooldownSec > 0
        ? `${snap.decoyCooldownSec.toFixed(1)}s`
        : `${snap.decoyCharges}/${snap.maxDecoyCharges}`,
    );

    const primaryEnabled =
      !snap.paused && (snap.closeEnabled || (snap.nearOpenSecDoor && !snap.onElevatorPad));
    this.closeBtn.setEnabled(primaryEnabled);
    const label =
      snap.state === 'DOOR_CLOSING'
        ? 'CLOSING'
        : snap.closeEnabled
          ? 'CLOSE\n[E]'
          : snap.nearOpenSecDoor
            ? 'SLAM\n[E]'
            : !snap.fuseUnlocked
              ? 'PULL\nFUSE'
              : 'GO TO\nPAD';
    this.closeBtn.setLabels(label, `${snap.doorCloseMs}ms`);

    if (import.meta.env.DEV && this.devExpanded) {
      this.devTelemetryText.setText(
        `${snap.archetype}\nStalker: ${snap.tyrantState}\nDist: ${snap.tyrantDistTiles.toFixed(1)}m (${snap.alarmSpeedMult.toFixed(2)}x)`,
      );
    }
  }
}
