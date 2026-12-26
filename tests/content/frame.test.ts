import { afterEach, describe, expect, it, vi } from 'vitest';

describe('onFrame', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps later subscribers running when one throws and still reports the error', async () => {
    let frame!: FrameRequestCallback;
    const report = vi.fn();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => ((frame = cb), 1));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
    vi.stubGlobal('reportError', report);
    vi.resetModules();
    const { onFrame } = await import('@/lib/frame');
    const error = new Error('scene failed');
    const nav = vi.fn();
    const offScene = onFrame(() => { throw error; }, 10);
    const offNav = onFrame(nav, 20);
    frame(16);
    offScene();
    offNav();
    expect(nav).toHaveBeenCalledWith(16);
    expect(report).toHaveBeenCalledWith(error);
  });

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
