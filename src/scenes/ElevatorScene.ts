import * as Phaser from 'phaser';
import { GAME_DATA } from '../data';
import { RubblePool3D } from '../entities/RubblePool3D';
import {
  createDecoyRig,
  createFuseRig,
  createLiftRig3D,
  createNpcRig,
  createCrawlingNpcRig,
  createPlayerRig,
  createTrapRig3D,
  createTyrantRig,
  createVaultChestRig,
  ensureDioramaTextures,
  syncPlayerStackVisuals,
  type CrawlingNpcRig3D,
  type DecoyRig3D,
  type FuseRig3D,
  type LiftRig3D,
  type PlayerRig3D,
  type TrapRig3D,
  type TyrantRig3D,
} from '../entities/World3DAssets';
import { buildHudSnapshot, gameSession } from '../game/gameSession';
import { audioService } from '../services/AudioService';
import { eventBus } from '../services/EventBus';
import { platformService } from '../services/PlatformService';
import { getPhonePoolState, getPlayerLightTransform } from '../systems/PhoneBeam';
import type { FloorBlueprint } from '../systems/FloorBlueprintGenerator';
import type { TileType } from '../types/schema';
import { createUiButton } from './uiHelpers';

interface ProjectedIndicator {
  x: number;
  y: number;
  offScreen: boolean;
}

interface FloatingCallout {
  label: Phaser.GameObjects.Text;
  wx: number;
  wy: number;
  wz: number;
  remainingSec: number;
  totalSec: number;
}

export class ElevatorScene extends Phaser.Scene {
  private world: Phaser.GameObjects.World3D | null = null;
  private followControl: Phaser.GameObjects.FollowControl3D | null = null;
  // Reused across floors because world.removeAll() preserves Light3D instances.
  private flashlightSpot: Phaser.GameObjects.Light3D | null = null;
  private playerHaloLight: Phaser.GameObjects.Light3D | null = null;

  private playerRig!: PlayerRig3D;
  private tyrantRig!: TyrantRig3D;
  private fuseRig!: FuseRig3D;
  private decoyRig!: DecoyRig3D;
  private rubblePool!: RubblePool3D;
  private dustEmitter!: Phaser.GameObjects.ParticleEmitter3D;
  private shardEmitter!: Phaser.GameObjects.ParticleEmitter3D;
  private noiseRingMesh!: Phaser.GameObjects.Mesh3D;
  private trapNoiseRingMesh!: Phaser.GameObjects.Mesh3D;
  private trapNoiseRingTimerSec = 0;
  private entryLiftRig!: LiftRig3D;
  private exitLiftRig!: LiftRig3D;
  private fuseCableMeshes: Phaser.GameObjects.Mesh3D[] = [];
  private exitCableMeshes: Phaser.GameObjects.Mesh3D[] = [];
  private trapRigs = new Map<string, TrapRig3D>();
  private phonePool: Phaser.GameObjects.Mesh3D | null = null;
  private crawlingRigs = new Map<string, CrawlingNpcRig3D>();
  private destructibleMeshes = new Map<string, Phaser.GameObjects.Mesh3D>();
  private npcMeshes = new Map<string, Phaser.GameObjects.Mesh3D>();
  private chestMeshes = new Map<string, Phaser.GameObjects.Mesh3D>();
  private builtFloorKey = '';
  private webglAvailable = true;
  private outageApplied = false;

  private overlayGraphics!: Phaser.GameObjects.Graphics;
  private loudPingLabel!: Phaser.GameObjects.Text;
  private objectiveChevronLabel!: Phaser.GameObjects.Text;
  private radarChevronLabel!: Phaser.GameObjects.Text;
  private holdItLabel!: Phaser.GameObjects.Text;
  private calloutPool: FloatingCallout[] = [];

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
    this.destructibleMeshes.clear();
    this.npcMeshes.clear();
    this.chestMeshes.clear();
    this.trapRigs.clear();
    this.fuseCableMeshes = [];
    this.exitCableMeshes = [];
    this.trapNoiseRingTimerSec = 0;
    this.calloutPool = [];
    this.joyPointerId = null;
    this.builtFloorKey = '';
    this.outageApplied = false;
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
    world.setBackgroundColor(0x0b0f17);
    world.setGlow(2.0, 1.0, 0.25);
    world.camera.setPerspective(38, 0.5, 200);
    this.world = world;

    // Create the 2 reusable Light3D instances once for Power Outage flashlight cone.
    this.flashlightSpot = world
      .addSpotLight(0, 1.45, 0, 13.5, 0xfff8e7, 3.1, 0.92, 0.48)
      .setVisible(false);
    this.playerHaloLight = world
      .addLight(0, 2.4, 0, 4.5, 0x93c5fd, 1.35)
      .setVisible(false);

    this.applyPowerOutageLighting(false);

