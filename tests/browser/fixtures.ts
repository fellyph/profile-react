import { test as base, expect } from '@playwright/test';

export { expect };

// Only the local build is live. Keep the two remote feeds deterministic in CI.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(url => url.origin !== baseURL, route => route.abort());
    await page.route('https://blog.fellyph.com.br/wp-json/wp/v2/posts?*', route =>
      route.fulfill({
        json: [{
          id: 21,
          title: { rendered: 'WordPress &amp; WebAssembly' },
          link: 'https://blog.fellyph.com.br/wasm/',
          date: '2026-01-01T00:01:00',
          excerpt: { rendered: '<p>Running WordPress in the browser.</p>' },
        }],
      })
    );
    await page.route('https://api.rss2json.com/v1/api.json?*', route =>
      route.fulfill({
        json: {
          status: 'ok',
          items: [{
            title: 'Playground tutorial',
            link: 'https://www.youtube.com/watch?v=example',
            pubDate: '2026-01-02 18:00:00',
          }],
        },
      })
    );
    await use(page);
    expect(errors, 'Uncaught browser errors').toEqual([]);
  },
});
