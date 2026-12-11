export interface TalkPin {
  id: string;
  event: string;
  title: string;
  city: string;
  country: string;
  year: number;
  lat: number;
  lng: number;
  url?: string;
}

export const RECENT_TALKS: TalkPin[] = [
  {
    id: 'wordcamp-athens-2026',
    event: 'WordCamp Athens',
    title: 'Agentic Development with WordPress Playground',
    city: 'Athens',
    country: 'Greece',
    year: 2026,
    lat: 37.9838,
    lng: 23.7275,
    url: 'https://athens.wordcamp.org/2026/',
  },
  {
    id: 'wordcamp-brasil-2026',
    event: 'WordCamp Brasil',
    title: 'Desenvolvimento agêntico com WordPress Playground',
    city: 'Belo Horizonte',
    country: 'Brazil',
    year: 2026,
    lat: -19.9167,
    lng: -43.9345,
    url: 'https://brasil.wordcamp.org/2026/',
  },
  {
    id: 'wordcamp-europe-2026',
    event: 'WordCamp Europe',
    title: "What's New in WordPress Playground?",
    city: 'Kraków',
    country: 'Poland',
    year: 2026,
    lat: 50.0647,
    lng: 19.945,
    url: 'https://europe.wordcamp.org/2026/',
  },
  {
    id: 'wordcamp-asia-2026',
    event: 'WordCamp Asia',
    title: 'WordPress Playground + AI: Building Autonomous Testing Pipelines',
    city: 'Mumbai',
    country: 'India',
    year: 2026,
    lat: 19.076,
    lng: 72.8777,
    url: 'https://asia.wordcamp.org/2026/',
  },
  {
    id: 'wasm-io-2026',
    event: 'Wasm I/O',
    title: 'PHP at the Edge: Running the Biggest CMS on the Web with WASM',
    city: 'Barcelona',
    country: 'Spain',
    year: 2026,
    lat: 41.3874,
    lng: 2.1686,
    url: 'https://2026.wasm.io/',
  },
  {
    id: 'wordcamp-brasil-2025',
    event: 'WordCamp Brasil',
    title: 'AI, Design, Content & Code',
    city: 'Rio de Janeiro',
    country: 'Brazil',
    year: 2025,
    lat: -22.9068,
    lng: -43.1729,
    url: 'https://brasil.wordcamp.org/2025/',
  },
  {
    id: 'wordcamp-wroclaw-2025',
    event: 'WordCamp Wrocław',
    title: 'WordCamp Wrocław Speaker Session',
    city: 'Wrocław',
    country: 'Poland',
    year: 2025,
    lat: 51.1079,
    lng: 17.0385,
    url: 'https://wroclaw.wordcamp.org/2025/',
  },
  {
    id: 'wordcamp-lisboa-2025',
    event: 'WordCamp Lisboa',
    title: 'WordCamp Lisboa Speaker Session',
    city: 'Lisbon',
    country: 'Portugal',
    year: 2025,
    lat: 38.7223,
    lng: -9.1393,
    url: 'https://lisboa.wordcamp.org/2025/',
  },
];
