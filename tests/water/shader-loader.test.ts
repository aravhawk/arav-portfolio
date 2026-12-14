import { describe, expect, it } from 'vitest';
import shaderLoader from '../../scripts/shader-loader.mts';

describe('shipping the GLSL', () => {
  it('strips annotations without touching JS strings, directives or nested substitutions', () => {
    const source = [
      "const marker = '//#DEFS'; // TypeScript",
      'const shader = `#version 300 es',
      '  //#DEFS',
      '  // an annotated line',
      '  #ifdef F_FIELD',
      '    vec2 p = vec2(${items.map(n => `${n}.0`).join(", ")}); // coordinates',
      '  #endif',
      '  //#DBG_A',
      '  //#DBG_B',
      '`;',
    ].join('\n');
    const packed = shaderLoader(source);
    expect(packed).toContain("const marker = '//#DEFS'; // TypeScript");
    expect(packed).toContain('#version 300 es\n//#DEFS\n#ifdef F_FIELD\n');
    expect(packed).toContain('vec2 p = vec2(${items.map(n => `${n}.0`).join(", ")});');
    expect(packed).toContain('\n#endif\n//#DBG_A\n//#DBG_B\n');
    expect(packed).not.toMatch(/annotated|coordinates/);
  });
  it('keeps the template boundary when a comment reaches a substitution or closing backtick', () => {
    const shader = 'const src = `#version 300 es\n// include ${part}\nvoid main() {} // end`;';
    expect(shaderLoader(shader)).toBe(shader);
  });
});
