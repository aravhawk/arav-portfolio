import { describe, expect, it } from 'vitest';
import { pageMeta } from '@/lib/meta';

describe('pageMeta article fields', () => {
  it('gives an article its date, tags and author', () => {
    const m = pageMeta({ title: 'A post', description: 'd', path: '/blog/a', type: 'article', publishedTime: '2026-03-01', tags: ['ai'] });
    expect(m.openGraph).toMatchObject({ type: 'article', publishedTime: '2026-03-01', tags: ['ai'], authors: ['Arav Jain'] });
  });

  it('keeps article fields off a plain page even when passed', () => {
    const m = pageMeta({ title: 'Work', description: 'd', path: '/work', publishedTime: '2026-03-01', tags: ['ai'] });
    expect(m.openGraph).not.toHaveProperty('publishedTime');
    expect(m.openGraph).not.toHaveProperty('tags');
    expect(m.openGraph).not.toHaveProperty('authors');
  });

  it('uses the tab title for the browser and the share title for cards', () => {
    const m = pageMeta({ title: 'Work', description: 'd', path: '/work', tabTitle: { absolute: 'Tab' } });
    expect(m.title).toEqual({ absolute: 'Tab' });
    expect(m.openGraph?.title).toBe('Work · Arav Jain');
    expect(m.twitter?.title).toBe('Work · Arav Jain');
  });
});
