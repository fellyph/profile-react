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

## Update the profile

- Edit the biography, links and skills in `app/html/template.html`.
- Edit the Terminal colors, typography and spacing in `app/assets/css/tokens.css`. The build bundles Space Grotesk through Fontsource.
- Add an entry to `app/assets/js/globe/talksData.ts` for each talk. The first entry is selected on load.
- Set feed URLs in `app/assets/js/feeds/feedClients.ts`. Each section gives its provider 10 seconds to respond and links to the source if the request fails.
- Set the hero clips, captions and camera framing in `app/assets/js/hero/heroScenes.ts`. Each cycle shuffles the three scenes and avoids repeating the last one. Only the current video loads.
- The hero camera follows a 12-second loop across scenes. Moving the mouse steers the view until the pointer leaves or rests for 1.5 seconds. Pause freezes both the clip and the camera. Reduced motion keeps the camera still even if the visitor presses Play.
- Keep silent WebM and MP4 versions in `app/assets/video/`. The Meia Praia poster appears during initial loading, when all clips fail or when a visitor prefers reduced motion.

## Check the production build

Run `npm run build` and serve the contents of `build/` over HTTPS or localhost. For example, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory build` and open [localhost:8080](http://localhost:8080).

The production service worker caches the page, scripts, styles, fonts, icons and static poster. Reload offline after the first visit to check the fallback. Video playback and fresh feed content require a network connection.
