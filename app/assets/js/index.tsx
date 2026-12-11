import { createRoot } from 'react-dom/client';
import App from './app';
import AsciiHero from './hero/asciiHero';

const heroContainer = document.getElementById('ascii-hero');
if (heroContainer) {
  const heroRoot = createRoot(heroContainer);
  heroRoot.render(<AsciiHero />);
}

const container = document.getElementById('jobs');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}

if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('service-worker.js')
      .then((registration) => {
        console.log('SW registered: ', registration);
      })
      .catch((registrationError) => {
        console.log('SW registration failed: ', registrationError);
      });
  });
}
