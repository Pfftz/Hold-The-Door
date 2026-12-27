import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { gameSession } from '../game/gameSession';
import { eventBus } from '../services/EventBus';
import { platformService } from '../services/PlatformService';
import { createUiButton, type UiButton } from './uiHelpers';

export class ShopScene extends Phaser.Scene {
  private buttons: UiButton[] = [];
  private focusedIndex = 0;
  private coinsHeader!: Phaser.GameObjects.Text;
  private knifeOfferContainer: Phaser.GameObjects.Container | null = null;
  private upgradeBtn!: UiButton;
  private ammoBtn!: UiButton;
  private buffButtons = new Map<string, UiButton>();
  private weaponNoteText!: Phaser.GameObjects.Text;

  constructor() {
    super('ShopScene');
  }

  public create(): void {
    this.buttons = [];
    this.buffButtons.clear();
    this.focusedIndex = 0;
    this.knifeOfferContainer = null;

    this.add.rectangle(360, 640, 720, 1280, 0x090b10, 0.92).setInteractive();
    this.add
      .rectangle(360, 640, 668, 1180, 0x141923)
      .setStrokeStyle(4, 0x38bdf8)
      .setRounded(16);

    this.add
      .text(360, 108, 'ELEVATOR SHOP', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#F8FAFC',
      })
      .setOrigin(0.5);

