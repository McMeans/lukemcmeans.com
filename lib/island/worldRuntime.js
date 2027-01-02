/* Shared island world constants, RNG, track evaluator, and worker-payload hydration (no heavy terrain generation). */
export const WORLD_CONST = {
  N: 433,
  SIZE: 78,
  HALF: 39,
  LM: { x: -0.6, z: 1.8, top: 3.05 },
  TARN: { x: 6.3, z: -7.6, y: 4.35, r: 2.6 },
  FALL: { x: 6.5, z0: -4.75, z1: -3.7 },
  ROTUNDA: { x: 18.9, z: -1.9, yaw: -0.24 },
};

export const mkRng = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function makeTrack({ len, count, pts }) {
  const ds = len / count;
  const pos = (s, o = [0, 0, 0]) => {
    let f = (s / ds) % count;
    if (f < 0) f += count;
    const i = Math.floor(f) % count,
      k = (i + 1) % count,
      t = f - Math.floor(f);
    for (let c = 0; c < 3; c++) o[c] = lerp(pts[i * 3 + c], pts[k * 3 + c], t);
    return o;
  };
  const A = [0, 0, 0],
    B = [0, 0, 0];
  // Frame: position, horizontal unit tangent (fx,fz); lateral right = (-fz, fx)
  const frame = (s) => {
    pos(s - 0.2, A);
    pos(s + 0.2, B);
    const p = pos(s),
      dx = B[0] - A[0],
      dz = B[2] - A[2],
      l = Math.hypot(dx, dz) || 1;
    return { p, fx: dx / l, fz: dz / l };
  };
  const at = (s, lat, y, fwd = 0) => {
    const f = frame(s);
    return [f.p[0] - f.fz * lat + f.fx * fwd, f.p[1] + y, f.p[2] + f.fx * lat + f.fz * fwd];
  };
  const nearest = (x, z) => {
    let b = 1e9,
      bi = 0;
    for (let i = 0; i < count; i++) {
      const d = (pts[i * 3] - x) ** 2 + (pts[i * 3 + 2] - z) ** 2;
      if (d < b) {
        b = d;
        bi = i;
      }
    }
    return bi * ds;
  };
  return { len, count, ds, pts, pos, frame, at, nearest };
}

export function hydrateWorld(pre) {
  const { N, SIZE, HALF, LM, TARN, FALL } = WORLD_CONST,
    CELL = SIZE / (N - 1);
  const { H, AO, canopy, nearD, kind, trees, tunnels, spans, SITES } = pre;
  const track = makeTrack(pre.track);
  const inTunnel = (s) => {
    s = ((s % track.len) + track.len) % track.len;
    return tunnels.some((t) => s > t.s0 && s < t.s1);
  };
  const sample = (A, x, z) => {
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001),
      fz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      w = fz - j,
      id = j * N + i;
    return (A[id] * (1 - u) + A[id + 1] * u) * (1 - w) + (A[id + N] * (1 - u) + A[id + N + 1] * u) * w;
  };
  const heightAt = (x, z) => sample(H, x, z);
  const normalAt = (x, z, e = 0.25) => {
    const nx = heightAt(x - e, z) - heightAt(x + e, z),
      nz = heightAt(x, z - e) - heightAt(x, z + e),
      l = Math.hypot(nx, 2 * e, nz);
    return [nx / l, (2 * e) / l, nz / l];
  };
  const trackDist = (x, z) => sample(nearD, x, z);
  return {
    SITES,
    N,
    SIZE,
    HALF,
    CELL,
    H,
    AO,
    canopy,
    nearD,
    track,
    tunnels,
    spans,
    kind,
    LM,
    TARN,
    FALL,
    trees,
    heightAt,
    normalAt,
    trackDist,
    inTunnel,
    mkRng,
    clamp,
    lerp,
    sstep,
  };
}
