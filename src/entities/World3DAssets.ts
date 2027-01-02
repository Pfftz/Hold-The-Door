import * as Phaser from 'phaser';
import type { StackedNpc } from '../systems/ShoulderStackSystem';
import type { FloorTrapSpawn, LiftEdge, LiftSpec, TrapType } from '../types/schema';

export interface PlayerRig3D {
  root: Phaser.GameObjects.Mesh3D;
  body: Phaser.GameObjects.Mesh3D;
  stackAnchor: Phaser.GameObjects.Mesh3D;
  stackSlots: Phaser.GameObjects.Mesh3D[];
  mimicMarkers: Phaser.GameObjects.Mesh3D[];
}

export interface TrapRig3D {
  uid: string;
  type: TrapType;
  root: Phaser.GameObjects.Mesh3D;
  primary: Phaser.GameObjects.Mesh3D;
  secondary?: Phaser.GameObjects.Mesh3D;
}

export interface LiftRig3D {
  edge: LiftEdge;
  padMesh: Phaser.GameObjects.Mesh3D;
  doorLeft: Phaser.GameObjects.Mesh3D;
  doorRight: Phaser.GameObjects.Mesh3D;
  beacon: Phaser.GameObjects.Mesh3D;
  frameHeader: Phaser.GameObjects.Mesh3D;
  gateCenterX: number;
  gateCenterZ: number;
  horizontal: boolean;
}

export interface TyrantRig3D {
  root: Phaser.GameObjects.Mesh3D;
  leftEye: Phaser.GameObjects.Mesh3D;
  rightEye: Phaser.GameObjects.Mesh3D;
}

export interface FuseRig3D {
  root: Phaser.GameObjects.Mesh3D;
  core: Phaser.GameObjects.Mesh3D;
}

export interface DecoyRig3D {
  root: Phaser.GameObjects.Mesh3D;
  strobe: Phaser.GameObjects.Mesh3D;
}

export interface CrawlingNpcRig3D {
  root: Phaser.GameObjects.Mesh3D;
  marker: Phaser.GameObjects.Mesh3D;
}

export function ensureDioramaTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('tex_particle_dot')) {
    const tex = scene.textures.createCanvas('tex_particle_dot', 32, 32);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.6, 'rgba(255,255,255,0.65)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_floor_slate')) {
    const tex = scene.textures.createCanvas('tex_floor_slate', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#1E2533';
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = '#2B364A';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 62, 62);
      ctx.fillStyle = '#242D3E';
      ctx.fillRect(6, 6, 52, 52);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_drywall')) {
    const tex = scene.textures.createCanvas('tex_drywall', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32, 0);
      ctx.lineTo(32, 64);
      ctx.stroke();
      ctx.fillStyle = '#B45309';
      ctx.fillRect(0, 54, 64, 10);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_crack')) {
    const tex = scene.textures.createCanvas('tex_crack', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(8, 10);
      ctx.lineTo(30, 28);
      ctx.lineTo(24, 46);
      ctx.lineTo(44, 60);
      ctx.moveTo(54, 12);
      ctx.lineTo(30, 28);
      ctx.lineTo(52, 42);
      ctx.stroke();
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_desk')) {
    const tex = scene.textures.createCanvas('tex_desk', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#78350F';
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 60, 60);
      // Light center arrow stripe marks vaultable barriers clearly.
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(24, 12, 16, 40);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_sec_door')) {
    const tex = scene.textures.createCanvas('tex_sec_door', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#F59E0B';
      for (let i = -32; i < 96; i += 16) {
        ctx.fillRect(i, 48, 8, 16);
      }
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 60, 60);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_trap_loose')) {
    const tex = scene.textures.createCanvas('tex_trap_loose', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4;
      ctx.strokeRect(3, 3, 58, 58);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, 14);
      ctx.lineTo(32, 30);
      ctx.lineTo(24, 52);
      ctx.moveTo(52, 16);
      ctx.lineTo(32, 30);
      ctx.stroke();
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_trap_clown')) {
    const tex = scene.textures.createCanvas('tex_trap_clown', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#E11D48' : '#FACC15';
          ctx.fillRect(x * 16, y * 16, 16, 16);
        }
      }
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, 60, 60);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_trap_soap')) {
    const tex = scene.textures.createCanvas('tex_trap_soap', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(165,243,252,0.95)');
      grad.addColorStop(0.65, 'rgba(34,211,238,0.75)');
      grad.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(22, 22, 5, 0, Math.PI * 2);
      ctx.arc(44, 38, 4, 0, Math.PI * 2);
      ctx.fill();
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_trap_fake_vip')) {
    const tex = scene.textures.createCanvas('tex_trap_fake_vip', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#D97706';
      ctx.fillRect(8, 6, 48, 52);
      ctx.fillStyle = '#FDE047';
      ctx.fillRect(14, 12, 36, 40);
      ctx.fillStyle = '#78350F';
      ctx.fillRect(20, 22, 8, 8);
      ctx.fillRect(36, 22, 8, 8);
      ctx.fillRect(22, 38, 20, 4);
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 6, 48, 52);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_hazard_fire')) {
    const tex = scene.textures.createCanvas('tex_hazard_fire', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, '#FEF08A');
      grad.addColorStop(0.5, '#F97316');
      grad.addColorStop(1, 'rgba(225,29,72,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      tex.refresh();
    }
  }

  if (!scene.textures.exists('tex_hazard_steam')) {
    const tex = scene.textures.createCanvas('tex_hazard_steam', 64, 64);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(241,245,249,0.9)');
      grad.addColorStop(0.6, 'rgba(148,163,184,0.5)');
      grad.addColorStop(1, 'rgba(148,163,184,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      tex.refresh();
    }
  }
}

