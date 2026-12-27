import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { buildHudSnapshot } from '../game/gameSession';
import { eventBus, type HudSnapshot } from '../services/EventBus';
import { platformService } from '../services/PlatformService';
import { createUiButton, type UiButton } from './uiHelpers';

export class HudScene extends Phaser.Scene {
  private floorText!: Phaser.GameObjects.Text;
  private coinsText!: Phaser.GameObjects.Text;
  private ammoText!: Phaser.GameObjects.Text;
  private weaponText!: Phaser.GameObjects.Text;
  private buffsText!: Phaser.GameObjects.Text;
  private closeBtn!: UiButton;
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
    this.buildCloseDoorControl();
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

  public override update(_time: number, deltaMs: number): void {
    if (this.bannerTimerSec > 0) {
      this.bannerTimerSec -= deltaMs / 1000;
      if (this.bannerTimerSec <= 0) {
        this.bannerContainer.setVisible(false);
      }
    }
  }

  private buildTopBar(): void {
    // Keep top-right (580..720, 0..72) clear for YouTube Playables platform chrome.
    this.add
      .rectangle(292, 74, 560, 124, 0x141923, 0.94)
      .setStrokeStyle(2, 0x334155)
      .setRounded(10);

    this.floorText = this.add.text(30, 26, 'FLOOR 50', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#F8FAFC',
    });

