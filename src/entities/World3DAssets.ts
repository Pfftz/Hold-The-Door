import * as Phaser from 'phaser';
import type { StackedNpc } from '../systems/ShoulderStackSystem';

export interface PlayerRig3D {
  root: Phaser.GameObjects.Mesh3D;
  body: Phaser.GameObjects.Mesh3D;
  stackAnchor: Phaser.GameObjects.Mesh3D;
  stackSlots: Phaser.GameObjects.Mesh3D[];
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

  return { root, body, stackAnchor, stackSlots: [] };
}

export function syncPlayerStackVisuals(
  world: Phaser.GameObjects.World3D,
  rig: PlayerRig3D,
  stack: readonly StackedNpc[],
): void {
  while (rig.stackSlots.length > stack.length) {
    const removed = rig.stackSlots.pop();
    removed?.destroy();
  }

  for (let i = 0; i < stack.length; i++) {
    const npc = stack[i];
    if (!npc) continue;
    const color = parseColor(npc.colorHex);
    let slot = rig.stackSlots[i];
    if (!slot) {
      slot = world.addContainer(0, i * 0.52, 0);
      const miniBody = world.addBox(0, 0.22, 0, 0.44, 0.38, 0.34).setTint(color);
      const miniHead = world.addSphere(0, 0.48, 0, 0.16, undefined, undefined, 8).setTint(0xf8fafc);
      if (npc.isGolden) {
        miniBody.setLighting(false).setGlow(0.65);
      }
      slot.add([miniBody, miniHead]);
      rig.stackAnchor.add(slot);
      rig.stackSlots.push(slot);
    } else {
      const firstChild = slot.children[0];
      if (firstChild) {
        firstChild.setTint(color);
        firstChild.setLighting(!npc.isGolden).setGlow(npc.isGolden ? 0.65 : 0);
      }
      slot.setPosition(0, i * 0.52, 0);
    }
  }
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
