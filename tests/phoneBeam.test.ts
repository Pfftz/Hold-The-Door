import { describe, expect, it } from 'vitest';
import { getPhonePoolState, getPhonePoolTransform, getPlayerLightTransform } from '../src/systems/PhoneBeam';

describe('phone beam', () => {
  it.each([
    { outage: false, passengers: 2, near: true, visible: false, tint: 'warm' },
    { outage: true, passengers: 0, near: true, visible: false, tint: 'warm' },
    { outage: true, passengers: 1, near: false, visible: true, tint: 'warm' },
    { outage: true, passengers: 2, near: true, visible: true, tint: 'red' },
  ] as const)('state follows outage, passengers, and proximity', (input) => {
    expect(getPhonePoolState(input.outage, input.passengers, input.near, 4, 7, 0)).toEqual({
      visible: input.visible,
      tint: input.tint,
      x: 4,
      z: 6.45,
    });
  });

  it.each([
    { facing: 0, forwardX: 0, forwardZ: 1 },
    { facing: Math.PI / 2, forwardX: 1, forwardZ: 0 },
    { facing: Math.PI, forwardX: 0, forwardZ: -1 },
    { facing: -Math.PI / 2, forwardX: -1, forwardZ: 0 },
  ])('keeps the main rendered light ahead of the player on every turn', ({ facing, forwardX, forwardZ }) => {
    const player = { x: 4, z: 7 };
    const light = getPlayerLightTransform(player.x, player.z, facing);
    const dot = light.directionX * forwardX + light.directionZ * forwardZ;
    expect(dot).toBeCloseTo(1);
    expect(light.x).toBe(player.x);
    expect(light.z).toBe(player.z);
  });

  it.each([
    { facing: 0, backX: 0, backZ: -1 },
    { facing: Math.PI / 2, backX: -1, backZ: 0 },
    { facing: Math.PI, backX: 0, backZ: 1 },
    { facing: -Math.PI / 2, backX: 1, backZ: 0 },
    { facing: Math.PI / 4, backX: -Math.SQRT1_2, backZ: -Math.SQRT1_2 },
  ])('keeps the soft pool behind the player at every heading', ({ facing, backX, backZ }) => {
    const player = { x: 4, z: 7 };
    const pool = getPhonePoolTransform(player.x, player.z, facing);
    expect((pool.x - player.x) * backX + (pool.z - player.z) * backZ).toBeCloseTo(0.55);
    expect(Math.hypot(pool.x - player.x, pool.z - player.z)).toBeCloseTo(0.55);
  });

});