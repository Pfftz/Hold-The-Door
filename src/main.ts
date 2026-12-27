import * as Phaser from 'phaser';
import { createGameConfig } from './config/gameConfig';
import { wireGameSessionCallbacks } from './game/gameSession';
import { audioService } from './services/AudioService';

wireGameSessionCallbacks();

const game = new Phaser.Game(createGameConfig('game-container'));

const handleGestureUnlock = () => {
  audioService.unlockOnGesture();
};

window.addEventListener('pointerdown', handleGestureUnlock, { passive: true });
window.addEventListener('keydown', handleGestureUnlock, { passive: true });
document.addEventListener('visibilitychange', () => {
  audioService.handleVisibilityHidden(document.hidden);
});

window.addEventListener('beforeunload', () => {
  window.removeEventListener('pointerdown', handleGestureUnlock);
  window.removeEventListener('keydown', handleGestureUnlock);
});

export default game;
