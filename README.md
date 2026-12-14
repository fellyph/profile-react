# Fellyph Cintra’s profile

A React and TypeScript profile with three animated ASCII beach scenes, a globe of conference talks, and independent WordPress and YouTube feeds.

## Run locally

Use Node.js 24 and npm to match CI. Run `npm ci`, then `npm start` and open [localhost:3000](http://localhost:3000). No API keys are required.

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
| `npm run test:ci` | Type-check, run Jest, build the site and run both production suites |

## Run the CI checks

Use Node.js 24 and Google Chrome. Chrome supports the same WebM and MP4 codecs as the hero clips.
If Chrome is missing, install it with `npx playwright install chrome` after `npm ci`.

```sh
npm ci
TZ=Asia/Tokyo npm run test:ci
```

GitHub Actions runs on pull requests, pushes to `master` or `main`, and manual dispatch.
The browser tests serve `build/` on `127.0.0.1:4173`. They use local feed responses so a provider outage cannot break CI.
Jest checks calendar dates in Tokyo and the profile browser tests use Los Angeles.

- Jest requires 90% coverage of statements, lines and functions, plus 80% of branches.
- The production checks allow 80 KiB of gzipped JavaScript and CSS combined, 110 KiB for the poster and 250,000 bytes per clip. The starting sizes are about 66 KiB, 85 KiB and at most 233,000 bytes respectively.
- Playwright exercises both video formats, motion preferences, keyboard navigation, the talks globe, feed failures, and offline and JavaScript-free fallbacks. Axe checks narrow and desktop screens. Separate tests exercise enlarged text, deep links, browser history and delayed feeds.

On failure, download the `browser-failures` artifact from GitHub Actions within seven days.
Open a recorded trace with `npx playwright show-trace path/to/trace.zip`.

## Update the profile

- Edit the biography, links and skills in `app/html/template.html`.
- Edit the Terminal colors, typography and spacing in `app/assets/css/tokens.css`. The build bundles Space Grotesk through Fontsource.
- Add an entry to `app/assets/js/globe/talksData.ts` for each talk. Set `lang` for titles in a different language from the page. The first entry is selected on load. The HTML build uses the same data to link to events before the interactive globe loads.
- Set feed URLs in `app/assets/js/feeds/feedClients.ts`. The headings and source links are static. Each section reserves room for its cards while the provider responds, with a 10-second timeout. WordPress thumbnails use the widths available in featured media.
- Set the hero clips, captions and camera framing in `app/assets/js/hero/heroScenes.ts`. Each cycle shuffles the three scenes and avoids repeating the last one. Only the current video loads.
- The hero targets 20 fps. After 12 draws averaging more than 8 ms it caps playback rendering at 12 fps. Above 16 ms it also widens the ASCII cells. Both settings recover as drawing gets faster.
- The hero camera follows a 12-second loop across scenes. Moving the mouse steers the view until the pointer leaves or rests for 1.5 seconds. Pause freezes both the clip and the camera. Reduced motion keeps the camera still even if the visitor presses Play.
- Keep silent WebM and MP4 versions in `app/assets/video/`. The Meia Praia poster appears during initial loading, when all clips fail or when a visitor prefers reduced motion.

## Check the production build

Run `npm run build` and serve the contents of `build/` over HTTPS or localhost. For example, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory build` and open [localhost:8080](http://localhost:8080).

The production service worker caches the page, scripts, styles, fonts, icons and static poster. Reload offline after the first visit to check the fallback. Video playback and fresh feed content require a network connection.
