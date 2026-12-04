/* Island depth layers built from the client stills v2 (2103×748, Nov 27) + the client cloud sprites. */
import type { IslandLayers, IslandSprite } from '../../../components/ui/hero-island';
import darkSky from './dark-sky.webp';
import darkIsland from './dark-island.webp';
import lightSky from './light-sky.webp';
import lightIsland from './light-island.webp';
// 1200 px copies for phones (srcset picks them; about a third of the bytes)
import darkSkySmall from './dark-sky-1200.webp';
import darkIslandSmall from './dark-island-1200.webp';
import lightSkySmall from './light-sky-1200.webp';
import lightIslandSmall from './light-island-1200.webp';
import dayLow from './cloud_day_low.webp';
import dayLargeSoft from './cloud_day_large-soft.webp';
import dayLowSoft from './cloud_day_low-soft.webp';
import nightLargeSoft from './cloud_night_large-soft.webp';
import lightS3Soft from '../clouds/light-3-soft.webp';
import lightS4Soft from '../clouds/light-4-soft.webp';
import lightS5Soft from '../clouds/light-5-soft.webp';
import lightS6Soft from '../clouds/light-6-soft.webp';
import darkS3Soft from '../clouds/dark-3-soft.webp';
import darkS4Soft from '../clouds/dark-4-soft.webp';
import darkS5Soft from '../clouds/dark-5-soft.webp';
import darkS6Soft from '../clouds/dark-6-soft.webp';
import lightS0 from '../clouds/light-0.webp';
import lightS1 from '../clouds/light-1.webp';
import lightS2 from '../clouds/light-2.webp';
import darkS0 from '../clouds/dark-0.webp';
import darkS1 from '../clouds/dark-1.webp';
import darkS2 from '../clouds/dark-2.webp';

export const LIGHT_ISLAND: IslandLayers = {
  sky: lightSky,
  island: lightIsland,
  skySmall: lightSkySmall,
  islandSmall: lightIslandSmall,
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
    { src: dayLargeSoft, aspect: 2.468 },
    { src: dayLowSoft, aspect: 3.862 },
    { src: lightS5Soft, aspect: 3.48 },
    { src: lightS3Soft, aspect: 4.034 },
  ] as IslandSprite[],
  near: [
    { src: dayLargeSoft, aspect: 2.468 },
    { src: lightS6Soft, aspect: 2.943 },
    { src: dayLowSoft, aspect: 3.862 },
    { src: lightS4Soft, aspect: 3.836 },
  ] as IslandSprite[],
  sun: { x: 94.63, y: 30.75 },
  laptop: { x: 51.45, y: 54.55 },
  mug: { x: 56.59, y: 52.14 },
  clouds: {
    hi: '#FFF7EA',
    mid: '#F1CDBE',
    lo: '#A79DC2',
    haze: '#FBE3C4',
    light: [0.946, 0.692],
    horizon: 0.65,
  },
  windows: [
    { x: 28.44, y: 42.11 },
    { x: 24.01, y: 43.05 },
  ],
};

export const DARK_ISLAND: IslandLayers = {
  sky: darkSky,
  island: darkIsland,
  skySmall: darkSkySmall,
  islandSmall: darkIslandSmall,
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
    { src: nightLargeSoft, aspect: 2.476 },
    { src: darkS5Soft, aspect: 3.467 },
    { src: darkS3Soft, aspect: 3.961 },
    { src: nightLargeSoft, aspect: 2.476 },
  ] as IslandSprite[],
  near: [
    { src: nightLargeSoft, aspect: 2.476 },
    { src: darkS6Soft, aspect: 2.916 },
    { src: darkS4Soft, aspect: 3.852 },
    { src: nightLargeSoft, aspect: 2.476 },
  ] as IslandSprite[],
  laptop: { x: 52.69, y: 54.81 },
  mug: { x: 57.3, y: 52.54 },
  clouds: {
    hi: '#A9BBFF',
    mid: '#4A60B4',
    lo: '#121C52',
    haze: '#2B438F',
    light: [0.18, 1.15],
    horizon: 0.635,
  },
  windows: [
    { x: 24.01, y: 44.12 },
    { x: 28.91, y: 42.78 },
  ],
};
