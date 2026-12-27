import * as Phaser from 'phaser';
import { BootScene } from '../scenes/BootScene';
import { PreloadScene } from '../scenes/PreloadScene';
import { MenuScene } from '../scenes/MenuScene';
import { ElevatorScene } from '../scenes/ElevatorScene';
import { HudScene } from '../scenes/HudScene';
import { ShopScene } from '../scenes/ShopScene';

export const GAME_WIDTH = 720;
export const GAME_HEIGHT = 1280;

export function createGameConfig(parent = 'game-container'): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    parent,
    backgroundColor: '#090B10',
    render: {
      antialias: true,
      roundPixels: false,
      sdfShapes: true,
    },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: {
      activePointers: 2,
    },
    scene: [BootScene, PreloadScene, MenuScene, ElevatorScene, HudScene, ShopScene],
  };
}
