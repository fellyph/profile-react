import { test, expect } from './fixtures';

test.use({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });

const blogURL = 'https://blog.fellyph.com.br/wp-json/wp/v2/posts?*';
const videosURL = 'https://api.rss2json.com/v1/api.json?*';

function sampleFeeds(baseURL: string) {
  const posts = Array.from({ length: 6 }, (_, id) => ({
    id,
    title: { rendered: 'WordPress &amp; WebAssembly ' + id },
    date: '2026-01-01T00:01:00',
    link: 'https://blog.fellyph.com.br/' + id,
    excerpt: { rendered: 'Running WordPress in the browser. '.repeat(4) },
    _embedded: { 'wp:featuredmedia': [{
      media_details: { sizes: {
        medium: { width: 300, source_url: baseURL + '/icon-96.png' },
        medium_large: { width: 768, source_url: baseURL + '/icon-512.png' },
      } },
    }] },
  }));
  const videos = {
    status: 'ok',
    items: posts.map(({ id }) => ({
      title: 'Playground tutorial ' + id,
      link: 'https://www.youtube.com/watch?v=example' + id,
      pubDate: '2026-01-02 18:00:00',
      thumbnail: baseURL + '/icon-192.png',
    })),
  };
  return { posts, videos };
}

test('a fresh deep link reaches each section after React mounts', async ({ page, baseURL }) => {
  const { posts, videos } = sampleFeeds(baseURL!);
  await page.route(blogURL, route => route.fulfill({ json: posts }));
  await page.route(videosURL, route => route.fulfill({ json: videos }));
  for (const id of ['talks-globe-heading', 'blog-posts-heading', 'youtube-videos-heading']) {
    await page.goto('/?section=' + id + '#' + id);
    await expect(page.locator('.card-link')).toHaveCount(12);
    await expect(page.locator('#' + id)).toBeInViewport();
    await expect(page.locator('.sections [aria-current]')).toHaveAttribute('href', '#' + id);
  }
  const thumbnail = page.locator('#blog-posts img').first();
  await expect(thumbnail).toHaveAttribute('srcset', /300w, .*768w/);
  await expect(thumbnail).toHaveAttribute('sizes', /^auto,/);
  await expect(thumbnail).toHaveAttribute('alt', '');
  await expect(page.locator('#youtube-videos img').first()).toHaveAttribute('alt', '');
});

test('the current section follows history and manual scrolling', async ({ page }) => {
  await page.goto('/');
  const current = page.locator('.sections [aria-current]');
  await page.locator('.sections a[href="#talks-globe-heading"]').click();
  await expect(current).toHaveText('Talks');
  await page.locator('.sections a[href="#youtube-videos-heading"]').click();
  await expect(current).toHaveText('Videos');
  await page.goBack();
  await expect(current).toHaveText('Talks');
  await page.goForward();
  await expect(current).toHaveText('Videos');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(current).toHaveText('About');
});

for (const width of [390, 1440]) {
  for (const response of ['posts', 'empty', 'error']) {
    test(`Videos stays visible at ${width}px when delayed blog returns ${response}`, async ({ page, baseURL }) => {
      const { posts, videos } = sampleFeeds(baseURL!);
      await page.setViewportSize({ width, height: 844 });
      let release!: () => void;
      const pending = new Promise<void>(resolve => { release = resolve; });
      await page.route(blogURL, async route => {
        await pending;
        if (response === 'error') await route.fulfill({ status: 503 });
        else await route.fulfill({ json: response === 'posts' ? posts : [] });
      });
      await page.route(videosURL, async route => {
        await pending;
        await route.fulfill({ json: videos });
      });
      await page.goto('/');
      const heading = page.locator('#youtube-videos-heading');
      try {
        await expect(page.getByRole('status')).toHaveCount(2);
        await page.locator('.sections a[href="#youtube-videos-heading"]').press('Enter');
        await expect(heading).toBeInViewport();
      } finally {
        release();
      }
      await expect(page.getByRole('status')).toHaveCount(0);
      await expect(page.locator('#youtube-videos .card-link')).toHaveCount(6);
      await expect(heading).toBeInViewport();
      await expect(page.locator('.sections [aria-current]')).toHaveText('Videos');
    });
  }
}
