// Renders the static hero poster and the share card from an existing build.
// Run it after the ASCII renderer changes. It needs cwebp from libwebp, which
// compresses the same pixels about 15% more than Chrome.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { server } from './serve.mjs';

const poster = 'app/assets/video/meia-praia-ascii.webp';
const card = 'app/assets/images/social-preview.jpg';
const browser = await puppeteer.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  // Reduced motion holds the camera still. This order plays Meia Praia first.
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument(() => { Math.random = () => 0.99; });
  await page.goto('http://127.0.0.1:4173/');
  // The Next button shares this class but only shows on touch and narrow screens.
  const toggle = '.ascii-hero__toggle:not(.ascii-hero__next)';
  await page.click(toggle);
  await page.waitForFunction(() => document.querySelector('video').currentTime > 3);
  await page.click(toggle);
  // Capture the scene alone. The page adds its gradients and controls over the poster.
  const posterStyle = await page.addStyleTag({ content: `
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
  const reduced = await page.evaluate(async source => {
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
    return canvas.toDataURL('image/png').split(',')[1];
  }, png);
  execFileSync('cwebp', ['-quiet', '-lossless', '-z', '9', '-o', poster, '--', '-'], {
    input: Buffer.from(reduced, 'base64'),
  });
  console.log(`${poster}: ${statSync(poster).size} bytes`);

  // The share card frames the same paused scene, with the glow, beside the name.
  await posterStyle.evaluate(style => style.remove());
  await page.setViewport({ width: 1200, height: 630 });
  await page.addStyleTag({ content: `
    body > :not(main, .card), main > :not(.hero), .intro, .place, .ascii-hero__toggle { visibility: hidden; }
    .landscape { position: fixed; inset: 0 0 0 auto; width: 800px; }
    .ascii-hero__canvas, .ascii-hero__glow { transition: none; }
    .card {
      position: fixed; inset: 32px; padding: 40px 48px;
      border: 1px solid var(--border-subtle); color: var(--text-muted); font-size: 28px;
    }
    .card .prompt { font-size: 24px; }
    .card h1 { max-width: 5em; margin: 64px 0 24px; font-size: 104px; line-height: 0.92; letter-spacing: -0.02em; }
    .card strong { display: block; color: var(--text-strong); font-weight: 600; }
  ` });
  await page.evaluate(() => {
    const text = selector => document.querySelector(selector).textContent;
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = '<div class="prompt"><span>❯</span> fellyph.com.br</div><h1></h1><strong></strong><span></span>';
    card.querySelector('h1').textContent = text('#name');
    card.querySelector('strong').textContent = text('[itemprop=jobTitle]');
    card.lastChild.textContent = 'at ' + text('[itemprop=worksFor]');
    document.body.append(card);
  });
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 500)));
  const jpeg = await page.screenshot({ path: card, type: 'jpeg', quality: 85 });
  console.log(`${card}: ${jpeg.length} bytes`);
} finally {
  server.close();
  await browser.close();
}
