import { test, expect } from './fixtures';

const captions = ['Meia Praia, Portugal', 'Porto de Mós, Portugal', 'Praia da Batata, Portugal'];

for (const format of ['webm', 'mp4']) {
  test(`plays each scene once in ${format} before reshuffling`, async ({ page }) => {
    if (format === 'mp4') {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.route('**/*.webm', route => route.abort());
    }
    const requested = new Set<string>();
    page.on('request', request => {
      if (request.url().endsWith('.' + format)) requested.add(request.url());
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
      expect(previous).toMatch(new RegExp('\\.' + format + '$'));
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

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    // Keep the scenes in file order so every run starts at Meia Praia.
    await page.addInitScript(() => { Math.random = () => 0.99; });
    await page.goto('/');
    await expect(page.locator('.ascii-hero__stage--ready')).toBeVisible();
  });

  test('the scene follows a sideways drag', async ({ page }) => {
    const touch = await page.context().newCDPSession(page);
    const box = (await page.locator('.ascii-hero__canvas').boundingBox())!;
    const y = box.y + box.height / 2;
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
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
    await send('touchStart', 195);
    for (let x = 185; x >= 25; x -= 20) await send('touchMove', x);
    await expect(page.locator('.ascii-hero__hint')).toHaveCount(0);
    // The view holds for as long as the finger stays down.
    await page.waitForTimeout(2000);
    const left = await sun();
    for (let x = 45; x <= 365; x += 20) await send('touchMove', x);
    await page.waitForTimeout(1000);
    const right = await sun();
    await send('touchEnd');
    expect(right - left).toBeGreaterThan(0.2);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('a vertical swipe on the scene still scrolls the page', async ({ page }) => {
    const touch = await page.context().newCDPSession(page);
    const box = (await page.locator('.ascii-hero__canvas').boundingBox())!;
    await touch.send('Input.synthesizeScrollGesture', {
      x: 195, y: box.y + box.height / 2, yDistance: -150, gestureSourceType: 'touch',
    });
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
