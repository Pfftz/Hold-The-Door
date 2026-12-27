import * as Phaser from 'phaser';
import type { ActiveEntity } from '../systems/FloorStateMachine';
import { BaseEntity } from './BaseEntity';

export class MonsterEntity extends BaseEntity {
  private readonly bodyRect: Phaser.GameObjects.Rectangle;
  private readonly leftHorn: Phaser.GameObjects.Triangle;
  private readonly rightHorn: Phaser.GameObjects.Triangle;
  private readonly headShape: Phaser.GameObjects.Arc;
  private readonly nameTag: Phaser.GameObjects.Text;
  private readonly tellBadgeBg: Phaser.GameObjects.Rectangle;
  private readonly tellBadgeText: Phaser.GameObjects.Text;
  private readonly hpBg: Phaser.GameObjects.Rectangle;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly immuneBadge: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    super(scene);

    this.leftHorn = scene.add.triangle(-26, -138, 0, 26, 12, 0, 24, 26, 0xe11d48);
    this.rightHorn = scene.add.triangle(26, -138, 0, 26, 12, 0, 24, 26, 0xe11d48);

    this.bodyRect = scene.add
      .rectangle(0, -56, 86, 112, 0x4c0519)
      .setStrokeStyle(4, 0xfb7185)
      .setRounded(8);

    this.headShape = scene.add
      .arc(0, -120, 26, 0, 360, false, 0xfecdd3)
      .setStrokeStyle(4, 0xe11d48);

    this.nameTag = scene.add
      .text(0, -56, 'TUNG', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#FFF1F2',
        align: 'center',
      })
      .setOrigin(0.5);

    this.immuneBadge = scene.add
      .text(0, -24, 'IMMUNE', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#F8FAFC',
        backgroundColor: '#9F1239',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.tellBadgeBg = scene.add
      .rectangle(0, -172, 46, 46, 0xfbbf24)
      .setStrokeStyle(4, 0x090b10)
      .setRounded(8)
      .setVisible(false);

    this.tellBadgeText = scene.add
      .text(0, -172, '!', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#090B10',
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.hpBg = scene.add
      .rectangle(0, -152, 82, 10, 0x090b10)
      .setStrokeStyle(2, 0xf8fafc)
      .setVisible(false);
    this.hpFill = scene.add
      .rectangle(-39, -152, 78, 6, 0xfb7185)
      .setOrigin(0, 0.5)
      .setVisible(false);

    this.add([
      this.leftHorn,
      this.rightHorn,
      this.bodyRect,
      this.headShape,
      this.nameTag,
      this.immuneBadge,
      this.hpBg,
      this.hpFill,
      this.tellBadgeBg,
      this.tellBadgeText,
    ]);
  }

  public syncFromState(entity: ActiveEntity, elapsedMs: number): void {
    this.uid = entity.uid;
    this.isPooledActive = true;
    this.setActive(true).setVisible(true);

    const hiddenMimic = entity.isDisguised && entity.mimicState === 'HIDDEN';
    const tellMimic = entity.isDisguised && entity.mimicState === 'TELL';

    if (entity.role === 'Monster_Unkillable') {
      this.leftHorn.setVisible(true).setFillStyle(0xe11d48);
      this.rightHorn.setVisible(true).setFillStyle(0xe11d48);
      this.bodyRect.setSize(94, 152).setPosition(0, -76).setFillStyle(0x090b10).setStrokeStyle(6, 0xe11d48);
      this.headShape.setPosition(0, -158).setFillStyle(0x18181b).setStrokeStyle(5, 0xe11d48);
      this.nameTag.setPosition(0, -82).setText('STALKER').setColor('#FFFFFF');
      this.immuneBadge.setVisible(true);
      this.hpBg.setVisible(false);
      this.hpFill.setVisible(false);
      this.tellBadgeBg.setVisible(false);
      this.tellBadgeText.setVisible(false);
      return;
    }

    this.immuneBadge.setVisible(false);

    if (hiddenMimic) {
      this.leftHorn.setVisible(false);
      this.rightHorn.setVisible(false);
      this.bodyRect.setSize(74, 100).setPosition(0, -50).setFillStyle(0x0c4a6e).setStrokeStyle(4, 0x38bdf8);
      this.headShape.setPosition(0, -118).setFillStyle(0xf8fafc).setStrokeStyle(3, 0x38bdf8);
      this.nameTag.setPosition(0, -58).setText('NPC').setColor('#F8FAFC');
      this.hpBg.setVisible(false);
      this.hpFill.setVisible(false);
      this.tellBadgeBg.setVisible(false);
      this.tellBadgeText.setVisible(false);
      return;
    }

    if (tellMimic) {
      // Non-shake high-contrast amber snap so mimic tells remain readable during red tremor.
      const pulse = Math.sin(elapsedMs * 0.012) > 0;
      this.leftHorn.setVisible(pulse).setFillStyle(0xfbbf24);
      this.rightHorn.setVisible(pulse).setFillStyle(0xfbbf24);
      this.bodyRect
        .setSize(80, 106)
        .setPosition(0, -53)
        .setFillStyle(pulse ? 0x451a03 : 0x0c4a6e)
        .setStrokeStyle(5, 0xfbbf24);
      this.headShape.setPosition(0, -122).setFillStyle(0xfef3c7).setStrokeStyle(4, 0xfbbf24);
      this.nameTag.setPosition(0, -56).setText('MIMIC?').setColor('#FDE68A');
      this.tellBadgeBg.setVisible(true);
      this.tellBadgeText.setVisible(true);
      this.showHpBar(entity);
      return;
    }

    this.leftHorn.setVisible(true).setFillStyle(entity.isDisguised ? 0xfbbf24 : 0xe11d48);
    this.rightHorn.setVisible(true).setFillStyle(entity.isDisguised ? 0xfbbf24 : 0xe11d48);
    this.bodyRect
      .setSize(86, 112)
      .setPosition(0, -56)
      .setFillStyle(entity.isDisguised ? 0x7f1d1d : 0x4c0519)
      .setStrokeStyle(4, entity.mimicState === 'ENRAGED' ? 0xfbbf24 : 0xfb7185);
    this.headShape.setPosition(0, -120).setFillStyle(0xfecdd3).setStrokeStyle(4, 0xe11d48);
    this.nameTag.setPosition(0, -56).setText(entity.isDisguised ? 'MIMIC' : 'TUNG').setColor('#FFF1F2');
    this.tellBadgeBg.setVisible(false);
    this.tellBadgeText.setVisible(false);
    this.showHpBar(entity);
  }

  private showHpBar(entity: ActiveEntity): void {
    if (entity.maxHp <= 0) {
      this.hpBg.setVisible(false);
      this.hpFill.setVisible(false);
      return;
    }
    const ratio = Math.max(0, Math.min(1, entity.hp / entity.maxHp));
    this.hpBg.setVisible(true);
    this.hpFill.setVisible(true).setDisplaySize(Math.max(1, 78 * ratio), 6);
  }
}
