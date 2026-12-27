// Renders the static hero poster from an existing build. Run it after the ASCII renderer changes.
import { writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { server } from './serve.mjs';

const poster = 'app/assets/video/meia-praia-ascii.webp';
const browser = await puppeteer.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  // Reduced motion holds the camera still. This order plays Meia Praia first.
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument(() => { Math.random = () => 0.99; });
  await page.goto('http://127.0.0.1:4173/');
  await page.click('.ascii-hero__toggle');
  await page.waitForFunction(() => document.querySelector('video').currentTime > 3);
  await page.click('.ascii-hero__toggle');
  // Capture the scene alone. The page adds its gradients and controls over the poster.
  await page.addStyleTag({ content: `
    .intro, .place, .ascii-hero__toggle { visibility: hidden; }
    .landscape::after { display: none; }
    .landscape { width: 922px; height: 539px; }
    .ascii-hero__canvas { transition: none; }
    .ascii-hero__glow { display: none; }
  ` });
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 500)));
  const covered = await page.$eval('.landscape', scene => {
    const { left, top, width, height } = scene.getBoundingClientRect();
    return [[1, 1], [width - 1, height - 1]].every(([x, y]) =>
      document.elementFromPoint(left + x, top + y)?.matches('.ascii-hero__canvas'));
  });
  if (!covered) throw new Error('Something covers the scene, so the poster would be wrong');
  const png = await (await page.$('.landscape')).screenshot({ encoding: 'base64' });
  const webp = await page.evaluate(async source => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + source;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    // Repeated characters in few colors are smaller lossless than lossy. The
    // glow would add gradients, so it only appears once the video plays.
    const pixels = ctx.getImageData(0, 0, image.width, image.height);
    pixels.data.forEach((value, i) => { pixels.data[i] = Math.round(value / 32) * 32; });
    for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = 255;
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/webp', 1).split(',')[1];
  }, png);
  const bytes = Buffer.from(webp, 'base64');
  writeFileSync(poster, bytes);
  console.log(`${poster}: ${bytes.length} bytes`);
} finally {
  server.close();
  await browser.close();
}