    this.overlayGraphics = this.add.graphics().setDepth(30);
    this.loudPingLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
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
    this.holdItLabel = this.add
      .text(360, 150, 'HOLD IT!', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#FEF2F2',
        backgroundColor: '#991B1B',
        padding: { x: 12, y: 8 },
      })
      .setOrigin(0.5)
      .setDepth(36)
      .setVisible(false);

    for (let i = 0; i < 4; i++) {
      const label = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#FEF08A',
          backgroundColor: '#0F172A',
          padding: { x: 8, y: 4 },
        })
        .setOrigin(0.5)
        .setDepth(38)
        .setVisible(false);
      this.calloutPool.push({ label, wx: 0, wy: 1.5, wz: 0, remainingSec: 0, totalSec: 1.1 });
    }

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
      this.flashlightSpot = null;
      this.playerHaloLight = null;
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

    const state = gameSession.getState();
    if (
      state === 'ELEVATOR_ARRIVING' ||
      state === 'EXPLORING_LOCKED' ||
      state === 'EXTRACTION_UNLOCKED'
    ) {
      const bp = gameSession.getBlueprint();
      const key = `${bp.floorNumber}:${bp.archetype}:${bp.stageShape}:${bp.entryLift.edge}:${bp.exitLift.edge}`;
      if (key !== this.builtFloorKey) {
        this.buildDioramaForBlueprint(bp);
      }
    }

    const distToTyrant = Math.hypot(
      gameSession.tyrant.x - gameSession.playerX,
      gameSession.tyrant.z - gameSession.playerZ,
    );
    audioService.updateSpatialThreat(
      dt,
      distToTyrant,
      gameSession.isFuseUnlocked() || gameSession.tyrant.state !== 'PATROL_GUARD',
      gameSession.isPowerOutage(),
    );

    this.syncDiorama(dt);
    this.drawOverlayAndChevrons();

    this.hudEmitAccumSec += dt;
    if (this.hudEmitAccumSec >= 0.08) {
      this.hudEmitAccumSec = 0;
      eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
    }
  }

  private applyPowerOutageLighting(isOutage: boolean): void {
    const world = this.world;
    if (!world) return;
    this.outageApplied = isOutage;

    if (isOutage) {
      world.setAmbientColor(0x0b0f1a);
      world.setDirectionalLight(-0.45, -1.0, -0.35, 0x3b82f6, 0.14);
      const radarLv = gameSession.economy.getWinchRadarLevel();
      const boost = 1 + radarLv * 0.12;
      this.flashlightSpot?.setRadius(13.5 * boost).setCone(0.92 * boost, 0.48).setVisible(true);
      this.playerHaloLight?.setRadius(4.6 * boost).setVisible(true);
    } else {
      world.setAmbientColor(0x344056);
      world.setDirectionalLight(-0.45, -1.0, -0.35, 0xfff2dd, 1.18);
      this.flashlightSpot?.setVisible(false);
      this.playerHaloLight?.setVisible(false);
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
    if (!world) return;

    world.removeAll();
    this.followControl?.destroy();
    this.destructibleMeshes.clear();
    this.npcMeshes.clear();
    this.chestMeshes.clear();
    this.trapRigs.clear();
    this.fuseCableMeshes = [];
    this.exitCableMeshes = [];
    this.trapNoiseRingTimerSec = 0;
    this.phonePool = null;
    this.crawlingRigs.clear();
    this.builtFloorKey = `${bp.floorNumber}:${bp.archetype}:${bp.stageShape}:${bp.entryLift.edge}:${bp.exitLift.edge}`;
    this.applyPowerOutageLighting(gameSession.isPowerOutage());

    const isWalkableNorth = (t: TileType | undefined): boolean =>
      t !== undefined && t !== 'VOID' && t !== 'SOLID_CONCRETE';

    for (let row = 0; row < bp.size; row++) {
      for (let col = 0; col < bp.size; col++) {
        const tile = bp.grid[row]?.[col];
        if (!tile || tile === 'VOID') continue;
        const wx = col + 0.5;
        const wz = row + 0.5;
        const key = `${col},${row}`;

        // Render per-tile floor plane only on non-VOID tiles so stage silhouettes read cleanly over 0x0b0f17.
        world.addPlane(wx, 0, wz, 1, 1, 'tex_floor_slate');

        const southTile = bp.grid[row + 1]?.[col];
        const southIsVoidOrExterior = row === bp.size - 1 || southTile === undefined || southTile === 'VOID';
        const isCutawaySouth = isWalkableNorth(bp.grid[row - 1]?.[col]) && southIsVoidOrExterior;

        if (tile === 'SOLID_CONCRETE') {
          const isOuterNEW = row === 0 || col === 0 || col === bp.size - 1;
          const h = isCutawaySouth ? 0.65 : isOuterNEW ? 2.2 : 1.05;
          world.addBox(wx, h / 2, wz, 1, h, 1).setTint(0x334155);
        } else if (tile === 'DRYWALL') {
          const northDry = bp.grid[row - 1]?.[col] === 'DRYWALL';
          const southDry = bp.grid[row + 1]?.[col] === 'DRYWALL';
          const h = isCutawaySouth ? 0.65 : northDry || southDry ? 1.45 : 1.05;
          const mesh = world.addBox(wx, h / 2, wz, 1, h, 1, 'tex_drywall');
          this.destructibleMeshes.set(key, mesh);
        } else if (tile === 'GLASS_WALL') {
          const mesh = world
            .addBox(wx, 0.55, wz, 0.96, 1.1, 0.28)
            .setTint(0x7dd3fc)
            .setAlpha(0.38)
            .setTransparent();
          this.destructibleMeshes.set(key, mesh);
        } else if (tile === 'VAULT_DESK') {
          const mesh = world.addBox(wx, 0.26, wz, 0.94, 0.52, 0.94, 'tex_desk');
          this.destructibleMeshes.set(key, mesh);
        } else if (tile === 'SEC_DOOR_OPEN' || tile === 'SEC_DOOR_CLOSED') {
          const closed = tile === 'SEC_DOOR_CLOSED';
          const mesh = world
            .addBox(wx, closed ? 0.65 : 0.08, wz, 0.96, closed ? 1.3 : 0.14, 0.96, 'tex_sec_door')
            .setTint(closed ? 0xf59e0b : 0x94a3b8);
          this.destructibleMeshes.set(key, mesh);
        } else if (tile === 'HAZARD_FIRE') {
          world
            .addPlane(wx, 0.024, wz, 0.95, 0.95, 'tex_hazard_fire')
            .setTransparent()
            .setDoubleSided()
            .setLighting(false)
            .setGlow(0.75);
        } else if (tile === 'HAZARD_STEAM') {
          world
            .addPlane(wx, 0.024, wz, 0.95, 0.95, 'tex_hazard_steam')
            .setTransparent()
            .setDoubleSided()
            .setLighting(false);
        }
      }
    }

    this.entryLiftRig = createLiftRig3D(world, bp.entryLift, true);
    this.exitLiftRig = createLiftRig3D(world, bp.exitLift, false);
    this.syncLiftDoors(this.entryLiftRig, gameSession.doorClosureRatio);
    this.syncLiftDoors(this.exitLiftRig, gameSession.isFuseUnlocked() ? 0 : 1);

    for (const cell of bp.fuseCablePath) {
      const seg = world
        .addBox(cell.col + 0.5, 0.03, cell.row + 0.5, 0.3, 0.04, 0.3)
        .setTint(0xfbbf24)
        .setLighting(false)
        .setGlow(0.75);
      this.fuseCableMeshes.push(seg);
    }

    for (const cell of bp.exitCablePath) {
      const seg = world
        .addBox(cell.col + 0.5, 0.03, cell.row + 0.5, 0.3, 0.04, 0.3)
        .setTint(0x334155)
        .setLighting(false)
        .setGlow(0.05);
      this.exitCableMeshes.push(seg);
    }

    for (const trap of gameSession.getTraps()) {
      const rig = createTrapRig3D(world, trap);
      this.trapRigs.set(trap.uid, rig);
    }

    this.trapNoiseRingMesh = world
      .addCylinder(0, 0.026, 0, 1.0, 0.02, undefined, undefined, 24)
      .setTint(0xf43f5e)
      .setAlpha(0.35)
      .setTransparent()
      .setLighting(false)
      .setVisible(false);

    const phonePoolKey = 'phone-light-pool';
    if (!this.textures.exists(phonePoolKey)) {
      const texture = this.textures.createCanvas(phonePoolKey, 128, 128);
      if (texture) {
        const context = texture.getContext();
        const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64);
        gradient.addColorStop(0, 'rgba(255,255,255,0.36)');
        gradient.addColorStop(0.35, 'rgba(255,255,255,0.25)');
        gradient.addColorStop(0.72, 'rgba(255,255,255,0.09)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 128);
        texture.refresh();
      }
    }
    this.phonePool = world
      .addPlane(0, 0.045, 0, 1.55, 1.15, phonePoolKey)
      .setTint(0xffe7a3)
      .setAlpha(0.76)
      .setTransparent()
      .setDoubleSided()
      .setLighting(false)
      .setVisible(false);

    this.fuseRig = createFuseRig(world);
    this.fuseRig.root.setPosition(bp.fusePos.x, 0, bp.fusePos.z);

    this.decoyRig = createDecoyRig(world);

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
      .addCylinder(bp.entryLift.spawn.x, 0.028, bp.entryLift.spawn.z, 3.0, 0.02, undefined, undefined, 24)
      .setTint(0xe11d48)
      .setAlpha(0.16)
      .setTransparent()
      .setLighting(false);

    this.playerRig = createPlayerRig(world);
    this.playerRig.root.setPosition(gameSession.playerX, 0, gameSession.playerZ);

    this.tyrantRig = createTyrantRig(world);
    this.tyrantRig.root.setPosition(gameSession.tyrant.x, 0, gameSession.tyrant.z);

    this.rubblePool = new RubblePool3D(world, GAME_DATA.economy.maxRubblePool);

    this.dustEmitter = world.addParticles(0, 0, 0, 'tex_particle_dot', {
      emitting: false,
      maxParticles: 64,
      lifespan: { min: 350, max: 650 },
      speed: { min: 1.6, max: 4.0 },
      spread: 80,
      gravityY: -5.5,
      size: { start: 0.45, end: 0.1 },
      alpha: { start: 0.9, end: 0 },
      tint: { start: 0xcbd5e1, end: 0x475569 },
    });

    this.shardEmitter = world.addParticles(0, 0, 0, 'tex_particle_dot', {
      emitting: false,
      maxParticles: 48,
      lifespan: { min: 280, max: 520 },
      speed: { min: 2.0, max: 5.0 },
      spread: 95,
      gravityY: -6.0,
      size: { start: 0.34, end: 0.06 },
      alpha: { start: 0.95, end: 0 },
      tint: { start: 0x7dd3fc, end: 0x0ea5e9 },
      blendMode: 'ADD',
      glow: 0.85,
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

    if (this.outageApplied !== gameSession.isPowerOutage()) {
      this.applyPowerOutageLighting(gameSession.isPowerOutage());
    }

    this.playerRig.root.setPosition(gameSession.playerX, 0, gameSession.playerZ);
    this.playerRig.root.rotationY = gameSession.playerFacingRad;
    syncPlayerStackVisuals(
      world,
      this.playerRig,
      gameSession.stack.getStack(),
      gameSession.isMimicRevealed(),
      this.pulseClockSec,
    );

    // Slight forward hop visual during Adrenaline Dash / Vault over desks.
    const dashing = gameSession.gadgets.isDashing();
    this.playerRig.body.y = dashing ? 0.95 : 0.72;
    this.playerRig.stackAnchor.rotationZ =
      Math.sin(this.pulseClockSec * 9) * (gameSession.stack.getCount() > 0 ? 0.09 : 0);

    const iframe = gameSession.getPlayerIFramesSec();
    this.playerRig.body.setAlpha(
      iframe > 0 && Math.floor(this.pulseClockSec * 16) % 2 === 0 ? 0.45 : 1,
    );

    // Sync Power Outage flashlight cone & halo along player facing vector.
    if (this.outageApplied) {
      const lightTransform = getPlayerLightTransform(
        gameSession.playerX,
        gameSession.playerZ,
        gameSession.playerFacingRad,
      );
      this.flashlightSpot?.setPosition(lightTransform.x, lightTransform.y, lightTransform.z);
      this.flashlightSpot?.setDirection(
        lightTransform.directionX,
        lightTransform.directionY,
        lightTransform.directionZ,
      );
      this.playerHaloLight?.setPosition(gameSession.playerX, 2.35, gameSession.playerZ);
    }

    // Expanding red noise ring.
    const noiseR = gameSession.stack.getNoiseRadiusTiles() + (dashing ? 2.2 : 0);
    this.noiseRingMesh.setPosition(gameSession.playerX, 0.028, gameSession.playerZ);
    this.noiseRingMesh.setScale(noiseR / 3.0, 1, noiseR / 3.0);
    this.noiseRingMesh.setAlpha(gameSession.stack.getCount() > 0 || dashing ? 0.22 : 0.08);

    // Sync active Noise Decoy boombox strobe.
    const decoy = gameSession.gadgets.getActiveDecoy();
    if (decoy) {
      this.decoyRig.root.setVisible(true).setPosition(decoy.x, 0, decoy.z);
      const blink = Math.floor(this.pulseClockSec * 10) % 2 === 0;
      this.decoyRig.strobe.setTint(blink ? 0x22d3ee : 0xfb7185);
    } else {
      this.decoyRig.root.setVisible(false);
    }

    // Sync Stalker pose & piercing glowing eyes.
    const tyrant = gameSession.tyrant;
    this.tyrantRig.root.setPosition(tyrant.x, 0, tyrant.z);
    this.tyrantRig.root.rotationY = tyrant.facingRad;
    const crimson =
      tyrant.state === 'LUNGE_WINDUP' ||
      tyrant.state === 'LUNGING' ||
      tyrant.state === 'WALL_TELEGRAPH' ||
      gameSession.isFuseUnlocked();
    this.tyrantRig.leftEye.setTint(crimson ? 0xfb7185 : 0x22d3ee);
    this.tyrantRig.rightEye.setTint(crimson ? 0xfb7185 : 0x22d3ee);
    this.tyrantRig.root.rotationX = tyrant.state === 'LUNGING' ? 0.22 : 0;

    // Sync crawling survivors without allocating render objects during updates.
    const crawling = gameSession.getCrawlingNpcs();
    for (const survivor of crawling) {
      let rig = this.crawlingRigs.get(survivor.npc.uid);
      if (!rig) {
        rig = createCrawlingNpcRig(
          world,
          survivor.npc.entityId,
          survivor.npc.colorHex,
          survivor.npc.isGolden,
        );
        this.crawlingRigs.set(survivor.npc.uid, rig);
      }
      const crawlPhase = this.pulseClockSec * 7 + survivor.x * 2 + survivor.z;
      rig.root
        .setVisible(true)
        .setPosition(survivor.x, 0.06 + Math.abs(Math.sin(crawlPhase)) * 0.035, survivor.z)
        .setRotation(0, gameSession.playerFacingRad, Math.sin(crawlPhase) * 0.12 - 0.95);
      rig.marker
        .setVisible(true)
        .setAlpha(0.78 + Math.abs(Math.sin(this.pulseClockSec * 6)) * 0.22);
      rig.marker.y = 0.62 + Math.abs(Math.sin(crawlPhase)) * 0.03;
    }
    for (const [uid, rig] of this.crawlingRigs) {
      let found = false;
      for (const survivor of crawling) {
        if (survivor.npc.uid === uid) {
          found = true;
          break;
        }
      }
      if (!found) {
        rig.root.setVisible(false);
        rig.marker.setVisible(false);
      }
    }

    // Sync remaining NPCs and chests.
    for (const [uid, mesh] of this.npcMeshes) {
      let alive = false;
      for (const npc of gameSession.getRemainingNpcs()) {
        if (npc.uid === uid) {
          alive = true;
          break;
        }
      }
      if (!alive) {
        mesh.setVisible(false);
      } else {
        mesh.setVisible(true);
        mesh.y = Math.sin(this.pulseClockSec * 3.5 + mesh.x) * 0.07;
      }
    }
    for (const chest of gameSession.getBlueprint().vaultChests) {
      this.chestMeshes.get(chest.uid)?.setVisible(!chest.collected);
    }

    const stalkerNear =
      Math.hypot(
        gameSession.tyrant.x - gameSession.playerX,
        gameSession.tyrant.z - gameSession.playerZ,
      ) <= 5;
    const poolState = getPhonePoolState(
      gameSession.isPowerOutage(),
      gameSession.stack.getCount(),
      stalkerNear,
      gameSession.playerX,
      gameSession.playerZ,
      gameSession.playerFacingRad,
    );
    this.phonePool?.setVisible(poolState.visible);
    if (poolState.visible) {
      const pulse = poolState.tint === 'red'
        ? 0.62 + Math.abs(Math.sin(this.pulseClockSec * 8)) * 0.2
        : 0.72 + Math.sin(this.pulseClockSec * 3) * 0.04;
      this.phonePool
        ?.setPosition(poolState.x, 0.045, poolState.z)
        .setTint(poolState.tint === 'red' ? 0xfb3348 : 0xffe7a3)
        .setAlpha(pulse);
    }

    // Sync Fuse, dual lifts & dual cable paths.
    const unlocked = gameSession.isFuseUnlocked();
    const state = gameSession.getState();
    this.fuseRig.core.setTint(unlocked ? 0x34d399 : 0xfbbf24);

    const arriving = state === 'ELEVATOR_ARRIVING';
    const entrySpark = Math.floor(this.pulseClockSec * 8) % 3 === 0;
    this.entryLiftRig.padMesh
      .setTint(arriving ? 0xd97706 : 0x7f1d1d)
      .setGlow(arriving ? 0.35 : 0.12);
    this.entryLiftRig.beacon
      .setTint(arriving ? 0xf59e0b : entrySpark ? 0xef4444 : 0x7f1d1d)
      .setGlow(arriving ? 0.7 : entrySpark ? 0.55 : 0.1);

    const exitPulse = 0.68 + Math.sin(this.pulseClockSec * 5) * 0.25;
    this.exitLiftRig.padMesh
      .setTint(unlocked ? 0x059669 : 0x1e293b)
      .setGlow(unlocked ? exitPulse : 0.05);
    this.exitLiftRig.beacon
      .setTint(unlocked ? 0x34d399 : 0x334155)
      .setGlow(unlocked ? 1.0 : 0.05);

    const fuseGlow = unlocked ? 0.06 : 0.72 + Math.sin(this.pulseClockSec * 4.5) * 0.2;
    const fuseTint = unlocked ? 0x475569 : 0xfbbf24;
    for (const seg of this.fuseCableMeshes) {
      seg.setTint(fuseTint).setGlow(fuseGlow);
    }

    const exitGlow = unlocked ? 0.75 + Math.sin(this.pulseClockSec * 5.5) * 0.22 : 0.05;
    const exitTint = unlocked ? 0x34d399 : 0x334155;
    for (const seg of this.exitCableMeshes) {
      seg.setTint(exitTint).setGlow(exitGlow);
    }

    for (const trap of gameSession.getTraps()) {
      const rig = this.trapRigs.get(trap.uid);
      if (!rig) continue;
      if (trap.type === 'TRAP_LOOSE_TILE') {
        if (trap.state === 'TELEGRAPH') {
          rig.primary.rotationZ = Math.sin(this.pulseClockSec * 42) * 0.15;
          rig.primary.y = 0.05;
          rig.primary.setTint(0xf59e0b);
        } else if (trap.state === 'TRIGGERED' || trap.state === 'DISABLED') {
          rig.primary.rotationX = 0.35;
          rig.primary.rotationZ = 0;
          rig.primary.y = 0.01;
          rig.primary.setTint(0x475569);
        } else {
          rig.primary.rotationX = 0;
          rig.primary.rotationZ = 0;
          rig.primary.y = 0.025;
          rig.primary.setTint(0x94a3b8);
        }
      } else if (trap.type === 'TRAP_FAKE_VIP') {
        if (trap.state === 'TRIGGERED' || trap.state === 'DISABLED') {
          rig.primary.rotationX = -1.35;
          rig.primary.y = 0.18;
          rig.primary.setAlpha(0.55);
        } else {
          rig.primary.rotationX = 0;
          rig.primary.rotationZ = Math.sin(this.pulseClockSec * 4 + trap.x) * 0.04;
          rig.primary.y = 0.62;
          rig.primary.setAlpha(1);
        }
      } else if (trap.type === 'TRAP_CLOWN_MAT') {
        const active = trap.state === 'ARMED' || trap.state === 'TELEGRAPH';
        rig.secondary?.setScale(1, active ? 1 : 0.35, 1);
      }
    }

    if (this.trapNoiseRingTimerSec > 0) {
      this.trapNoiseRingTimerSec = Math.max(0, this.trapNoiseRingTimerSec - dt);
      const t = 1 - this.trapNoiseRingTimerSec / 0.55;
      const scale = 1 + t * 5.5;
      this.trapNoiseRingMesh.setVisible(true).setScale(scale, 1, scale).setAlpha((1 - t) * 0.45);
      if (this.trapNoiseRingTimerSec <= 0) {
        this.trapNoiseRingMesh.setVisible(false);
      }
    }

    for (const callout of this.calloutPool) {
      if (callout.remainingSec > 0) {
        callout.remainingSec = Math.max(0, callout.remainingSec - dt);
      }
    }

    const entryClosure = arriving ? gameSession.doorClosureRatio : 1;
    const exitClosure = !unlocked
      ? 1
      : state === 'DOOR_CLOSING'
        ? gameSession.doorClosureRatio
        : 0;
    this.syncLiftDoors(this.entryLiftRig, entryClosure);
    this.syncLiftDoors(this.exitLiftRig, exitClosure);

    this.rubblePool.update(dt);
  }

  private syncLiftDoors(rig: LiftRig3D, closureRatio: number): void {
    const clamped = Math.max(0, Math.min(1, closureRatio));
    const offset = 0.75 + (1 - clamped) * 1.15;
    if (rig.horizontal) {
      rig.doorLeft.x = rig.gateCenterX - offset;
      rig.doorLeft.z = rig.gateCenterZ;
      rig.doorRight.x = rig.gateCenterX + offset;
      rig.doorRight.z = rig.gateCenterZ;
    } else {
      rig.doorLeft.x = rig.gateCenterX;
      rig.doorLeft.z = rig.gateCenterZ - offset;
      rig.doorRight.x = rig.gateCenterX;
      rig.doorRight.z = rig.gateCenterZ + offset;
    }
  }

  private projectEdgeIndicator(wx: number, wy: number, wz: number): ProjectedIndicator {
    const world = this.world;
    if (!world) {
      return { x: 360, y: 640, offScreen: false };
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
      return { x: sx, y: sy, offScreen: false };
    }
    const cx = 360;
    const cy = 650;
    const dx = sx - cx;
    const dy = sy - cy;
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
      offScreen: true,
    };
  }

  private drawOverlayAndChevrons(): void {
    const g = this.overlayGraphics;
    g.clear();

    // Diegetic crimson proximity heartbeat border (replaces free start Stalker radar).
    const dread = gameSession.getDreadIntensity();
    if (dread > 0.05) {
      const pulse = 0.55 + Math.abs(Math.sin(this.pulseClockSec * (4 + dread * 5))) * 0.45;
      const alpha = dread * 0.48 * pulse;
      g.lineStyle(22 + dread * 18, 0xe11d48, alpha);
      g.strokeRect(11, 11, 698, 1258);
    }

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

    // Only show brief 2.0s "! CRASH" directional ping on wall smash / lunge roar (no permanent GPS).
    const ping = gameSession.tyrant.getLastLoudPing();
    if (ping) {
      const pProj = this.projectEdgeIndicator(ping.x, 1.2, ping.z);
      if (pProj.offScreen) {
        g.fillStyle(0xe11d48, 0.9);
        g.fillCircle(pProj.x, pProj.y, 16);
        this.loudPingLabel
          .setText('! CRASH')
          .setPosition(pProj.x, pProj.y + 28)
          .setVisible(true);
      } else {
        this.loudPingLabel.setVisible(false);
      }
    } else {
      this.loudPingLabel.setVisible(false);
    }

    // Primary objective chevron (yellow FUSE before pull, green EXIT LIFT after pull).
    const bp = gameSession.getBlueprint();
    const objPos = gameSession.isFuseUnlocked() ? bp.exitLift.spawn : bp.fusePos;
    const oProj = this.projectEdgeIndicator(objPos.x, 1.1, objPos.z);
    if (oProj.offScreen) {
      const color = gameSession.isFuseUnlocked() ? 0x34d399 : 0xfbbf24;
      g.fillStyle(color, 0.95);
      g.fillCircle(oProj.x, oProj.y, 12);
      this.objectiveChevronLabel
        .setText(gameSession.isFuseUnlocked() ? 'EXIT LIFT' : 'FUSE')
        .setBackgroundColor(gameSession.isFuseUnlocked() ? '#34D399' : '#FBBF24')
        .setPosition(oProj.x, oProj.y - 24)
        .setVisible(true);
    } else {
      this.objectiveChevronLabel.setVisible(false);
    }

    const world = this.world;
    for (const callout of this.calloutPool) {
      if (callout.remainingSec > 0 && world) {
        const elapsed = callout.totalSec - callout.remainingSec;
        const p = world.camera.project(callout.wx, callout.wy + elapsed * 1.1, callout.wz);
        if (p.z > 0) {
          callout.label
            .setPosition(Phaser.Math.Clamp(p.x, 80, 640), Phaser.Math.Clamp(p.y, 140, 1140))
            .setAlpha(Math.min(1, callout.remainingSec / 0.35))
            .setVisible(true);
        } else {
          callout.label.setVisible(false);
        }
      } else {
        callout.label.setVisible(false);
      }
    }

    // Crawlers get a pulsing rescue marker while they remain recoverable.
    const hasCrawler = gameSession.getCrawlingNpcs().length > 0;
    this.holdItLabel
      .setVisible(hasCrawler)
      .setAlpha(hasCrawler ? 0.72 + Math.abs(Math.sin(this.pulseClockSec * 6)) * 0.28 : 0);

    // Golden Radar (UPG_WINCH_RADAR >= 1 highlights Golden VIP / Vaults only).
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
      return;
    }
    if (this.scene.isActive('ShopScene') || platformService.isPaused()) {
      return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      eventBus.emit('DASH_REQUESTED');
    } else if (event.key === 'q' || event.key === 'Q') {
      event.preventDefault();
      eventBus.emit('DECOY_REQUESTED');
    } else if (event.key === 'f' || event.key === 'F' || event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      eventBus.emit('DROP_MIMIC_REQUESTED');
    } else if (event.key === 'e' || event.key === 'E' || event.key === 'Enter') {
      event.preventDefault();
      if (gameSession.canCloseDoor()) {
        eventBus.emit('CLOSE_DOOR_REQUESTED');
      } else if (gameSession.findNearestOpenSecDoor()) {
        eventBus.emit('SLAM_DOOR_REQUESTED');
      } else {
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

  private spawnCallout(
    text: string,
    wx: number,
    wy: number,
    wz: number,
    color = '#FEF08A',
    backgroundColor = '#0F172A',
  ): void {
    let slot = this.calloutPool[0];
    for (const item of this.calloutPool) {
      if (item.remainingSec <= 0) {
        slot = item;
        break;
      }
      if (slot && item.remainingSec < slot.remainingSec) {
        slot = item;
      }
    }
    if (!slot) return;
    slot.wx = wx;
    slot.wy = wy;
    slot.wz = wz;
    slot.totalSec = 1.1;
    slot.remainingSec = 1.1;
    slot.label.setText(text).setColor(color).setBackgroundColor(backgroundColor);
  }

  private bindEvents(): void {
    this.unsubs.push(
      eventBus.on('CLOSE_DOOR_REQUESTED', () => {
        if (gameSession.triggerCloseDoor()) {
          audioService.playSfx('door_slide');
          eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
        } else if (gameSession.findNearestOpenSecDoor()) {
          gameSession.triggerSlamNearestSecDoor();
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
      eventBus.on('SLAM_DOOR_REQUESTED', () => {
        gameSession.triggerSlamNearestSecDoor();
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('DASH_REQUESTED', () => {
        gameSession.triggerDash();
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('DECOY_REQUESTED', () => {
        gameSession.triggerDecoy();
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('DROP_MIMIC_REQUESTED', () => {
        gameSession.requestDropMimic();
        eventBus.emit('HUD_SNAPSHOT', buildHudSnapshot());
      }),
    );

    this.unsubs.push(
      eventBus.on('TRAP_TRIGGERED', ({ type, x, z, callout }) => {
        this.spawnCallout(callout, x, 1.5, z, '#FEF08A', '#450A0A');
        if (type === 'TRAP_CLOWN_MAT') {
          this.trapNoiseRingMesh.setPosition(x, 0.026, z).setScale(1, 1, 1).setVisible(true);
          this.trapNoiseRingTimerSec = 0.55;
        } else if (type === 'TRAP_SOAP_SLIDE') {
          this.shardEmitter?.explode(16, x, 0.35, z);
        } else if (type === 'TRAP_FAKE_VIP') {
          this.rubblePool?.spawnBurst(x, z, 6);
          this.dustEmitter?.explode(14, x, 0.6, z);
        }
      }),
    );

    this.unsubs.push(
      eventBus.on('TRAP_COUNTERED', ({ type, x, z, bonusCoins }) => {
        const label = bonusCoins > 0 ? `NICE TRY! +${bonusCoins}c` : 'NICE TRY!';
        this.spawnCallout(label, x, 1.6, z, '#A7F3D0', '#064E3B');
        if (type === 'TRAP_FAKE_VIP') {
          this.rubblePool?.spawnBurst(x, z, 6);
          this.dustEmitter?.explode(14, x, 0.6, z);
        }
      }),
    );

    this.unsubs.push(
      eventBus.on('MIMIC_EXPOSED', ({ x, z, bonusCoins }) => {
        this.spawnCallout(`EXPOSED! +${bonusCoins}c`, x, 1.8, z, '#F5D0FE', '#4A044E');
        this.shardEmitter?.explode(18, x, 1.2, z);
      }),
    );

    this.unsubs.push(
      eventBus.on('EXIT_LIFT_UNLOCKED', ({ x, z }) => {
        this.shardEmitter?.explode(20, x, 1.0, z);
      }),
    );

    this.unsubs.push(
      eventBus.on('POWER_OUTAGE_TRIGGERED', () => {
        this.applyPowerOutageLighting(true);
      }),
    );

    this.unsubs.push(
      eventBus.on('SEC_DOOR_SLAMMED', ({ col, row }) => {
        const mesh = this.destructibleMeshes.get(`${col},${row}`);
        if (mesh) {
          mesh.setSize(0.96, 1.3, 0.96);
          mesh.y = 0.65;
          mesh.setTint(0xf59e0b);
        }
      }),
    );

    this.unsubs.push(
      eventBus.on('WALL_TELEGRAPH_BEAT', ({ col, row, beat, tile }) => {
        const mesh = this.destructibleMeshes.get(`${col},${row}`);
        if (mesh && tile === 'DRYWALL') {
          mesh.setTexture('tex_crack');
          mesh.setTint(beat === 2 ? 0xfda4af : 0xfb7185);
        } else if (mesh && tile === 'GLASS_WALL') {
          mesh.setTint(0xe0f2fe);
        }
        const emitter = tile === 'GLASS_WALL' ? this.shardEmitter : this.dustEmitter;
        emitter?.explode(beat === 2 ? 12 : 7, col + 0.5, 0.75, row + 0.5);
      }),
    );

    this.unsubs.push(
      eventBus.on('WALL_BREACHED', ({ col, row, x, z, prevTile }) => {
        const mesh = this.destructibleMeshes.get(`${col},${row}`);
        if (mesh) {
          mesh.setVisible(false);
          this.destructibleMeshes.delete(`${col},${row}`);
        }
        this.world?.addBox(x, 0.04, z, 0.92, 0.08, 0.92).setTint(prevTile === 'GLASS_WALL' ? 0x38bdf8 : 0x64748b);
        const emitter = prevTile === 'GLASS_WALL' ? this.shardEmitter : this.dustEmitter;
        emitter?.explode(24, x, 0.8, z);
        this.rubblePool?.spawnBurst(x, z, 8);
      }),
    );

    this.unsubs.push(
      eventBus.on('DECOY_PING', ({ x, z }) => {
        this.shardEmitter?.explode(8, x, 0.55, z);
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
