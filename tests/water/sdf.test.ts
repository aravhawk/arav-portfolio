import { describe, expect, it } from 'vitest';
import { scaledDistance, signedDistance } from '@/water/sdf';

describe('worker masks', () => {
  it('reads coverage from the red channel and converts the clamped field and its minimum to world units', () => {
    const cover = [0, 0, 40, 255, 255, 255, 156, 0, 0];
    const alpha = Uint8ClampedArray.from(cover.flatMap(red => [red, 255, 0, 255]));
    const { sd, min } = scaledDistance({ alpha, w: cover.length, h: 1, clamp: 1.25, scale: 4 });
    const direct = signedDistance(Uint8Array.from(cover), cover.length, 1, 1, 0, 1.25);
    expect(sd).toEqual(direct.map(d => d * 4));
    expect(min).toBe(-5);
    expect(sd[0]).toBe(5);
  });

  it('keeps zero as the deepest cut of a blank band', () => {
    const { sd, min } = scaledDistance({ alpha: new Uint8ClampedArray(16), w: 2, h: 2, clamp: 8, scale: 1 / 4 });
    expect(min).toBe(0);
    expect([...sd]).toEqual([2, 2, 2, 2]);
  });
});
