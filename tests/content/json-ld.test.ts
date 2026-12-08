import { describe, expect, it } from 'vitest';
import { jsonLd } from '@/lib/site-ld';

describe('jsonLd', () => {
  it('cannot be ended early by text that holds a closing script tag', () => {
    const data = { headline: 'Why </script><script>alert(1)</script> matters', description: 'a < b' };
    const text = jsonLd(data);
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual(data);
  });
});
