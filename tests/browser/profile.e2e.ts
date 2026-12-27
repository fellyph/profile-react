import AxeBuilder from '@axe-core/playwright';
import { RECENT_TALKS } from '../../app/assets/js/globe/talksData';
import { test, expect } from './fixtures';

test.use({ reducedMotion: 'reduce', timezoneId: 'America/Los_Angeles' });

for (const width of [320, 1440]) {
  test(`fits a ${width}px screen and passes automated WCAG checks`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('link', { name: /WordPress & WebAssembly/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Playground tutorial/i })).toBeVisible();
    await expect(page.getByText('Jan 1, 2026')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const caption = await page.locator('.place').boundingBox();
    const toggle = await page.getByRole('button', { name: 'Play ASCII animation' }).boundingBox();
    expect(caption!.x + caption!.width).toBeLessThanOrEqual(toggle!.x);

    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map(({ id, nodes }) => ({
      id,
      failures: nodes.map(node => [node.target, node.failureSummary]),
    }))).toEqual([]);
  });
}

test('keyboard visitors can skip the header and reach each section', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#about$/);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Automattic' })).toBeFocused();

  const menu = page.getByRole('navigation', { name: 'Sections' });
  for (const [label, heading] of [
    ['Talks', /Recent talks/i],
    ['Blog', /Latest blog posts/i],
    ['Videos', /Latest videos/i],
    ['About', /Fellyph Cintra/i],
  ] as const) {
    await menu.getByRole('link', { name: label }).press('Enter');
    await expect(page.getByRole('heading', { name: heading })).toBeInViewport();
    await expect(menu.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'location');
    await expect(menu.locator('[aria-current]')).toHaveCount(1);
  }
});

test('picking a talk by keyboard changes the spotlight and stops rotation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Spin globe' }).click();
  await expect(page.getByRole('button', { name: 'Pause globe rotation' })).toBeVisible();
  const city = page.getByRole('button', { name: /Rotterdam.*WordPress meetup/i });
  await city.press('Enter');
  await expect(city).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('list', { name: 'Talk locations' })
    .getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Spin globe' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /WebMCP and the Agentic Web/i })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Event details' }))
    .toHaveAttribute('href', 'https://www.meetup.com/rotterdam-wordpress-meetup/events/313203674/');
});

test('a failed blog request leaves the video feed usable', async ({ page }) => {
  await page.route('/blog-posts', route => route.fulfill({ status: 503 }));
  await page.goto('/');
  const fallback = page.getByText(/Could not load latest updates/);
  await expect(fallback.getByRole('link', { name: 'Visit blog' }))
    .toHaveAttribute('href', 'https://blog.fellyph.com.br/');
  await expect(page.getByRole('link', { name: /Playground tutorial/i }))
    .toHaveAttribute('href', 'https://www.youtube.com/watch?v=example');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the share card is in the static HTML and its image is served at the declared size', async ({ page }) => {
    await page.goto('/');
    const siteUrl = 'https://fellyph.com.br/';
    const imagePath = 'social-preview.jpg';
    const head = page.locator('head');
    await expect(head.locator('link[rel="canonical"]')).toHaveAttribute('href', siteUrl);
    await expect(head.locator('meta[property="og:url"]')).toHaveAttribute('content', siteUrl);
    await expect(head.locator('meta[property="og:title"]')).toHaveAttribute('content', await page.title());
    await expect(head.locator('meta[property="og:description"]')).toHaveAttribute('content', /open web/);
    await expect(head.locator('meta[property="og:image"]')).toHaveAttribute('content', siteUrl + imagePath);
    await expect(head.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /ASCII sunset/);
    await expect(head.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(head.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    await expect(head.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(head.locator('meta[name="twitter:image"]')).toHaveAttribute('content', siteUrl + imagePath);

    const imageResponse = await page.goto('/' + imagePath);
    expect(imageResponse?.ok()).toBe(true);
    expect(imageResponse?.headers()['content-type']).toBe('image/jpeg');
    await expect(page.locator('img')).toHaveJSProperty('naturalWidth', 1200);
    await expect(page.locator('img')).toHaveJSProperty('naturalHeight', 630);
  });

  test('the biography, poster and feed links remain available', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fellyph Cintra');
    await expect(page.locator('noscript .place')).toBeVisible();
    await expect(page.locator('noscript .place')).toHaveText('Meia Praia, Portugal');
    await expect(page.locator('.content-section__more')).toHaveText(['Invite me to speak', 'Visit blog', 'Visit YouTube']);
    await expect(page.getByText('In Portuguese')).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'WebMCP and the Agentic Web' }))
      .toHaveAttribute('href', 'https://www.meetup.com/rotterdam-wordpress-meetup/events/313203674/');
    await expect(page.locator('.talks-globe__hint')).toBeHidden();
    await expect(page.getByText('Rotterdam · WordPress meetup · Nov 2026')).toBeVisible();
    await page.getByRole('link', { name: 'View talks' }).click();
    await expect(page.locator('#talks-globe-heading')).toBeInViewport();
  });
});

test('all section links still work when the script fails to download', async ({ page }) => {
  await page.route('**/main-*.js', route => route.abort());
  await page.goto('/');
  for (const link of await page.locator('.sections a, a.button.primary').all()) {
    await link.press('Enter');
    await expect(page.locator((await link.getAttribute('href'))!)).toBeInViewport();
  }
  await expect(page.locator('.talks-globe__fallback a'))
    .toHaveCount(RECENT_TALKS.filter(talk => talk.url).length);
  await expect(page.locator('.content-section__more')).toHaveCount(3);
});

test('enlarged text keeps the menu and talk controls within the viewport', async ({ page }) => {
  await page.goto('/');
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 401, 801, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const clipped = await page.locator('.sections a, .talks-globe__pin-btn')
      .evaluateAll(controls => controls.filter(el => el.scrollWidth > el.clientWidth + 1)
        .map(el => el.textContent));
    expect(clipped).toEqual([]);
  }
});

test('keyboard selection brings the localized title and event link into reach', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  for (const [city, lang] of [['Curitiba', 'pt-BR'], ['Belo Horizonte', 'pt-BR'], ['Sevilla', 'es']]) {
    await page.getByRole('button', { name: new RegExp(city) }).press('Enter');
    const title = page.locator('.talks-globe__talk-title');
    await expect(title).toHaveAttribute('lang', lang);
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Event details' })).toBeFocused();
  }
  for (const name of ['Spin globe', 'Play ASCII animation']) {
    await expect(page.getByRole('button', { name })).not.toHaveAttribute('aria-pressed');
  }
});
