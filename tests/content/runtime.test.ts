import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { Runtime } from '@/components/Runtime';
import { onFrame } from '@/lib/frame';

vi.mock('react', () => ({ useEffect: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('@/lib/frame', () => ({ onFrame: vi.fn(() => vi.fn()) }));
vi.mock('lenis', () => ({ default: class { destroy() {} } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mountScroll() {
  const reduced = Object.assign(new EventTarget(), { matches: false });
  const fine = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    location: { pathname: '/' },
    matchMedia: (query: string) => query.includes('reduced-motion') ? reduced : fine,
  }));
  Runtime();
  const unmount = vi.mocked(useEffect).mock.calls[0][0]();
  return {
    setReduced(matches: boolean) {
      reduced.matches = matches;
      reduced.dispatchEvent(new Event('change'));
    },
    unmount,
  };
}

it('keeps native scrolling if reduced motion is selected while Lenis loads', async () => {
  const { setReduced, unmount } = mountScroll();
  setReduced(true);
  await vi.dynamicImportSettled();
  unmount?.();
  expect(onFrame).not.toHaveBeenCalled();
});

it('registers just one scroll loop after a rapid preference change during import', async () => {
  const { setReduced, unmount } = mountScroll();
  setReduced(true);
  setReduced(false);
  await vi.dynamicImportSettled();
  unmount?.();
  expect(onFrame).toHaveBeenCalledTimes(1);
  expect(vi.mocked(onFrame).mock.results[0].value).toHaveBeenCalledOnce();
});
