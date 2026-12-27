import * as Phaser from 'phaser';
import { platformService } from '../services/PlatformService';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public create(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x090b10);
    this.add
      .text(width / 2, height / 2 - 20, 'Hold The Door!', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '46px',
        fontStyle: 'bold',
        color: '#F8FAFC',
      })
      .setOrigin(0.5);
    this.add
      .text(width / 2, height / 2 + 30, 'Initializing quarantine lift...', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        color: '#CBD5E1',
      })
      .setOrigin(0.5);

    platformService.firstFrameReady();
    this.scene.start('PreloadScene');
  }
}
