/* Island depth layers built from the client stills (2103×748) + the client cloud sprites. */
import type { IslandLayers, IslandSprite } from '../../../components/ui/hero-island';
import darkSky from './dark-sky.webp';
import darkIsland from './dark-island.webp';
import lightSky from './light-sky.webp';
import lightIsland from './light-island.webp';
import dayLarge from './cloud_day_large.webp';
import dayLow from './cloud_day_low.webp';
import nightLarge from './cloud_night_large.webp';
import lightS0 from '../clouds/light-0.webp';
import lightS1 from '../clouds/light-1.webp';
import lightS2 from '../clouds/light-2.webp';
import lightS3 from '../clouds/light-3.webp';
import lightS4 from '../clouds/light-4.webp';
import lightS5 from '../clouds/light-5.webp';
import lightS6 from '../clouds/light-6.webp';
import darkS0 from '../clouds/dark-0.webp';
import darkS1 from '../clouds/dark-1.webp';
import darkS2 from '../clouds/dark-2.webp';
import darkS3 from '../clouds/dark-3.webp';
import darkS4 from '../clouds/dark-4.webp';
import darkS5 from '../clouds/dark-5.webp';
import darkS6 from '../clouds/dark-6.webp';

export const LIGHT_ISLAND: IslandLayers = {
  sky: lightSky,
  island: lightIsland,
  aspect: 2103 / 748,
  mood: 'day',
  focusX: 48,
  far: [
    { src: lightS0, aspect: 4.53 },
    { src: lightS1, aspect: 5.35 },
    { src: dayLow, aspect: 5.875 },
    { src: lightS2, aspect: 8.117 },
  ] as IslandSprite[],
  mid: [
    { src: dayLarge, aspect: 2.984 },
    { src: dayLow, aspect: 5.875 },
    { src: lightS5, aspect: 4.947 },
    { src: lightS3, aspect: 6.333 },
  ] as IslandSprite[],
  near: [
    { src: dayLarge, aspect: 2.984 },
    { src: lightS6, aspect: 3.835 },
    { src: dayLow, aspect: 5.875 },
    { src: lightS4, aspect: 5.806 },
  ] as IslandSprite[],
  sun: { x: 92.63, y: 30.21 },
  laptop: { x: 51.45, y: 52.01 },
  mug: { x: 55.92, y: 49.87 },
  windows: [
    { x: 28.86, y: 40.78 },
    { x: 24.73, y: 42.51 },
  ],
};

export const DARK_ISLAND: IslandLayers = {
  sky: darkSky,
  island: darkIsland,
  aspect: 2103 / 748,
  mood: 'dusk',
  focusX: 48,
  far: [
    { src: darkS0, aspect: 5.364 },
    { src: darkS1, aspect: 4.75 },
    { src: darkS2, aspect: 7.962 },
    { src: darkS0, aspect: 5.364 },
  ] as IslandSprite[],
  mid: [
    { src: nightLarge, aspect: 3.004 },
    { src: darkS5, aspect: 4.918 },
    { src: darkS3, aspect: 6.111 },
    { src: nightLarge, aspect: 3.004 },
  ] as IslandSprite[],
  near: [
    { src: nightLarge, aspect: 3.004 },
    { src: darkS6, aspect: 3.783 },
    { src: darkS4, aspect: 5.846 },
    { src: nightLarge, aspect: 3.004 },
  ] as IslandSprite[],
  laptop: { x: 52.92, y: 54.01 },
  mug: { x: 57.44, y: 50.8 },
  windows: [
    { x: 24.35, y: 41.84 },
    { x: 29.2, y: 41.18 },
  ],
};
