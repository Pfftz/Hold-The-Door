import * as Phaser from 'phaser';
import { audioService } from '../services/AudioService';

export interface ButtonOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  sublabel?: string;
  fillColor: number;
  borderColor: number;
  textColor?: string;
  fontSize?: number;
  radius?: number;
  onPress: () => void;
}

export interface UiButton {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  labelText: Phaser.GameObjects.Text;
  subText: Phaser.GameObjects.Text | null;
  focusRing: Phaser.GameObjects.Rectangle;
  enabled: boolean;
  setEnabled(value: boolean): void;
  setFocused(value: boolean): void;
  setLabels(label: string, sublabel?: string): void;
  trigger(): void;
}

export function createUiButton(scene: Phaser.Scene, options: ButtonOptions): UiButton {
  // Enforce Antislop R-03 >= 88x88 logical units (>= 44x44 CSS px on 360px phones).
  const width = Math.max(88, options.width);
  const height = Math.max(88, options.height);
  const radius = options.radius ?? 10;

  const container = scene.add.container(options.x, options.y);
  const focusRing = scene.add
    .rectangle(0, 0, width + 10, height + 10, 0x000000, 0)
    .setStrokeStyle(4, 0xfbbf24)
    .setRounded(radius + 4)
    .setVisible(false);

  const bg = scene.add
    .rectangle(0, 0, width, height, options.fillColor)
    .setStrokeStyle(3, options.borderColor)
    .setRounded(radius);

  const hasSublabel = options.sublabel !== undefined;
  const labelY = hasSublabel ? -12 : 0;
  const labelText = scene.add
    .text(0, labelY, options.label, {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: `${options.fontSize ?? 22}px`,
      fontStyle: 'bold',
      color: options.textColor ?? '#F8FAFC',
      align: 'center',
      wordWrap: { width: width - 18 },
    })
    .setOrigin(0.5);

  const subText = hasSublabel
    ? scene.add
        .text(0, 18, options.sublabel ?? '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '15px',
          color: '#E2E8F0',
          align: 'center',
          wordWrap: { width: width - 18 },
        })
        .setOrigin(0.5)
    : null;

  const children: Phaser.GameObjects.GameObject[] = [focusRing, bg, labelText];
  if (subText) {
    children.push(subText);
  }
  container.add(children);
  container.setSize(width, height).setInteractive({ useHandCursor: true });

  let enabled = true;

  const trigger = () => {
    if (!enabled) {
      return;
    }
    audioService.unlockOnGesture();
    audioService.playSfx('ui_click');
    options.onPress();
  };

  container.on(
    Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
    (
      _pointer: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      event: Phaser.Types.Input.EventData,
    ) => {
      event.stopPropagation();
      if (enabled) {
        bg.setScale(0.96);
      }
    },
  );

  container.on(
    Phaser.Input.Events.GAMEOBJECT_POINTER_UP,
    (
      _pointer: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      event: Phaser.Types.Input.EventData,
    ) => {
      event.stopPropagation();
      bg.setScale(1);
      trigger();
    },
  );

  container.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
    bg.setScale(1);
  });

  return {
    container,
    bg,
    labelText,
    subText,
    focusRing,
    get enabled() {
      return enabled;
    },
    setEnabled(value: boolean) {
      enabled = value;
      container.setAlpha(value ? 1 : 0.48);
      bg.setStrokeStyle(3, value ? options.borderColor : 0x64748b);
    },
    setFocused(value: boolean) {
      focusRing.setVisible(value);
    },
    setLabels(label: string, sublabel?: string) {
      labelText.setText(label);
      if (subText && sublabel !== undefined) {
        subText.setText(sublabel);
      }
    },
    trigger,
  };
}
