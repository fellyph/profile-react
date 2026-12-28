import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { sections } from './app';
import AsciiHero from './hero/asciiHero';

function mountSections() {
  for (const [id, content] of Object.entries({ 'ascii-hero': <AsciiHero />, ...sections })) {
    const container = document.getElementById(id);
    if (container) createRoot(container).render(content);
  }
}

// On a direct link the browser can scroll before the globe and loading grids
// replace the short static fallback. Establish their layout before anchoring.
const initialHeading = document.getElementById(location.hash.slice(1));
if (initialHeading?.matches('.content-feeds h2')) {
  flushSync(mountSections);
  initialHeading.scrollIntoView({ behavior: 'instant' });
} else {
  mountSections();
}

const menu = [...document.querySelectorAll<HTMLAnchorElement>('.sections a')].flatMap(link => {
  const target = document.getElementById(link.hash.slice(1));
  return target ? [{ link, target }] : [];
});
let active: HTMLAnchorElement | undefined;

function updateCurrentSection() {
  let current: HTMLAnchorElement | undefined = menu[0]?.link;
  for (const { link, target } of menu) {
    const top = target.getBoundingClientRect().top;
    // A short final section may never reach the top of the viewport.
    if (link.hash === location.hash && top >= 0 && top < innerHeight) {
      current = link;
      break;
    }
    if (top <= innerHeight / 4) current = link;
  }
  if (current === active) return;
  active?.removeAttribute('aria-current');
  current?.setAttribute('aria-current', 'location');
  active = current;
}

updateCurrentSection();
window.addEventListener('hashchange', updateCurrentSection);
window.addEventListener('scroll', updateCurrentSection, { passive: true });
window.addEventListener('resize', updateCurrentSection);

if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch((error) => {
      console.error('Service worker registration failed', error);
    });
  });
}
