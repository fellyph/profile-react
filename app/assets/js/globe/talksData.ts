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
    id: 'wordcamp-europe-2026',
    event: 'WordCamp Europe',
    title: 'What Is Next for WordPress Playground',
    city: 'Kraków',
    country: 'Poland',
    year: 2026,
    lat: 50.0647,
    lng: 19.945,
    url: 'https://europe.wordcamp.org/2026/',
  },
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
    id: 'wordcamp-wroclaw',
    event: 'WordCamp Wrocław',
    title: 'WordPress Playground & Browser-Based Workflows',
    city: 'Wrocław',
    country: 'Poland',
    year: 2025,
    lat: 51.1079,
    lng: 17.0385,
  },
  {
    id: 'portugal-community',
    event: 'Portugal Tech & WordPress Meetups',
    title: 'Modern Web, WebAssembly & AI Agents',
    city: 'Lisbon',
    country: 'Portugal',
    year: 2025,
    lat: 38.7223,
    lng: -9.1393,
  },
  {
    id: 'wordcamp-dublin',
    event: 'WordCamp Dublin',
    title: 'Front-End Engineering & Progressive Web Apps',
    city: 'Dublin',
    country: 'Ireland',
    year: 2023,
    lat: 53.3498,
    lng: -6.2603,
  },
  {
    id: 'wordcamp-sao-paulo',
    event: 'WordCamp São Paulo',
    title: 'Open Web, Performance & WordPress Community',
    city: 'São Paulo',
    country: 'Brazil',
    year: 2023,
    lat: -23.5505,
    lng: -46.6333,
  },
];
