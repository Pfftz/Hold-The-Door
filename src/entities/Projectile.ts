import * as Phaser from 'phaser';

export class Projectile extends Phaser.GameObjects.Container {
  private readonly shape: Phaser.GameObjects.Rectangle;
  private startX = 0;
  private startY = 0;
  private targetX = 0;
  private targetY = 0;
  private elapsedSec = 0;
  private durationSec = 0.2;
  private inUse = false;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0);
    this.shape = scene.add
      .rectangle(0, 0, 14, 28, 0xfbbf24)
      .setStrokeStyle(2, 0x090b10)
      .setRounded(6);
    this.add(this.shape);
    this.setDepth(580);
    this.setActive(false).setVisible(false);
    scene.add.existing(this);
  }

  public isInUse(): boolean {
    return this.inUse;
  }

  public fire(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    speedPxPerSec: number,
    isSpread: boolean,
  ): void {
    this.startX = startX;
    this.startY = startY;
    this.targetX = targetX;
    this.targetY = targetY;
    const dist = Math.hypot(targetX - startX, targetY - startY);
    this.durationSec = Math.max(0.06, Math.min(0.28, dist / Math.max(400, speedPxPerSec)));
    this.elapsedSec = 0;
    this.inUse = true;

    this.shape
      .setSize(isSpread ? 16 : 12, isSpread ? 26 : 30)
      .setFillStyle(isSpread ? 0x38bdf8 : 0xfbbf24)
      .setStrokeStyle(2, 0x090b10);

    const angle = Math.atan2(targetY - startY, targetX - startX) + Phaser.Math.PI_OVER_2;
    this.setRotation(angle);
    this.setPosition(startX, startY).setActive(true).setVisible(true);
  }

  public step(deltaSec: number): boolean {
    if (!this.inUse) {
      return false;
    }
    this.elapsedSec += deltaSec;
    const t = Math.min(1, this.elapsedSec / this.durationSec);
    this.setPosition(
      this.startX + (this.targetX - this.startX) * t,
      this.startY + (this.targetY - this.startY) * t,
    );
    if (t >= 1) {
      this.inUse = false;
      this.setActive(false).setVisible(false);
      return true;
    }
    return false;
  }
}
