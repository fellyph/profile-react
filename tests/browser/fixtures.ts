import { test as base, expect } from '@playwright/test';
import feeds from './feeds.json';

export { expect };

// Only the local build is live. Keep the two remote feeds deterministic in CI.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(url => url.origin !== baseURL, route => route.abort());
    await page.route('/blog-posts', route => route.fulfill({ json: feeds.blog }));
    await page.route('https://api.rss2json.com/v1/api.json?*', route => route.fulfill({ json: feeds.videos }));
    await use(page);
    expect(errors, 'Uncaught browser errors').toEqual([]);
  },
});
