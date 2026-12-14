import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

/** The full Chromium channel can use Metal headlessly. This avoids
 * imposing a connected display's 30 Hz compositor on a 60 Hz test. */
export function launchFlight(headless: boolean) {
  return chromium.launch({
    headless,
    ...(headless ? { channel: 'chromium' } : {}),
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
}

/** Run in the page before any shader is compiled. An unreachable branch
 * gives every fragment program a fresh key in the driver's cache. Querying
 * SHADER_TYPE later would drain the queue and serialise parallel links. */
export function coldShaders(seed: number) {
  const proto = WebGL2RenderingContext.prototype;
  const fragments = new WeakSet<WebGLShader>();
  const { createShader, shaderSource } = proto;
  proto.createShader = function (type) {
    const shader = createShader.call(this, type);
    if (shader && type === this.FRAGMENT_SHADER) fragments.add(shader);
    return shader;
  };
  proto.shaderSource = function (shader, source) {
    if (fragments.has(shader))
      source = source.replace(/void main\(\)\s*\{/, start => start + 'if(gl_FragCoord.x > ' + ++seed + '.0) discard;');
    shaderSource.call(this, shader, source);
  };
}
