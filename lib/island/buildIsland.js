/* Shared island geometry builder used by both worldWorker.js and the lazy main-thread fallback when Web Workers are unavailable. */
import { buildFinds } from './findsMeshes';
import { SECRETS } from './findsMeta';
import { createMeshes, Kit } from './meshes';
import { buildTerrainData, createWorld } from './world';

export { createWorld };

export function buildStage1(w, season, holiday, keepWorld = false) {
  const only = new Set();
  SECRETS.forEach((s, i) => {
    if (s.season === season && (!s.holiday || s.holiday === holiday)) only.add(i);
  });
  const m = createMeshes(w, { only });
  const terrain = buildTerrainData(w, m.piers);
  const meshPre = {
    fixed: m.fixed,
    land: {
      v: m.land.v,
      i: m.land.i,
      mats: m.land.mats,
      boxes: m.land.boxes,
      lens: m.land.lens,
      film: m.land.film,
    },
    finds: m.finds.list,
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
  const { H, AO, canopy, nearD, kind, trees, tunnels, spans, SITES } = w;
  // Keep w.H and w.track.pts attached in the worker only when Stage 2 (buildRest) will sample terrain/track afterwards
  const H1 = keepWorld ? H.slice() : H,
    track = { pts: keepWorld ? w.track.pts.slice() : w.track.pts, len: w.track.len, count: w.track.count };
  const xfer = new Set();
  const addBuf = (a) => {
    if (a && a.buffer) xfer.add(a.buffer);
  };
  for (const a of [H1, AO, canopy, nearD, kind, track.pts, terrain.v, terrain.hi, terrain.lo, terrain.hgt, m.birdV]) addBuf(a);
  for (const g of [m.fixed, m.land, m.train, m.lm, m.conifer, m.broad, m.shrub, m.rock, m.arch]) {
    addBuf(g.v);
    addBuf(g.i);
  }
  for (const f of m.finds.list)
    if (f) {
      addBuf(f.v);
      addBuf(f.i);
    }
  return {
    pre: { stage: 1, H: H1, AO, canopy, nearD, kind, trees, track, tunnels, spans, SITES, terrain, meshes: meshPre },
    xfer: [...xfer],
    buildRest() {
      const rest = m.finds.buildRest();
      const xfer2 = new Set();
      for (const f of rest) {
        if (f.v) xfer2.add(f.v.buffer);
        if (f.i) xfer2.add(f.i.buffer);
      }
      return { rest, xfer: [...xfer2] };
    },
  };
}

export function buildMissingFinds(W, missing) {
  const { list } = buildFinds(Kit, W, { only: missing });
  const out = [];
  for (const idx of missing) if (list[idx]) out.push({ idx, ...list[idx] });
  return out;
}
