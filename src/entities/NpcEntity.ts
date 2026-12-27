import * as Phaser from 'phaser';
import type { ActiveEntity } from '../systems/FloorStateMachine';
import { BaseEntity } from './BaseEntity';

export class NpcEntity extends BaseEntity {
  private readonly bodyRect: Phaser.GameObjects.Rectangle;
  private readonly headCircle: Phaser.GameObjects.Arc;
  private readonly emblem: Phaser.GameObjects.Text;
  private readonly roleTag: Phaser.GameObjects.Text;
  private readonly shieldRing: Phaser.GameObjects.Arc;

  constructor(scene: Phaser.Scene) {
    super(scene);

    this.shieldRing = scene.add
      .arc(0, -76, 62, 0, 360, false)
      .setStrokeStyle(4, 0x38bdf8, 0.85)
      .setVisible(false);

    this.bodyRect = scene.add
      .rectangle(0, -50, 74, 100, 0x0c4a6e)
      .setStrokeStyle(4, 0x38bdf8)
      .setRounded(10);

    this.headCircle = scene.add
      .arc(0, -118, 24, 0, 360, false, 0xf8fafc)
      .setStrokeStyle(3, 0x38bdf8);

    this.emblem = scene.add
      .text(0, -64, 'NPC', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#F8FAFC',
        align: 'center',
      })
      .setOrigin(0.5);

    this.roleTag = scene.add
      .text(0, -30, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#E0F2FE',
        align: 'center',
      })
      .setOrigin(0.5);

    this.add([this.shieldRing, this.bodyRect, this.headCircle, this.emblem, this.roleTag]);
  }

  public syncFromState(entity: ActiveEntity, hasShield: boolean): void {
    this.uid = entity.uid;
    this.isPooledActive = true;
    this.setActive(true).setVisible(true);

    if (entity.role === 'NPC_Ammo') {
      this.bodyRect.setFillStyle(0x064e3b).setStrokeStyle(4, 0x34d399);
      this.headCircle.setFillStyle(0xecfdf5).setStrokeStyle(3, 0x34d399);
      this.emblem.setText('+10');
      this.roleTag.setText('AMMO').setColor('#D1FAE5');
    } else if (entity.role === 'NPC_Treasure') {
      this.bodyRect.setFillStyle(0x451a03).setStrokeStyle(5, 0xfbbf24);
      this.headCircle.setFillStyle(0xfef3c7).setStrokeStyle(3, 0xfbbf24);
      this.emblem.setText('INF');
      this.roleTag.setText('CHEST').setColor('#FDE68A');
    } else {
      this.bodyRect.setFillStyle(0x0c4a6e).setStrokeStyle(4, 0x38bdf8);
      this.headCircle.setFillStyle(0xf8fafc).setStrokeStyle(3, 0x38bdf8);
      this.emblem.setText('NPC');
      this.roleTag.setText('+15c').setColor('#E0F2FE');
    }

    this.shieldRing.setVisible(hasShield);
  }
}