    this.coinsHeader = this.add
      .text(360, 156, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '23px',
        fontStyle: 'bold',
        color: '#FBBF24',
      })
      .setOrigin(0.5);

    this.upgradeBtn = createUiButton(this, {
      x: 360,
      y: 256,
      width: 590,
      height: 112,
      label: '',
      sublabel: '',
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      fontSize: 22,
      onPress: () => {
        if (gameSession.economy.upgradeWeapon()) {
          void platformService.saveActiveRun(gameSession.buildSaveData(true));
          this.refreshCards();
        }
      },
    });
    this.buttons.push(this.upgradeBtn);

    this.weaponNoteText = this.add
      .text(360, 330, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        color: '#FDE68A',
        align: 'center',
        wordWrap: { width: 580 },
      })
      .setOrigin(0.5);

    this.ammoBtn = createUiButton(this, {
      x: 360,
      y: 416,
      width: 590,
      height: 98,
      label: '',
      sublabel: '',
      fillColor: 0x064e3b,
      borderColor: 0x34d399,
      fontSize: 21,
      onPress: () => {
        if (gameSession.economy.buyAmmoPack()) {
          void platformService.saveActiveRun(gameSession.buildSaveData(true));
          this.refreshCards();
        }
      },
    });
    this.buttons.push(this.ammoBtn);

    const buffMeta: Array<{ id: string; title: string; desc: string; y: number }> = [
      { id: 'BUFF_SHIELD', title: 'NPC SHIELD', desc: '1-floor friendly-fire absorb (keeps streak)', y: 546 },
      { id: 'BUFF_SILENCER', title: 'NOISE SUPPRESSOR', desc: '0.5x shot noise for 3 floors', y: 660 },
      { id: 'BUFF_MOTOR', title: 'DOOR MOTOR BOOST', desc: '-120ms close time (Full Run)', y: 774 },
      { id: 'BUFF_KNIFE', title: 'SECOND CHANCE KNIFE', desc: 'Auto-repel 1 breach & freeze monsters', y: 888 },
    ];

    for (const meta of buffMeta) {
      const btn = createUiButton(this, {
        x: 360,
        y: meta.y,
        width: 590,
        height: 96,
        label: meta.title,
        sublabel: meta.desc,
        fillColor: 0x1e2636,
        borderColor: 0x64748b,
        fontSize: 20,
        onPress: () => {
          if (gameSession.economy.purchaseBuff(meta.id)) {
            void platformService.saveActiveRun(gameSession.buildSaveData(true));
            this.refreshCards();
          }
        },
      });
      this.buffButtons.set(meta.id, btn);
      this.buttons.push(btn);
    }

    const nextBtn = createUiButton(this, {
      x: 360,
      y: 1054,
      width: 590,
      height: 104,
      label: `NEXT FLOOR (FL ${gameSession.getCurrentFloor()}) [ENTER]`,
      sublabel: `Door close speed: ${gameSession.economy.getEffectiveDoorCloseMs()}ms`,
      fillColor: 0x9f1239,
      borderColor: 0xfb7185,
      fontSize: 24,
      onPress: () => {
        this.closeAndContinue();
      },
    });
    this.buttons.push(nextBtn);

    if (
      gameSession.getPendingBracketOfferId() === 'KNIFE' &&
      !gameSession.economy.hasKnife()
    ) {
      this.buildBracketKnifeOffer();
    }

    this.refreshCards();
    this.updateFocusRing();

    const onKeyDown = (event: KeyboardEvent) => {
      if (this.knifeOfferContainer?.visible) {
        if (event.key === 'Escape') {
          this.dismissKnifeOffer();
        }
        return;
      }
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

  private buildBracketKnifeOffer(): void {
    const buff = GAME_DATA.buffs.find((b) => b.id === 'BUFF_KNIFE');
    const discountedCost = buff?.bracketOfferCost ?? 200;
    const freeEligible =
      gameSession.getPerfectFloorStreak() >= GAME_DATA.economy.knifeFreeStreakThreshold;
    const offerCost = freeEligible ? 0 : discountedCost;

    const container = this.add.container(0, 0).setDepth(200);
    const dim = this.add.rectangle(360, 640, 720, 1280, 0x090b10, 0.86).setInteractive();
    const card = this.add
      .rectangle(360, 620, 560, 440, 0x141923)
      .setStrokeStyle(4, 0xfbbf24)
      .setRounded(16);
    const title = this.add
      .text(360, 464, 'BRACKET TRANSITION OFFER', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#FBBF24',
      })
      .setOrigin(0.5);
    const body = this.add
      .text(
        360,
        544,
        freeEligible
          ? `3+ Perfect Floor Streak earned!\nClaim a FREE Second Chance Knife (normally ${buff?.baseCost ?? 350}c).`
          : `New Floor Bracket ahead (Mimics unlocked!).\nDiscounted Knife: ${discountedCost}c (150c off ${buff?.baseCost ?? 350}c).`,
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '20px',
          color: '#F8FAFC',
          align: 'center',
          lineSpacing: 8,
          wordWrap: { width: 490 },
        },
      )
      .setOrigin(0.5);

    const claimBtn = createUiButton(this, {
      x: 360,
      y: 660,
      width: 440,
      height: 92,
      label: freeEligible ? 'CLAIM FREE KNIFE' : `BUY KNIFE (${offerCost}c)`,
      fillColor: 0x451a03,
      borderColor: 0xfbbf24,
      textColor: '#FDE68A',
      onPress: () => {
        if (gameSession.economy.grantKnifeOffer(offerCost)) {
          this.dismissKnifeOffer();
        }
      },
    });
    claimBtn.setEnabled(freeEligible || gameSession.economy.getCoins() >= offerCost);

    const skipBtn = createUiButton(this, {
      x: 360,
      y: 770,
      width: 440,
      height: 88,
      label: 'SKIP OFFER',
      fillColor: 0x1e2636,
      borderColor: 0x64748b,
      onPress: () => this.dismissKnifeOffer(),
    });

    container.add([dim, card, title, body, claimBtn.container, skipBtn.container]);
    this.knifeOfferContainer = container;
  }

  private dismissKnifeOffer(): void {
    gameSession.clearPendingBracketOffer();
    void platformService.saveActiveRun(gameSession.buildSaveData(true));
    this.knifeOfferContainer?.setVisible(false);
    this.refreshCards();
  }

  private refreshCards(): void {
    const eco = gameSession.economy;
    const lvl = eco.getWeaponLevel();
    const nextLvl = lvl + 1;
    const tier = eco.getWeaponTier(lvl);
    const nextTier = eco.getWeaponTier(nextLvl);
    const upgradeCost = eco.getUpgradeCost(lvl);
    const curDmg = eco.getPelletDamage(lvl);
    const nextDmg = eco.getPelletDamage(nextLvl);
    const evolves = nextTier.tierLevel !== tier.tierLevel;

    this.coinsHeader.setText(
      `Coins: ${eco.getCoins()}c  |  Ammo: ${eco.getAmmo()}/${eco.getMaxAmmo()}  |  Streak: ${gameSession.getPerfectFloorStreak()}`,
    );

    this.upgradeBtn.setLabels(
      evolves
        ? `EVOLVE -> LV${nextLvl} ${nextTier.name} (${upgradeCost}c)`
        : `UPGRADE WEAPON LV${lvl} -> LV${nextLvl} (${upgradeCost}c)`,
      `Current: ${tier.name} (${curDmg} dmg/pellet) -> Next: ${nextDmg} dmg/pellet`,
    );
    this.upgradeBtn.setEnabled(eco.canUpgradeWeapon());

    const note = tier.shopWarningNote ?? (evolves ? nextTier.shopWarningNote : null);
    this.weaponNoteText.setText(note ?? 'Tip: Hit Level 10 around Floors 42 to 40 for Flip-Flop Spread_3.');

    const ammoCost = eco.getAmmoPackCost();
    const ammoFull = eco.getAmmo() >= eco.getMaxAmmo();
    this.ammoBtn.setLabels(
      ammoFull ? 'AMMO FULL (30/30)' : `EMERGENCY AMMO +10 (${ammoCost}c)`,
      ammoFull ? 'Corridor rescues also clamp to 30' : 'Price rises +20c per purchase this run',
    );
    this.ammoBtn.setEnabled(!ammoFull && eco.getCoins() >= ammoCost);

    for (const buff of GAME_DATA.buffs) {
      const btn = this.buffButtons.get(buff.id);
      if (!btn) continue;
      const stacks = eco.getBuffStacks(buff.id);
      const maxed = stacks >= buff.maxStack;
      const desc =
        buff.id === 'BUFF_SHIELD'
          ? '1-floor friendly-fire absorb (keeps streak)'
          : buff.id === 'BUFF_SILENCER'
            ? '0.5x shot noise for 3 floors'
            : buff.id === 'BUFF_MOTOR'
              ? '-120ms close time (Full Run)'
              : 'Auto-repel 1 breach & freeze monsters';
      btn.setLabels(
        maxed
          ? `${buff.effectType} [MAX ${stacks}/${buff.maxStack}]`
          : `${buff.effectType} (${buff.baseCost}c) [${stacks}/${buff.maxStack}]`,
        desc,
      );
      btn.setEnabled(!maxed && eco.getCoins() >= buff.baseCost);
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
