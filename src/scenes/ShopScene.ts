import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { gameSession } from '../game/gameSession';
import { eventBus } from '../services/EventBus';
import { platformService } from '../services/PlatformService';
import type { UpgradeId } from '../types/schema';
import { createUiButton, type UiButton } from './uiHelpers';

export class ShopScene extends Phaser.Scene {
  private buttons: UiButton[] = [];
  private focusedIndex = 0;
  private coinsHeader!: Phaser.GameObjects.Text;
  private upgradeButtons = new Map<UpgradeId, UiButton>();
  private secondChanceBtn: UiButton | null = null;

  constructor() {
    super('ShopScene');
  }

  public create(): void {
    this.buttons = [];
    this.upgradeButtons.clear();
    this.secondChanceBtn = null;
    this.focusedIndex = 0;

    this.add.rectangle(360, 640, 720, 1280, 0x090b10, 0.92).setInteractive();
    this.add
      .rectangle(360, 640, 668, 1180, 0x141923)
      .setStrokeStyle(4, 0x38bdf8)
      .setRounded(16);

    this.add
      .text(360, 108, 'ELEVATOR UPGRADES', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#F8FAFC',
      })
      .setOrigin(0.5);

    this.coinsHeader = this.add
      .text(360, 158, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '23px',
        fontStyle: 'bold',
        color: '#FBBF24',
      })
      .setOrigin(0.5);

    const rows: Array<{ id: UpgradeId; y: number; fill: number; border: number }> = [
      { id: 'UPG_SPEED', y: 274, fill: 0x0c4a6e, border: 0x38bdf8 },
      { id: 'UPG_CARRY', y: 404, fill: 0x064e3b, border: 0x34d399 },
      { id: 'UPG_TOOL', y: 534, fill: 0x451a03, border: 0xf97316 },
      { id: 'UPG_SHIELD', y: 664, fill: 0x1e2636, border: 0x38bdf8 },
      { id: 'UPG_WINCH_RADAR', y: 794, fill: 0x1e2636, border: 0xfbbf24 },
    ];

    for (const row of rows) {
      const btn = createUiButton(this, {
        x: 360,
        y: row.y,
        width: 590,
        height: 108,
        label: '',
        sublabel: '',
        fillColor: row.fill,
        borderColor: row.border,
        fontSize: 20,
        onPress: () => {
          if (gameSession.economy.purchaseUpgrade(row.id)) {
            void platformService.saveActiveRun(gameSession.buildSaveData(true));
            this.refreshCards();
          }
        },
      });
      this.upgradeButtons.set(row.id, btn);
      this.buttons.push(btn);
    }

    const save = gameSession.buildSaveData(true);
    if (save.pendingBracketOffer && !gameSession.economy.getHasSecondChance()) {
      const offerBtn = createUiButton(this, {
        x: 360,
        y: 916,
        width: 590,
        height: 96,
        label: '',
        sublabel: '',
        fillColor: 0x451a03,
        borderColor: 0xfbbf24,
        textColor: '#FDE68A',
        fontSize: 19,
        onPress: () => {
          const eco = gameSession.economy;
          if (eco.getHasSecondChance()) return;
          const free =
            gameSession.getCleanSweepStreak() >= GAME_DATA.economy.secondChanceFreeSweepStreak;
          if (free || eco.spendCoins(GAME_DATA.economy.secondChanceOfferCost)) {
            eco.grantSecondChance();
            void platformService.saveActiveRun(gameSession.buildSaveData(true));
            this.refreshCards();
          }
        },
      });
      this.secondChanceBtn = offerBtn;
      this.buttons.push(offerBtn);
    } else {
      this.add
        .text(
          360,
          904,
          'Formula: cost(n) = 20 + 8n + n^2  |  Every floor generates a new map.\nSweep all NPCs for +40c bonus. First survivor delivery repairs one Suit Plate.',
          {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '16px',
            color: '#CBD5E1',
            align: 'center',
            lineSpacing: 6,
          },
        )
        .setOrigin(0.5);
    }

    const nextBtn = createUiButton(this, {
      x: 360,
      y: 1044,
      width: 590,
      height: 108,
      label: `NEXT FLOOR (FL ${gameSession.getCurrentFloor()}) [ENTER]`,
      sublabel: `Door close: ${gameSession.economy.getEffectiveDoorCloseMs()}ms`,
      fillColor: 0x9f1239,
      borderColor: 0xfb7185,
      fontSize: 24,
      onPress: () => this.closeAndContinue(),
    });
    this.buttons.push(nextBtn);

    this.refreshCards();
    this.updateFocusRing();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown' || event.key === 'Tab') {
        event.preventDefault();
        this.focusedIndex = (this.focusedIndex + 1) % this.buttons.length;
        this.updateFocusRing();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.focusedIndex = (this.focusedIndex - 1 + this.buttons.length) % this.buttons.length;
        this.updateFocusRing();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        this.buttons[this.focusedIndex]?.trigger();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.closeAndContinue();
      }
    };

    this.input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, onKeyDown);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, onKeyDown);
    });
  }

  private refreshCards(): void {
    const eco = gameSession.economy;
    this.coinsHeader.setText(
      `Coins: ${eco.getCoins()}c  |  Plate: ${eco.getCurrentSuitPlating()}/${eco.getMaxSuitPlating()}  |  Sweep: ${gameSession.getCleanSweepStreak()}`,
    );

    for (const cfg of GAME_DATA.upgrades) {
      const btn = this.upgradeButtons.get(cfg.id);
      if (!btn) continue;
      const lvl = eco.getUpgradeLevel(cfg.id);
      const maxed = lvl >= cfg.maxLevel;
      const cost = eco.getNextUpgradeCost(cfg.id);
      const title =
        cfg.id === 'UPG_TOOL'
          ? `${cfg.displayName} (${eco.getActiveToolTier(lvl).name})`
          : cfg.displayName;
      btn.setLabels(
        maxed ? `${title} [MAX LV${lvl}]` : `${title} LV${lvl} -> ${lvl + 1} (${cost}c)`,
        cfg.summary,
      );
      btn.setEnabled(eco.canPurchaseUpgrade(cfg.id));
    }

    if (this.secondChanceBtn) {
      const owned = eco.getHasSecondChance();
      const free =
        gameSession.getCleanSweepStreak() >= GAME_DATA.economy.secondChanceFreeSweepStreak;
      const cost = GAME_DATA.economy.secondChanceOfferCost;
      this.secondChanceBtn.setLabels(
        owned
          ? 'SECOND CHANCE ARMED'
          : free
            ? 'BRACKET 2 OFFER: SECOND CHANCE (FREE SWEEP!)'
            : `BRACKET 2 OFFER: SECOND CHANCE (${cost}c)`,
        'Auto-staggers Stalker once if breached with an empty stack',
      );
      this.secondChanceBtn.setEnabled(!owned && (free || eco.getCoins() >= cost));
    }
  }

  private updateFocusRing(): void {
    this.buttons.forEach((btn, idx) => btn.setFocused(idx === this.focusedIndex));
  }

  private closeAndContinue(): void {
    this.scene.stop('ShopScene');
    eventBus.emit('SHOP_CLOSED_NEXT_FLOOR');
  }
}
