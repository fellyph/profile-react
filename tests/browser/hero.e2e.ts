import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const captions = ['Meia Praia, Portugal', 'Porto de Mós, Portugal', 'Praia da Batata, Portugal'];

const formats = { av1: /-av1-\w+\.mp4$/, webm: /\.webm$/, mp4: /(?<!-av1-\w+)\.mp4$/ };

for (const [format, clips] of Object.entries(formats)) {
  test(`plays each scene once in ${format} before reshuffling`, async ({ page }) => {
    if (format === 'mp4') {
      await page.setViewportSize({ width: 390, height: 844 });
    }
    // Browsers without a format skip to the next source.
    if (format !== 'av1') await page.route(formats.av1, route => route.abort());
    if (format === 'mp4') await page.route(formats.webm, route => route.abort());
    const requested = new Set<string>();
    page.on('request', request => {
      if (clips.test(request.url())) requested.add(request.url());
    });
    await page.goto('/');

    const video = page.locator('video');
    const canvas = page.locator('.ascii-hero__canvas');
    const seen: string[] = [];
    let previous = '';
    for (let i = 0; i <= captions.length; i++) {
      await page.waitForFunction(last => {
        const clip = document.querySelector('video');
        return clip && clip.currentSrc !== last && !clip.paused && clip.currentTime > 0.6;
      }, previous);
      await expect(video).toHaveCount(1);
      previous = await video.evaluate((clip: HTMLVideoElement) => clip.currentSrc);
      expect(previous).toMatch(clips);
      if (i === 0) expect(requested.size, 'Only the playing scene should load').toBe(1);
      await expect(canvas).toHaveCSS('opacity', '1');
      const painted = await canvas.evaluate((el: HTMLCanvasElement) =>
        el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
          .some((value, index) => index % 4 === 0 && value > 150)
      );
      expect(painted, 'The ASCII canvas should have visible highlights').toBe(true);
      const location = page.locator('.place');
      const caption = await location.innerText();
      const label = await location.boundingBox();
      const controls = await page.locator('.ascii-hero__controls').boundingBox();
      expect(label!.x + label!.width).toBeLessThanOrEqual(controls!.x);
      expect(caption).not.toBe(seen[seen.length - 1]);
      seen.push(caption);
      // Exercise the real ended event without waiting through every clip.
      if (i < captions.length) {
        await video.evaluate((clip: HTMLVideoElement) => { clip.currentTime = clip.duration - 0.2; });
      }
    }
    expect(new Set(seen.slice(0, captions.length))).toEqual(new Set(captions));
    expect(captions).toContain(seen[captions.length]);
    expect(requested.size).toBe(captions.length);
  });
}

test('pauses offscreen and preserves a manual pause on return', async ({ page }) => {
  await page.goto('/');
  const video = page.locator('video');
  await expect(video).toHaveJSProperty('paused', false);
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty('paused', true);
  await page.locator('#ascii-hero').scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty('paused', false);
  await page.getByRole('button', { name: 'Pause ASCII animation' }).click();
  await expect(video).toHaveJSProperty('paused', true);
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
  await page.locator('#ascii-hero').scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty('paused', true);
  await page.getByRole('button', { name: 'Play ASCII animation' }).click();
  await expect(video).toHaveJSProperty('paused', false);
});

test('reduced motion waits for explicit playback and leaves the globe still', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'media') requests.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Spin globe' })).toBeVisible();
  await expect(page.locator('.place')).toHaveText('Meia Praia, Portugal');
  await expect(page.locator('video')).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.getByRole('button', { name: 'Play ASCII animation' }).click();
  await expect(page.locator('video')).toHaveJSProperty('paused', false);
  await expect(page.locator('.ascii-hero__canvas')).toHaveCSS('opacity', '1');
  await expect(page.getByRole('button', { name: 'Spin globe' })).toBeVisible();
});

test('leaves the touch controls out of the desktop layout', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.ascii-hero__stage--ready')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next beach' })).toBeHidden();
  await expect(page.locator('.ascii-hero__hint')).toBeHidden();
});

/** Puts one finger on the middle of the scene. */
async function touchScene(page: Page) {
  const session = await page.context().newCDPSession(page);
  const box = (await page.locator('.ascii-hero__canvas').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [{ x, y }]);
  return {
    move: (dx: number, dy: number) => send('touchMove', [{ x: x + dx, y: y + dy }]),
    lift: () => send('touchEnd', []),
  };
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    // Keep the scenes in file order so every run starts at Meia Praia.
    await page.addInitScript(() => { Math.random = () => 0.99; });
    await page.goto('/');
    await expect(page.locator('.ascii-hero__stage--ready')).toBeVisible();
  });

  test('the scene follows a sideways drag', async ({ page }) => {
    // The sun is the brightest part of the frame behind the characters.
    const sun = () => page.locator('.ascii-hero__glow').evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
      let total = 0;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 2] < 200) continue;
        total++;
        sum += (i / 4) % width;
      }
      return sum / total / width;
    });

    await expect(page.locator('.ascii-hero__hint')).toBeVisible();
    const finger = await touchScene(page);
    for (let dx = -10; dx >= -170; dx -= 20) await finger.move(dx, 0);
    await expect(page.locator('.ascii-hero__hint')).toHaveCount(0);
    // The view holds for as long as the finger stays down.
    await page.waitForTimeout(2000);
    const left = await sun();
    for (let dx = -150; dx <= 170; dx += 20) await finger.move(dx, 0);
    await page.waitForTimeout(1000);
    const right = await sun();
    await finger.lift();
    expect(right - left).toBeGreaterThan(0.2);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('a vertical swipe on the scene still scrolls the page', async ({ page }) => {
    // Chrome's synthesizeScrollGesture doesn't scroll any part of the page on Linux.
    const finger = await touchScene(page);
    for (let dy = -15; dy >= -150; dy -= 15) await finger.move(0, dy);
    await finger.lift();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await expect(page.locator('.ascii-hero__hint')).toBeVisible();
  });

  test('Next changes the beach and resumes a paused scene', async ({ page }) => {
    const next = page.getByRole('button', { name: 'Next beach' });
    await next.tap();
    await expect(page.locator('.place')).toHaveText(captions[1]);
    await page.getByRole('button', { name: 'Pause ASCII animation' }).tap();
    await expect(page.locator('video')).toHaveJSProperty('paused', true);
    await next.tap();
    await expect(page.locator('.place')).toHaveText(captions[2]);
    await expect(page.locator('video')).toHaveJSProperty('paused', false);
  });

  test('reduced motion keeps the camera still and offers no drag hint', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Play ASCII animation' }).tap();
    await expect(page.getByRole('button', { name: 'Next beach' })).toBeVisible();
    await expect(page.locator('.ascii-hero__hint')).toHaveCount(0);
  });
});
