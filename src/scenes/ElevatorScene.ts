import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { buildHudSnapshot, gameSession } from '../game/gameSession';
import { NpcEntity } from '../entities/NpcEntity';
import { MonsterEntity } from '../entities/MonsterEntity';
import { Projectile } from '../entities/Projectile';
import {
  computeSafeSlamProgress,
  projectEntity,
} from '../systems/CorridorProjection';
import type { ActiveEntity } from '../systems/FloorStateMachine';
import { audioService } from '../services/AudioService';
import { eventBus } from '../services/EventBus';
import { platformService } from '../services/PlatformService';

const MAX_PASSENGER_SLOTS = 4;

export class ElevatorScene extends Phaser.Scene {
  private npcPool: NpcEntity[] = [];
  private monsterPool: MonsterEntity[] = [];
  private projectilePool: Projectile[] = [];

  private corridorFlickerOverlay!: Phaser.GameObjects.Rectangle;
  private safeSlamLine!: Phaser.GameObjects.Rectangle;
  private safeSlamLabel!: Phaser.GameObjects.Text;
  private leftDoor!: Phaser.GameObjects.Rectangle;
  private rightDoor!: Phaser.GameObjects.Rectangle;
  private layer3FrameGroup!: Phaser.GameObjects.Container;
  private layer4RigGroup!: Phaser.GameObjects.Container;
  private weaponRig!: Phaser.GameObjects.Container;
  private weaponBody!: Phaser.GameObjects.Rectangle;
  private muzzleFlash!: Phaser.GameObjects.Arc;
  private spreadGuideGraphics!: Phaser.GameObjects.Graphics;
  private threatLampBg!: Phaser.GameObjects.Rectangle;
  private threatLampText!: Phaser.GameObjects.Text;
  private frameFloorText!: Phaser.GameObjects.Text;
  private passengerSlots: Phaser.GameObjects.Rectangle[] = [];
  private passengerOverflowText!: Phaser.GameObjects.Text;
  private vignetteGraphics!: Phaser.GameObjects.Graphics;

  private aimAngleRad = -Phaser.Math.PI_OVER_2;
  private recoilAmount = 0;
  private muzzleFlashTimerSec = 0;
  private hudEmitTimerSec = 0;
  private elapsedMs = 0;
  private lastDoorState = 'DOOR_OPENING';
  private hitPopups: Array<{ text: Phaser.GameObjects.Text; life: number }> = [];
  private aimReticle!: Phaser.GameObjects.Arc;
  private unsubs: Array<() => void> = [];
  private keyLeft: Phaser.Input.Keyboard.Key | null = null;
  private keyRight: Phaser.Input.Keyboard.Key | null = null;
  private keyA: Phaser.Input.Keyboard.Key | null = null;
  private keyD: Phaser.Input.Keyboard.Key | null = null;

  constructor() {
    super('ElevatorScene');
  }

  public create(data?: { openShopImmediately?: boolean }): void {
    this.npcPool = [];
    this.monsterPool = [];
    this.projectilePool = [];
    this.passengerSlots = [];
    this.hitPopups = [];
    this.unsubs = [];
    this.elapsedMs = 0;
    this.aimAngleRad = -Phaser.Math.PI_OVER_2;
    this.lastDoorState = gameSession.getState();

    this.buildLayer1Corridor();
    this.buildLayer2Pools();
    this.buildLayer3ElevatorFrame();
    this.buildLayer4WeaponRig();
    this.bindInput();
    this.bindEvents();

    if (data?.openShopImmediately && gameSession.getState() === 'SHOP_TRANSITION') {
      this.openShopOverlay();
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanup();
    });

    eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
  }

  public override update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.elapsedMs += deltaMs;

    if (!platformService.isPaused()) {
      this.handleKeyboardAim(dt);
      const prevState = gameSession.getState();
      gameSession.update(dt);
      const nextState = gameSession.getState();
      if (prevState !== nextState) {
        if (nextState === 'DOOR_OPENING' || nextState === 'DOOR_CLOSING') {
          audioService.playSfx('door_slide');
        }
        this.lastDoorState = nextState;
      }
    }

    this.syncCorridorVisuals(dt);
    this.syncEntities();
    this.syncDoorsAndLamp();
    this.syncWeaponRig(dt);

    this.hudEmitTimerSec += dt;
    if (this.hudEmitTimerSec >= 0.08) {
      this.hudEmitTimerSec = 0;
      eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
    }
  }

  private buildLayer1Corridor(): void {
    const geo = GAME_DATA.economy.corridorGeometry;

    this.add.rectangle(360, 640, 720, 1280, 0x090b10).setDepth(0);

    const g = this.add.graphics().setDepth(10);
    // Perspective walls, ceiling, and floor converging at vanishingPoint using Phaser 4 Vector2.
    g.fillStyle(0x111827, 1);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(60, 180),
        new Phaser.Math.Vector2(660, 180),
        new Phaser.Math.Vector2(geo.vanishingPointX + 104, geo.vanishingPointY),
        new Phaser.Math.Vector2(geo.vanishingPointX - 104, geo.vanishingPointY),
      ],
      true,
    );
    g.fillStyle(0x0f172a, 1);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(60, 180),
        new Phaser.Math.Vector2(geo.vanishingPointX - 104, geo.vanishingPointY),
        new Phaser.Math.Vector2(geo.vanishingPointX - 104, geo.vanishingPointY + 80),
        new Phaser.Math.Vector2(60, 980),
      ],
      true,
    );
    g.fillPoints(
      [
        new Phaser.Math.Vector2(660, 180),
        new Phaser.Math.Vector2(geo.vanishingPointX + 104, geo.vanishingPointY),
        new Phaser.Math.Vector2(geo.vanishingPointX + 104, geo.vanishingPointY + 80),
        new Phaser.Math.Vector2(660, 980),
      ],
      true,
    );
    g.fillStyle(0x1e293b, 1);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(geo.vanishingPointX - 104, geo.vanishingPointY + 80),
        new Phaser.Math.Vector2(geo.vanishingPointX + 104, geo.vanishingPointY + 80),
        new Phaser.Math.Vector2(660, 980),
        new Phaser.Math.Vector2(60, 980),
      ],
      true,
    );

    // Back dark doorway recess at vanishing point.
    g.fillStyle(0x020617, 1);
    g.fillRect(geo.vanishingPointX - 104, geo.vanishingPointY - 50, 208, 130);

    // Subtle 3-lane guide lines matching CorridorProjection geometry.
    g.lineStyle(2, 0x334155, 0.85);
    for (const lane of [-1, 0, 1] as const) {
      const far = projectEntity(lane, 0, geo);
      const near = projectEntity(lane, 1, geo);
      g.lineBetween(far.x, far.y, near.x, near.y);
    }

    this.safeSlamLine = this.add
      .rectangle(360, 860, 560, 6, 0xfbbf24, 0.9)
      .setDepth(24);
    this.safeSlamLabel = this.add
      .text(360, 846, 'SAFE SLAM LINE', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#FDE68A',
        backgroundColor: '#090B10',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5, 1)
      .setDepth(25);

    this.corridorFlickerOverlay = this.add
      .rectangle(360, 580, 640, 860, 0x090b10, 0)
      .setDepth(90);
  }

  private buildLayer2Pools(): void {
    for (let i = 0; i < 16; i += 1) {
      this.npcPool.push(new NpcEntity(this));
    }
    for (let i = 0; i < 20; i += 1) {
      this.monsterPool.push(new MonsterEntity(this));
    }
    for (let i = 0; i < 36; i += 1) {
      this.projectilePool.push(new Projectile(this));
    }
    this.spreadGuideGraphics = this.add.graphics().setDepth(575);
    this.aimReticle = this.add
      .arc(360, 640, 16, 0, 360, false)
      .setStrokeStyle(3, 0xfbbf24, 0.95)
      .setDepth(590);
  }

  private buildLayer3ElevatorFrame(): void {
    this.layer3FrameGroup = this.add.container(0, 0).setDepth(650);

    // Sliding doors (open horizontally away from x=360).
    this.leftDoor = this.add
      .rectangle(210, 590, 300, 800, 0x1e2636)
      .setStrokeStyle(5, 0x475569);
    this.rightDoor = this.add
      .rectangle(510, 590, 300, 800, 0x1e2636)
      .setStrokeStyle(5, 0x475569);

    // Outer steel frame pillars.
    const leftPillar = this.add.rectangle(28, 640, 56, 1280, 0x141923).setStrokeStyle(3, 0x334155);
    const rightPillar = this.add.rectangle(692, 640, 56, 1280, 0x141923).setStrokeStyle(3, 0x334155);
    const topHeader = this.add.rectangle(360, 198, 720, 68, 0x141923).setStrokeStyle(3, 0x334155);
    const bottomDeck = this.add.rectangle(360, 1130, 720, 300, 0x141923).setStrokeStyle(3, 0x334155);

    // Overhead diegetic threat lamp + kill bounty indicator.
    this.threatLampBg = this.add
      .rectangle(360, 198, 360, 42, 0x1e293b)
      .setStrokeStyle(3, 0x64748b)
      .setRounded(8);
    this.threatLampText = this.add
      .text(360, 198, 'SAFE  |  KILL 1.0x', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#F8FAFC',
      })
      .setOrigin(0.5);

    // Right-frame diegetic floor indicator above the thumb CLOSE button.
    const floorBezel = this.add
      .rectangle(636, 706, 112, 54, 0x090b10)
      .setStrokeStyle(3, 0x38bdf8)
      .setRounded(8);
    this.frameFloorText = this.add
      .text(636, 706, 'FL 50', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#F8FAFC',
      })
      .setOrigin(0.5);

    // Recessed rescued-NPC passenger slots (capped at 4 + overflow badge).
    for (let i = 0; i < MAX_PASSENGER_SLOTS; i += 1) {
      const sideX = i < 2 ? 32 : 688;
      const slotY = 520 + (i % 2) * 58;
      const slot = this.add
        .rectangle(sideX, slotY, 34, 44, 0x0c4a6e)
        .setStrokeStyle(2, 0x38bdf8)
        .setRounded(6)
        .setVisible(false);
      this.passengerSlots.push(slot);
    }
    this.passengerOverflowText = this.add
      .text(32, 646, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#FDE68A',
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.layer3FrameGroup.add([
      this.leftDoor,
      this.rightDoor,
      leftPillar,
      rightPillar,
      topHeader,
      bottomDeck,
      this.threatLampBg,
      this.threatLampText,
      floorBezel,
      this.frameFloorText,
      ...this.passengerSlots,
      this.passengerOverflowText,
    ]);
  }

  private buildLayer4WeaponRig(): void {
    this.layer4RigGroup = this.add.container(0, 0).setDepth(820);

    this.vignetteGraphics = this.add.graphics();
    this.layer4RigGroup.add(this.vignetteGraphics);

    const geo = GAME_DATA.economy.corridorGeometry;
    this.weaponRig = this.add.container(geo.muzzleOriginX, geo.muzzleOriginY);
    const hand = this.add
      .rectangle(0, 44, 96, 86, 0x334155)
      .setStrokeStyle(3, 0x94a3b8)
      .setRounded(14);
    this.weaponBody = this.add
      .rectangle(0, -34, 34, 98, 0xfbbf24)
      .setStrokeStyle(3, 0x090b10)
      .setRounded(10);
    this.muzzleFlash = this.add
      .arc(0, -96, 26, 0, 360, false, 0xfef08a, 0.95)
      .setVisible(false);
    this.weaponRig.add([hand, this.weaponBody, this.muzzleFlash]);

    // Rig rests below y = 910 so center-lane near-door threats stay readable.
    this.layer4RigGroup.add(this.weaponRig);
  }

  private bindInput(): void {
    const onPointerMove = (pointer: Phaser.Input.Pointer) => {
      if (platformService.isPaused()) {
        return;
      }
      this.updateAimFromPoint(pointer.x, pointer.y);
    };

    const onPointerDown = (pointer: Phaser.Input.Pointer) => {
      if (platformService.isPaused()) {
        return;
      }
      audioService.unlockOnGesture();
      // Hard exclusion for top HUD bar and right-frame CLOSE dead zone.
      if (pointer.y < 145) {
        return;
      }
      if (pointer.x >= 554 && pointer.y >= 746 && pointer.y <= 924) {
        return;
      }
      this.updateAimFromPoint(pointer.x, pointer.y);
      this.attemptFire();
    };

    this.input.on(Phaser.Input.Events.POINTER_MOVE, onPointerMove);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, onPointerDown);

    const kb = this.input.keyboard;
    if (kb) {
      this.keyLeft = kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
      this.keyRight = kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
      this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);

      const onSpace = () => {
        if (!platformService.isPaused()) {
          audioService.unlockOnGesture();
          this.attemptFire();
        }
      };
      const onCloseKey = () => {
        if (!platformService.isPaused()) {
          audioService.unlockOnGesture();
          this.triggerCloseDoor();
        }
      };
      const onEscape = () => {
        eventBus.emit('PAUSE_TOGGLE_REQUESTED');
      };

      kb.on(Phaser.Input.Keyboard.Events.KEY_DOWN + 'SPACE', onSpace);
      kb.on(Phaser.Input.Keyboard.Events.KEY_DOWN + 'E', onCloseKey);
      kb.on(Phaser.Input.Keyboard.Events.KEY_DOWN + 'ENTER', onCloseKey);
      kb.on(Phaser.Input.Keyboard.Events.KEY_DOWN + 'ESC', onEscape);

      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        kb.off(Phaser.Input.Keyboard.Events.KEY_DOWN + 'SPACE', onSpace);
        kb.off(Phaser.Input.Keyboard.Events.KEY_DOWN + 'E', onCloseKey);
        kb.off(Phaser.Input.Keyboard.Events.KEY_DOWN + 'ENTER', onCloseKey);
        kb.off(Phaser.Input.Keyboard.Events.KEY_DOWN + 'ESC', onEscape);
      });
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_MOVE, onPointerMove);
      this.input.off(Phaser.Input.Events.POINTER_DOWN, onPointerDown);
    });
  }

  private bindEvents(): void {
    this.unsubs.push(
      eventBus.on('CLOSE_DOOR_REQUESTED', () => {
        this.triggerCloseDoor();
      }),
    );
    this.unsubs.push(
      eventBus.on('SHOP_OPEN_REQUESTED', () => {
        this.openShopOverlay();
      }),
    );
    this.unsubs.push(
      eventBus.on('SHOP_CLOSED_NEXT_FLOOR', () => {
        platformService.removePauseReason('MODAL');
        gameSession.startNextFloorFromShop();
        audioService.playSfx('door_slide');
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );
    this.unsubs.push(
      eventBus.on('REVIVE_MODAL_RESOLVED', ({ choice }) => {
        platformService.removePauseReason('MODAL');
        gameSession.resolveReviveDecision(choice);
        if (gameSession.getState() === 'DOOR_CLOSING') {
          audioService.playSfx('breach_repel');
        }
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );
    this.unsubs.push(
      eventBus.on('QUIT_TO_MENU_REQUESTED', () => {
        audioService.setThreatMode('OFF');
        platformService.clearPauseReasons(['PLATFORM', 'MODAL', 'USER']);
        this.scene.stop('ShopScene');
        this.scene.stop('HudScene');
        this.scene.start('MenuScene');
      }),
    );
    this.unsubs.push(
      eventBus.on('NEW_RUN_REQUESTED', ({ startFloor }) => {
        audioService.setThreatMode('OFF');
        platformService.clearPauseReasons(['PLATFORM', 'MODAL', 'USER']);
        this.scene.stop('ShopScene');
        gameSession.startNewRun(startFloor);
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );
    this.unsubs.push(
      eventBus.on('DEV_ACTION', ({ action }) => {
        if (action === 'ADD_COINS_500') {
          gameSession.economy.addCoins(500);
        } else if (action === 'SET_AMMO_3') {
          gameSession.economy.setAmmoForTest(3);
        }
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );
  }

  private openShopOverlay(): void {
    platformService.addPauseReason('MODAL');
    if (!this.scene.isActive('ShopScene')) {
      this.scene.launch('ShopScene');
    }
  }

  private triggerCloseDoor(): void {
    const ok = gameSession.requestCloseDoor();
    if (ok) {
      audioService.playSfx('door_slide');
      eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
    }
  }

  private handleKeyboardAim(dt: number): void {
    const left = Boolean(this.keyLeft?.isDown || this.keyA?.isDown);
    const right = Boolean(this.keyRight?.isDown || this.keyD?.isDown);
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    if (dir !== 0) {
      this.aimAngleRad = Phaser.Math.Clamp(
        this.aimAngleRad + dir * 1.45 * dt,
        -Phaser.Math.PI_OVER_2 - 0.58,
        -Phaser.Math.PI_OVER_2 + 0.58,
      );
    }
  }

  private updateAimFromPoint(x: number, y: number): void {
    const geo = GAME_DATA.economy.corridorGeometry;
    const clampedY = Math.min(geo.doorThresholdY - 20, y);
    const rawAngle = Math.atan2(clampedY - geo.muzzleOriginY, x - geo.muzzleOriginX);
    this.aimAngleRad = Phaser.Math.Clamp(
      rawAngle,
      -Phaser.Math.PI_OVER_2 - 0.62,
      -Phaser.Math.PI_OVER_2 + 0.62,
    );
  }

  private attemptFire(): void {
    const result = gameSession.fireAtAngle(this.aimAngleRad);
    if (!result.fired) {
      if (result.reason === 'NO_AMMO') {
        eventBus.emit('BANNER_MESSAGE', {
          text: 'OUT OF AMMO! RESCUE +10 AMMO OR CLOSE DOOR',
          tone: 'WARN',
        });
      }
      return;
    }

    const tier = gameSession.economy.getWeaponTier();
    audioService.playSfx(tier.sfxKey === 'synth_slap' ? 'synth_slap' : 'synth_banana');
    this.recoilAmount = 24;
    this.muzzleFlashTimerSec = 0.07;

    const geo = GAME_DATA.economy.corridorGeometry;
    const isSpread = tier.projectileBehavior === 'Spread_3';

    for (const trace of result.projectiles) {
      const p = this.projectilePool.find((item) => !item.isInUse());
      p?.fire(
        geo.muzzleOriginX,
        geo.muzzleOriginY - 30,
        trace.targetX,
        trace.targetY,
        tier.projectileSpeedPxPerSec,
        isSpread,
      );

      if (trace.hitOutcome === 'IMMUNE_DEFLECT') {
        audioService.playSfx('deflect');
        this.spawnPopup(trace.targetX, trace.targetY, 'DEFLECT!', '#FDA4AF');
      } else if (trace.hitOutcome === 'NPC_SHIELD_ABSORB') {
        audioService.playSfx('shield_block');
        this.spawnPopup(trace.targetX, trace.targetY, 'SHIELD BLOCK!', '#38BDF8');
      } else if (trace.hitOutcome === 'NPC_FRIENDLY_FIRE') {
        this.spawnPopup(trace.targetX, trace.targetY, 'FRIENDLY FIRE!', '#FDE68A');
      } else if (trace.hitOutcome === 'MIMIC_ENRAGED') {
        audioService.playSfx('mimic_tell');
        this.spawnPopup(trace.targetX, trace.targetY, 'ENRAGED!', '#FBBF24');
      } else if (trace.hitOutcome === 'MONSTER_KILL') {
        this.spawnPopup(trace.targetX, trace.targetY, `+${trace.coinsAwarded}c`, '#FDE68A');
      } else if (trace.hitOutcome === 'MONSTER_HIT') {
        this.spawnPopup(trace.targetX, trace.targetY, `-${trace.damageDealt}`, '#F8FAFC');
      }
    }

    eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
  }

  private spawnPopup(x: number, y: number, label: string, color: string): void {
    const text = this.add
      .text(x, Math.max(220, y - 24), label, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color,
        stroke: '#090B10',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(600);
    this.hitPopups.push({ text, life: 0.65 });
  }

  private syncCorridorVisuals(dt: number): void {
    const geo = GAME_DATA.economy.corridorGeometry;
    const bracket = gameSession.getBracketForFloor();
    const safeProgress = computeSafeSlamProgress(
      gameSession.economy.getEffectiveDoorCloseMs(),
      bracket.unkillableRushSec,
    );
    const linePoint = projectEntity(0, safeProgress, geo);
    const lineWidth = Math.max(220, linePoint.laneSpacing * 2.8);
    this.safeSlamLine.setPosition(360, linePoint.y).setDisplaySize(lineWidth, 6);
    this.safeSlamLabel.setPosition(360, linePoint.y - 8);

    const threat = gameSession.getThreat();
    if (threat >= 50) {
      // Cap flicker smoothly at <= 2.5 Hz (omega ~ 2 * PI * 2.0 rad/s).
      const pulse = (Math.sin(this.elapsedMs * 0.0125) + 1) * 0.5;
      this.corridorFlickerOverlay.setAlpha(threat >= 80 ? 0.14 + pulse * 0.18 : pulse * 0.14);
    } else {
      this.corridorFlickerOverlay.setAlpha(0);
    }

    for (const p of this.projectilePool) {
      p.step(dt);
    }

    this.hitPopups = this.hitPopups.filter((item) => {
      item.life -= dt;
      item.text.y -= 48 * dt;
      item.text.setAlpha(Math.max(0, item.life / 0.65));
      if (item.life <= 0) {
        item.text.destroy();
        return false;
      }
      return true;
    });
  }

  private syncEntities(): void {
    const geo = GAME_DATA.economy.corridorGeometry;
    const activeEntities: ActiveEntity[] = gameSession.getEntities();
    const hasShield = gameSession.economy.getShieldStacks() > 0;

    let npcCursor = 0;
    let monCursor = 0;

    for (const entity of activeEntities) {
      const projected = projectEntity(entity.lane, entity.progress, geo);
      const isRealNpc = !entity.isDisguised && entity.role.startsWith('NPC_');
      if (isRealNpc) {
        const sprite = this.npcPool[npcCursor++];
        if (sprite) {
          sprite.syncFromState(entity, hasShield);
          sprite.syncProjection(projected.x, projected.y, projected.scale);
        }
      } else {
        const sprite = this.monsterPool[monCursor++];
        if (sprite) {
          sprite.syncFromState(entity, this.elapsedMs);
          sprite.syncProjection(projected.x, projected.y, projected.scale);
        }
      }
    }

    for (let i = npcCursor; i < this.npcPool.length; i += 1) {
      this.npcPool[i]?.release();
    }
    for (let i = monCursor; i < this.monsterPool.length; i += 1) {
      this.monsterPool[i]?.release();
    }
  }

  private syncDoorsAndLamp(): void {
    const closed = gameSession.getDoorClosureRatio();
    // Closed: left=210, right=510. Open: slide outward to left=-90, right=810.
    this.leftDoor.setX(210 - (1 - closed) * 290);
    this.rightDoor.setX(510 + (1 - closed) * 290);

    const threat = gameSession.getThreat();
    if (threat >= 100 || gameSession.getState() === 'PHASE_3_UNKILLABLE_RUSH') {
      this.threatLampBg.setFillStyle(0x9f1239).setStrokeStyle(4, 0xfbbf24);
      this.threatLampText.setText('BREACH RUSH! CLOSE DOOR');
    } else if (threat >= 80) {
      const pulse = Math.sin(this.elapsedMs * 0.015) > 0;
      this.threatLampBg
        .setFillStyle(pulse ? 0x9f1239 : 0x4c0519)
        .setStrokeStyle(4, 0xfb7185);
      this.threatLampText.setText('CRIT  |  KILL 1.5x');
    } else if (threat >= 50) {
      this.threatLampBg.setFillStyle(0x451a03).setStrokeStyle(4, 0xfbbf24);
      this.threatLampText.setText('WARN  |  KILL 1.25x').setColor('#FDE68A');
    } else {
      this.threatLampBg.setFillStyle(0x1e293b).setStrokeStyle(3, 0x64748b);
      this.threatLampText.setText('SAFE  |  KILL 1.0x').setColor('#F8FAFC');
    }

    this.frameFloorText.setText(`FL ${gameSession.getCurrentFloor()}`);

    const rescued = gameSession.getRescuedRealNpcsOnFloor();
    for (let i = 0; i < this.passengerSlots.length; i += 1) {
      this.passengerSlots[i]?.setVisible(i < rescued);
    }
    if (rescued > MAX_PASSENGER_SLOTS) {
      this.passengerOverflowText.setText(`+${rescued - MAX_PASSENGER_SLOTS}`).setVisible(true);
    } else {
      this.passengerOverflowText.setVisible(false);
    }

    // Framing-only tremor on Layers 3 & 4 so Layer 2 aiming stays sharp.
    if (threat >= 80 && !platformService.isPaused() && this.lastDoorState !== 'SHOP_TRANSITION') {
      const ox = Math.sin(this.elapsedMs * 0.05) * 2.5;
      const oy = Math.cos(this.elapsedMs * 0.065) * 2;
      this.layer3FrameGroup.setPosition(ox, oy);
      this.layer4RigGroup.setPosition(ox * 0.7, oy * 0.7);
    } else {
      this.layer3FrameGroup.setPosition(0, 0);
      this.layer4RigGroup.setPosition(0, 0);
    }

    this.vignetteGraphics.clear();
    if (threat >= 80) {
      const alpha = 0.22 + ((Math.sin(this.elapsedMs * 0.012) + 1) * 0.5) * 0.22;
      this.vignetteGraphics.lineStyle(32, 0xe11d48, alpha);
      this.vignetteGraphics.strokeRect(0, 0, 720, 1280);
    }
  }

  private syncWeaponRig(dt: number): void {
    const geo = GAME_DATA.economy.corridorGeometry;
    const tier = gameSession.economy.getWeaponTier();
    const isSpread = tier.projectileBehavior === 'Spread_3';

    this.recoilAmount = Math.max(0, this.recoilAmount - 140 * dt);
    if (this.muzzleFlashTimerSec > 0) {
      this.muzzleFlashTimerSec = Math.max(0, this.muzzleFlashTimerSec - dt);
    }

    const offsetX = Math.cos(this.aimAngleRad) * 90;
    this.weaponRig.setPosition(geo.muzzleOriginX + offsetX * 0.45, geo.muzzleOriginY + this.recoilAmount);
    this.weaponRig.setRotation(this.aimAngleRad + Phaser.Math.PI_OVER_2);
    this.weaponBody
      .setFillStyle(isSpread ? 0x38bdf8 : 0xfbbf24)
      .setDisplaySize(isSpread ? 46 : 30, isSpread ? 92 : 98);
    this.muzzleFlash.setVisible(this.muzzleFlashTimerSec > 0);

    const reticleDist = 470;
    const rx = geo.muzzleOriginX + Math.cos(this.aimAngleRad) * reticleDist;
    const ry = geo.muzzleOriginY + Math.sin(this.aimAngleRad) * reticleDist;
    this.aimReticle.setPosition(rx, ry).setStrokeStyle(3, isSpread ? 0x38bdf8 : 0xfbbf24, 0.9);

    this.spreadGuideGraphics.clear();
    if (isSpread && gameSession.getDoorOpenRatio() > 0.2) {
      this.spreadGuideGraphics.lineStyle(2, 0x38bdf8, 0.28);
      for (const deg of tier.pelletAnglesDeg) {
        const rad = this.aimAngleRad + (deg * Math.PI) / 180;
        this.spreadGuideGraphics.lineBetween(
          geo.muzzleOriginX,
          geo.muzzleOriginY - 30,
          geo.muzzleOriginX + Math.cos(rad) * 760,
          geo.muzzleOriginY + Math.sin(rad) * 760,
        );
      }
    }
  }

  private cleanup(): void {
    audioService.setThreatMode('OFF');
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs = [];
  }
}