    this.coinsText = this.add.text(224, 28, '0c', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '24px',
      fontStyle: 'bold',
      color: '#FBBF24',
    });

    this.ammoText = this.add.text(30, 62, 'AMMO 30/30', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#34D399',
    });

    this.weaponText = this.add.text(224, 62, 'LV0 Banana', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '20px',
      color: '#E2E8F0',
    });

    this.buffsText = this.add.text(30, 96, 'Streak: 0  |  No buffs', {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '16px',
      color: '#CBD5E1',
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
      onPress: () => {
        this.togglePause();
      },
    });
  }

  private buildCloseDoorControl(): void {
    // Swallowing dead-zone container around CLOSE prevents panic miss-taps from firing.
    const deadZone = this.add
      .container(636, 830)
      .setSize(156, 168)
      .setInteractive();
    deadZone.on(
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

    this.closeBtn = createUiButton(this, {
      x: 636,
      y: 830,
      width: 124,
      height: 136,
      label: 'CLOSE\n[E]',
      sublabel: '500ms',
      fillColor: 0x9f1239,
      borderColor: 0xfb7185,
      fontSize: 22,
      radius: 14,
      onPress: () => {
        eventBus.emit('CLOSE_DOOR_REQUESTED');
      },
    });
  }

  private buildBanner(): void {
    this.bannerContainer = this.add.container(360, 290).setVisible(false).setDepth(100);
    this.bannerBg = this.add
      .rectangle(0, 0, 620, 64, 0x090b10, 0.94)
      .setStrokeStyle(3, 0xfbbf24)
      .setRounded(10);
    this.bannerText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '21px',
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
      sublabel: 'Continue descent',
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
      label: `USE ${GAME_DATA.economy.reviveStreakCost}+ STREAK`,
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
        fontSize: '42px',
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
      label: 'NEW RUN (FLOOR 50)',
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
      x: 80,
      y: 1200,
      width: 120,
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

    // Position panel right of toggleBtn (right edge 140) with a 14px gap.
    this.devPanel = this.add.container(430, 1200).setVisible(false).setDepth(200);
    const bg = this.add
      .rectangle(0, 0, 552, 112, 0x090b10, 0.96)
      .setStrokeStyle(2, 0xfbbf24)
      .setRounded(10);
    this.devTelemetryText = this.add
      .text(-262, -38, '', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#FDE68A',
        lineSpacing: 4,
      })
      .setOrigin(0, 0);

    const addCoinsBtn = createUiButton(this, {
      x: 112,
      y: 0,
      width: 100,
      height: 88,
      label: '+500c',
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      fontSize: 17,
      onPress: () => eventBus.emit('DEV_ACTION', { action: 'ADD_COINS_500' }),
    });
    const ammo3Btn = createUiButton(this, {
      x: 220,
      y: 0,
      width: 100,
      height: 88,
      label: 'AMMO=3',
      fillColor: 0x064e3b,
      borderColor: 0x34d399,
      fontSize: 16,
      onPress: () => eventBus.emit('DEV_ACTION', { action: 'SET_AMMO_3' }),
    });
    this.devPanel.add([bg, this.devTelemetryText, addCoinsBtn.container, ammo3Btn.container]);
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
          tone === 'DANGER' ? 0xe11d48 : tone === 'REWARD' ? 0x34d399 : tone === 'WARN' ? 0xfbbf24 : 0x38bdf8;
        const color =
          tone === 'DANGER' ? '#FDA4AF' : tone === 'REWARD' ? '#A7F3D0' : tone === 'WARN' ? '#FDE68A' : '#E0F2FE';
        this.bannerBg.setStrokeStyle(3, stroke);
        this.bannerText.setText(text).setColor(color);
        this.bannerContainer.setVisible(true);
        this.bannerTimerSec = 1.6;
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
          `Coins: ${payload.coins}c  |  Streak: ${payload.perfectFloorStreak}\nRepel & freeze all monsters to survive (1x/run).`,
        );
        this.reviveCoinsBtn.setEnabled(payload.coins >= payload.reviveCoinCost);
        this.reviveStreakBtn.setEnabled(payload.perfectFloorStreak >= payload.reviveStreakCost);
        this.reviveOverlay.setVisible(true);
      }),
    );

    this.unsubs.push(
      eventBus.on('RUN_ENDED', (payload) => {
        this.endTitle
          .setText(payload.result === 'VICTORY' ? 'DESCENT COMPLETE!' : 'ELEVATOR BREACHED')
          .setColor(payload.result === 'VICTORY' ? '#34D399' : '#FDA4AF');
        this.endSummary.setText(
          `Floors Cleared: ${payload.floorsCleared}\nTotal Rescued: ${payload.totalRescued}\nEmpty Slams: ${payload.emptySlamCount}\nCoins Earned: ${payload.totalCoinsEarned}c  (Best: ${payload.bestScore}c)\nWeapon: LV${payload.weaponLevel} ${payload.weaponName}`,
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
    this.floorText.setText(`FLOOR ${snap.floor}`);
    this.coinsText.setText(`${snap.coins}c`);

    if (snap.infinityAmmoSec > 0) {
      this.ammoText
        .setText(`INF ${snap.infinityAmmoSec.toFixed(1)}s`)
        .setColor('#FDE68A');
    } else if (snap.ammo < snap.maxAmmo * GAME_DATA.economy.mercyAmmoThresholdRatio) {
      this.ammoText
        .setText(`LOW ${snap.ammo}/${snap.maxAmmo}`)
        .setColor('#FDA4AF');
    } else {
      this.ammoText
        .setText(`AMMO ${snap.ammo}/${snap.maxAmmo}`)
        .setColor('#34D399');
    }

    this.weaponText.setText(`LV${snap.weaponLevel} ${snap.weaponName}`);

    const buffs: string[] = [];
    if (snap.shieldStacks > 0) buffs.push(`SHD x${snap.shieldStacks}`);
    if (snap.silencerFloors !== null) buffs.push(`SIL ${snap.silencerFloors}F`);
    if (snap.motorStacks > 0) buffs.push(`MTR x${snap.motorStacks}`);
    if (snap.hasKnife) buffs.push('KNIFE');
    this.buffsText.setText(
      `Streak: ${snap.perfectFloorStreak}  |  ${buffs.length > 0 ? buffs.join(' ') : 'No buffs'}`,
    );

    this.closeBtn.setEnabled(snap.closeEnabled && !snap.paused);
    const label =
      snap.state === 'DOOR_OPENING'
        ? 'OPENING'
        : snap.state === 'DOOR_CLOSING'
          ? 'CLOSING'
          : 'CLOSE\n[E]';
    this.closeBtn.setLabels(label, `${snap.doorCloseMs}ms`);

    if (import.meta.env.DEV && this.devExpanded) {
      this.devTelemetryText.setText(
        `State: ${snap.state}\nThreat: ${snap.threat.toFixed(1)}%  Pending: ${snap.pendingSpawns}\nRush: ${snap.rushSec.toFixed(1)}s  EmptySlam: ${snap.emptySlamStreak}`,
      );
    }
  }
}
