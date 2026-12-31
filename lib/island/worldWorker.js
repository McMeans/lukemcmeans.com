// Shapes the island off the main thread. The page rebuilds the light parts itself and takes these heavy ones as they are
import { createRockRelief, createWorld } from './world';

const w = createWorld();
const { H, AO, canopy, nearD, kind, trees } = w;
const rock = createRockRelief(w.mkRng, w.clamp);
postMessage(
  { H, AO, canopy, nearD, kind, trees, rock },
  [H, AO, canopy, nearD, rock].map((a) => a.buffer),
);
