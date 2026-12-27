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
      const pause = await page.getByRole('button', { name: 'Pause ASCII animation' }).boundingBox();
      expect(label!.x + label!.width).toBeLessThanOrEqual(pause!.x);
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
