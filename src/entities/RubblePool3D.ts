import * as Phaser from 'phaser';

interface RubbleChunk {
  mesh: Phaser.GameObjects.Mesh3D;
  active: boolean;
  lifeSec: number;
  maxLifeSec: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
}

export class RubblePool3D {
  private readonly chunks: RubbleChunk[] = [];

  constructor(world: Phaser.GameObjects.World3D, maxCount = 24) {
    const count = Math.max(8, Math.min(24, maxCount));
    for (let i = 0; i < count; i++) {
      const mesh = world
        .addBox(0, -10, 0, 0.22, 0.18, 0.2)
        .setTint(i % 3 === 0 ? 0x94a3b8 : 0x475569)
        .setVisible(false);
      this.chunks.push({
        mesh,
        active: false,
        lifeSec: 0,
        maxLifeSec: 0.75,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        rz: 0,
      });
    }
  }

  public spawnBurst(x: number, z: number, count = 8): void {
    let spawned = 0;
    for (const chunk of this.chunks) {
      if (chunk.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 2.8;
      chunk.active = true;
      chunk.lifeSec = 0;
      chunk.maxLifeSec = 0.65 + Math.random() * 0.28;
      chunk.vx = Math.cos(angle) * speed;
      chunk.vy = 2.6 + Math.random() * 2.5;
      chunk.vz = Math.sin(angle) * speed;
      chunk.rx = (Math.random() - 0.5) * 9;
      chunk.rz = (Math.random() - 0.5) * 9;
      chunk.mesh
        .setPosition(x + (Math.random() - 0.5) * 0.3, 0.55 + Math.random() * 0.45, z + (Math.random() - 0.5) * 0.3)
        .setRotation(Math.random(), Math.random(), Math.random())
        .setVisible(true);
      spawned += 1;
      if (spawned >= count) {
        break;
      }
    }
  }

  public update(dt: number): void {
    if (dt <= 0) {
      return;
    }
    for (const chunk of this.chunks) {
      if (!chunk.active) continue;
      chunk.lifeSec += dt;
      if (chunk.lifeSec >= chunk.maxLifeSec) {
        chunk.active = false;
        chunk.mesh.setVisible(false);
        continue;
      }
      chunk.vy -= 12.5 * dt;
      chunk.mesh.x += chunk.vx * dt;
      chunk.mesh.y += chunk.vy * dt;
      chunk.mesh.z += chunk.vz * dt;
      if (chunk.mesh.y < 0.09) {
        chunk.mesh.y = 0.09;
        chunk.vy *= -0.3;
        chunk.vx *= 0.68;
        chunk.vz *= 0.68;
      }
      chunk.mesh.rotationX += chunk.rx * dt;
      chunk.mesh.rotationZ += chunk.rz * dt;
    }
  }

  public hideAll(): void {
    for (const chunk of this.chunks) {
      chunk.active = false;
      chunk.mesh.setVisible(false);
    }
  }
}
