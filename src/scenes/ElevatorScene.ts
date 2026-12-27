import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { RubblePool3D } from '../entities/RubblePool3D';
import {
  createFuseRig,
  createNpcRig,
  createPlayerRig,
  createTyrantRig,
  createVaultChestRig,
  ensureDioramaTextures,
  syncPlayerStackVisuals,
  type FuseRig3D,
  type PlayerRig3D,
  type TyrantRig3D,
} from '../entities/World3DAssets';
import { buildHudSnapshot, gameSession } from '../game/gameSession';
import { audioService } from '../services/AudioService';
import { eventBus } from '../services/EventBus';
import { platformService } from '../services/PlatformService';
import type { FloorBlueprint } from '../systems/FloorBlueprintGenerator';
import { createUiButton } from './uiHelpers';

interface ProjectedIndicator {
  x: number;
  y: number;
  angle: number;
  offScreen: boolean;
}

export class ElevatorScene extends Phaser.Scene {
  private world: Phaser.GameObjects.World3D | null = null;
  private followControl: Phaser.GameObjects.FollowControl3D | null = null;
  private playerRig!: PlayerRig3D;
  private tyrantRig!: TyrantRig3D;
  private fuseRig!: FuseRig3D;
  private rubblePool!: RubblePool3D;
  private dustEmitter!: Phaser.GameObjects.ParticleEmitter3D;
  private sparkEmitter!: Phaser.GameObjects.ParticleEmitter3D;
  private noiseRingMesh!: Phaser.GameObjects.Mesh3D;
  private doorLeftMesh!: Phaser.GameObjects.Mesh3D;
  private doorRightMesh!: Phaser.GameObjects.Mesh3D;
  private elevatorPadMesh!: Phaser.GameObjects.Mesh3D;
  private cableMeshes: Phaser.GameObjects.Mesh3D[] = [];
  private drywallMeshes = new Map<string, Phaser.GameObjects.Mesh3D>();
  private npcMeshes = new Map<string, Phaser.GameObjects.Mesh3D>();
  private chestMeshes = new Map<string, Phaser.GameObjects.Mesh3D>();
  private toolProjMesh!: Phaser.GameObjects.Mesh3D;
  private toolProjTimerSec = 0;
  private toolProjStart = { x: 0, z: 0 };
  private toolProjEnd = { x: 0, z: 0 };
  private builtFloorKey = '';
  private webglAvailable = true;

  // 2D overlay graphics on top of World3D.
  private overlayGraphics!: Phaser.GameObjects.Graphics;
  private tyrantChevronLabel!: Phaser.GameObjects.Text;
  private objectiveChevronLabel!: Phaser.GameObjects.Text;
  private radarChevronLabel!: Phaser.GameObjects.Text;

