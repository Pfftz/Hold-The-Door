export interface PhoneBeamState {
  visible: boolean;
  tint: 'warm' | 'red';
}

export interface PhonePoolState {
  visible: boolean;
  tint: 'warm' | 'red';
  x: number;
  z: number;
}

export interface PhonePoolTransform {
  x: number;
  z: number;
}

export function getPhonePoolTransform(
  playerX: number,
  playerZ: number,
  facingRad: number,
): PhonePoolTransform {
  const distance = 0.55;
  return {
    x: playerX - Math.sin(facingRad) * distance,
    z: playerZ - Math.cos(facingRad) * distance,
  };
}

export function getPhonePoolState(
  powerOutage: boolean,
  passengerCount: number,
  stalkerNear: boolean,
  playerX: number,
  playerZ: number,
  facingRad: number,
): PhonePoolState {
  const transform = getPhonePoolTransform(playerX, playerZ, facingRad);
  const visible = powerOutage && passengerCount > 0;
  return {
    visible,
    tint: visible && stalkerNear ? 'red' : 'warm',
    ...transform,
  };
}

export interface PlayerLightTransform {
  x: number;
  y: number;
  z: number;
  directionX: number;
  directionY: number;
  directionZ: number;
}

export function getPlayerLightTransform(
  playerX: number,
  playerZ: number,
  facingRad: number,
): PlayerLightTransform {
  return {
    x: playerX,
    y: 1.45,
    z: playerZ,
    directionX: Math.sin(facingRad),
    directionY: -0.22,
    directionZ: Math.cos(facingRad),
  };
}

