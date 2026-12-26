import { describe, expect, it } from 'vitest';
import { type Pose, basisOf, projectPoint } from '@/water/camera';
import { WAKE, WaterResponse, waterHit } from '@/water/interaction';
import { freeboardAt } from '@/water/shaders/flight';

const pose: Pose = { pos: [0, 0, 60], aim: [0, 1000, 60], fov: 36 };
const cam = basisOf(pose);
const hit = { x: 0, y: 100, dx: 0, dy: 1, reach: 20, dip: 0.1 };

describe('water contact', () => {
  it('intersects the rendered water beyond the simulation, including a grazing ray', () => {
    for (const aspect of [1440 / 900, 390 / 844]) {
      const point = waterHit(cam, 0.66, 0.512, aspect, 844, freeboardAt)!;
      expect(point.y).toBeGreaterThan(6000);
      expect(Math.hypot(point.x, point.y)).toBeLessThanOrEqual(12000);
      expect(point.dip).toBe(0.14);
      expect(waterHit(cam, 0.66, 0.512, aspect, 120, freeboardAt)?.reach).toBe(180);
      expect(point.reach).toBeGreaterThan(70);
      expect(Math.hypot(point.dx, point.dy)).toBeCloseTo(1);
      // The basin level is sampled where the ray crosses the top of the bank.
      const level = -freeboardAt(cam.pos[2] / (0.024 * cam.tan));
      const [x, y] = projectPoint(cam, [point.x, point.y, level], aspect);
      expect(x).toBeCloseTo(0.66, 5);
      expect(y).toBeCloseTo(0.512, 5);
    }
  });

  it('leaves sky, the horizon and an unmeasured view alone', () => {
    for (const y of [0.01, 0.5, 0.5001, 0.505, 0.51]) expect(waterHit(cam, 0.5, y, 1, 800, freeboardAt)).toBeNull();
    expect(waterHit(cam, 0.5, 0.8, 1, 0, freeboardAt)).toBeNull();
  });

  it('thins high frequency samples but always keeps a press', () => {
    const r = new WaterResponse();
    for (let i = 0; i < 10; i++) r.stir({ ...hit, x: i * 5 }, i / 200, false);
    r.stir({ ...hit, x: 60 }, 0.05, true);
    expect(r.sample(0.08)).toBe(2);
    expect(r.waves[4]).toBe(60);
    expect(r.axes[7]).toBeGreaterThan(r.axes[3]);
    expect(r.axes[6]).toBeCloseTo(0.86, 6);
    expect(r.sample(WAKE.life + 0.01)).toBe(1);
    expect(r.waves[0]).toBe(60);
    expect(r.axes[3]).toBeLessThan(0.001);
    expect(r.sample(WAKE.life + 0.06)).toBe(0);
  });

  it('fades by age even when a drag stops with every slot occupied', () => {
    const r = new WaterResponse();
    for (let i = 0; i < WAKE.count; i++) r.stir({ ...hit, x: i * 30 }, i * 0.09, false);
    expect(r.sample(0.63)).toBe(WAKE.count);
    expect(r.axes[3]).toBeGreaterThan(0.1);
    r.sample(0.63 + WAKE.spacing);
    expect(r.axes[3]).toBeCloseTo(0.44 * (1 - (0.63 + WAKE.spacing) / WAKE.life) ** 2, 6);
    expect(r.axes[7]).toBeGreaterThan(0.1);
    r.sample(WAKE.life - 0.001);
    expect(r.axes[3]).toBeCloseTo(0, 6);
  });

  it('bounds shader work and can clear a stroke immediately', () => {
    const r = new WaterResponse();
    for (let x = 0; x < 100; x++) r.stir({ ...hit, x }, x / 100, true);
    expect(r.sample(1)).toBe(WAKE.count);
    expect(r.waves.at(-4)).toBe(99);
    r.reset();
    expect(r.sample(1)).toBe(0);
  });
});

describe('camera response', () => {
  function moved(hz: number) {
    const r = new WaterResponse();
    r.camera(pose, 1000);
    r.aim(0.9, 0.1);
    for (let i = 1; i <= hz / 4; i++) r.camera(pose, 1000 + 1000 * i / hz);
    return r;
  }

  it('responds to a short tap in the water without kicking the eye', () => {
    const r = new WaterResponse();
    r.camera(pose, 1000);
    r.aim(0.96, 0.25, true);
    r.stir(hit, 1, true);
    r.aim(0.5, 0.5);
    expect(r.camera(pose, 1020)).toEqual(cam);
    expect(r.sample(1.02)).toBe(1);
    for (let t = 1040; t <= 2200; t += 20) r.camera(pose, t);
    expect(r.camera(pose, 2220)).toEqual(cam);
  });

  it('has the same response at 60 and 120 Hz and keeps the authored subject centred', () => {
    const a = moved(60), b = moved(120);
    expect(a.x).toBeGreaterThan(0.6);
    expect(a.x).toBeCloseTo(b.x, 8);
    expect(a.y).toBeCloseTo(b.y, 8);
    const view = a.camera(pose, 1260);
    expect(view.pos).not.toEqual(cam.pos);
    const [x, y] = projectPoint(view, pose.aim, 1);
    expect(x).toBeCloseTo(0.5, 8);
    expect(y).toBeCloseTo(0.5, 8);
    a.reset();
    expect(a.camera(pose, 1300)).toEqual(cam);
  });
});
