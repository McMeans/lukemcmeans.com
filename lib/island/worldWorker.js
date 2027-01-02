// Shapes the island and all static/active meshes off the main thread in two stages:
// Pre-spawned during React hydration so the worker script downloads, parses, and builds terrain in parallel with island.js;
// Stage 1 builds and transfers island meshes, terrain buffers, and active-season finds as soon as season/holiday arrive;
// Stage 2 builds and transfers the remaining off-season finds in the background, only where the season can be changed.
import { PREVIEW } from '../preview';
import { buildStage1, createWorld } from './buildIsland';

const world = createWorld();
let started = false;

self.onmessage = (e) => {
  if (started) return;
  started = true;
  const season = e.data && e.data.season,
    holiday = e.data && e.data.holiday;
  const { pre, xfer, buildRest } = buildStage1(world, season, holiday, PREVIEW);
  postMessage(pre, xfer);

  if (!PREVIEW) return; // the season can't change, so nothing would ever show the rest

  // Stage 2: finish off-season / other holiday finds off-thread after Stage 1 is already rendering
  const { rest, xfer: xfer2 } = buildRest();
  postMessage({ stage: 2, finds: rest }, xfer2);
};
