import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import lighthouse from 'lighthouse';
import desktop from 'lighthouse/core/config/desktop-config.js';
import puppeteer from 'puppeteer-core';
import feeds from './browser/feeds.json' with { type: 'json' };
import { server } from './serve.mjs';

const origin = 'http://127.0.0.1:4173';
const directory = 'test-results/lighthouse';
const MAX_LCP_MS = 2500;
const MAX_CLS = 0.1;

async function audit(browser, device, run) {
  const page = await browser.newPage();
  try {
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      const blog = url.origin === origin && url.pathname === '/blog-posts';
      if (blog || url.hostname === 'api.rss2json.com') {
        return request.respond({
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': origin },
          body: JSON.stringify(blog ? feeds.blog : feeds.videos),
        });
      }
      return url.origin === origin ? request.continue() : request.abort();
    });

    const { lhr, report } = await lighthouse(origin + '/', {
      onlyCategories: ['performance'], output: 'html', logLevel: 'error',
    }, device === 'Desktop' ? desktop : undefined, page);
    if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
    writeFileSync(`${directory}/${device}-${run}.html`, report);
    const metrics = [
      lhr.categories.performance.score,
      lhr.audits['largest-contentful-paint'].numericValue,
      lhr.audits['cumulative-layout-shift'].numericValue,
      lhr.audits['total-blocking-time'].numericValue,
    ];
    if (!metrics.every(Number.isFinite)) throw new Error('Missing Lighthouse metrics');
    console.log(device, run, metrics);
    return metrics;
  } finally {
    await page.close();
  }
}

async function measure(browser, device, missed) {
  const runs = [];
  for (let i = 1; i <= 3; i++) runs.push(await audit(browser, device, i));
  const [score, lcp, cls, tbt] = runs[0].map((_, i) => runs.map(row => row[i]).sort((a, b) => a - b)[1]);
  if (lcp > MAX_LCP_MS) missed.push(`${device} LCP ${(lcp / 1000).toFixed(2)} s`);
  if (cls > MAX_CLS) missed.push(`${device} CLS ${cls.toFixed(3)}`);
  return `| ${device} | ${Math.round(score * 100)}/100 | ${(lcp / 1000).toFixed(2)} s | ${cls.toFixed(3)} | ${Math.round(tbt)} ms |`;
}

let browser;
try {
  mkdirSync(directory, { recursive: true });
  browser = await puppeteer.launch({ channel: 'chrome', headless: true });
  const missed = [];
  const summary = [
    '### Core Web Vitals · Lighthouse lab results', '',
    '| Device | Performance | LCP | CLS | Total blocking time |',
    '| --- | ---: | ---: | ---: | ---: |',
    await measure(browser, 'Mobile', missed),
    await measure(browser, 'Desktop', missed), '',
    `Medians of three cold loads per device with local feed fixtures. CI fails above LCP ${MAX_LCP_MS / 1000} s or CLS ${MAX_CLS}.`,
    ...(missed.length ? [`**Over the limit:** ${missed.join(', ')}.`] : []),
    'The score is Lighthouse performance. Real-user INP and the field assessment require visitor data.',
  ].join('\n');
  console.log(summary);
  const { GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env;
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, summary + '\n');
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `summary<<END_REPORT\n${summary}\nEND_REPORT\n`);
  // Fail only after the report is written, so the PR still shows the numbers.
  if (missed.length) process.exitCode = 1;
} finally {
  server.close();
  await browser?.close();
}
