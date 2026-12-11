import meiaPraiaMp4 from '../../video/meia-praia.mp4';
import meiaPraiaWebm from '../../video/meia-praia.webm';
import cliffMp4 from '../../video/porto-de-mos.mp4';
import cliffWebm from '../../video/porto-de-mos.webm';
import batataMp4 from '../../video/praia-da-batata.mp4';
import batataWebm from '../../video/praia-da-batata.webm';

// Vertical landmarks are fractions of the uncropped source frame.
export interface HeroScene {
  id: string;
  caption: string;
  mp4: string;
  webm: string;
  focalY: number;
  horizonY: number;
  shorelineY: number;
}

export const POSTER_SCENE: HeroScene = {
  id: 'meia-praia',
  caption: 'Meia Praia, Portugal',
  mp4: meiaPraiaMp4,
  webm: meiaPraiaWebm,
  focalY: 0.48,
  horizonY: 0.46,
  shorelineY: 0.68,
};

export const HERO_SCENES: readonly HeroScene[] = [
  POSTER_SCENE,
  {
    id: 'porto-de-mos',
    caption: 'Porto de Mós, Portugal',
    mp4: cliffMp4,
    webm: cliffWebm,
    focalY: 0.5,
    horizonY: 0.5,
    shorelineY: 0.68,
  },
  {
    id: 'praia-da-batata',
    caption: 'Praia da Batata, Portugal',
    mp4: batataMp4,
    webm: batataWebm,
    focalY: 0.57,
    horizonY: 0.55,
    shorelineY: 0.75,
  },
];

export function shuffleScenes(scenes: readonly HeroScene[], previous?: HeroScene) {
  const queue = [...scenes];
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  if (queue.length > 1 && queue[0] === previous) {
    [queue[0], queue[1]] = [queue[1], queue[0]];
  }
  return queue;
}
