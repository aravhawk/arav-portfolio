import { NextRequest, NextResponse } from 'next/server';

import { SITE_URL } from './lib/site';

// Tesla reads the key directly from its registered domain. Match the exact
// pathname here because next.config redirects are case-insensitive.
const publicKey = '/.well-known/appspecific/com.tesla.3p.public-key.pem';

export const config = {
  matcher: [{ source: '/:path*', has: [{ type: 'host', value: 'aravhawk\\.com' }] }],
};

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === publicKey) return NextResponse.next();
  return NextResponse.redirect(SITE_URL + pathname + search, 308);
}
