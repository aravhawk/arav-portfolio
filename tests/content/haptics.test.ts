import { afterEach, expect, it, vi } from 'vitest';

const trigger = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('web-haptics', () => ({
  WebHaptics: class {
    trigger = trigger;
    cancel() {}
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  trigger.mockClear();
});

it.each([true, false])('keeps the switch usable if storage writes fail (reads blocked: %s)', async (blocked) => {
  const unavailable = () => { throw new Error('storage unavailable'); };
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', { getItem: blocked ? unavailable : () => 'on', setItem: unavailable });
  const { hapticsEnabled, setHapticsEnabled } = await import('@/lib/haptics');
  expect(hapticsEnabled()).toBe(true);
  setHapticsEnabled(false);
  expect(hapticsEnabled()).toBe(false);
  setHapticsEnabled(true);
  expect(hapticsEnabled()).toBe(true);
});

it('does not vibrate if the switch was turned off while the library was loading', async () => {
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q.includes('coarse') }) });
  let stored = 'on';
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } });
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  const { haptic, setHapticsEnabled } = await import('@/lib/haptics');
  haptic();
  setHapticsEnabled(false);
  await vi.dynamicImportSettled();
  expect(trigger).not.toHaveBeenCalled();
  setHapticsEnabled(true);
  haptic();
  expect(trigger).toHaveBeenCalledTimes(1);
});
