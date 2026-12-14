import { afterEach, describe, expect, it, vi } from 'vitest';

describe('onFrame', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('runs every subscriber in a frame where one unsubscribes itself', async () => {
    let queued: ((now: number) => void) | null = null;
    vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => ((queued = cb), 1));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
    vi.resetModules();
    const { onFrame } = await import('@/lib/frame');
    const ran: string[] = [];
    const offA = onFrame(() => { ran.push('a'); offA(); });
    const offB = onFrame(() => ran.push('b'));
    const offC = onFrame(() => { ran.push('c'); offD(); });
    const offD = onFrame(() => ran.push('d'));
    queued!(16);
    expect(ran).toEqual(['a', 'b', 'c']);
    offB();
    offC();
  });
});
