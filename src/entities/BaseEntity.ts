import * as Phaser from 'phaser';

export abstract class BaseEntity extends Phaser.GameObjects.Container {
  public uid = -1;
  protected isPooledActive = false;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0);
    this.setActive(false).setVisible(false);
    scene.add.existing(this);
  }

  public isInUse(): boolean {
    return this.isPooledActive;
  }

  public release(): void {
    this.uid = -1;
    this.isPooledActive = false;
    this.setActive(false).setVisible(false);
  }

  public syncProjection(x: number, y: number, scale: number): void {
    this.setPosition(x, y);
    this.setScale(scale);
    // Depth stays strictly inside Layer 2 (100..599) sorted by corridor progress.
    this.setDepth(100 + Math.floor(Math.max(0, Math.min(1, (scale - 0.25) / 0.75)) * 450));
  }
}
