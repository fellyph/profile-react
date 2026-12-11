import AxeBuilder from '@axe-core/playwright';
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
  await page.route('https://blog.fellyph.com.br/**', route => route.fulfill({ status: 503 }));
  await page.goto('/');
  const fallback = page.getByText(/Could not load latest updates/);
  await expect(fallback.getByRole('link', { name: 'Visit blog' }))
    .toHaveAttribute('href', 'https://blog.fellyph.com.br/');
  await expect(page.getByRole('link', { name: /Playground tutorial/i }))
    .toHaveAttribute('href', 'https://www.youtube.com/watch?v=example');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the biography, poster and feed links remain available', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fellyph Cintra');
    await expect(page.locator('noscript .place')).toBeVisible();
    await expect(page.locator('noscript .place')).toHaveText('Meia Praia, Portugal');
    await expect(page.locator('#jobs a')).toHaveText(['blog', 'YouTube']);
  });
});
