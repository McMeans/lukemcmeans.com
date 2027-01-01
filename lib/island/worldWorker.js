// Shapes the island and all static/active meshes off the main thread in two stages:
// Stage 1 transfers the world, terrain, island meshes, and active-season finds immediately;
// Stage 2 builds and transfers the remaining off-season finds in the background, only where the season can be changed.
import { PREVIEW } from '../preview';
import { SECRETS } from './finds';
import { createMeshes } from './meshes';
import { buildTerrainData, createWorld } from './world';

let started = false;
function run(season, holiday) {
  if (started) return;
  started = true;
  const w = createWorld();
  const only = new Set();
  SECRETS.forEach((s, i) => {
    if (s.season === season && (!s.holiday || s.holiday === holiday)) only.add(i);
  });
  const m = createMeshes(w, { only });
  const terrain = buildTerrainData(w, m.piers);
  const preFinds = m.finds.list.map((f) => {
    if (!f.v) return null;
    const rec = { v: f.v, i: f.i };
    if (f.lamps) rec.lamps = f.lamps;
    if (f.lights) rec.lights = f.lights;
    return rec;
  });
  const meshPre = {
    fixed: m.fixed,
    land: {
      v: m.land.v,
      i: m.land.i,
      mats: m.land.mats.slice(0, m.land.mats.length - m.finds.list.length),
      boxes: m.land.boxes.slice(0, m.land.boxes.length - m.finds.list.length),
      lens: m.land.lens,
      film: m.land.film,
    },
    finds: preFinds,
    train: m.train,
    lm: m.lm,
    piers: m.piers,
    portals: m.portals,
    lamps: m.lamps,
    conifer: m.conifer,
    broad: m.broad,
    shrub: m.shrub,
    rock: m.rock,
    arch: m.arch,
    SLOTS: m.SLOTS,
    logoY: m.logoY,
    logoZ: m.logoZ,
    birdV: m.birdV,
    LM_BASE: m.LM_BASE,
    BORE: m.BORE,
    stack: m.stack,
    whistle: m.whistle,
    lamp: m.lamp,
    DR: m.DR,
    WR: m.WR,
  };
  const { H, AO, canopy, nearD, kind, trees } = w;
  // Keep w.H and w.track.pts attached in the worker so Stage 2 (buildRest) can sample terrain heights & track positions
  const H1 = H.slice(),
    track = { pts: w.track.pts.slice(), len: w.track.len, count: w.track.count };
  const xfer = new Set();
  const addBuf = (a) => {
    if (a && a.buffer) xfer.add(a.buffer);
  };
  for (const a of [H1, AO, canopy, nearD, kind, track.pts, terrain.v, terrain.hi, terrain.lo, terrain.hgt, m.birdV]) addBuf(a);
  for (const g of [m.fixed, m.land, m.train, m.lm, m.conifer, m.broad, m.shrub, m.rock, m.arch]) {
    addBuf(g.v);
    addBuf(g.i);
  }
  for (const f of preFinds)
    if (f) {
      addBuf(f.v);
      addBuf(f.i);
    }
  postMessage({ stage: 1, H: H1, AO, canopy, nearD, kind, trees, track, terrain, meshes: meshPre }, [...xfer]);

  if (!PREVIEW) return; // the season can't change, so nothing would ever show the rest

  // Stage 2: finish off-season / other holiday finds off-thread after Stage 1 is already rendering
  const rest = m.finds.buildRest();
  const xfer2 = new Set();
  for (const f of rest) {
    if (f.v) xfer2.add(f.v.buffer);
    if (f.i) xfer2.add(f.i.buffer);
  }
  postMessage({ stage: 2, finds: rest }, [...xfer2]);
}

self.onmessage = (e) => run(e.data && e.data.season, e.data && e.data.holiday);
