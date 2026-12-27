import * as Phaser from 'phaser';
import { GAME_DATA, validateGameData } from '../data';
import { platformService } from '../services/PlatformService';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super('PreloadScene');
  }

  public create(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x090b10);

    const statusText = this.add
      .text(width / 2, height / 2 - 10, 'Loading balance tables & save data...', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '22px',
        color: '#F8FAFC',
        align: 'center',
        wordWrap: { width: width - 80 },
      })
      .setOrigin(0.5);

    const barBg = this.add
      .rectangle(width / 2, height / 2 + 44, 380, 14, 0x1e2636)
      .setStrokeStyle(2, 0x38bdf8);
    const barFill = this.add
      .rectangle(barBg.x - 186, barBg.y, 120, 8, 0x38bdf8)
      .setOrigin(0, 0.5);

    const schemaErrors = validateGameData(GAME_DATA);
    if (schemaErrors.length > 0) {
      statusText.setText(`Data error:\n${schemaErrors[0] ?? 'Unknown error'}`).setColor('#FDA4AF');
      barFill.setFillStyle(0xe11d48);
      return;
    }

    barFill.setDisplaySize(260, 8);

    void platformService.initAndLoad().then(() => {
      if (!this.scene.isActive('PreloadScene')) {
        return;
      }
      barFill.setDisplaySize(372, 8);
      this.scene.start('MenuScene');
    });
  }
}
