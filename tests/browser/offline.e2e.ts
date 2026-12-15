import { test, expect } from './fixtures';

test.use({ serviceWorkers: 'allow' });

test('an offline reload keeps talks and the poster available without caching video', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const type = await page.evaluate(async () => {
    const response = await fetch('/', { headers: { Accept: 'text/markdown' } });
    return response.headers.get('Content-Type');
  });
  expect(type).toContain('text/markdown');
  const cached = await page.evaluate(async () => {
    const cachesByName = await Promise.all((await caches.keys()).map(key => caches.open(key)));
    const requests = await Promise.all(cachesByName.map(cache => cache.keys()));
    return requests.flat().map(request => new URL(request.url).pathname);
  });
  expect(cached.some(path => /\.(webm|mp4)$/.test(path))).toBe(false);
  expect(cached).toContain('/manifest.json');

  // Do not let the normal online feed fixtures answer while disconnected.
  await page.unrouteAll({ behavior: 'wait' });
  await context.setOffline(true);
  const response = await page.reload();
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(page.getByText(/Could not load latest updates/)).toHaveCount(2);
  await page.getByRole('button', { name: /Gdynia/i }).click();
  await expect(page.getByRole('link', { name: 'Event details' }))
    .toHaveAttribute('href', 'https://cmsconf.com/previous-editions/2026/');

  await page.locator('#ascii-hero').scrollIntoViewIfNeeded();
  await expect(page.locator('video')).toHaveCount(0);
  await expect(page.locator('.place')).toHaveText('Meia Praia, Portugal');
  await page.locator('.landscape').evaluate(async el => {
    const poster = new Image();
    poster.src = getComputedStyle(el).backgroundImage.match(/url\("([^"]+)"\)/)![1];
    await poster.decode();
  });
});