  // Virtual drag-anywhere joystick state.
  private joyPointerId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private joyCurrent = { x: 0, y: 0 };
  private moveKeys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
  };
  private hudEmitAccumSec = 0;
  private pulseClockSec = 0;
  private unsubs: Array<() => void> = [];

  constructor() {
    super('ElevatorScene');
  }

  public create(data?: { openShopImmediately?: boolean }): void {
    this.unsubs = [];
    this.drywallMeshes.clear();
    this.npcMeshes.clear();
    this.chestMeshes.clear();
    this.cableMeshes = [];
    this.joyPointerId = null;
    this.builtFloorKey = '';
    this.toolProjTimerSec = 0;
    this.hudEmitAccumSec = 0;

    if (this.renderer.type !== Phaser.WEBGL) {
      this.webglAvailable = false;
      this.renderWebGlFallback();
      return;
    }

    this.webglAvailable = true;
    ensureDioramaTextures(this);

    const { width, height } = this.scale;
    const world = this.add.world3D(width / 2, height / 2, width, height);
    world.setBackgroundColor(0x090b10);
    world.setAmbientColor(0x344056);
    world.setDirectionalLight(-0.45, -1.0, -0.35, 0xfff2dd, 1.2);
    world.setGlow(2.0, 1.0, 0.25);
    world.camera.setPerspective(38, 0.5, 200);
    this.world = world;

    this.overlayGraphics = this.add.graphics().setDepth(30);
    this.tyrantChevronLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#FDA4AF',
        backgroundColor: '#4C0519',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(35)
      .setVisible(false);
    this.objectiveChevronLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#0F172A',
        backgroundColor: '#FBBF24',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(34)
      .setVisible(false);
    this.radarChevronLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#0F172A',
        backgroundColor: '#FDE68A',
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(33)
      .setVisible(false);

    if (gameSession.getState() === 'SHOP_TRANSITION' && !data?.openShopImmediately) {
      gameSession.startNextFloorFromShop();
    }

    if (gameSession.getState() !== 'SHOP_TRANSITION') {
      this.buildDioramaForBlueprint(gameSession.getBlueprint());
    }

    this.setupInput();
    this.bindEvents();

    if (data?.openShopImmediately || gameSession.getState() === 'SHOP_TRANSITION') {
      platformService.addPauseReason('MODAL');
      this.scene.launch('ShopScene');
    }

    eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const unsub of this.unsubs) {
        unsub();
      }
      this.unsubs = [];
      this.cleanupInput();
      this.followControl?.destroy();
      this.followControl = null;
      this.world = null;
    });
  }

  public override update(_time: number, deltaMs: number): void {
    if (!this.webglAvailable || !this.world) {
      return;
    }
    const dt = Math.min(0.05, deltaMs / 1000);
    this.pulseClockSec += dt;

    if (platformService.isPaused()) {
      this.overlayGraphics.clear();
      return;
    }

    const input = this.sampleMovementVector();
    gameSession.update(dt, input.x, input.z);

    if (gameSession.getState() === 'ELEVATOR_ARRIVING' || gameSession.getState() === 'EXPLORING_LOCKED' || gameSession.getState() === 'EXTRACTION_UNLOCKED') {
      const bp = gameSession.getBlueprint();
      if (`${bp.floorNumber}` !== this.builtFloorKey) {
        this.buildDioramaForBlueprint(bp);
      }
    }

    this.syncDiorama(dt);
    this.drawOverlayAndChevrons();

    this.hudEmitAccumSec += dt;
    if (this.hudEmitAccumSec >= 0.08) {
      this.hudEmitAccumSec = 0;
      eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
    }
  }

  private renderWebGlFallback(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x090b10);
    this.add
      .rectangle(width / 2, height / 2, 580, 380, 0x141923)
      .setStrokeStyle(4, 0xe11d48)
      .setRounded(16);
    this.add
      .text(width / 2, height / 2 - 70, 'WebGL Required', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#FDA4AF',
      })
      .setOrigin(0.5);
    this.add
      .text(
        width / 2,
        height / 2 + 10,
        'Hold The Door! uses Phaser 4 World3D for the slanted floor diorama.\nEnable WebGL or open in a WebGL-capable browser.',
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '20px',
          color: '#E2E8F0',
          align: 'center',
          wordWrap: { width: 510 },
          lineSpacing: 8,
        },
      )
      .setOrigin(0.5);
    createUiButton(this, {
      x: width / 2,
      y: height / 2 + 125,
      width: 340,
      height: 88,
      label: 'BACK TO MENU',
      fillColor: 0x0c4a6e,
      borderColor: 0x38bdf8,
      onPress: () => eventBus.emit('QUIT_TO_MENU_REQUESTED'),
    });
  }

  private buildDioramaForBlueprint(bp: FloorBlueprint): void {
    const world = this.world;
    if (!world) {
      return;
    }

    world.removeAll();
    this.followControl?.destroy();
    this.drywallMeshes.clear();
    this.npcMeshes.clear();
    this.chestMeshes.clear();
    this.cableMeshes = [];
    this.builtFloorKey = `${bp.floorNumber}`;

    const half = bp.size / 2;
    // Extend an outer foundation slab beyond the south cutaway so no void gap appears behind the cab.
    world.addPlane(half, -0.06, half + 6, bp.size + 18, bp.size + 24).setTint(0x0f172a);
    world
      .addPlane(half, 0, half, bp.size, bp.size, 'tex_floor_slate')
      .setTextureRepeat(bp.size, bp.size);

    for (let row = 0; row < bp.size; row++) {
      for (let col = 0; col < bp.size; col++) {
        const tile = bp.grid[row]?.[col];
        if (!tile) continue;
        const wx = col + 0.5;
        const wz = row + 0.5;

        if (tile === 'SOLID_CONCRETE') {
          const isOuterNorthEastWest = row === 0 || col === 0 || col === bp.size - 1;
          const isOuterSouth = row === bp.size - 1;
          const h = isOuterSouth ? 0.55 : isOuterNorthEastWest ? 2.2 : 1.05;
          world.addBox(wx, h / 2, wz, 1, h, 1).setTint(0x334155);
        } else if (tile === 'DRYWALL') {
          const northSolid = bp.grid[row - 1]?.[col] === 'DRYWALL';
          const southSolid = bp.grid[row + 1]?.[col] === 'DRYWALL';
          const h = northSolid || southSolid ? 1.5 : 1.05;
          const mesh = world.addBox(wx, h / 2, wz, 1, h, 1, 'tex_drywall');
          this.drywallMeshes.set(`${col},${row}`, mesh);
        } else if (tile === 'GLASS_WALL') {
          world
            .addBox(wx, 0.55, wz, 0.96, 1.1, 0.28)
            .setTint(0x7dd3fc)
            .setAlpha(0.38)
            .setTransparent();
        }
      }
    }

    const centerCol = Math.floor(bp.size / 2);
    this.elevatorPadMesh = world
      .addPlane(centerCol + 0.5, 0.025, bp.doorGateRow + 1.5, 2.9, 1.9)
      .setTint(0x0284c7)
      .setLighting(false)
      .setGlow(0.2);

    this.doorLeftMesh = world
      .addBox(centerCol - 0.35, 0.9, bp.doorGateRow + 0.5, 1.48, 1.8, 0.22)
      .setTint(0x64748b);
    this.doorRightMesh = world
      .addBox(centerCol + 1.35, 0.9, bp.doorGateRow + 0.5, 1.48, 1.8, 0.22)
      .setTint(0x64748b);

    // Cable segments offset y=0.025 to prevent z-fighting with floor plane.
    for (const cell of bp.cablePath) {
      const seg = world
        .addBox(cell.col + 0.5, 0.03, cell.row + 0.5, 0.32, 0.04, 0.32)
        .setTint(0xfbbf24)
        .setLighting(false)
        .setGlow(0.75);
      this.cableMeshes.push(seg);
    }

    this.fuseRig = createFuseRig(world);
    this.fuseRig.root.setPosition(bp.fusePos.x, 0, bp.fusePos.z);

    for (const npc of bp.npcs) {
      const rig = createNpcRig(world, npc.entityId, npc.colorHex, npc.isGolden);
      rig.setPosition(npc.x, 0, npc.z);
      this.npcMeshes.set(npc.uid, rig);
    }

    for (const chest of bp.vaultChests) {
      const rig = createVaultChestRig(world);
      rig.setPosition(chest.x, 0, chest.z);
      this.chestMeshes.set(chest.uid, rig);
    }

    this.noiseRingMesh = world
      .addCylinder(bp.elevatorSpawn.x, 0.028, bp.elevatorSpawn.z, 3.5, 0.02, undefined, undefined, 24)
      .setTint(0xe11d48)
      .setAlpha(0.18)
      .setTransparent()
      .setLighting(false);

    this.playerRig = createPlayerRig(world);
    this.playerRig.root.setPosition(gameSession.playerX, 0, gameSession.playerZ);

    this.tyrantRig = createTyrantRig(world);
    this.tyrantRig.root.setPosition(gameSession.tyrant.x, 0, gameSession.tyrant.z);

    this.toolProjMesh = world
      .addBox(0, -10, 0, 0.42, 0.2, 0.6)
      .setTint(0xfacc15)
      .setLighting(false)
      .setGlow(0.9)
      .setVisible(false);

    this.rubblePool = new RubblePool3D(world, GAME_DATA.economy.maxRubblePool);

    this.dustEmitter = world.addParticles(0, 0, 0, 'tex_particle_dot', {
      emitting: false,
      maxParticles: 64,
      lifespan: { min: 350, max: 650 },
      speed: { min: 1.5, max: 3.8 },
      spread: 75,
      gravityY: -5.5,
      size: { start: 0.45, end: 0.1 },
      alpha: { start: 0.9, end: 0 },
      tint: { start: 0xcbd5e1, end: 0x475569 },
    });

    this.sparkEmitter = world.addParticles(0, 0, 0, 'tex_particle_dot', {
      emitting: false,
      maxParticles: 48,
      lifespan: { min: 250, max: 520 },
      speed: { min: 1.8, max: 4.5 },
      spread: 90,
      gravityY: -4.0,
      size: { start: 0.35, end: 0.05 },
      alpha: { start: 1, end: 0 },
      tint: { start: 0xfde047, end: 0xfbbf24 },
      blendMode: 'ADD',
      glow: 0.9,
    });

    this.followControl = world.createFollowControl({
      target: this.playerRig.root,
      distance: 10.5,
      height: 14.5,
      lookHeight: 0.4,
      followRotation: false,
      lerp: 0.12,
    });
    this.followControl.snap();
  }

  private syncDiorama(dt: number): void {
    const world = this.world;
    if (!world) return;

    this.playerRig.root.setPosition(gameSession.playerX, 0, gameSession.playerZ);
    this.playerRig.root.rotationY = gameSession.playerFacingRad;
    syncPlayerStackVisuals(world, this.playerRig, gameSession.stack.getStack());

    // Subtle sway on carried vertical stack proportional to movement.
    const sway = Math.sin(this.pulseClockSec * 9) * (gameSession.stack.getCount() > 0 ? 0.08 : 0);
    this.playerRig.stackAnchor.rotationZ = sway;

    // Blink player body subtly during invulnerability frames.
    const iframe = gameSession.getPlayerIFramesSec();
    this.playerRig.body.setAlpha(iframe > 0 && Math.floor(this.pulseClockSec * 16) % 2 === 0 ? 0.45 : 1);

    // Expanding floor noise ring around player.
    const noiseR = gameSession.stack.getNoiseRadiusTiles();
    this.noiseRingMesh.setPosition(gameSession.playerX, 0.028, gameSession.playerZ);
    this.noiseRingMesh.setScale(noiseR / 3.5, 1, noiseR / 3.5);
    this.noiseRingMesh.setAlpha(gameSession.stack.getCount() > 0 ? 0.24 : 0.09);

    // Sync Tyrant position, telegraph glow, and Banana stagger stars.
    const tyrant = gameSession.tyrant;
    this.tyrantRig.root.setPosition(tyrant.x, 0, tyrant.z);
    this.tyrantRig.root.rotationY = tyrant.facingRad;
    const isDanger = tyrant.state === 'WALL_TELEGRAPH' || gameSession.isFuseUnlocked();
    const eyeTint = isDanger ? 0xfb7185 : 0x22d3ee;
    this.tyrantRig.leftEye.setTint(eyeTint);
    this.tyrantRig.rightEye.setTint(eyeTint);
    if (tyrant.state === 'STAGGERED') {
      this.tyrantRig.root.rotationZ = Math.sin(this.pulseClockSec * 18) * 0.2;
      this.tyrantRig.starsGroup.setVisible(true);
      this.tyrantRig.starsGroup.rotationY += dt * 6;
    } else {
      this.tyrantRig.root.rotationZ = 0;
      this.tyrantRig.starsGroup.setVisible(false);
    }

    // Sync remaining NPCs and bobbing animation.
    const aliveUids = new Set(gameSession.getRemainingNpcs().map((n) => n.uid));
    for (const [uid, mesh] of this.npcMeshes) {
      if (!aliveUids.has(uid)) {
        mesh.setVisible(false);
      } else {
        mesh.setVisible(true);
        mesh.y = Math.sin(this.pulseClockSec * 3.5 + mesh.x) * 0.07;
      }
    }

    for (const chest of gameSession.getBlueprint().vaultChests) {
      const mesh = this.chestMeshes.get(chest.uid);
      mesh?.setVisible(!chest.collected);
    }

    // Sync Fuse & power cable shift (yellow -> emerald green).
    const unlocked = gameSession.isFuseUnlocked();
    this.fuseRig.core.setTint(unlocked ? 0x34d399 : 0xfbbf24);
    this.elevatorPadMesh.setTint(unlocked ? 0x059669 : 0x0284c7);
    const cableColor = unlocked ? 0x34d399 : 0xfbbf24;
    const cablePulse = 0.72 + Math.sin(this.pulseClockSec * 5) * 0.2;
    for (const seg of this.cableMeshes) {
      seg.setTint(cableColor).setGlow(cablePulse);
    }

    // Slide elevator steel doors smoothly.
    const bp = gameSession.getBlueprint();
    const centerCol = Math.floor(bp.size / 2);
    const openOffset = (1 - gameSession.doorClosureRatio) * 1.15;
    this.doorLeftMesh.x = centerCol - 0.25 - openOffset;
    this.doorRightMesh.x = centerCol + 1.25 + openOffset;

    if (this.toolProjTimerSec > 0) {
      this.toolProjTimerSec = Math.max(0, this.toolProjTimerSec - dt);
      const t = 1 - this.toolProjTimerSec / 0.22;
      const px = this.toolProjStart.x + (this.toolProjEnd.x - this.toolProjStart.x) * t;
      const pz = this.toolProjStart.z + (this.toolProjEnd.z - this.toolProjStart.z) * t;
      const py = 0.9 + Math.sin(t * Math.PI) * 1.1;
      this.toolProjMesh.setPosition(px, py, pz).setRotation(0, t * 10, 0).setVisible(true);
      if (this.toolProjTimerSec <= 0) {
        this.toolProjMesh.setVisible(false);
        this.sparkEmitter.explode(14, this.toolProjEnd.x, 0.7, this.toolProjEnd.z);
      }
    }

    this.rubblePool.update(dt);
  }

  private projectEdgeIndicator(wx: number, wy: number, wz: number): ProjectedIndicator {
    const world = this.world;
    if (!world) {
      return { x: 360, y: 640, angle: 0, offScreen: false };
    }
    const p = world.camera.project(wx, wy, wz);
    const marginX = 64;
    const minY = 180;
    const maxY = 1130;
    const behind = p.z <= 0;
    const sx = behind ? 720 - p.x : p.x;
    const sy = behind ? 1280 - p.y : p.y;
    const offScreen = behind || sx < 24 || sx > 696 || sy < 140 || sy > 1180;

    if (!offScreen) {
      return { x: sx, y: sy, angle: 0, offScreen: false };
    }
    const cx = 360;
    const cy = 650;
    const dx = sx - cx;
    const dy = sy - cy;
    const angle = Math.atan2(dy, dx);
    const scaleX = Math.abs(dx) > 0.001 ? (360 - marginX) / Math.abs(dx) : Infinity;
    const scaleY =
      dy < -0.001
        ? (cy - minY) / Math.abs(dy)
        : dy > 0.001
          ? (maxY - cy) / Math.abs(dy)
          : Infinity;
    const s = Math.min(scaleX, scaleY);
    return {
      x: Phaser.Math.Clamp(cx + dx * s, marginX, 720 - marginX),
      y: Phaser.Math.Clamp(cy + dy * s, minY, maxY),
      angle,
      offScreen: true,
    };
  }

  private drawOverlayAndChevrons(): void {
    const g = this.overlayGraphics;
    g.clear();

    // Virtual drag-anywhere joystick feedback.
    if (this.joyPointerId !== null) {
      const maxR = GAME_DATA.economy.joystickMaxRadiusPx;
      g.fillStyle(0x0f172a, 0.45);
      g.fillCircle(this.joyOrigin.x, this.joyOrigin.y, maxR);
      g.lineStyle(3, 0x38bdf8, 0.85);
      g.strokeCircle(this.joyOrigin.x, this.joyOrigin.y, maxR);
      g.fillStyle(0x38bdf8, 0.9);
      g.fillCircle(this.joyCurrent.x, this.joyCurrent.y, 26);
    }

    // Tyrant edge danger chevron (muted-play parity, >= 2.0s lead-in).
    const t = gameSession.tyrant;
    const tDist = Math.hypot(t.x - gameSession.playerX, t.z - gameSession.playerZ);
    const tProj = this.projectEdgeIndicator(t.x, 1.4, t.z);
    if (tProj.offScreen && (gameSession.isFuseUnlocked() || tDist < 15)) {
      g.fillStyle(0xe11d48, 0.92);
      g.fillCircle(tProj.x, tProj.y, 18);
      this.tyrantChevronLabel
        .setText(`! ${Math.ceil(tDist)}m`)
        .setPosition(tProj.x, tProj.y + 30)
        .setVisible(true);
    } else {
      this.tyrantChevronLabel.setVisible(false);
    }

    // Primary objective chevron (yellow FUSE before pull, green EXIT after pull).
    const bp = gameSession.getBlueprint();
    const objPos = gameSession.isFuseUnlocked() ? bp.elevatorSpawn : bp.fusePos;
    const oProj = this.projectEdgeIndicator(objPos.x, 1.1, objPos.z);
    if (oProj.offScreen) {
      const color = gameSession.isFuseUnlocked() ? 0x34d399 : 0xfbbf24;
      g.fillStyle(color, 0.95);
      g.fillCircle(oProj.x, oProj.y, 12);
      this.objectiveChevronLabel
        .setText(gameSession.isFuseUnlocked() ? 'EXIT' : 'FUSE')
        .setBackgroundColor(gameSession.isFuseUnlocked() ? '#34D399' : '#FBBF24')
        .setPosition(oProj.x, oProj.y - 24)
        .setVisible(true);
    } else {
      this.objectiveChevronLabel.setVisible(false);
    }

    // Golden Radar (UPG_WINCH_RADAR >= 1 highlights uncollected Golden VIPs / Vaults).
    const radarLv = gameSession.economy.getWinchRadarLevel();
    let radarTarget: { x: number; z: number; label: string } | null = null;
    if (radarLv >= 1) {
      const vip = gameSession.getRemainingNpcs().find((n) => n.isGolden);
      if (vip) {
        radarTarget = { x: vip.x, z: vip.z, label: 'VIP' };
      } else if (radarLv >= 2) {
        const chest = bp.vaultChests.find((c) => !c.collected);
        if (chest) {
          radarTarget = { x: chest.x, z: chest.z, label: 'VAULT' };
        }
      }
    }
    if (radarTarget) {
      const rProj = this.projectEdgeIndicator(radarTarget.x, 1.0, radarTarget.z);
      if (rProj.offScreen) {
        this.radarChevronLabel
          .setText(radarTarget.label)
          .setPosition(rProj.x, rProj.y + 24)
          .setVisible(true);
      } else {
        this.radarChevronLabel.setVisible(false);
      }
    } else {
      this.radarChevronLabel.setVisible(false);
    }
  }

  private sampleMovementVector(): { x: number; z: number } {
    let vx = 0;
    let vz = 0;

    if (this.moveKeys.A.isDown || this.moveKeys.LEFT.isDown) vx -= 1;
    if (this.moveKeys.D.isDown || this.moveKeys.RIGHT.isDown) vx += 1;
    if (this.moveKeys.W.isDown || this.moveKeys.UP.isDown) vz -= 1;
    if (this.moveKeys.S.isDown || this.moveKeys.DOWN.isDown) vz += 1;

    if (this.joyPointerId !== null) {
      const dx = this.joyCurrent.x - this.joyOrigin.x;
      const dy = this.joyCurrent.y - this.joyOrigin.y;
      const dist = Math.hypot(dx, dy);
      const deadzone = GAME_DATA.economy.joystickDeadzonePx;
      const maxR = GAME_DATA.economy.joystickMaxRadiusPx;
      if (dist > deadzone) {
        const norm = Math.min(1, (dist - deadzone) / (maxR - deadzone));
        vx += (dx / dist) * norm;
        vz += (dy / dist) * norm;
      }
    }

    return { x: vx, z: vz };
  }

  private setupInput(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.moveKeys = {
        W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
        DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
        LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
        RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      };
      kb.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.onKeyDown, this);
    }

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
  }

  private cleanupInput(): void {
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);
    this.input.off(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    this.input.keyboard?.off(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.onKeyDown, this);
  }

  private onKeyDown(event: KeyboardEvent): void {
    audioService.unlockOnGesture();
    if (event.key === 'Escape') {
      event.preventDefault();
      eventBus.emit('PAUSE_TOGGLE_REQUESTED');
    } else if (event.key === 'e' || event.key === 'E' || event.key === 'Enter') {
      if (!this.scene.isActive('ShopScene') && !platformService.isPaused()) {
        event.preventDefault();
        eventBus.emit('CLOSE_DOOR_REQUESTED');
      }
    }
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    audioService.unlockOnGesture();
    if (platformService.isPaused() || this.scene.isActive('ShopScene')) {
      return;
    }
    if (this.joyPointerId !== null) {
      return;
    }
    this.joyPointerId = pointer.id;
    this.joyOrigin = { x: pointer.x, y: pointer.y };
    this.joyCurrent = { x: pointer.x, y: pointer.y };
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.joyPointerId) {
      return;
    }
    const maxR = GAME_DATA.economy.joystickMaxRadiusPx;
    const dx = pointer.x - this.joyOrigin.x;
    const dy = pointer.y - this.joyOrigin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      this.joyCurrent = {
        x: this.joyOrigin.x + (dx / dist) * maxR,
        y: this.joyOrigin.y + (dy / dist) * maxR,
      };
    } else {
      this.joyCurrent = { x: pointer.x, y: pointer.y };
    }
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joyPointerId) {
      this.joyPointerId = null;
    }
  }

  private bindEvents(): void {
    this.unsubs.push(
      eventBus.on('CLOSE_DOOR_REQUESTED', () => {
        if (gameSession.triggerCloseDoor()) {
          audioService.playSfx('door_slide');
          eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
        } else if (!gameSession.isFuseUnlocked()) {
          eventBus.emit('BANNER_MESSAGE', {
            text: 'PULL THE RING 2 FUSE FIRST!',
            tone: 'WARN',
          });
        } else if (!gameSession.isPlayerOnElevatorPad()) {
          eventBus.emit('BANNER_MESSAGE', {
            text: 'STEP ONTO THE ELEVATOR PAD!',
            tone: 'WARN',
          });
        }
      }),
    );

    this.unsubs.push(
      eventBus.on('WALL_TELEGRAPH_BEAT', ({ col, row, beat }) => {
        const mesh = this.drywallMeshes.get(`${col},${row}`);
        if (mesh) {
          mesh.setTexture('tex_crack');
          mesh.setTint(beat === 2 ? 0xfda4af : 0xfb7185);
        }
        this.dustEmitter?.explode(beat === 2 ? 12 : 7, col + 0.5, 0.75, row + 0.5);
      }),
    );

    this.unsubs.push(
      eventBus.on('WALL_BREACHED', ({ col, row, x, z }) => {
        const mesh = this.drywallMeshes.get(`${col},${row}`);
        if (mesh) {
          mesh.setVisible(false);
          this.drywallMeshes.delete(`${col},${row}`);
        }
        this.world?.addBox(x, 0.04, z, 0.92, 0.08, 0.92).setTint(0x64748b);
        this.dustEmitter?.explode(24, x, 0.8, z);
        this.rubblePool?.spawnBurst(x, z, 8);
      }),
    );

    this.unsubs.push(
      eventBus.on('TOOL_FIRED', ({ toolId, fromX, fromZ, toX, toZ }) => {
        this.toolProjStart = { x: fromX, z: fromZ };
        this.toolProjEnd = { x: toX, z: toZ };
        this.toolProjTimerSec = 0.22;
        this.toolProjMesh.setTint(toolId === 'TOOL_FOAM' ? 0xe0f2fe : 0xfacc15);
      }),
    );

    this.unsubs.push(
      eventBus.on('SHOP_OPEN_REQUESTED', () => {
        platformService.addPauseReason('MODAL');
        if (!this.scene.isActive('ShopScene')) {
          this.scene.launch('ShopScene');
        }
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('SHOP_CLOSED_NEXT_FLOOR', () => {
        platformService.removePauseReason('MODAL');
        gameSession.startNextFloorFromShop();
        this.buildDioramaForBlueprint(gameSession.getBlueprint());
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('REVIVE_MODAL_RESOLVED', ({ choice }) => {
        platformService.removePauseReason('MODAL');
        gameSession.resolveReviveChoice(choice);
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('NEW_RUN_REQUESTED', ({ startFloor }) => {
        platformService.clearPauseReasons(['MODAL', 'USER']);
        gameSession.startNewRun(startFloor);
        this.buildDioramaForBlueprint(gameSession.getBlueprint());
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('QUIT_TO_MENU_REQUESTED', () => {
        platformService.clearPauseReasons(['MODAL', 'USER']);
        audioService.setThreatMode('OFF');
        this.scene.stop('ShopScene');
        this.scene.stop('HudScene');
        this.scene.start('MenuScene');
      }),
    );

    if (import.meta.env.DEV) {
      this.unsubs.push(
        eventBus.on('DEV_ACTION', ({ action }) => {
          if (action === 'ADD_COINS_500') {
            gameSession.economy.addCoins(500);
          } else if (action === 'WARP_TO_FUSE') {
            gameSession.warpToFuseForQa();
          } else if (action === 'WARP_TO_PAD') {
            gameSession.warpToElevatorPadForQa();
          }
          eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
        }),
      );
    }
  }
}
