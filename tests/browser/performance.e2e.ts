import { test, expect } from './fixtures';

test.use({ reducedMotion: 'reduce' });

for (const width of [320, 412]) {
  test(`a late font keeps the mobile hero in place at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 823 });
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/*.woff2', async route => {
      await pending;
      await route.continue();
    });

    const positions = () => page.locator('h1, .role, .bio, .actions, .landscape')
      .evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const paint = performance.getEntriesByName('first-contentful-paint')[0];
      // Let the browser paint the fallback before releasing the held request.
      return paint && performance.now() - paint.startTime > 250;
    });
    const before = await positions();
    release();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('load');
    expect(await positions()).toEqual(before);
    await expect(page.locator('link[rel=preload][as=font][crossorigin]')).toHaveCount(1);
    const poster = page.locator('link[rel=preload][as=image][fetchpriority=high]');
    const href = await poster.evaluate((link: HTMLLinkElement) => link.href);
    expect(await page.locator('.landscape').evaluate(el => getComputedStyle(el).backgroundImage))
      .toContain(href);
    expect(await page.evaluate(url => performance.getEntriesByName(url).length, href)).toBe(1);
  });
}

test('a static host can still load the public blog feed', async ({ page }) => {
  await page.route('/blog-posts', route => route.fulfill({ status: 404 }));
  await page.route('https://blog.fellyph.com.br/wp-json/wp/v2/posts?*', route => route.fulfill({
    json: [{ id: 1, title: { rendered: 'Direct feed' }, link: 'https://blog.fellyph.com.br/' }],
  }));
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Direct feed' })).toBeVisible();
});
