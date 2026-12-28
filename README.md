# Fellyph Cintra’s profile

A React and TypeScript profile with three animated ASCII beach scenes, a globe of conference talks, and independent WordPress and YouTube feeds.

## Run locally

Use Node.js 24 and npm to match CI. With nvm, `nvm use` reads the version from `.nvmrc`. Run `npm ci`, then `npm start` and open [localhost:3000](http://localhost:3000). No API keys are required.

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check application and test types |
| `npm test -- --runInBand` | Run the Jest suite |
| `TZ=Asia/Tokyo npm test -- --runInBand` | Check calendar dates across the UTC day boundary |
| `npm test -- --coverage` | Generate a report in `coverage/` |
| `npm run build` | Generate the static site in `build/` |
| `npm run test:unit` | Run Jest with CI coverage limits |
| `npm run test:build` | Check icons and file sizes in an existing build |
| `npm run test:e2e` | Run Playwright against an existing build |
| `npm run test:lighthouse` | Measure mobile and desktop performance on an existing build |
| `npm run poster` | Redraw the hero poster and the share card from an existing build |
| `npm run test:ci` | Type-check, run Jest, build the site and run both production suites |

## Run the CI checks

Use Node.js 24 and Google Chrome. Chrome supports the same WebM and MP4 codecs as the hero clips.
If Chrome is missing, install it with `npx playwright install chrome` after `npm ci`.

```sh
npm ci
TZ=Asia/Tokyo npm run test:ci
```

GitHub Actions runs on pull requests, pushes to `master` or `main`, and manual dispatch. A new push to a PR cancels the run in progress for that PR. Dependabot proposes npm updates weekly and action updates monthly.
The browser tests serve `build/` on `127.0.0.1:4173`. They use local feed responses so a provider outage cannot break CI.
Jest checks calendar dates in Tokyo and the profile browser tests use Los Angeles.

- Jest requires 90% coverage of statements, lines and functions, plus 80% of branches.
- The production checks allow 96 KiB of gzipped JavaScript and CSS combined, 80 KiB for the poster, 125,000 bytes per AV1 clip and 250,000 bytes per fallback clip. The sizes with React 19 are about 92 KiB, 66 KiB, at most 99,000 and at most 233,000 bytes respectively.
- Playwright exercises the three video formats, motion preferences, keyboard navigation, the talks globe, feed failures, and offline and JavaScript-free fallbacks. Axe checks narrow and desktop screens. Separate tests exercise enlarged text, deep links, browser history and delayed feeds.

On failure, download the `browser-failures` artifact from GitHub Actions within seven days.
Open a recorded trace with `npx playwright show-trace path/to/trace.zip`.

### Read the performance report

Pull requests and manual CI runs audit the built homepage in Chrome. The job summary shows the median for each metric over three cold loads per device. Download the `lighthouse` artifact within seven days to inspect individual reports. For same-repository PRs, CI updates one comment per PR. Forks and Dependabot use the read-only summary.

The 0–100 score measures Lighthouse performance. CI fails when a median exceeds 2.5 s for Largest Contentful Paint (LCP) or 0.1 for Cumulative Layout Shift (CLS). The report is still posted when that happens. Total Blocking Time is a lab diagnostic. Real-user Interaction to Next Paint (INP) requires visitor data. The local server and fixture feeds keep these runs independent of the public network, so compare CI runs with each other.

## Update the profile

- Edit the biography, links and skills in `app/html/template.html`. "Invite me to speak" opens LinkedIn.
- Babel compiles for the `browserslist` in `package.json`, so the output doesn't depend on the Node.js version that runs the build.
- Edit the Terminal colors, typography and spacing in `app/assets/css/tokens.css`. The template preloads the Latin Space Grotesk face and the poster. If the font arrives late, the browser keeps the fallback for that page view to prevent reflow. Keep the subset ranges in `app/assets/css/fonts.css` aligned with Fontsource when upgrading.
- Add an entry to `app/assets/js/globe/talksData.ts` for each talk. Take the month from the event page and keep the newest talk first. Set `lang` for titles in a different language from the page. The first entry is selected on load. The HTML build uses the same data to link to events before the interactive globe loads.
- Set feed URLs in `app/assets/js/feeds/feedClients.ts`. Production uses the same-origin `/blog-posts` Worker for the public WordPress query. Development and static hosts without that route use the direct feed. The headings and source links are static. Each section reserves room for its cards while the provider responds, with a 10-second timeout. WordPress thumbnails prefer WebP at each available width and fall back to the original format.
- Set the hero clips, captions and camera framing in `app/assets/js/hero/heroScenes.ts`. Each cycle shuffles the three scenes and avoids repeating the last one. Only the current video loads.
- `app/assets/js/hero/glyphPicker.ts` samples six points inside each character cell. Flat areas follow `ASCII_RAMP`. Edges use the printable character whose shape fits best, measured from the visitor's own font. A character stays until another one fits clearly better, which keeps video noise from flickering.
- `app/assets/js/hero/sceneSweep.ts` changes scenes with a band of green noise that moves down the screen. With reduced motion the scene changes at once.
- The hero targets 20 fps. The first draw doesn't count because it also measures the font. After 12 draws averaging more than 8 ms it caps playback rendering at 12 fps. Above 16 ms it also widens the ASCII cells. Both settings recover as drawing gets faster.
- The hero camera follows a 12-second loop across scenes. Moving the mouse steers the view until the pointer leaves or rests for 1.5 seconds. On touch screens, dragging sideways moves the scene with the finger and the view holds for 1.5 seconds after release. Vertical swipes still scroll the page. Pause freezes both the clip and the camera. Reduced motion keeps the camera still even if the visitor presses Play.
- Touch screens and windows up to 800 px wide also show a Next button, which sweeps to the next beach. A short hint about dragging goes away after the first drag.
- Keep silent AV1, VP9 (WebM) and H.264 (MP4) versions in `app/assets/video/`. Browsers play the first one they support. Create the AV1 file with `ffmpeg -i clip.mp4 -an -c:v libsvtav1 -preset 2 -crf 45 -g 240 -pix_fmt yuv420p -movflags +faststart clip-av1.mp4`. The Meia Praia poster appears during initial loading, when all clips fail or when a visitor prefers reduced motion. After changing the renderer, install `cwebp` (libwebp), run `npm run build` and `npm run poster`, then build again. The script also redraws `app/assets/images/social-preview.jpg`.

## Check the production build

Run `npm run build` and serve the contents of `build/` over HTTPS or localhost. For example, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory build` and open [localhost:8080](http://localhost:8080).

The production service worker caches the page, scripts, styles, fonts, icons and static poster. Reload offline after the first visit to check the fallback. Video playback and fresh feed content require a network connection.

## Agent discovery

Run `npm run build` and `node tests/serve.mjs` to exercise the production files and Worker handlers at [localhost:4173](http://127.0.0.1:4173). The homepage serves HTML by default. Request Markdown with `curl -i -H 'Accept: text/markdown' http://127.0.0.1:4173/`. The Markdown includes the static profile, talks and links to the live feeds. There is no tokenizer in the build.

- The sitemap lists only the homepage. Its URL comes from the HTML canonical link when present and defaults to `https://fellyph.com.br/`. The build regenerates it, the Markdown, discovery cards and skill digest on each run. Keep section anchors and external links out of the sitemap.
- Review [the crawler policy](agents/robots.txt) before publishing. It allows search, blocks named training crawlers and declines AI training and AI input. The public read-only tools remain accessible. Robots directives express preferences and cannot enforce access control.
- The [talk finder skill](agents/SKILL.md) describes the shared search. WebMCP registers it on page load in supporting browsers. In Chrome with WebMCP enabled, run `search_talks` with `{"query":"WebMCP"}` in the Application panel. Expect Faro and Rotterdam. The tool leaves the globe selection unchanged.
- The MCP route supports stateless JSON responses over Streamable HTTP (2025-11-25). The A2A route supports synchronous JSON-RPC `SendMessage` (1.0) with text search terms. Both use the same local talk list. Neither calls a model or the feed providers.

### Release checks

Package `build/` with the [Spacefast file router](https://spacefast.com/docs/functions/) from this checkout after installing dependencies. Check `sf publish build --target preview --dry-run --json` for the Worker bundle and the `.well-known` files. Run `(cd build && sf routing inspect)` to check the two forced homepage rewrites. A static file server alone cannot run the negotiation or POST handlers.

After deployment, check the homepage both with and without the Markdown header, including the `Link` and `Vary` headers. Verify that both cards resolve to working services on the canonical host before publishing DNS.

[The DNS-AID zone fragment](agents/dns-aid.zone) is a separate operator change. Add the records to the existing authoritative zone. The [draft discovery parameters](https://datatracker.ietf.org/doc/html/draft-blwm-dawn-common-discovery-parameters) use experimental numeric keys here, so confirm client support before rollout. Use the DNS provider's DNSSEC signing workflow, verify the matching DS at the parent through the registrar and check both answers through a validating resolver. Expect the SVCB answers and the `ad` flag.

```sh
dig @1.1.1.1 +dnssec _a2a._agents.fellyph.com.br TYPE64
dig @1.1.1.1 +dnssec _mcp._agents.fellyph.com.br TYPE64
```
