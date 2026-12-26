import { basisOf, rayThrough, type Basis, type Pose } from './camera';

/** A ray hits the river below the bank. Keep the same horizon and the
 * same change of water level in the basin as the shading pass. */
export function waterHit(cam: Basis, x: number, y: number, aspect: number, height: number, depth: (y: number) => number) {
  const d = rayThrough(cam, x, y, aspect);
  if (d[2] > -0.0006 || height <= 0) return null;
  const landY = cam.pos[1] + d[1] * cam.pos[2] / -d[2];
  const t = (cam.pos[2] + depth(landY)) / -d[2];
  if (t <= 0 || t > 12000) return null;
  const along = Math.hypot(d[0], d[1]) || 1;
  const z = t * (d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2]);
  return {
    x: cam.pos[0] + t * d[0], y: cam.pos[1] + t * d[1],
    reach: Math.min(180, 15 * z * (2 * cam.tan / height)),
    dx: d[0] / along, dy: d[1] / along, dip: Math.max(0.14, -d[2]),
  };
}

export type WaterHit = NonNullable<ReturnType<typeof waterHit>>;

/** Measured in seconds of the flight clock and CSS pixels at contact. */
export const WAKE = { count: 8, life: 1.65, spacing: 0.085, minRadius: 10 } as const;

interface Impulse extends WaterHit {
  at: number;
  strength: number;
}

/**
 * The rolling simulation covers nearby water. These finite wave packets
 * can reach any visible patch. Store the point and footprint in world
 * space, so that the camera can fly on and leave a ring behind.
 */
export class WaterResponse {
  private rings: Impulse[] = [];
  readonly waves = new Float32Array(WAKE.count * 4);
  readonly axes = new Float32Array(WAKE.count * 4);
  private aimX = 0;
  private aimY = 0;
  private vx = 0;
  private vy = 0;
  private last = 0;
  x = 0;
  y = 0;

  aim(x: number, y: number, press = false) {
    // Presses belong to the water. Only tracking moves the eye.
    if (press) return;
    this.aimX = x * 2 - 1;
    this.aimY = 1 - y * 2;
  }

  stir(hit: WaterHit, time: number, press: boolean) {
    const prev = this.rings.at(-1);
    if (!press && prev) {
      const gap = time - prev.at;
      const step = Math.hypot(hit.x - prev.x, hit.y - prev.y);
      if (gap < WAKE.spacing || (gap < 0.42 && step < Math.max(3, hit.reach * 0.38))) return;
    }
    if (this.rings.length >= WAKE.count) {
      const energy = (r: Impulse) => r.strength * Math.max(0, 1 - (time - r.at) / WAKE.life) ** 2;
      const weakest = this.rings.reduce((a, b) => energy(a) <= energy(b) ? a : b);
      this.rings.splice(this.rings.indexOf(weakest), 1);
    }
    this.rings.push({ ...hit, at: time, strength: press ? 1 : 0.44 });
  }

  /** Pack just the live rings for the scene pass. No texture allocation. */
  sample(time: number): number {
    while (this.rings.length && time - this.rings[0].at >= WAKE.life) this.rings.shift();
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const k = i * 4;
      const age = Math.max(0, time - r.at);
      this.waves[k] = r.x;
      this.waves[k + 1] = r.y;
      this.waves[k + 2] = 1 / Math.max(WAKE.minRadius, r.reach);
      this.waves[k + 3] = age;
      this.axes[k] = r.dx;
      this.axes[k + 1] = r.dy;
      this.axes[k + 2] = 1 - Math.max(0.14, r.dip);
      this.axes[k + 3] = r.strength * (1 - age / WAKE.life) ** 2;
    }
    return this.rings.length;
  }

  reset() {
    this.rings.length = 0;
    this.x = this.y = this.vx = this.vy = this.aimX = this.aimY = this.last = 0;
  }

  /** Closed-form critically damped response, independent of refresh rate.
   * The eye moves round the authored focus, leaving it fixed in frame. */
  camera(pose: Pose, now: number): Basis {
    const dt = this.last ? Math.max(0, Math.min(0.1, (now - this.last) / 1000)) : 0;
    this.last = now;
    const rate = 12;
    const decay = Math.exp(-rate * dt);
    const ax = this.x - this.aimX, ay = this.y - this.aimY;
    const bx = this.vx + rate * ax, by = this.vy + rate * ay;
    this.x = this.aimX + (ax + bx * dt) * decay;
    this.y = this.aimY + (ay + by * dt) * decay;
    this.vx = (this.vx - rate * bx * dt) * decay;
    this.vy = (this.vy - rate * by * dt) * decay;
    const b = basisOf(pose);
    if (Math.abs(this.x) + Math.abs(this.y) < 0.0001) return b;
    const p = pose.pos;
    const focus = Math.hypot(p[0] - pose.aim[0], p[1] - pose.aim[1], p[2] - pose.aim[2]);
    const span = Math.min(focus, p[2] * 4) * 2 * b.tan;
    const shift = (k: number) => span * (0.0006 * this.x * b.r[k] + 0.00035 * this.y * b.u[k]);
    return basisOf({ ...pose, pos: [p[0] + shift(0), p[1] + shift(1), p[2] + shift(2)] });
  }
}

interface View {
  cam: Basis;
  aspect: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Contact {
  point(x: number, y: number, hit: WaterHit | null, press: boolean): void;
  pointerLeave(): void;
  leave(): void;
}

/** Listen passively. Native touch scrolling, zooming, selection and
 * controls retain ownership of their gestures, including cancellation. */
export function followWater(view: () => View | null, depth: (y: number) => number, contact: Contact) {
  let pointer: number | null = null;
  const leave = () => {
    if (pointer === null) return;
    pointer = null;
    contact.leave();
  };
  const point = (e: PointerEvent) => {
    if (!e.isPrimary || (e.type === 'pointerdown' && e.button !== 0)) return;
    // A projected link must not move away when the pointer enters it.
    if (e.target instanceof Element && e.target.closest('a,button,input,textarea,select,dialog,[role="button"],[role="radio"],[contenteditable]')) return contact.pointerLeave();
    const v = view();
    if (!v || v.width <= 0 || v.height <= 0) return leave();
    const x = (e.clientX - v.left) / v.width;
    const y = (e.clientY - v.top) / v.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return leave();
    if (pointer !== e.pointerId) leave();
    pointer = e.pointerId;
    contact.point(x, y, waterHit(v.cam, x, y, v.aspect, v.height, depth), e.type === 'pointerdown');
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId === pointer && (e.type !== 'pointerup' || e.pointerType !== 'mouse')) leave();
  };
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  window.addEventListener('pointermove', point, options);
  window.addEventListener('pointerdown', point, options);
  window.addEventListener('pointerup', end, options);
  window.addEventListener('pointercancel', end, options);
  document.addEventListener('pointerleave', end, options);
  window.addEventListener('pointerout', e => { if (e.relatedTarget === null) end(e); }, options);
  window.addEventListener('blur', leave, options);
  document.addEventListener('visibilitychange', leave, options);
  return () => {
    controller.abort();
    leave();
  };
}
