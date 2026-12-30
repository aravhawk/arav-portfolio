import { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { config, proxy } from '@/proxy';
import nextConfig from '../../next.config';

const key = '/.well-known/appspecific/com.tesla.3p.public-key.pem';

describe('aravhawk.com', () => {
  it('uses the original query encoding and keeps the canonical flight redirect', async () => {
    expect(nextConfig.skipProxyUrlNormalize).toBe(true);
    const response = await unstable_getResponseFromNextConfig({ url: 'https://arav.pro/flight', nextConfig });
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://arav.pro/');
  });

  it.each([key, key + '?v=2'])('serves the exact public key directly at %s', (path) => {
    const url = 'https://aravhawk.com' + path;
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    expect(proxy(new NextRequest(url)).headers.get('x-middleware-next')).toBe('1');
  });

  it.each(['/', '/flight', '/paper/one?a=b%20c&a=d', key + '.bak', key + '/', key.toUpperCase()])(
    'keeps the path and query on the permanent redirect for %s',
    async (path) => {
      const url = 'https://aravhawk.com' + path;
      const beforeProxy = await unstable_getResponseFromNextConfig({ url, nextConfig });
      expect(beforeProxy.headers.get('location')).toBeNull();
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
      const response = proxy(new NextRequest(url));
      expect(response.status).toBe(308);
      expect(response.headers.get('location')).toBe('https://arav.pro' + path);
    },
  );

  it.each(['arav.pro', 'www.arav.pro', 'aravhawkXcom', 'preview.vercel.app'])(
    'does not run on %s',
    (host) => {
      expect(unstable_doesMiddlewareMatch({ config, url: 'https://' + host + key })).toBe(false);
    },
  );
});
