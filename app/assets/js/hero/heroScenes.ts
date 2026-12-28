import meiaPraiaAv1 from '../../video/meia-praia-av1.mp4';
import meiaPraiaMp4 from '../../video/meia-praia.mp4';
import meiaPraiaWebm from '../../video/meia-praia.webm';
import cliffAv1 from '../../video/porto-de-mos-av1.mp4';
import cliffMp4 from '../../video/porto-de-mos.mp4';
import cliffWebm from '../../video/porto-de-mos.webm';
import batataAv1 from '../../video/praia-da-batata-av1.mp4';
import batataMp4 from '../../video/praia-da-batata.mp4';
import batataWebm from '../../video/praia-da-batata.webm';

// Vertical landmarks are fractions of the uncropped source frame.
export interface HeroScene {
  id: string;
  caption: string;
  // From the smallest file to the most widely supported one.
  av1: string;
  webm: string;
  mp4: string;
  focalY: number;
  horizonY: number;
  shorelineY: number;
}

export const POSTER_SCENE: HeroScene = {
  id: 'meia-praia',
  caption: 'Meia Praia, Portugal',
  av1: meiaPraiaAv1,
  webm: meiaPraiaWebm,
  mp4: meiaPraiaMp4,
  focalY: 0.48,
  horizonY: 0.46,
  shorelineY: 0.68,
};

export const HERO_SCENES: readonly HeroScene[] = [
  POSTER_SCENE,
  {
    id: 'porto-de-mos',
    caption: 'Porto de Mós, Portugal',
    av1: cliffAv1,
    webm: cliffWebm,
    mp4: cliffMp4,
    focalY: 0.5,
    horizonY: 0.5,
    shorelineY: 0.68,
  },
  {
    id: 'praia-da-batata',
    caption: 'Praia da Batata, Portugal',
    av1: batataAv1,
    webm: batataWebm,
    mp4: batataMp4,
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
