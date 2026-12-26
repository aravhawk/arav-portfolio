'use client';

import NextLink from 'next/link';
import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<typeof NextLink>, 'prefetch' | 'href'> & {
  href: string;
  /**
   * When the page this leads to is fetched ahead:
   *  - 'calm' (the default): as the framework does it, when the link is on
   *    screen, but not before this page has shown its first frame and is
   *    idle (src/lib/calm.ts).
   *  - 'intent': only when the reader reaches for it (pointer over it, a
   *    touch, focus). For the way home from an inner page: it is on every
   *    screen, and the home page's own code is of no use to a reader who
   *    does not go there.
   */
  ahead?: 'calm' | 'intent';
};

/**
 * The site's link between its own pages: next/link, with the fetching ahead
 * held back until it cannot compete with the page being read.
 */
export function Link({ ahead, ...props }: Props) {
  // (No hooks: one listener in Runtime.tsx fetches ahead for them all. Only the exception is marked, since an attribute
  // on every link is paid for in every page's HTML.)
  return <NextLink {...props} data-ahead={ahead === 'intent' ? ahead : undefined} prefetch={false} />;
}
