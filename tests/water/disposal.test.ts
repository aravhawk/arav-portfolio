import { expect, it } from 'vitest';
import { WaterEngine } from '@/water/engine';

// No WEBGL_lose_context. The caller keeps the canvas and its context alive.
function context(failCheck = 0) {
  const live = new Set<object>();
  const create = () => {
    const handle = {};
    live.add(handle);
    return handle;
  };
  const remove = (handle: object) => live.delete(handle);
  const noop = () => {};
  let checks = 0;
  const gl = {
    getExtension: (name: string) => name === 'EXT_color_buffer_float' ? {} : null,
    isContextLost: () => false,
    getParameter: () => 8192,
    disable: noop,
    createBuffer: create, bindBuffer: noop, bufferData: noop, deleteBuffer: remove,
    createVertexArray: create, bindVertexArray: noop, deleteVertexArray: remove,
    enableVertexAttribArray: noop, vertexAttribPointer: noop,
    createTexture: create, bindTexture: noop, deleteTexture: remove,
    pixelStorei: noop, texImage2D: noop, texParameteri: noop,
    createFramebuffer: create, bindFramebuffer: noop, deleteFramebuffer: remove,
    framebufferTexture2D: noop,
    R16F: 1, RGBA16F: 2, RGBA8: 3, FRAMEBUFFER_COMPLETE: 4,
    checkFramebufferStatus: () => ++checks === failCheck ? 0 : 4,
  };
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  return { live, mount: () => new WaterEngine(canvas, { theme: 0, still: false, coarse: false }) };
}

it('releases the triangle and render targets when the context stays alive', () => {
  const { mount, live } = context();
  const engine = mount();
  expect(live.size).toBeGreaterThan(0);
  engine.destroy();
  expect(live.size).toBe(0);
});

it.each([1, 2, 3])('unwinds earlier allocations if framebuffer check %i fails during construction', (check) => {
  const { mount, live } = context(check);
  expect(mount).toThrow('water: framebuffer incomplete');
  expect(live.size).toBe(0);
});