function parseColor(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

export function createPlayerRig(world: Phaser.GameObjects.World3D): PlayerRig3D {
  const root = world.addContainer(0, 0, 0);

  const legs = world.addBox(0, 0.24, 0, 0.42, 0.48, 0.34).setTint(0x1e293b);
  const body = world.addBox(0, 0.72, 0, 0.56, 0.56, 0.42).setTint(0x38bdf8);
  const pack = world.addBox(0, 0.74, -0.26, 0.42, 0.44, 0.16).setTint(0x0f172a);
  const head = world.addSphere(0, 1.18, 0, 0.24, undefined, undefined, 10).setTint(0xf8fafc);
  const visor = world
    .addBox(0, 1.19, 0.2, 0.34, 0.14, 0.08)
    .setTint(0x22d3ee)
    .setLighting(false)
    .setGlow(0.75);

  const stackAnchor = world.addContainer(0, 1.48, -0.1);
  root.add([legs, body, pack, head, visor, stackAnchor]);

  return { root, body, stackAnchor, stackSlots: [], mimicMarkers: [] };
}

export function syncPlayerStackVisuals(
  world: Phaser.GameObjects.World3D,
  rig: PlayerRig3D,
  stack: readonly StackedNpc[],
  mimicRevealed = false,
  pulseClockSec = 0,
): void {
  while (rig.stackSlots.length > stack.length) {
    const removed = rig.stackSlots.pop();
    removed?.destroy();
    rig.mimicMarkers.pop();
  }

  for (let i = 0; i < stack.length; i++) {
    const npc = stack[i];
    if (!npc) continue;
    const isTopMimic = mimicRevealed && i === stack.length - 1 && npc.isMimic;
    const glitchFlip = Math.floor(pulseClockSec * 14) % 2 === 0;
    const color = isTopMimic ? (glitchFlip ? 0xd946ef : 0xe11d48) : parseColor(npc.colorHex);
    let slot = rig.stackSlots[i];
    let marker = rig.mimicMarkers[i];
    if (!slot) {
      slot = world.addContainer(0, i * 0.52, 0);
      const miniBody = world.addBox(0, 0.22, 0, 0.44, 0.38, 0.34).setTint(color);
      const miniHead = world.addSphere(0, 0.48, 0, 0.16, undefined, undefined, 8).setTint(0xf8fafc);
      marker = world
        .addBox(0, 0.82, 0, 0.12, 0.26, 0.12)
        .setTint(0xf43f5e)
        .setLighting(false)
        .setGlow(1.0)
        .setVisible(false);
      if (npc.isGolden) {
        miniBody.setLighting(false).setGlow(0.65);
      }
      slot.add([miniBody, miniHead, marker]);
      rig.stackAnchor.add(slot);
      rig.stackSlots.push(slot);
      rig.mimicMarkers.push(marker);
    } else {
      const firstChild = slot.children[0];
      if (firstChild) {
        firstChild.setTint(color);
        firstChild.setLighting(!(npc.isGolden || isTopMimic)).setGlow(isTopMimic ? 0.95 : npc.isGolden ? 0.65 : 0);
      }
      slot.setPosition(isTopMimic ? Math.sin(pulseClockSec * 28) * 0.11 : 0, i * 0.52, 0);
      slot.rotationZ = isTopMimic ? Math.sin(pulseClockSec * 24) * 0.26 : 0;
      marker?.setVisible(isTopMimic);
    }
  }
}

export function createTrapRig3D(
  world: Phaser.GameObjects.World3D,
  trap: FloorTrapSpawn,
): TrapRig3D {
  const root = world.addContainer(trap.x, 0, trap.z);

  if (trap.type === 'TRAP_LOOSE_TILE') {
    const primary = world
      .addBox(0, 0.025, 0, 0.88, 0.05, 0.88, 'tex_trap_loose')
      .setTint(0x94a3b8);
    root.add(primary);
    return { uid: trap.uid, type: trap.type, root, primary };
  }

  if (trap.type === 'TRAP_CLOWN_MAT') {
    const primary = world
      .addPlane(0, 0.025, 0, 0.92, 0.92, 'tex_trap_clown')
      .setDoubleSided();
    const secondary = world
      .addCylinder(0, 0.065, 0, 0.16, 0.08, undefined, undefined, 10)
      .setTint(0xf43f5e)
      .setLighting(false)
      .setGlow(0.45);
    root.add([primary, secondary]);
    return { uid: trap.uid, type: trap.type, root, primary, secondary };
  }

  if (trap.type === 'TRAP_SOAP_SLIDE') {
    const primary = world
      .addPlane(0, 0.024, 0, 1.05, 1.05, 'tex_trap_soap')
      .setTransparent()
      .setAlpha(0.88)
      .setDoubleSided()
      .setLighting(false);
    const secondary = world
      .addCone(0.32, 0.18, -0.32, 0.14, 0.32, undefined, undefined, 8)
      .setTint(0xfacc15);
    root.add([primary, secondary]);
    return { uid: trap.uid, type: trap.type, root, primary, secondary };
  }

  // TRAP_FAKE_VIP: flat cardboard Golden VIP cutout on a tiny spring base.
  const secondary = world
    .addCylinder(0, 0.08, 0, 0.16, 0.14, undefined, undefined, 8)
    .setTint(0x64748b);
  const primary = world
    .addBox(0, 0.62, 0, 0.58, 0.94, 0.07, 'tex_trap_fake_vip')
    .setLighting(false)
    .setGlow(0.45);
  root.add([secondary, primary]);
  return { uid: trap.uid, type: trap.type, root, primary, secondary };
}

export function createLiftRig3D(
  world: Phaser.GameObjects.World3D,
  lift: LiftSpec,
  isEntry: boolean,
): LiftRig3D {
  const horizontal = lift.edge === 'N' || lift.edge === 'S';
  let sumX = 0;
  let sumZ = 0;
  for (const p of lift.padTiles) {
    sumX += p.col + 0.5;
    sumZ += p.row + 0.5;
  }
  const count = Math.max(1, lift.padTiles.length);
  const padX = sumX / count;
  const padZ = sumZ / count;
  const padW = horizontal ? 2.9 : 1.9;
  const padD = horizontal ? 1.9 : 2.9;

  const padMesh = world
    .addPlane(padX, 0.025, padZ, padW, padD)
    .setTint(isEntry ? 0xd97706 : 0x1e293b)
    .setLighting(false)
    .setGlow(isEntry ? 0.35 : 0.05);

  let gSumX = 0;
  let gSumZ = 0;
  for (const g of lift.doorGateTiles) {
    gSumX += g.col + 0.5;
    gSumZ += g.row + 0.5;
  }
  const gCount = Math.max(1, lift.doorGateTiles.length);
  const gateCenterX = gSumX / gCount;
  const gateCenterZ = gSumZ / gCount;

  const leafW = horizontal ? 1.48 : 0.22;
  const leafD = horizontal ? 0.22 : 1.48;
  const doorLeft = world
    .addBox(gateCenterX, 0.9, gateCenterZ, leafW, 1.8, leafD)
    .setTint(isEntry ? 0x92400e : 0x475569);
  const doorRight = world
    .addBox(gateCenterX, 0.9, gateCenterZ, leafW, 1.8, leafD)
    .setTint(isEntry ? 0x92400e : 0x475569);

  const headerW = horizontal ? 3.2 : 0.38;
  const headerD = horizontal ? 0.38 : 3.2;
  const frameHeader = world
    .addBox(gateCenterX, 1.92, gateCenterZ, headerW, 0.24, headerD)
    .setTint(0x1e293b);

  const beacon = world
    .addBox(gateCenterX, 2.14, gateCenterZ, 0.44, 0.18, 0.44)
    .setTint(isEntry ? 0xf59e0b : 0x334155)
    .setLighting(false)
    .setGlow(isEntry ? 0.65 : 0.05);

  return {
    edge: lift.edge,
    padMesh,
    doorLeft,
    doorRight,
    beacon,
    frameHeader,
    gateCenterX,
    gateCenterZ,
    horizontal,
  };
}

export function createNpcRig(
  world: Phaser.GameObjects.World3D,
  entityId: string,
  colorHex: string,
  isGolden: boolean,
): Phaser.GameObjects.Mesh3D {
  const root = world.addContainer(0, 0, 0);
  const color = parseColor(colorHex);

  if (entityId === 'NPC_BAL_01') {
    const skirt = world.addCone(0, 0.38, 0, 0.4, 0.54, undefined, undefined, 10).setTint(color);
    const torso = world.addCylinder(0, 0.72, 0, 0.18, 0.36, undefined, undefined, 8).setTint(0xf8fafc);
    const head = world.addSphere(0, 1.05, 0, 0.2, undefined, undefined, 8).setTint(color);
    root.add([skirt, torso, head]);
  } else if (entityId === 'NPC_TUNG_01') {
    const trunk = world.addCylinder(0, 0.56, 0, 0.26, 1.08, undefined, undefined, 10).setTint(color);
    const eyeL = world.addBox(-0.1, 0.86, 0.24, 0.1, 0.1, 0.05).setTint(0xf8fafc).setLighting(false);
    const eyeR = world.addBox(0.1, 0.86, 0.24, 0.1, 0.1, 0.05).setTint(0xf8fafc).setLighting(false);
    root.add([trunk, eyeL, eyeR]);
  } else {
    const base = world.addBox(0, 0.48, 0, 0.54, 0.92, 0.44).setTint(color);
    const crown = world.addCone(0, 1.18, 0, 0.26, 0.36, undefined, undefined, 6).setTint(0xfde68a);
    if (isGolden) {
      base.setLighting(false).setGlow(0.8);
      crown.setLighting(false).setGlow(1.0);
    }
    root.add([base, crown]);
  }

  return root;
}

export function createCrawlingNpcRig(
  world: Phaser.GameObjects.World3D,
  entityId: string,
  colorHex: string,
  isGolden: boolean,
): CrawlingNpcRig3D {
  const root = createNpcRig(world, entityId, colorHex, isGolden);
  root.rotationZ = -0.95;
  const marker = world
    .addBox(0, 0.12, 0, 1.05, 0.24, 0.08)
    .setTint(0xffe600)
    .setLighting(false);
  root.add(marker);
  return { root, marker };
}

export function createVaultChestRig(world: Phaser.GameObjects.World3D): Phaser.GameObjects.Mesh3D {
  const root = world.addContainer(0, 0, 0);
  const body = world.addBox(0, 0.32, 0, 0.78, 0.56, 0.58).setTint(0xb45309);
  const band = world
    .addBox(0, 0.52, 0, 0.84, 0.12, 0.64)
    .setTint(0xfbbf24)
    .setLighting(false)
    .setGlow(0.75);
  root.add([body, band]);
  return root;
}

export function createFuseRig(world: Phaser.GameObjects.World3D): FuseRig3D {
  const root = world.addContainer(0, 0, 0);
  const pedestal = world.addBox(0, 0.45, 0, 0.68, 0.9, 0.68).setTint(0x334155);
  const core = world
    .addCylinder(0, 1.18, 0, 0.26, 0.56, undefined, undefined, 10)
    .setTint(0xfbbf24)
    .setLighting(false)
    .setGlow(1.0);
  root.add([pedestal, core]);
  return { root, core };
}

export function createDecoyRig(world: Phaser.GameObjects.World3D): DecoyRig3D {
  const root = world.addContainer(0, 0, 0).setVisible(false);
  const box = world.addBox(0, 0.24, 0, 0.52, 0.38, 0.36).setTint(0xf97316);
  const strobe = world
    .addSphere(0, 0.56, 0, 0.16, undefined, undefined, 8)
    .setTint(0x22d3ee)
    .setLighting(false)
    .setGlow(1.0);
  root.add([box, strobe]);
  return { root, strobe };
}

export function createTyrantRig(world: Phaser.GameObjects.World3D): TyrantRig3D {
  const root = world.addContainer(0, 0, 0);
  const coat = world.addBox(0, 0.68, 0, 0.92, 1.36, 0.74).setTint(0x111318);
  const shoulders = world.addBox(0, 1.28, 0, 1.22, 0.46, 0.64).setTint(0x181c24);
  const head = world.addBox(0, 1.72, 0.04, 0.52, 0.48, 0.46).setTint(0x111318);
  const leftEye = world
    .addBox(-0.12, 1.75, 0.29, 0.14, 0.09, 0.05)
    .setTint(0x22d3ee)
    .setLighting(false)
    .setGlow(1.0);
  const rightEye = world
    .addBox(0.12, 1.75, 0.29, 0.14, 0.09, 0.05)
    .setTint(0x22d3ee)
    .setLighting(false)
    .setGlow(1.0);

  root.add([coat, shoulders, head, leftEye, rightEye]);
  return { root, leftEye, rightEye };
}
