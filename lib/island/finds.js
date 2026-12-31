import { fClamp, fEase, fSm } from './ease';
import { BALL, GHOST } from './holidays';

/* Island finds: small things to discover in each season. Every find is a mesh made of rigid parts; `pose` places the parts each frame.
   Everything that travels faces +x in its own frame. Headings are atan2(z, x).
   mats shared with the landmarks, plus: 30 bright orange 31 navy 32 straw 33 burlap 34 checked shirt 35 dry corn 36 dolphin 37 duckling 38 ember log 39 skin 40 grey metal 41 burnt orange 42 deep orange 43 slide ice 44 rust 45 penguin
   A part number may fall between two parts: 2.4 follows part 2 for the most and part 3 for the rest, so a body bends instead of hinging
   piv: {point in the click animation where a light comes on, how far it follows the kite, distance down the kite's tail} */
export const SECRETS = [
  { season: 'winter', name: 'Penguins', secs: 0 },
  { season: 'fall', name: 'Scarecrow', secs: 0 },
  { season: 'fall', name: 'Bonfire', secs: 11 },
  { season: 'summer', name: 'Seaplane', secs: 0 },
  { season: 'summer', name: 'Dolphins', secs: 15 },
  { season: 'spring', name: 'Rain cloud', secs: 12 },
  { season: 'spring', name: 'Duck family', secs: 10 },
  { season: 'spring', name: 'Kite', secs: 2.6 },
  { season: 'winter', name: 'New Year ball', secs: 20, holiday: 'newyear' },
  { season: 'summer', name: 'Rockets', secs: 21, holiday: 'july4' },
  { season: 'fall', name: 'Ghost', secs: 18.5, holiday: 'halloween' },
  { season: 'winter', name: 'Christmas tree', secs: 17, holiday: 'christmas' },
];
export const FIND = Object.fromEntries(SECRETS.map((s, i) => [s.name, i]));
// A smooth course through guide points: a cubic B-spline, so neither heading nor bank ever jumps. Open ones start and end on their end points
function flow(P, closed = false) {
  const n = P.length,
    D = P[0].length,
    g = (k) =>
      closed
        ? P[((k % n) + n) % n]
        : k < 0
          ? P[0].map((v, d) => 2 * v - P[1][d])
          : k >= n
            ? P[n - 1].map((v, d) => 2 * v - P[n - 2][d])
            : P[k],
    N = (closed ? n : n - 1) * 24,
    Q = [],
    S = [0];
  for (let i = 0; i <= N; i++) {
    const u = i / 24,
      k = Math.floor(u),
      f = u - k,
      w = [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6],
      q = Array(D).fill(0);
    for (let j = 0; j < 4; j++) {
      const p = g(k - 1 + j);
      for (let d = 0; d < D; d++) q[d] += p[d] * w[j];
    }
    Q.push(q);
    if (i) S.push(S[i - 1] + Math.hypot(...q.map((v, d) => v - Q[i - 1][d])));
  }
  const L = S[N],
    at = (s) => {
      s = closed ? ((s % L) + L) % L : fClamp(s, 0, L);
      let a = 0,
        b = N;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (S[m] <= s) a = m;
        else b = m;
      }
      const f = (s - S[a]) / Math.max(1e-6, S[b] - S[a]);
      return Q[a].map((v, d) => v + (Q[b][d] - v) * f);
    };
  return {
    L,
    at,
    dir: (s, e = 0.3) => {
      const a = at(closed ? s - e : Math.max(0, Math.min(L - e, s - e))),
        b = at(closed ? s + e : Math.min(L, Math.max(e, s + e)));
      return Math.atan2(b[D - 1] - a[D - 1], b[0] - a[0]);
    },
  };
}
// Frame at x y z, nose along `yaw`, `pitch` lifts the nose, `roll` dips the right side
const fPose = (o, x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) => {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll) * s,
    sr = Math.sin(roll) * s,
    X = [cy * cp, sp, sy * cp],
    Z = [-sy, 0, cy],
    Y = [-cy * sp, cp, -sy * sp];
  for (let k = 0; k < 3; k++) {
    o[k] = X[k] * s;
    o[4 + k] = Y[k] * cr - Z[k] * sr;
    o[8 + k] = Z[k] * cr + Y[k] * sr;
  }
  o[3] = o[7] = o[11] = 0;
  o[12] = x;
  o[13] = y;
  o[14] = z;
  o[15] = 1;
  return o;
};
const fMul = (o, a, b) => {
  const r = Array(16);
  for (let c = 0; c < 4; c++)
    for (let k = 0; k < 4; k++)
      r[c * 4 + k] = a[k] * b[c * 4] + a[k + 4] * b[c * 4 + 1] + a[k + 8] * b[c * 4 + 2] + a[k + 12] * b[c * 4 + 3];
  for (let k = 0; k < 16; k++) o[k] = r[k];
  return o;
};
const fPt = (m, p) => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]);

const fSoft = (a, w) =>
  a.map((_, i) => {
    let t = 0,
      k = 0;
    for (let j = -w * 2; j <= w * 2; j++) {
      const e = Math.exp((-j * j) / (w * w));
      t += a[Math.max(0, Math.min(a.length - 1, i + j))] * e;
      k += e;
    }
    return t / k;
  }); // rounds every corner off a recorded motion
const fTurn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)),
  fRead = (a, i) => {
    const k = Math.max(0, Math.min(a.length - 1, i | 0)),
      q = a[Math.min(a.length - 1, k + 1)];
    return a[k] + (q - a[k]) * fClamp(i - k);
  };
/* Records a journey, 60 steps a second. G: [[distance, speed], ...] with steady acceleration between them; a third number is a rest there, in seconds. Gives distance by step */
const FDT = 1 / 60,
  fRide = (G) => {
    const S = [G[0][0]];
    let s = G[0][0],
      i = 0;
    const rest = (q) => {
      for (let k = 0; k < (q || 0) / FDT; k++) S.push(s);
    };
    rest(G[0][2]);
    while (i < G.length - 1 && S.length < 6000) {
      const [a, b] = [G[i], G[i + 1]],
        f = fClamp((s - a[0]) / (b[0] - a[0]));
      s += Math.max(0.05, Math.sqrt(a[1] ** 2 + (b[1] ** 2 - a[1] ** 2) * f)) * FDT;
      if (s >= b[0]) {
        s = b[0];
        i++;
        rest(b[2]);
      }
      S.push(s);
    }
    return S;
  };
// Rows of numbers -> more rows, on a smooth curve through them
const fFine = (R, m) => {
  const out = [];
  for (let i = 0; i < R.length - 1; i++)
    for (let k = 0; k < m; k++) {
      const [a, b, c, d] = [R[Math.max(0, i - 1)], R[i], R[i + 1], R[Math.min(R.length - 1, i + 2)]],
        t = k / m;
      out.push(
        b.map(
          (v, q) =>
            0.5 * (2 * v + (c[q] - a[q]) * t + (2 * a[q] - 5 * v + 4 * c[q] - d[q]) * t * t + (3 * v - a[q] - 3 * c[q] + d[q]) * t * t * t),
        ),
      );
    }
  out.push(R[R.length - 1]);
  return out;
};

/* The seaplane's round trip, worked out once: a long straight run with the wings level, a shallow climb, once round the island, and a landing the same way. */
export const MOOR = [6.5, 13.9];
export const PLANE = (() => {
  const P = [
    [6.5, 0, 13.9],
    [4.2, 0, 14.35],
    [1.4, 0, 14.9],
    [-1.6, 0, 15.5],
    [-4.6, 0.02, 16.1],
    [-8.0, 0.3, 16.8],
    [-12.4, 1.05, 17.3],
    [-17.4, 2.05, 17.0],
    [-22.6, 3.25, 15.0],
    [-27.2, 4.7, 10.6],
    [-30.0, 6.3, 4.2],
    [-30.8, 8.0, -3.4],
    [-28.8, 9.7, -11.4],
    [-24.0, 11.3, -18.6],
    [-17.0, 12.7, -24.2],
    [-8.6, 13.6, -27.6],
    [0.6, 14.0, -28.8],
    [9.8, 13.7, -27.8],
    [18.4, 12.7, -24.2],
    [25.4, 11.2, -18.4],
    [30.2, 9.3, -10.6],
    [32.2, 7.3, -1.8],
    [31.2, 5.3, 6.8],
    [27.6, 3.4, 13.8],
    [22.6, 1.75, 18.2],
    [18.2, 0.6, 19.9],
    [14.6, 0.03, 19.9],
    [11.6, 0, 18.9],
    [9.4, 0, 17.3],
    [8.0, 0, 15.6],
    [7.2, 0, 14.5],
    [6.5, 0, 13.9],
  ];
  const C = flow(P),
    DT = 1 / 30,
    sOf = (x, z) => {
      let b = 0,
        q = 1e9;
      for (let s = 0; s < C.L; s += 0.1) {
        const p = C.at(s),
          d = Math.hypot(p[0] - x, p[2] - z);
        if (d < q) {
          q = d;
          b = s;
        }
      }
      return b;
    };
  // speed along the way, joined by steady acceleration (v squared runs straight), then eased in time so the push never jolts
  const G = [
    [0, 0.12],
    [sOf(-5.4, 16.3), 5.6],
    [sOf(-22.6, 15), 8.8],
    [sOf(0.6, -28.8), 10.2],
    [sOf(31.2, 6.8), 8.8],
    [sOf(15.6, 19.9), 5.6],
    [sOf(10.2, 18), 1.9],
    [C.L - 0.9, 1.0],
    [C.L, 0.08],
  ];
  const vAt = (s) => {
    let i = 1;
    while (i < G.length - 1 && G[i][0] < s) i++;
    const [a, b] = [G[i - 1], G[i]],
      f = fClamp((s - a[0]) / (b[0] - a[0]));
    return Math.sqrt(a[1] ** 2 + (b[1] ** 2 - a[1] ** 2) * f);
  };
  let s = 0,
    v = 0.12;
  const R = [];
  while (s < C.L - 0.004 && R.length < 2600) {
    v += (vAt(s) - v) * (1 - Math.exp(-DT * 4));
    v = Math.min(v, Math.max(0, C.L - s) * 1.1 + 0.008);
    R.push([s, v]);
    s += v * DT;
  }
  const FLY = R.length * DT,
    SWING = 3.4,
    n = Math.ceil((FLY + SWING) / DT),
    T = n * DT,
    REST = C.dir(0),
    soft = (a, w) =>
      a.map((_, i) => {
        let t = 0,
          k = 0;
        for (let j = -w * 2; j <= w * 2; j++) {
          const e = Math.exp((-j * j) / (w * w));
          t += a[Math.max(0, Math.min(a.length - 1, i + j))] * e;
          k += e;
        }
        return t / k;
      });
  let yaw = [],
    tilt = [];
  for (let i = 0; i < n; i++) {
    const [q] = R[Math.min(i, R.length - 1)],
      a = C.at(q - 0.3),
      b = C.at(q + 0.3),
      h = C.dir(q);
    yaw.push(i ? yaw[i - 1] + Math.atan2(Math.sin(h - yaw[i - 1]), Math.cos(h - yaw[i - 1])) : h);
    tilt.push(Math.atan2(b[1] - a[1], Math.max(0.1, Math.hypot(b[0] - a[0], b[2] - a[2]))));
  }
  const end = yaw[R.length - 1],
    turn = Math.atan2(Math.sin(REST - end), Math.cos(REST - end));
  for (let i = R.length; i < n; i++) yaw[i] = end + turn * fSm((i - R.length) / (n - R.length)); // it swings round to its berth
  yaw = soft(yaw, 7);
  yaw[0] = REST;
  const y = (i) => C.at(R[Math.min(Math.max(0, i), R.length - 1)][0])[1];
  let bank = yaw.map((_, i) => {
    const w = (yaw[Math.min(n - 1, i + 1)] - yaw[Math.max(0, i - 1)]) / (2 * DT),
      vv = R[Math.min(i, R.length - 1)][1];
    return fClamp(Math.atan((w * vv) / 7.5), -0.5, 0.5) * fSm((y(i) - 0.5) / 1.8);
  });
  bank = soft(bank, 14);
  let nose = tilt.map((t, i) => {
    const vv = i < R.length ? R[i][1] : 0,
      h = y(i),
      run = fSm(vv / 3) * (1 - fSm((vv - 3.4) / 2)) * (1 - fSm(h / 0.3));
    return t * 0.76 + 0.075 * run + 0.05 * fSm(h / 0.6) + 0.05 * fSm(h / 0.5) * (1 - fSm((h - 0.8) / 2.4));
  });
  nose = soft(nose, 9);
  nose[0] = 0;
  const get = (a, i) => {
      const k = Math.min(a.length - 1, i | 0),
        q = a[Math.min(a.length - 1, k + 1)];
      return a[k] + (q - a[k]) * (i - (i | 0));
    },
    sAt = (i) => (i >= R.length - 1 ? C.L : R[i | 0][0] + (R[(i | 0) + 1][0] - R[i | 0][0]) * (i % 1)),
    pos = (t) => C.at(sAt(Math.max(0, t / DT)));
  // Fills m. Returns its speed over the water, 0 once airborne
  const pose = (m, t, clock) => {
    const on = t >= 0,
      i = on ? Math.min(n - 1, t / DT) : 0,
      p = on ? pos(t) : [...P[0]],
      sp = on && i < R.length - 1 ? R[i | 0][1] : 0,
      air = fSm(p[1] / 0.4),
      bob = 1 - air,
      calm = 1 - fSm(sp / 3);
    fPose(
      m,
      p[0],
      p[1] + bob * (0.03 * Math.sin(clock * 1.15) * calm + 0.06 * fSm(sp / 4) + 0.012 * Math.sin(clock * 13) * fSm(sp / 4)),
      p[2],
      on ? get(yaw, i) : REST,
      (on ? get(nose, i) : 0) + Math.sin(clock * 1.05 + 0.6) * 0.016 * bob * calm,
      (on ? get(bank, i) : 0) + (Math.sin(clock * 1.3) * 0.022 + Math.sin(clock * 0.77 + 1) * 0.014) * bob,
    );
    return sp * bob;
  };
  return {
    T,
    pose,
    pos,
    FLY,
    L: C.L,
    probe: (t) => {
      const i = Math.min(n - 1, t / DT);
      return { v: i < R.length ? R[i | 0][1] : 0, y: pos(t)[1], yaw: get(yaw, i), bank: get(bank, i), nose: get(nose, i) };
    },
  };
})();
SECRETS[FIND.Seaplane].secs = PLANE.T;

export function createFinds(Kit, W, opts) {
  const only = opts && opts.only,
    preFinds = opts && opts.pre;
  const PI = Math.PI,
    Y = [0, 1, 0],
    rng = W.mkRng(77),
    H = (x, z) => (Math.abs(x) < 38 && Math.abs(z) < 38 ? W.heightAt(x, z) : -4.2),
    clear = [],
    finds = [];
  let K;
  const on = (part, lit = 0, pull = 0, tail = 0) => {
    K.car = part;
    K.piv = [lit, pull, tail];
  };
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    nrm = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((v) => v / l);
    };
  // A smooth skin over a row of rings. m: one material or (ring, side) => material. `out` is a point the surface faces away from, ring by ring
  const skin = (rings, m, uvOf) => {
    const R = rings.length,
      n = rings[0].length,
      mid = rings.map((r) => [0, 1, 2].map((d) => r.reduce((a, p) => a + p[d], 0) / n)),
      N = rings.map((r, j) =>
        r.map((p, k) => {
          const a = rings[Math.max(0, j - 1)][k],
            b = rings[Math.min(R - 1, j + 1)][k],
            c = r[(k + n - 1) % n],
            d = r[(k + 1) % n];
          let q = nrm(cross(sub(b, a), sub(d, c)));
          const o = sub(p, mid[j]);
          if (Math.hypot(...o) > 1e-4 && q[0] * o[0] + q[1] * o[1] + q[2] * o[2] < 0) q = q.map((v) => -v);
          return q;
        }),
      );
    for (let j = 0; j < R - 1; j++)
      for (let k = 0; k < n; k++) {
        const e = (k + 1) % n,
          uv = uvOf || ((a, b) => [b / n, a / R]);
        K.quad(
          rings[j][k],
          rings[j][e],
          rings[j + 1][e],
          rings[j + 1][k],
          typeof m === 'function' ? m(j, k) : m,
          [uv(j, k), uv(j, k + 1), uv(j + 1, k + 1), uv(j + 1, k)],
          [N[j][k], N[j][e], N[j + 1][e], N[j + 1][k]],
        );
      }
  };
  const ringX = (x, y, ry, rz, n, z = 0) =>
    Array.from({ length: n }, (_, k) => {
      const t = (k / n) * PI * 2;
      return [x, y + Math.cos(t) * ry, z + Math.sin(t) * rz];
    }); // k = 0 is the top
  const hull = (S, n, m, z = 0) =>
    skin(
      S.map(([x, y, ry, rz]) => ringX(x, y, ry, rz ?? ry, n, z)),
      m,
      (j, k) => [Math.cos((k / n) * PI * 2), S[j][0]],
    );
  const ball = (x, y, z, r, m, seg = 14, sy = 1) => {
    const n = Math.max(4, seg >> 1),
      p = [];
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * PI;
      p.push([Math.sin(a) * r, -Math.cos(a) * r * sy]);
    }
    K.lathe([x, y, z], Y, p, seg, m);
  };
  const slab = (S, m) =>
    skin(
      S.map(([o, u, w, a, b]) =>
        Array.from({ length: 10 }, (_, k) => {
          const t = (k / 10) * PI * 2;
          return o.map((v, d) => v + u[d] * Math.cos(t) * a + w[d] * Math.sin(t) * b);
        }),
      ),
      m,
    ); // flat, rounded surfaces: wings, fins, flukes
  const place = (x, z, yaw, s, fn, dy = 0) => {
    const n0 = K.n,
      y = H(x, z) + dy,
      c = Math.cos(yaw) * s,
      n = Math.sin(yaw) * s;
    fn();
    for (let k = n0; k < K.n; k++) {
      const o = k * 14,
        v = K.v,
        [a, b, d] = [v[o], v[o + 1], v[o + 2]],
        [e, f, g] = [v[o + 3], v[o + 4], v[o + 5]];
      v[o] = x + a * c + d * n;
      v[o + 1] = y + b * s;
      v[o + 2] = z - a * n + d * c;
      v[o + 3] = (e * c + g * n) / s;
      v[o + 4] = f;
      v[o + 5] = (-e * n + g * c) / s;
    }
  }; // stands something on the ground; its front is +z
  const deferred = [];
  const runBuild = (f, build) => {
    K = new Kit(true);
    on(0);
    build && build();
    f.v = new Float32Array(K.v);
    f.i = new Uint32Array(K.i);
  };
  const find = (name, parts, box, build, o) => {
    const i = FIND[name],
      P = new Float32Array(parts * 16),
      pf = preFinds && preFinds[i];
    for (let k = 0; k < parts; k++) fPose(P.subarray(k * 16, k * 16 + 16), 0, 0, 0);
    const entry = {
      ...SECRETS[i],
      v: null,
      i: null,
      P,
      part: (k) => P.subarray(k * 16, k * 16 + 16),
      box,
      mat: fPose(Array(16), 0, 0, 0),
      still: [],
      anchor: [0, 0, 0],
      ...o,
    };
    if (pf) {
      entry.v = pf.v;
      entry.i = pf.i;
      if (pf.lamps) entry.lamps = pf.lamps;
      if (pf.lights) entry.lights = pf.lights;
    } else if (!preFinds) {
      if (!only || only.has(i)) runBuild(entry, build);
      else deferred.push([i, entry, build]);
    }
    entry._build = build
      ? () => {
          if (!entry.v) runBuild(entry, build);
        }
      : null;
    finds[i] = entry;
  };
  const pumpkin = (R, lit, sly) => {
    const p0 = K.piv;
    on(K.car, lit);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * PI * 2 + 0.35,
        p = [];
      for (let j = 0; j <= 8; j++) {
        const t = (j / 8) * PI;
        p.push([Math.sin(t) * R * 0.52, -Math.cos(t) * R * 0.8 + R * 0.76]);
      }
      K.lathe([Math.sin(a) * R * 0.48, 0, Math.cos(a) * R * 0.48], Y, p, 12, 22);
    }
    K.lathe(
      [0, R * 1.36, 0],
      Y,
      [
        [R * 0.42, 0],
        [R * 0.36, R * 0.13],
        [R * 0.12, R * 0.19],
        [0, R * 0.19],
      ],
      14,
      22,
    );
    K.rod([0, R * 1.4, 0], [R * 0.14, R * 1.92, R * 0.05], R * 0.13, R * 0.09, 7, 4);
    if (sly < 0) {
      K.piv = p0;
      return;
    }
    const u = R / 0.17,
      F = (t, h) => {
        const r = (0.178 - Math.abs(h - 0.13) * 0.18) * u;
        return [Math.sin(t) * r, h * u, Math.cos(t) * r];
      },
      tri = (p, q, r) => K.quad(F(...p), F(...q), F(...r), F(...r), 23);
    for (const e of [-1, 1])
      sly === 1
        ? K.quad(F(e * 0.36 - 0.16, 0.146), F(e * 0.36 + 0.16, 0.146), F(e * 0.36 + 0.14, 0.196), F(e * 0.36 - 0.14, 0.196), 23)
        : tri([e * 0.36 - 0.18, sly ? 0.15 : 0.142], [e * 0.36 + 0.18, sly ? 0.15 : 0.142], [e * (sly ? 0.5 : 0.32), 0.2]);
    tri([-0.07, 0.108], [0.07, 0.108], [0, 0.136]);
    for (let k = 0; k < 6; k++) {
      const p = (k / 6) * 1.24 - 0.62,
        q = ((k + 1) / 6) * 1.24 - 0.62,
        lo = (t) => 0.046 + t * t * 0.075,
        hi = (t) => 0.084 + t * t * 0.055;
      K.quad(F(p, lo(p) + (k % 2 ? 0.016 : 0)), F(q, lo(q) + (k % 2 ? 0 : 0.016)), F(q, hi(q)), F(p, hi(p)), 23);
    }
    K.piv = p0;
  };

  /* ---------- Winter: three penguins, a slide, and the way back up ---------- */
  {
    const RUN = [
        [15.75, 2.36, 8.5],
        [15.5, 2.38, 9.05],
        [15.25, 2.2, 9.65],
        [14.98, 1.62, 10.3],
        [14.72, 0.98, 10.95],
        [14.52, 0.55, 11.6],
        [14.5, 0.37, 12.25],
        [14.85, 0.34, 12.72],
        [15.45, 0.34, 12.92],
      ],
      BACK = [
        [16.1, 12.72],
        [16.85, 12.1],
        [17.48, 11.3],
        [17.72, 10.35],
        [17.55, 9.45],
        [17.1, 9.05],
      ];
    const run = flow(RUN),
      ICE = [14.95, 12.55],
      rim = (a) => 1.22 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5),
      inShelf = (x, z) => Math.hypot((x - ICE[0]) / 1.32, z - ICE[1]) < 1.12,
      snow = (x, z) => {
        let y = 0;
        for (const [a, b] of [
          [0, 0],
          [0.18, 0],
          [-0.18, 0],
          [0, 0.18],
          [0, -0.18],
        ])
          y += H(x + a, z + b) / 5;
        return inShelf(x, z) ? Math.max(y, 0.34) : y;
      };
    for (let q = 0; q <= run.L; q += 0.5) {
      const p = run.at(q);
      clear.push([p[0], p[2], 1.25]);
    }
    BACK.forEach((p) => clear.push([...p, 0.75]));
    clear.push([...ICE, 1.7], [16.5, 8.4, 1.6]);
    const HOME = [
        [16.25, 8.35],
        [16.95, 8.85],
        [17.7, 8.45],
      ],
      FACE = [1.05, 1.75, 2.15],
      SIZE = [1.0, 0.9, 0.95],
      WAIT = 1.35,
      STEP = 0.46;
    const birds = HOME.map((h, i) => {
      const P = flow([
          h,
          [(h[0] + 15.75) / 2 + 0.05, (h[1] + 8.35) / 2 - 0.05],
          ...RUN.map((p) => [p[0], p[2]]),
          ...BACK,
          [(h[0] + 17.05) / 2, (h[1] + 9.0) / 2],
          h,
        ]),
        near = (x, z) => {
          let b = 0,
            q = 1e9;
          for (let v = 0; v < P.L; v += 0.04) {
            const p = P.at(v),
              d = Math.hypot(p[0] - x, p[1] - z);
            if (d < q) {
              q = d;
              b = v;
            }
          }
          return b;
        };
      const lip = near(15.42, 9.25),
        foot = near(14.5, 12.1),
        rest = near(15.35, 12.86) - i * 0.42,
        S0 = fRide([
          [0, 0.05, 0.75 + i * WAIT],
          [0.35, 0.8],
          [lip - 0.55, 0.85],
          [lip, 1.05],
          [lip + 1.2, 3.0],
          [foot, 3.9],
          [rest, 0.05, 1.05],
          [rest + 0.4, 0.95],
          [P.L - 0.5, 0.95],
          [P.L, 0.05, 1.0],
        ]),
        S = fSoft(S0, 7),
        n = S.length;
      const lie = fSoft(
        S0.map((v, k) => (v > lip - 0.3 && (v < rest - 0.02 || S0[Math.max(0, k - 14)] < rest - 0.02) ? 1 : 0)),
        10,
      );
      let yaw = [],
        a = P.dir(0.05);
      S.forEach((v) => {
        a += fTurn(a, P.dir(v, 0.22));
        yaw.push(a);
      });
      const turn0 = fTurn(yaw[0], FACE[i]),
        lead = Math.round((0.75 + i * WAIT) / FDT),
        a1 = yaw[n - 1],
        turn1 = fTurn(a1, FACE[i]);
      yaw = fSoft(
        yaw.map((v, k) => (k < lead - 16 ? yaw[0] + turn0 : k > n - 48 ? a1 + turn1 : v)),
        12,
      ); // it turns on the spot before it sets off, and again when it is home
      // the ground under it, with every bump ironed out
      const M = Math.ceil(P.L / 0.05),
        G = fSoft(
          Array.from({ length: M + 1 }, (_, k) => {
            const q = (k / M) * P.L,
              p = P.at(q);
            if (q > lip - 0.3 && q < foot + 0.3) {
              let b = 0,
                w = 9;
              for (let v = 0; v < run.L; v += 0.05) {
                const r = run.at(v),
                  d = Math.hypot(r[0] - p[0], r[2] - p[1]);
                if (d < w) {
                  w = d;
                  b = r[1];
                }
              }
              return b - 0.03;
            }
            return snow(...p);
          }),
          4,
        ),
        g = (q) => fRead(G, fClamp(q / P.L) * M);
      let f = 0;
      const ph = S.map((v, k) => {
          if (k) f += (((v - S[k - 1]) * (1 - lie[k]) + Math.abs(yaw[k] - yaw[k - 1]) * 0.16) / STEP) * PI * 2;
          return f;
        }),
        pace = fSoft(
          ph.map((v, k) => fClamp((v - ph[Math.max(0, k - 1)]) / FDT / 6)),
          10,
        );
      return { P, S, lie, yaw, g, ph: fSoft(ph, 6), pace, n };
    });
    SECRETS[FIND.Penguins].secs = Math.max(...birds.map((b) => b.n)) * FDT + 0.05;
    // One skin from the feet to the crown: [height, half depth, half width, how far forward]
    const FORM = fFine(
      [
        [0.03, 0.05, 0.06, 0.0],
        [0.045, 0.118, 0.13, 0.004],
        [0.1, 0.165, 0.178, 0.01],
        [0.18, 0.192, 0.204, 0.018],
        [0.29, 0.206, 0.214, 0.026],
        [0.4, 0.2, 0.206, 0.026],
        [0.5, 0.176, 0.182, 0.018],
        [0.585, 0.142, 0.145, 0.008],
        [0.65, 0.113, 0.11, 0.004],
        [0.705, 0.104, 0.098, 0.01],
        [0.76, 0.112, 0.104, 0.02],
        [0.815, 0.112, 0.103, 0.024],
        [0.862, 0.092, 0.085, 0.022],
        [0.892, 0.055, 0.052, 0.018],
        [0.902, 0.006, 0.006, 0.016],
      ],
      4,
    );
    const bone = (n0, fn) => {
      for (let k = n0; k < K.n; k++) K.v[k * 14 + 10] = fn(K.v[k * 14], K.v[k * 14 + 1], K.v[k * 14 + 2]);
    };
    const bird = (p) => {
      on(p);
      let n0 = K.n;
      skin(
        FORM.map(([y, a, b, c]) =>
          Array.from({ length: 28 }, (_, k) => {
            const t = (k / 28) * PI * 2;
            return [c + Math.cos(t) * a, y, Math.sin(t) * b];
          }),
        ),
        45,
      );
      bone(n0, (x, y) => p + 0.999 * fSm((y - 0.54) / 0.22));
      n0 = K.n;
      skin(
        fFine(
          [
            [-0.15, 0.115, 0.05, 0.06],
            [-0.215, 0.08, 0.026, 0.055],
            [-0.275, 0.045, 0.012, 0.04],
            [-0.31, 0.022, 0.003, 0.01],
          ],
          3,
        ).map(([x, y, a, b]) =>
          Array.from({ length: 10 }, (_, k) => {
            const t = (k / 10) * PI * 2;
            return [x, y + Math.cos(t) * a, Math.sin(t) * b];
          }),
        ),
        27,
      );
      on(p + 1);
      skin(
        fFine(
          [
            [0.105, 0.782, 0.036, 0.04],
            [0.15, 0.776, 0.026, 0.027],
            [0.2, 0.764, 0.016, 0.016],
            [0.24, 0.748, 0.004, 0.004],
          ],
          3,
        ).map(([x, y, a, b]) =>
          Array.from({ length: 12 }, (_, k) => {
            const t = (k / 12) * PI * 2;
            return [x, y + Math.cos(t) * a, Math.sin(t) * b];
          }),
        ),
        21,
      );
      for (const e of [-1, 1]) {
        ball(0.088, 0.815, e * 0.079, 0.021, 1, 12);
        ball(0.099, 0.816, e * 0.088, 0.0145, 7, 10);
      }
      for (const e of [-1, 1]) {
        on(p + (e < 0 ? 2 : 3));
        slab(
          fFine(
            [
              [0.03, 0.03, 0.016],
              [-0.03, 0.058, 0.024],
              [-0.12, 0.066, 0.021],
              [-0.22, 0.056, 0.016],
              [-0.3, 0.036, 0.011],
              [-0.345, 0.008, 0.004],
            ],
            3,
          ).map(([y, c, b]) => [[-0.012 - y * y * 0.35, y, 0], [1, 0, 0], [0, 0, 1], c, b]),
          27,
        ); // flippers hang from the shoulder
        on(p + (e < 0 ? 4 : 5));
        slab(
          fFine(
            [
              [-0.045, 0.026, 0.012],
              [0.0, 0.034, 0.018],
              [0.06, 0.052, 0.015],
              [0.115, 0.058, 0.01],
              [0.14, 0.04, 0.006],
              [0.15, 0.006, 0.003],
            ],
            2,
          ).map(([x, w, h]) => [[x, 0.016, 0], [0, 0, 1], [0, 1, 0], w, h]),
          21,
        );
      }
    };
    const I = Array(16),
      A = Array(16),
      B = Array(16),
      C = Array(16),
      shift = (o, x, y, z) => fPose(o, x, y, z);
    find(
      'Penguins',
      19,
      [
        [-2.2, -2.2, -0.95],
        [1.5, 1.15, 4.6],
      ],
      () => {
        const N = 60,
          X = fFine(
            [
              [-1.3, 9],
              [-0.86, -0.16],
              [-0.62, 0.1],
              [-0.47, 0.12],
              [-0.34, 0.02],
              [0, -0.03],
              [0.34, 0.02],
              [0.47, 0.12],
              [0.62, 0.1],
              [0.86, -0.16],
              [1.3, 9],
            ].map((r) => r.map((v) => v)),
            1,
          ),
          W2 = X.length,
          pt = (j, k) => {
            const q = (j / N) * run.L,
              p = run.at(q),
              a = run.dir(q),
              u = fSm(q / 0.7) * (1 - fSm((q - run.L + 1.5) / 1.3)),
              [e0, h] = X[k],
              sd = Math.sign(e0),
              e = e0 * (1 + (k < 3 || k > 7 ? 0.07 * Math.sin(q * 1.9 + sd) : 0)),
              x = p[0] - Math.sin(a) * e,
              z = p[2] + Math.cos(a) * e;
            return [x, h > 5 ? Math.min(p[1] - 0.3, Math.max(-0.4, H(x, z) - 0.12)) : p[1] + h * (0.15 + 0.85 * u) - 0.02 * (1 - u), z];
          };
        const nn = (j, k) => {
          const q = nrm(
            cross(
              sub(pt(j, Math.min(W2 - 1, k + 1)), pt(j, Math.max(0, k - 1))),
              sub(pt(Math.min(N, j + 1), k), pt(Math.max(0, j - 1), k)),
            ),
          );
          return q[1] < 0 ? q.map((v) => -v) : q;
        };
        for (let j = 0; j < N; j++)
          for (let k = 0; k < W2 - 1; k++)
            K.quad(pt(j, k), pt(j, k + 1), pt(j + 1, k + 1), pt(j + 1, k), k > 3 && k < 6 ? 43 : 20, null, [
              nn(j, k),
              nn(j, k + 1),
              nn(j + 1, k + 1),
              nn(j + 1, k),
            ]);
        // the shelf of ice it runs out on to
        skin(
          [
            [1.0, -0.55],
            [1.06, -0.1],
            [1.05, 0.14],
            [1.0, 0.26],
            [0.9, 0.315],
            [0.55, 0.33],
            [0.02, 0.333],
          ].map(([r, y]) =>
            Array.from({ length: 40 }, (_, k) => {
              const a = (k / 40) * PI * 2,
                q = rim(a) * r;
              return [ICE[0] + Math.cos(a) * q * 1.32, y, ICE[1] + Math.sin(a) * q];
            }),
          ),
          (j) => (j < 3 ? 43 : 20),
        );
        for (let i = 0; i < 3; i++) bird(1 + i * 6);
      },
      {
        still: [0],
        anchor: [16.0, 1.6, 9.2],
        pose(t, clock, fx) {
          fPose(this.mat, 16.2, 2.3, 8.35);
          birds.forEach((b, i) => {
            const k = SIZE[i],
              p0 = 1 + i * 6,
              f = t < 0 || t / FDT >= b.n - 1 ? 0 : t / FDT,
              on_ = f > 0,
              q = fRead(b.S, f),
              p = b.P.at(q),
              L = fRead(b.lie, f),
              w = fRead(b.pace, f) * (1 - L),
              ph = fRead(b.ph, f),
              yaw = fRead(b.yaw, f),
              y = b.g(q),
              sl = Math.atan2(b.g(q + 0.18) - b.g(q - 0.18), 0.36),
              calm = 1 - Math.min(1, w + L),
              c = clock + i * 7.3;
            const sway = Math.sin(ph) * 0.125 * w,
              breath = Math.sin(c * 1.5) * calm,
              look = (Math.sin(c * 0.43) * 0.75 + Math.sin(c * 0.29 + 1.3) * 0.55) * calm,
              tilt = -1.46 * L;
            // the ground it stands on, then the body rocking over it or stretched out along it
            fPose(I, p[0], y, p[1], yaw, 0, 0, k);
            fPose(A, 0, 0, 0, 0, sl * L, 0);
            fMul(A, I, A);
            fPose(B, 0, 0.205, Math.sin(ph) * 0.02 * w, Math.cos(ph) * 0.07 * w, tilt - 0.045 * w - fClamp(sl, -0.4, 0.4) * 0.15 * w, sway);
            fMul(B, B, shift(C, 0, -0.205 + 0.008 * Math.abs(Math.sin(ph)) * w, 0));
            const m = this.part(p0);
            fMul(m, A, B);
            fMul(
              this.part(p0 + 1),
              m,
              fMul(
                C,
                fPose(
                  Array(16),
                  0,
                  0.62,
                  0,
                  look - Math.cos(ph) * 0.05 * w,
                  0.7 * L + 0.03 * breath,
                  -sway * 0.75 + Math.sin(c * 0.37) * 0.07 * calm,
                ),
                shift(Array(16), 0, -0.62, 0),
              ),
            );
            const flap = (Math.max(0, Math.sin(c * 0.31 + i) - 0.94) / 0.06) * calm; // now and then one shakes its flippers out
            for (const e of [-1, 1]) {
              const out = 0.16 + 0.34 * w + 0.62 * L + 0.02 * breath + flap * (0.55 + 0.3 * Math.sin(c * 14)) + e * Math.sin(ph) * 0.1 * w;
              fMul(this.part(p0 + (e < 0 ? 2 : 3)), m, fPose(C, 0.005, 0.545, e * 0.166, 0, -0.1 - 0.42 * L, e * out));
              const st = ph + (e > 0 ? PI : 0),
                F = this.part(p0 + (e < 0 ? 4 : 5)),
                up = Math.max(0, Math.sin(st));
              fMul(
                F,
                I,
                fPose(C, 0.035 - Math.cos(st) * STEP * 0.235 * w, up * up * 0.055 * w, e * 0.082, -e * 0.0 + e * 0.16, up * 0.25 * w),
              );
              const G = fMul(Array(16), m, fPose(C, -0.03, 0.035, e * 0.08, 0, -1.25));
              for (let j = 0; j < 16; j++) F[j] += (G[j] - F[j]) * L;
            }
            const cx = p[0],
              cz = p[1];
            fx.blob(cx, y + 0.03, cz, (0.3 + 0.12 * L) * k, 0.8);
            if (on_) {
              const v = (fRead(b.S, f + 1) - q) / FDT;
              if (L > 0.8 && v > 1.4)
                fx.trail('p' + i, 9 * v, () => {
                  const e = fx.r() * 0.5;
                  fx.drop(
                    cx - Math.sin(yaw) * e,
                    y + 0.05,
                    cz + Math.cos(yaw) * e,
                    Math.cos(yaw) * v * 0.25 + fx.r() * 0.5,
                    0.35 + Math.random() * 0.6,
                    Math.sin(yaw) * v * 0.25 + fx.r() * 0.5,
                    0.025 + Math.random() * 0.035,
                    0.6,
                  );
                });
            }
          });
        },
      },
    );
  }

  /* ---------- Fall: a scarecrow and its pumpkin patch on the same slope ---------- */
  {
    const site = W.SITES.find((q) => q.key === 'patch'),
      X = site.x - 0.05,
      Z = site.z - 0.05,
      HY = H(X, Z),
      S = 0.8,
      YAW = -0.1;
    const spots = [
      [X - 0.72, Z + 0.52, 0.215, 0.1, 0],
      [X + 0.62, Z + 0.5, 0.25, 0.03, 1],
      [X + 0.12, Z + 0.78, 0.165, 0.17, 2],
      [X - 1.12, Z + 0.1, 0.175, 0.24, -1],
      [X + 1.1, Z + 0.22, 0.16, 0.38, -1],
    ];
    for (const [x, z] of spots) clear.push([x, z, 0.45]);
    clear.push([X, Z, 1.0], [X + 0.95, Z - 0.5, 0.7]);
    const arm = (e, u) => [X + e * u * Math.cos(YAW) * S, HY + 1.335 * S, Z - e * u * Math.sin(YAW) * S],
      perch = [arm(-1, 0.58), arm(1, 0.6), [X + 0.95, HY + 0.345, Z - 0.5]],
      CK = 0.7;
    // three flights: up off the perch, a wide turn over the hill, and back down on to it
    const crows = perch.map((p, c) => {
      const side = c === 1 ? 1 : -1,
        R = 2.5 + c * 0.75,
        top = 2.1 + c * 0.45,
        a0 = side > 0 ? 0.3 : PI - 0.3,
        turns = c === 2 ? 1.75 : 1.4,
        P = [p, [p[0] + side * 0.35, p[1] + 0.22, p[2] + 0.25]];
      for (let k = 0; k <= 9; k++) {
        const u = k / 9,
          a = a0 + side * u * turns * PI * 2 * 0.86,
          r = R * (0.62 + 0.38 * Math.sin(u * PI));
        P.push([
          X + Math.cos(a) * r,
          p[1] + top * Math.pow(Math.sin(PI * (0.1 + 0.82 * u)), 0.8) + 0.15 * Math.sin(k * 1.7),
          Z - 0.4 + Math.sin(a) * r * 0.85,
        ]);
      }
      P.push([p[0] - side * 0.75, p[1] + 0.5, p[2] + 0.35], [p[0] - side * 0.28, p[1] + 0.16, p[2] + 0.1], p);
      const F = flow(P),
        S1 = fSoft(
          fRide([
            [0, 0.4, 0.3 + c * 0.22],
            [0.8, 2.3],
            [F.L * 0.4, 3.9],
            [F.L - 2.2, 3.3],
            [F.L - 0.5, 1.2],
            [F.L, 0.35, 0.7],
          ]),
          6,
        ),
        n = S1.length,
        REST = PI / 2 + [0.55, -0.45, -0.9][c],
        lead = Math.round((0.3 + c * 0.22) / FDT);
      let yaw = [],
        a = F.dir(0.1);
      S1.forEach((v) => {
        a += fTurn(a, F.dir(v, 0.35));
        yaw.push(a);
      });
      const y0 = yaw[0] + fTurn(yaw[0], REST),
        y1 = yaw[n - 1] + fTurn(yaw[n - 1], REST);
      yaw = fSoft(
        yaw.map((v, k) => (k < lead ? y0 : S1[k] > F.L - 0.35 ? y1 : v)),
        9,
      );
      const v = S1.map((q, k) => (S1[Math.min(n - 1, k + 1)] - S1[Math.max(0, k - 1)]) / (2 * FDT)),
        climb = fSoft(
          S1.map((q) => {
            const A = F.at(q - 0.2),
              B = F.at(q + 0.2);
            return Math.atan2(B[1] - A[1], Math.max(0.12, Math.hypot(B[0] - A[0], B[2] - A[2])));
          }),
          9,
        ),
        bank = fSoft(
          yaw.map((_, k) => fClamp((((yaw[Math.min(n - 1, k + 1)] - yaw[Math.max(0, k - 1)]) / (2 * FDT)) * v[k]) / 8, -0.75, 0.75)),
          9,
        ),
        out = fSoft(
          S1.map((q) => (q > 0.02 && q < F.L - 0.06 ? 1 : 0)),
          8,
        ),
        beat = fSoft(
          S1.map((q, k) => (q < 2.6 || q > F.L - 1.9 || climb[k] > 0.1 ? 1 : 0.22)),
          14,
        );
      let f = 0;
      const ph = beat.map((b) => (f += (10 + 9 * b) * FDT)); // it beats hard to climb and to land, and glides in between
      return { F, S1, n, yaw, climb, bank, out, beat, ph, REST };
    });
    SECRETS[FIND.Scarecrow].secs = Math.max(...crows.map((c) => c.n)) * FDT + 0.05;
    find(
      'Scarecrow',
      17,
      [
        [-1.45, -0.25, -0.85],
        [1.45, 1.75, 1.15],
      ],
      () => {
        place(X, Z, YAW, S, () => {
          K.beam([0, -0.3, -0.03], [0, 1.62, -0.03], 0.075, 0.075, 4);
          K.beam([-0.8, 1.24, -0.03], [0.8, 1.24, -0.03], 0.055, 0.055, 4);
          skin(
            [
              [0.44, 0.17, 0.12],
              [0.62, 0.2, 0.14],
              [0.9, 0.19, 0.13],
              [1.18, 0.21, 0.12],
              [1.3, 0.17, 0.1],
              [1.36, 0.07, 0.07],
            ].map(([y, a, b]) =>
              Array.from({ length: 16 }, (_, k) => {
                const t = (k / 16) * PI * 2,
                  w = 1 + 0.05 * Math.sin(t * 3 + y * 9);
                return [Math.sin(t) * a * w, y, Math.cos(t) * b * w];
              }),
            ),
            (j) => (j < 1 ? 31 : 34),
            (j, k) => [(k / 16) * 1.4, j * 0.24],
          );
          for (const e of [-1, 1]) {
            skin(
              [
                [0.14, 0.1],
                [0.36, 0.105],
                [0.6, 0.095],
                [0.7, 0.11],
              ].map(([x, r]) => ringX(e * x, 1.23, r, r, 10, -0.01)),
              34,
              (j, k) => [(k / 10) * 0.7, j * 0.2],
            );
            for (let k = 0; k < 9; k++) {
              const t = (k / 9) * PI * 2;
              K.rod(
                [e * 0.68, 1.23 + Math.cos(t) * 0.05, Math.sin(t) * 0.05],
                [e * (0.86 + 0.05 * rng()), 1.19 + Math.cos(t) * 0.12, Math.sin(t) * 0.12],
                0.012,
                0.004,
                4,
                32,
                false,
              );
            }
            skin(
              [
                [0.5, 0.105],
                [0.28, 0.095],
                [0.06, 0.115],
              ].map(([y, r]) =>
                Array.from({ length: 10 }, (_, k) => {
                  const t = (k / 10) * PI * 2;
                  return [e * 0.1 + Math.sin(t) * r, y, Math.cos(t) * r];
                }),
              ),
              31,
            );
            for (let k = 0; k < 9; k++) {
              const t = (k / 9) * PI * 2;
              K.rod(
                [e * 0.1 + Math.sin(t) * 0.07, 0.1, Math.cos(t) * 0.07],
                [e * 0.1 + Math.sin(t) * 0.14, -0.04 - 0.05 * rng(), Math.cos(t) * 0.14],
                0.012,
                0.004,
                4,
                32,
                false,
              );
            }
            K.beam([e * 0.09, 0.62, 0.142], [e * 0.1, 1.3, 0.125], 0.045, 0.018, 31, 0.005);
          }
          K.box([0, 0.78, 0.135], [0.13, 0.14, 0.02], 31, 0.01);
          for (let k = 0; k < 12; k++) {
            const t = (k / 12) * PI * 2;
            K.rod(
              [Math.sin(t) * 0.06, 1.36, Math.cos(t) * 0.06],
              [Math.sin(t) * 0.17, 1.33 + 0.04 * rng(), Math.cos(t) * 0.17],
              0.012,
              0.004,
              4,
              32,
              false,
            );
          }
        });
        spots.forEach(([x, z, r, lit, face], i) => place(x, z, 0.12 * Math.sin(i * 2.4) - 0.05, 1, () => pumpkin(r, lit, face), -0.015));
        place(X + 0.95, Z - 0.5, 0.35, 1, () => {
          K.box([0, 0.17, 0], [0.36, 0.19, 0.21], 32, 0.04);
          for (const e of [-0.17, 0.17]) K.box([e, 0.17, 0], [0.012, 0.197, 0.217], 4, 0.004);
        });
        on(1);
        ball(0, 0.18, 0, 0.185, 33, 16, 1.08);
        K.lathe(
          [0, 0.02, 0],
          Y,
          [
            [0.09, -0.06],
            [0.11, 0],
            [0.09, 0.03],
          ],
          12,
          32,
        );
        for (const e of [-1, 1]) {
          const o = [e * 0.068, 0.215, 0.172],
            a = 0.022;
          K.beam([o[0] - a, o[1] - a, o[2]], [o[0] + a, o[1] + a, o[2]], 0.014, 0.012, 7, 0.002);
          K.beam([o[0] - a, o[1] + a, o[2]], [o[0] + a, o[1] - a, o[2]], 0.014, 0.012, 7, 0.002);
        }
        K.quad([-0.022, 0.15, 0.186], [0.022, 0.15, 0.186], [0, 0.186, 0.19], [0, 0.186, 0.19], 30);
        for (let k = 0; k < 6; k++) {
          const p = (j) => {
            const t = (j / 6 - 0.5) * 1.1;
            return [Math.sin(t) * 0.186, 0.095 + t * t * 0.09, Math.cos(t) * 0.186];
          };
          K.beam(p(k), p(k + 1), 0.012, 0.01, 7, 0.002);
        }
        K.lathe(
          [0, 0.27, 0],
          [0.06, 0.99, -0.06],
          [
            [0.36, 0.0],
            [0.34, 0.03],
            [0.19, 0.035],
            [0.17, 0.16],
            [0.12, 0.27],
            [0.05, 0.36],
            [0, 0.37],
          ],
          18,
          4,
        );
        K.lathe(
          [0.004, 0.3, -0.004],
          [0.06, 0.99, -0.06],
          [
            [0.196, 0],
            [0.19, 0.055],
          ],
          18,
          30,
        );
        for (let c = 0; c < 3; c++) {
          const q = 2 + c * 5;
          on(q);
          hull(
            fFine(
              [
                [-0.36, 0.125, 0.006, 0.045],
                [-0.24, 0.13, 0.026, 0.05],
                [-0.13, 0.14, 0.062, 0.062],
                [0.0, 0.155, 0.082, 0.076],
                [0.1, 0.19, 0.07, 0.064],
                [0.165, 0.238, 0.056, 0.052],
                [0.215, 0.258, 0.046, 0.044],
                [0.25, 0.258, 0.026, 0.026],
                [0.262, 0.256, 0.004, 0.004],
              ],
              3,
            ),
            16,
            27,
          );
          K.lathe(
            [0.24, 0.255, 0],
            [1, -0.14, 0],
            [
              [0.024, -0.01],
              [0.021, 0.03],
              [0.01, 0.075],
              [0, 0.095],
            ],
            10,
            7,
          );
          for (const e of [-1, 1]) {
            ball(0.218, 0.272, e * 0.037, 0.01, 1, 8);
            K.rod([0.02, 0.09, e * 0.03], [0.035, 0.002, e * 0.032], 0.007, 0.007, 5, 7);
            // a wing in two hinged lengths, bent smoothly where they meet
            const w = q + (e < 0 ? 1 : 3),
              P = (u, k) => {
                const lead = 0.095 - 0.1 * u * u + 0.05 * Math.sin(u * PI),
                  trail = -0.115 - 0.07 * Math.sin(u * PI * 0.9) + 0.1 * u * u * u - (u > 0.55 ? 0.018 * (Math.round(u * 14) % 2) : 0);
                return [lead + (trail - lead) * k, 0.012 * Math.sin(k * PI) * (1 - u), e * u * 0.5];
              };
            const n0 = K.n;
            on(w);
            for (let a = 0; a < 14; a++)
              for (let b = 0; b < 3; b++)
                K.quad(P(a / 14, b / 3), P((a + 1) / 14, b / 3), P((a + 1) / 14, (b + 1) / 3), P(a / 14, (b + 1) / 3), 27, null, Y);
            for (let k = n0; k < K.n; k++) K.v[k * 14 + 10] = w + 0.999 * fSm((Math.abs(K.v[k * 14 + 2]) - 0.16) / 0.14);
            on(q);
          }
        }
      },
      {
        still: [0, 1],
        anchor: [X, HY, Z],
        pose(t, clock, fx) {
          fPose(this.mat, X, HY, Z, -YAW);
          const tip = t < 0 ? 0 : fEase(t / 0.7) * (1 - fEase((t - 1.9) / 1.1)),
            sw = Math.sin(clock * 0.9) * 0.025,
            base = fPose(Array(16), X, HY, Z, -YAW, 0, 0, S);
          fMul(this.part(1), base, fPose(Array(16), 0, 1.36 + tip * 0.02, 0, sw * 2, sw, tip * 0.34));
          crows.forEach((o, c) => {
            const f = t < 0 ? 0 : Math.min(o.n - 1, t / FDT),
              up = fRead(o.out, f),
              q = clock + c * 5.1,
              b = this.part(2 + c * 5),
              p = o.F.at(fRead(o.S1, f)),
              idle = 1 - up,
              beat = fRead(o.beat, f),
              ph = fRead(o.ph, f),
              hop = Math.max(0, Math.sin(q * 0.47)) ** 20;
            fPose(
              b,
              p[0],
              p[1] - 0.03 * Math.sin(ph) * beat * up,
              p[2],
              fRead(o.yaw, f) + Math.sin(q * 0.6) * Math.sin(q * 0.23) * 0.5 * idle,
              fRead(o.climb, f) * 0.55 * up - 0.3 * hop * idle,
              fRead(o.bank, f),
              CK,
            );
            for (const e of [-1, 1]) {
              const w = this.part(2 + c * 5 + (e < 0 ? 1 : 3)),
                a1 = 0.1 + (0.1 + 0.54 * Math.sin(ph)) * beat,
                a2 = -0.1 + 0.44 * Math.sin(ph - 1.0) * beat;
              fMul(
                w,
                b,
                fPose(
                  Array(16),
                  0.04 + 0.03 * idle,
                  0.205 - 0.01 * idle,
                  e * (0.045 + 0.024 * idle),
                  e * 1.5 * idle,
                  -1.12 * idle,
                  e * a1 * up,
                ),
              );
              for (let d = 0; d < 3; d++) {
                w[d] *= 1 - 0.5 * idle;
                w[8 + d] *= 1 - 0.14 * idle;
              }
              /* folded, a wing closes to half its width */ fMul(
                this.part(2 + c * 5 + (e < 0 ? 2 : 4)),
                w,
                fMul(Array(16), fPose(Array(16), 0, 0, e * 0.23, e * -0.1 * up, 0, e * a2 * up), fPose(Array(16), 0, 0, -e * 0.23)),
              );
            }
          });
          void fx;
        },
      },
    );
  }

  /* ---------- Fall: a bonfire on the shore below the tunnel ---------- */
  {
    const site = W.SITES.find((q) => q.key === 'camp'),
      X = site.x - 0.05,
      Z = site.z - 0.1,
      HY = H(X, Z);
    clear.push([X, Z, 1.9], [X + 1.2, Z + 0.3, 0.8]);
    find(
      'Bonfire',
      1,
      [
        [-1.45, -0.15, -0.8],
        [1.5, 1.6, 1.15],
      ],
      () => {
        place(X, Z, 0, 1.0, () => {
          for (let k = 0; k < 11; k++) {
            const t = (k / 11) * PI * 2,
              r = 0.46 + 0.03 * Math.sin(k * 2.7);
            K.lathe(
              [Math.sin(t) * r, -0.05, Math.cos(t) * r],
              [Math.sin(k) * 0.2, 1, Math.cos(k * 1.7) * 0.2],
              [
                [0.1, 0],
                [0.13, 0.07],
                [0.1, 0.15],
                [0.03, 0.19],
                [0, 0.19],
              ],
              7,
              10,
            );
          }
          for (let k = 0; k < 7; k++) {
            const t = (k / 7) * PI * 2 + 0.3;
            K.rod(
              [Math.sin(t) * 0.33, -0.02, Math.cos(t) * 0.33],
              [-Math.sin(t) * 0.06, 0.62 + 0.05 * Math.sin(k * 3), -Math.cos(t) * 0.06],
              0.052,
              0.034,
              8,
              38,
            );
          }
        });
        for (const [x, z, yaw] of [
          [X - 1.1, Z + 0.02, 1.35],
          [X + 1.08, Z - 0.05, -1.3],
        ])
          place(x, z, yaw, 1, () => {
            K.lathe(
              [-0.46, 0.145, 0],
              [1, 0, 0],
              [
                [0, 0],
                [0.135, 0.002],
                [0.15, 0.03],
                [0.146, 0.46],
                [0.15, 0.89],
                [0.135, 0.918],
                [0, 0.92],
              ],
              16,
              4,
            );
            for (const e of [-0.3, 0.3]) K.box([e, 0.02, 0], [0.05, 0.05, 0.17], 4, 0.012);
          }); // a log to sit on at either side
        for (const [x, z, r, lit, f, yaw] of [
          [X - 0.62, Z + 0.8, 0.215, 0.12, 0, -0.15],
          [X - 0.18, Z + 0.98, 0.155, 0.2, 1, 0.05],
          [X + 0.66, Z + 0.8, 0.19, 0.28, 2, 0.15],
        ])
          place(x, z, yaw, 1, () => pumpkin(r, lit, f), -0.015);
      },
      {
        still: [0],
        anchor: [X, HY, Z],
        fire: [X, HY + 0.12, Z],
        pose() {
          fPose(this.mat, X, HY, Z);
        },
      },
    );
  }

  /* ---------- Summer: the seaplane ---------- */
  find(
    'Seaplane',
    2,
    [
      [-1.9, -0.1, -2.65],
      [1.65, 1.65, 2.65],
    ],
    () => {
      const B = 0.68,
        F = [
          [1.3, B, 0.25, 0.25],
          [1.24, B, 0.33, 0.33],
          [0.98, B, 0.365, 0.355],
          [0.62, B, 0.375, 0.355],
          [0.1, B + 0.01, 0.375, 0.335],
          [-0.5, B + 0.04, 0.3, 0.26],
          [-1.05, B + 0.1, 0.2, 0.16],
          [-1.55, B + 0.15, 0.1, 0.07],
          [-1.82, B + 0.17, 0.03, 0.025],
        ],
        n = 20;
      hull(F, n, (j, k) => (j < 2 ? 6 : j === 2 ? 1 : k === 4 || k === 5 || k === 14 || k === 15 ? 6 : 29));
      skin([ringX(1.3, B, 0.25, 0.25, n), ringX(1.27, B, 0.01, 0.01, n)], 7);
      ball(-0.36, B + 0.33, 0, 0.225, 7, 14, 0.42);
      K.lathe(
        [-0.36, B + 0.335, 0],
        [0.09, 0.996, 0],
        [
          [0.225, 0.02],
          [0.245, 0.05],
          [0.225, 0.08],
        ],
        18,
        31,
      );
      K.piv = [2, 0, 0];
      K.quad([-0.1, B + 0.38, -0.2], [-0.1, B + 0.38, 0.2], [-0.22, B + 0.6, 0.15], [-0.22, B + 0.6, -0.15], 3, [
        [0, 0],
        [2, 0],
        [2, 1],
        [0, 1],
      ]);
      K.piv = [0, 0, 0];
      slab(
        [
          [-0.02, 0.15],
          [0.1, 0.16],
          [0.22, 0.13],
          [0.26, 0.04],
        ].map(([h, w]) => [[-0.52 - h * 0.18, B + 0.33 + h, 0], [0, 0, 1], [1, 0.1, 0], w, 0.03]),
        4,
      ); // an empty seat
      // one long wing held up on struts, rounded at the tips, red outside a white body
      const WY = 1.33,
        wing = [
          [-2.56, 0.05],
          [-2.5, 0.17],
          [-2.3, 0.29],
          [-2.0, 0.35],
          [-1.92, 0.355],
          [-1.62, 0.375],
          [-1.54, 0.38],
          [-0.9, 0.41],
          [0, 0.42],
          [0.9, 0.41],
          [1.54, 0.38],
          [1.62, 0.375],
          [1.92, 0.355],
          [2.0, 0.35],
          [2.3, 0.29],
          [2.5, 0.17],
          [2.56, 0.05],
        ];
      slab(
        wing.map(([z, c]) => [[0.36 - (0.42 - c) * 0.35, WY + Math.abs(z) * 0.045, z], [1, 0.05, 0], [0, 1, 0], c, 0.018 + c * 0.085]),
        (j) => (j < 3 || j > 12 || j === 5 || j === 10 ? 6 : 1),
      );
      for (const e of [-1, 1]) {
        for (const [x0, x1] of [
          [0.62, 0.6],
          [0.16, 0.18],
        ])
          K.beam([x0, B + 0.32, e * 0.15], [x1, WY - 0.02, e * 0.34], 0.055, 0.022, 7, 0.006);
        for (const [x0, x1] of [
          [0.56, 0.56],
          [-0.02, 0.18],
        ])
          K.beam([x0, 0.26, e * 0.7], [x1, WY + 0.03, e * 1.32], 0.06, 0.024, 6, 0.006);
        hull(
          [
            [1.16, 0.19, 0.02, 0.02],
            [1.08, 0.17, 0.1, 0.09],
            [0.86, 0.13, 0.165, 0.15],
            [0.74, 0.12, 0.18, 0.165],
            [0.66, 0.115, 0.185, 0.17],
            [0.54, 0.11, 0.19, 0.175],
            [0.46, 0.11, 0.19, 0.175],
            [-0.2, 0.11, 0.19, 0.175],
            [-0.7, 0.15, 0.145, 0.135],
            [-1.05, 0.2, 0.07, 0.07],
            [-1.14, 0.21, 0.015, 0.015],
          ],
          14,
          (j) => (j < 3 || j === 4 ? 6 : 29),
          e * 0.7,
        );
        for (const [x, y] of [
          [0.56, 0.05],
          [-0.1, 0.1],
        ])
          K.beam([x, 0.27, e * 0.66], [x - 0.02, B - 0.12 + y, e * 0.27], 0.055, 0.024, 7, 0.006);
      }
      K.rod([0.56, 0.26, -0.66], [0.56, 0.26, 0.66], 0.02, 0.02, 6, 7);
      K.rod([-0.12, 0.27, -0.66], [-0.12, 0.27, 0.66], 0.02, 0.02, 6, 7);
      slab(
        [
          [-0.86, 0.06],
          [-0.8, 0.16],
          [-0.6, 0.22],
          [0, 0.25],
          [0.6, 0.22],
          [0.8, 0.16],
          [0.86, 0.06],
        ].map(([z, c]) => [[-1.5, B + 0.2, z], [1, 0, 0], [0, 1, 0], c, 0.026]),
        (j) => (j < 1 || j > 4 ? 1 : 6),
      );
      slab(
        [
          [B + 0.1, 0.34, -1.42],
          [B + 0.34, 0.27, -1.5],
          [B + 0.58, 0.21, -1.58],
          [B + 0.74, 0.15, -1.63],
          [B + 0.8, 0.05, -1.66],
        ].map(([y, c, x]) => [[x, y, 0], [1, 0, 0], [0, 0, 1], c, 0.028]),
        (j) => (j === 2 ? 1 : 6),
      );
      on(1);
      K.lathe(
        [0, 0, 0],
        [1, 0, 0],
        [
          [0.135, -0.05],
          [0.14, 0.02],
          [0.105, 0.14],
          [0.04, 0.22],
          [0, 0.23],
        ],
        14,
        1,
      );
      for (let k = 0; k < 3; k++) {
        const t = (k / 3) * PI * 2,
          d = (r) => [0.05, Math.cos(t) * r, Math.sin(t) * r];
        K.beam(d(0.08), d(0.46), 0.095, 0.024, 7, 0.008);
        K.beam(d(0.46), d(0.56), 0.095, 0.024, 28, 0.008);
      }
    },
    {
      anchor: [MOOR[0], 0, MOOR[1]],
      wake: 0,
      trailOn: 0,
      pose(t, clock, fx) {
        const m = this.part(0),
          f = t >= 0 ? t : 0,
          run = t < 0 ? 0 : Math.min(1, t / 1.2) * (1 - fSm((t - PLANE.FLY) / 2));
        this.wake = PLANE.pose(m, t, clock);
        this.spin = ((this.spin || 0) + fx.dt * (t < 0 ? 0 : 6 + 30 * run) * (run > 0 || t >= 0 ? 1 : 0)) % (PI * 2);
        fMul(
          this.part(1),
          m,
          fMul(Array(16), fPose(Array(16), 1.36, 0.68, 0), [
            1,
            0,
            0,
            0,
            0,
            Math.cos(this.spin),
            Math.sin(this.spin),
            0,
            0,
            -Math.sin(this.spin),
            Math.cos(this.spin),
            0,
            0,
            0,
            0,
            1,
          ]),
        );
        for (let k = 0; k < 16; k++) this.mat[k] = m[k];
        this.anchor = [m[12], m[13], m[14]];
        void f;
        if (this.wake > 1.1) {
          const q = fClamp((this.wake - 1.1) / 4.5),
            v = this.wake;
          fx.trail(2, 20 + 56 * q, () => {
            const e = Math.random() < 0.5 ? -1 : 1,
              p = fPt(m, [-0.1 - Math.random() * 0.9, 0, e * 0.78]);
            fx.drop(
              p[0],
              0.05,
              p[2],
              -m[0] * v * 0.1 + m[8] * e * (0.5 + q * 1.1) + fx.r() * 0.5,
              (0.5 + 1.3 * q) * (0.4 + Math.random()),
              -m[2] * v * 0.1 + m[10] * e * (0.5 + q * 1.1) + fx.r() * 0.5,
              0.05 + Math.random() * 0.1 * (1 + q),
              0.75,
            );
          });
        }
      },
    },
  );

  /* ---------- Summer: a pair of dolphins far out ---------- */
  {
    const EL = [22, -96, 11.5, 7.5],
      C = flow(
        Array.from({ length: 14 }, (_, k) => {
          const a = (-k / 14) * PI * 2;
          return [EL[0] + Math.cos(a) * EL[2], EL[1] - Math.sin(a) * EL[3]];
        }),
        true,
      ),
      k = 1.95,
      X0 = -1.72,
      X1 = 1.44,
      NB = 13,
      DX = (X1 - X0) / (NB - 1),
      WAVE = 17.5,
      LAG = 8.75,
      N = 2;
    // One skin from the beak to the root of the flukes: [along, height, half height, half width]
    const FORM = fFine(
      [
        [1.44, -0.035, 0.004, 0.004],
        [1.41, -0.035, 0.032, 0.036],
        [1.3, -0.03, 0.046, 0.054],
        [1.18, -0.015, 0.062, 0.072],
        [1.08, 0.02, 0.118, 0.108],
        [0.94, 0.04, 0.176, 0.155],
        [0.7, 0.045, 0.228, 0.205],
        [0.4, 0.04, 0.258, 0.232],
        [0.05, 0.03, 0.262, 0.232],
        [-0.35, 0.02, 0.222, 0.188],
        [-0.75, 0.012, 0.158, 0.12],
        [-1.1, 0.008, 0.1, 0.066],
        [-1.38, 0.004, 0.062, 0.036],
        [-1.52, 0.0, 0.04, 0.028],
        [-1.6, 0.0, 0.008, 0.01],
      ],
      4,
    );
    find(
      'Dolphins',
      N * NB,
      [
        [-4.2, -0.8, -2.4],
        [4.2, 2.8, 2.4],
      ],
      () => {
        for (let i = 0; i < N; i++) {
          const n0 = K.n;
          hull(FORM, 22, 36);
          const fin = (o, u, w, S) =>
            slab(
              fFine(S, 3).map(([h, c, b, q]) => [o.map((v, d) => v + u[d] * h - (d === 0 ? b : 0)), [1, 0, 0], w, c, q]),
              36,
            );
          fin(
            [-0.02, 0.24, 0],
            [0, 1, 0],
            [0, 0, 1],
            [
              [-0.02, 0.21, 0, 0.034],
              [0.09, 0.155, 0.05, 0.028],
              [0.19, 0.095, 0.14, 0.02],
              [0.27, 0.045, 0.235, 0.012],
              [0.305, 0.006, 0.3, 0.004],
            ],
          );
          for (const e of [-1, 1]) {
            fin(
              [0.66, -0.12, e * 0.17],
              [0, -0.62, e * 0.78],
              [0, 0.78, e * 0.62],
              [
                [-0.02, 0.105, 0, 0.026],
                [0.12, 0.09, 0.05, 0.02],
                [0.25, 0.058, 0.14, 0.013],
                [0.35, 0.008, 0.235, 0.004],
              ],
            );
            fin(
              [-1.52, 0, 0],
              [0, 0, e],
              [0, 1, 0],
              [
                [0, 0.085, 0, 0.026],
                [0.1, 0.092, 0.02, 0.02],
                [0.22, 0.064, 0.085, 0.013],
                [0.32, 0.03, 0.155, 0.008],
                [0.37, 0.004, 0.2, 0.003],
              ],
            );
          }
          for (let q = n0; q < K.n; q++) K.v[q * 14 + 10] = i * NB + fClamp((K.v[q * 14] - X0) / DX, 0, NB - 1.001);
        }
      },
      {
        s: 3,
        last: 0,
        seen: -1,
        pace: 1.25,
        from: 1e9,
        wet: [1, 1, 1, 1],
        // Height along the course: idling, they slide along with their backs awash; pressed, the course itself rises and falls in three long waves and they simply follow it
        up(s) {
          const q = s - this.from,
            w = fSm(q / 5.5) * (1 - fSm((q - WAVE * 3 - 1) / 6)),
            idle = -0.3 * k + 0.15 * k * Math.sin(s * 0.52);
          return idle + (-0.02 * k - 1.22 * k * Math.cos(((q - 3.2) / WAVE) * PI * 2) - idle) * w;
        },
        pose(t, clock, fx) {
          const dt = t >= 0 && this.seen >= 0 ? fClamp(t - this.seen, 0, 0.06) : fClamp(clock - this.last, 0, 0.06);
          if (this.s > this.from + WAVE * 3 + 9 + LAG) this.from = 1e9;
          if (t >= 0 && this.seen < 0 && this.from > 1e8) this.from = this.s + 3.6;
          this.seen = t;
          this.last = clock;
          const q0 = this.s - this.from,
            fast = q0 > -9 && q0 < WAVE * 3 + 4 + LAG;
          this.pace += ((fast ? 5.6 : 1.25) - this.pace) * (1 - Math.exp(-dt * (fast ? 1.5 : 0.9)));
          this.s += this.pace * dt;
          if (this.from > 1e8) this.s %= C.L * 50;
          let mx = 0,
            mz = 0;
          for (let i = 0; i < N; i++) {
            const lag = i * LAG,
              side = i ? 1.5 : -1.1,
              beat = this.s * 1.25 - i * 1.1,
              P = [];
            for (let j = -1; j <= NB; j++) {
              const x = (X0 + j * DX) * k,
                s = this.s - lag + x,
                p = C.at(s),
                a = C.dir(s, 0.9),
                tail = fClamp((0.5 - (X0 + j * DX)) / 2.2);
              P.push([
                p[0] - Math.sin(a) * side,
                this.up(s + (i ? 0.7 : 0)) * (i ? 0.93 : 1) + Math.sin(beat + x * 0.55) * 0.2 * k * tail * tail,
                p[1] + Math.cos(a) * side,
              ]);
            }
            const lean = fClamp(this.pace / 5.6) * 0.18;
            for (let j = 0; j < NB; j++) {
              const A = P[j],
                B = P[j + 2],
                p = P[j + 1],
                T = nrm(sub(B, A)),
                Z = nrm(cross(T, [Math.sin(lean) * -T[2], 1, Math.sin(lean) * T[0]])),
                U = cross(Z, T),
                m = this.part(i * NB + j),
                x = X0 + j * DX;
              for (let d = 0; d < 3; d++) {
                m[d] = T[d] * k;
                m[4 + d] = U[d] * k;
                m[8 + d] = Z[d] * k;
                m[12 + d] = p[d] - T[d] * x * k;
              }
              m[3] = m[7] = m[11] = 0;
              m[15] = 1;
            }
            [NB - 2, 2].forEach((j, e) => {
              const p = P[j + 1],
                id = i * 2 + e,
                wet = p[1] < 0 ? 1 : 0;
              if (wet !== this.wet[id] && fast && dt > 0) fx.splash(p[0], p[2], e ? 1.0 : wet ? 1.7 : 1.1, 0.7);
              this.wet[id] = wet;
            });
            const c = P[(NB >> 1) + 1];
            mx += c[0] / N;
            mz += c[2] / N;
          }
          fPose(this.mat, mx, 0, mz, C.dir(this.s - 2.1, 1.5));
          this.anchor = [mx, 0, mz];
        },
      },
    );
  }

  /* ---------- Spring: a rain cloud over the waterfall. Drawn as soft puffs, so it has no mesh ---------- */
  {
    const F = W.FALL,
      at = [F.x + 0.4, 11.0, F.z1 - 0.6];
    find(
      'Rain cloud',
      1,
      [
        [-2.7, -1.05, -1.1],
        [2.7, 1.5, 1.1],
      ],
      () => K.quad([0, -99, 0], [0, -99, 0], [0, -99, 0], [0, -99, 0], 1, null, Y),
      {
        anchor: at,
        soft: true,
        home: at,
        pose(t, clock) {
          this.at = [at[0] + Math.sin(clock * 0.21) * 0.35, at[1] + Math.sin(clock * 0.5) * 0.1, at[2]];
          fPose(this.mat, ...this.at);
          this.anchor = this.at;
        },
      },
    );
  }

  /* ---------- Spring: a duck and her five ducklings ---------- */
  {
    const C = flow(
        [
          [-9.0, 14.65],
          [-7.2, 14.1],
          [-4.8, 13.95],
          [-2.4, 14.1],
          [-0.9, 14.6],
          [-2.2, 15.1],
          [-4.8, 15.25],
          [-7.4, 15.2],
        ],
        true,
      ),
      sec = SECRETS[FIND['Duck family']].secs;
    const duck = (m, bill) => {
        hull(
          [
            [-0.52, 0.3, 0.012, 0.02],
            [-0.42, 0.25, 0.06, 0.09],
            [-0.26, 0.16, 0.16, 0.19],
            [0.0, 0.11, 0.21, 0.24],
            [0.22, 0.13, 0.19, 0.2],
            [0.36, 0.19, 0.12, 0.13],
            [0.42, 0.22, 0.03, 0.03],
          ],
          14,
          m,
        );
        for (const e of [-1, 1])
          hull(
            [
              [-0.38, 0.25, 0.02, 0.02],
              [-0.24, 0.21, 0.09, 0.035],
              [0.02, 0.18, 0.12, 0.045],
              [0.18, 0.18, 0.06, 0.03],
              [0.22, 0.18, 0.01, 0.01],
            ],
            10,
            m,
            e * 0.215,
          );
        void bill;
      },
      head = (m) => {
        hull([[0, 0.0, 0.02, 0.02]].concat([[0.001, 0, 0.09, 0.09]]), 6, m);
        K.rod([0, -0.1, 0], [0.05, 0.16, 0], 0.095, 0.075, 12, m);
        ball(0.075, 0.235, 0, 0.115, m, 14);
        K.box([0.225, 0.215, 0], [0.075, 0.02, 0.052], 28, 0.012);
        for (const e of [-1, 1]) ball(0.125, 0.265, e * 0.09, 0.019, 7, 8);
      };
    find(
      'Duck family',
      12,
      [
        [-2.9, -0.1, -1.0],
        [2.5, 1.0, 1.0],
      ],
      () => {
        for (let i = 0; i < 6; i++) {
          on(i * 2);
          duck(i ? 37 : 1);
          on(i * 2 + 1);
          head(i ? 37 : 1);
        }
      },
      {
        was: Array(6).fill(0),
        bob: Array(6).fill(0),
        fast: Array(6).fill(0),
        last: 0,
        pose(t, clock, fx) {
          const base = 5.2 + clock * 0.26,
            dt = Math.max(fClamp(clock - this.last, 0, 0.05), t >= 0 ? fx.dt : 0);
          this.last = clock;
          let cx = 0,
            cz = 0;
          for (let i = 0; i < 6; i++) {
            const d = i ? 0.55 + i * 0.13 : 0,
              q = t < 0 ? 0 : fEase((t - d) / (i ? sec - 1.4 - (5 - i) * 0.12 : sec - 2.2)),
              s = base - (i ? 0.45 + i * 0.62 : 0) + C.L * q,
              p = C.at(s),
              v = t < 0 || dt <= 0 ? 0 : (s - this.was[i]) / dt;
            this.was[i] = s;
            this.fast[i] += (fClamp(v / 2.6) - this.fast[i]) * (1 - Math.exp(-dt * 7));
            const fast = this.fast[i];
            this.bob[i] += dt * (2.4 + 7 * fast);
            const k = i ? 0.62 : 1.18,
              a = C.dir(s, 0.95) + Math.sin(clock * 2.2 + i * 1.7) * (0.05 + 0.1 * fast * (i ? 1 : 0.3)),
              hop = i ? Math.abs(Math.sin(clock * 11 + i * 1.9)) * 0.1 * fast : 0,
              m = this.part(i * 2);
            fPose(
              m,
              p[0],
              0.015 * Math.sin(clock * 1.7 + i) + hop - 0.03,
              p[1],
              a,
              0.1 * fast,
              Math.sin(clock * (i ? 10 : 2.4) + i) * (0.03 + 0.12 * fast * (i ? 1 : 0.2)),
              k,
            );
            fMul(
              this.part(i * 2 + 1),
              m,
              fPose(
                Array(16),
                0.3 + 0.025 * Math.sin(this.bob[i] + i),
                0.36,
                0,
                Math.sin(clock * 0.7 + i * 2.1) ** 3 * 0.5 * (1 - fast),
                0,
                0,
                i ? 1.22 : 1,
              ),
            );
            if (i < 5) {
              cx += p[0] / 5;
              cz += p[1] / 5;
            }
            if (fast > 0.25)
              fx.trail(4 + i, 16 * fast, () =>
                fx.drop(
                  p[0] - Math.cos(a) * 0.3 * k,
                  0.04,
                  p[1] - Math.sin(a) * 0.3 * k,
                  fx.r() * 1.0,
                  0.5 + Math.random() * 0.8,
                  fx.r() * 1.0,
                  0.03 + Math.random() * 0.05 * (i ? 1 : 1.8),
                  0.55,
                ),
              );
          }
          fPose(this.mat, cx, 0, cz, C.dir(base - 1.5 + (t < 0 ? 0 : C.L * fEase((t - 0.8) / (sec - 1.6))), 1));
          this.anchor = [cx, 0, cz];
        },
      },
    );
  }

  /* ---------- Spring: the kite, pegged out beside the lookout ---------- */
  {
    const S = W.SITES.find((s) => s.key === 'lookout'),
      X = S.x + 1.15,
      Z = S.z - 0.35,
      G = H(X, Z),
      KS = 1.55,
      KX = 3.1,
      KY = 1.45,
      KZ = 0.6;
    find(
      'Kite',
      1,
      [
        [-0.6, -1.5, -0.4],
        [0.6, 0.62, 0.4],
      ],
      () => {
        K.rod([0, -0.25, 0], [0.02, 0.22, 0], 0.018, 0.014, 6, 4);
        for (let k = 0; k < 18; k++) {
          const q = (j) => {
              const t = j / 18;
              return [0.02 + (KX - 0.02) * t, 0.2 + (KY + 0.02 - 0.2) * Math.pow(t, 1.35), KZ * t];
            },
            n0 = K.n;
          K.rod(q(k), q(k + 1), 0.0045, 0.0045, 4, 7, false);
          for (let j = n0; j < K.n; j++) K.v[j * 14 + 12] = Math.max(0, (K.v[j * 14] - 0.02) / (KX - 0.02));
        }
        on(0, 0, 1);
        const A = [KX, KY + 0.52, KZ - 0.12],
          B = [KX - 0.42, KY + 0.12, KZ - 0.04],
          C = [KX, KY - 0.6, KZ + 0.08],
          D = [KX + 0.42, KY + 0.12, KZ - 0.04],
          O = [KX, KY + 0.12, KZ + 0.06];
        for (const [p, q, m] of [
          [A, B, 42],
          [B, C, 44],
          [C, D, 42],
          [D, A, 44],
        ])
          K.quad(O, p, q, q, m, null, [0, 0.15, 0.99]); // bright and burnt orange, quartered
        for (const [p, q] of [
          [A, B],
          [B, C],
          [C, D],
          [D, A],
        ])
          K.beam(p, q, 0.036, 0.036, 31, 0.006);
        const fw = (p) => [p[0], p[1], p[2] + 0.015];
        K.beam(fw(A), fw(O), 0.03, 0.022, 31, 0.004);
        K.beam(fw(O), fw(C), 0.03, 0.022, 31, 0.004);
        K.beam(fw(B), fw(O), 0.03, 0.022, 31, 0.004);
        K.beam(fw(O), fw(D), 0.03, 0.022, 31, 0.004);
        for (let k = 0; k < 9; k++) {
          const y = (j) => KY - 0.6 - j * 0.115,
            x = (j) => KX - j * 0.035,
            z = KZ + 0.08,
            n0 = K.n;
          on(0, 0, 1);
          K.rod([x(k), y(k), z], [x(k + 1), y(k + 1), z], 0.007, 0.007, 4, 31, false);
          for (let j = n0; j < K.n; j++) K.v[j * 14 + 13] = Math.max(0, KY - 0.6 - K.v[j * 14 + 1]);
          on(0, 0, 1, k * 0.115);
          if (k % 2)
            for (const s of [-1, 1])
              K.quad(
                [x(k), y(k), z + 0.006],
                [x(k) + s * 0.115, y(k) + 0.065, z + 0.006],
                [x(k) + s * 0.115, y(k) - 0.065, z + 0.006],
                [x(k) + s * 0.115, y(k) - 0.065, z + 0.006],
                k % 4 === 1 ? 31 : 42,
                null,
                [0, 0, 1],
              );
        }
      },
      {
        anchor: [X, G, Z],
        pull: [0, 0, 0],
        pose(t, clock) {
          fPose(this.part(0), X, G, Z, 0, 0, 0, KS);
          const L = t < 0 ? 0 : fSm(t / 2.6) * PI * 2;
          this.pull = [
            Math.sin(L) * 1.25 + Math.sin(clock * 0.7) * 0.34 + Math.sin(clock * 1.9) * 0.08,
            (Math.cos(L) - 1) * 1.05 + Math.sin(clock * 1.1 + 1) * 0.22,
            Math.cos(clock * 0.8) * 0.3,
          ];
          fPose(this.mat, X + KX * KS + this.pull[0], G + KY * KS + this.pull[1], Z + KZ * KS + this.pull[2], 0, 0, 0, KS);
        },
      },
    );
  }
  /* ================= Holidays. These grow part by part, each out of its own spot, so `own` keeps the scene from scaling them again ================= */
  const grow = (m, [x, y, z], w) => fPose(m, x * (1 - w), y * (1 - w), z * (1 - w), 0, 0, 0, Math.max(0.001, w)); // parts built in place
  const bulb = (x, y, z, r, lit) => {
    const p0 = K.piv;
    on(K.car, lit);
    ball(x, y, z, r, 47, 8);
    K.piv = p0;
  };

  /* ---------- New Year: a lit ball that comes down a mast on the bare spire beside the lookout ---------- */
  {
    const S = W.SITES.find((s) => s.key === 'spire'),
      X = S.x,
      Z = S.z,
      G = H(X, Z),
      LOW = 0.68,
      TOP = 3.05,
      R = 0.46,
      sec = SECRETS[FIND['New Year ball']].secs,
      at = (t) => LOW + (TOP - LOW) * (1 - fEase((t - BALL.from) / (BALL.to - BALL.from)) + fEase((t - 16.4) / 3));
    find(
      'New Year ball',
      2,
      [
        [-0.55, -0.1, -0.55],
        [0.55, 3.6, 0.55],
      ],
      () => {
        K.lathe(
          [X, G - 0.35, Z],
          Y,
          [
            [0.52, 0],
            [0.47, 0.33],
            [0.4, 0.4],
            [0.38, 0.52],
            [0.3, 0.56],
            [0, 0.56],
          ],
          12,
          10,
        );
        K.lathe(
          [X, G, Z],
          Y,
          [
            [0.062, 0.18],
            [0.05, 1.6],
            [0.04, 3.42],
            [0.075, 3.44],
            [0.075, 3.5],
            [0.02, 3.56],
            [0, 3.56],
          ],
          12,
          40,
        );
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * PI * 2 + 0.6;
          K.rod(
            [X + Math.cos(a) * 0.3, G + 0.18, Z + Math.sin(a) * 0.3],
            [X + Math.cos(a) * 0.05, G + 0.66, Z + Math.sin(a) * 0.05],
            0.022,
            0.018,
            6,
            40,
          );
        }
        for (let k = 0; k < 16; k++) {
          const y = 0.72 + k * 0.17,
            t = BALL.from + (BALL.to - BALL.from) * (0.1 + 0.82 * (1 - k / 15));
          for (const e of [-1, 1]) bulb(X + e * 0.066, G + y, Z + 0.03, 0.026, t / sec);
        } // lights left on behind the ball as it passes
        on(1);
        const N = 9,
          M = 18,
          P = (j, k) => {
            const a = (j / N) * PI,
              b = ((k + (j % 2) * 0.5) / M) * PI * 2;
            return [Math.sin(a) * Math.cos(b) * R, Math.cos(a) * R, Math.sin(a) * Math.sin(b) * R];
          }; // cut like a crystal: flat triangles
        for (let j = 0; j < N; j++)
          for (let k = 0; k < M; k++) {
            const a = P(j, k),
              b = P(j, k + 1),
              c = P(j + 1, k),
              d = P(j + 1, k + 1),
              T = (p, q, r, id) => {
                const m = [0, 1, 2].map((i) => (p[i] + q[i] + r[i]) / 3);
                if (Math.hypot(...cross(sub(q, p), sub(r, p))) > 1e-5)
                  K.quad(
                    p,
                    q,
                    r,
                    r,
                    48,
                    [
                      [id, 0],
                      [id, 1],
                      [id, 0.5],
                      [id, 0.5],
                    ],
                    nrm(m),
                  );
              },
              id = j * M + k + 0.5;
            j % 2 ? (T(a, b, d, id), T(a, d, c, id + 200)) : (T(a, b, c, id), T(b, d, c, id + 200));
          }
        for (const e of [-1, 1])
          K.lathe(
            [0, e * (R - 0.01), 0],
            [0, e, 0],
            [
              [0.11, -0.02],
              [0.1, 0.05],
              [0.07, 0.08],
              [0.07, 0.02],
            ],
            12,
            28,
          );
      },
      {
        own: true,
        still: [0],
        anchor: [X, G, Z],
        pose(t, clock, fx) {
          grow(this.part(0), this.anchor, fx.w);
          const y = t < 0 ? TOP : at(t);
          fPose(this.part(1), X, G + y * fx.w, Z, clock * 0.25 + (t < 0 ? 0 : fEase((t - 1) / 8) * PI * 4), 0, 0, Math.max(0.001, fx.w));
          fPose(this.mat, X, G, Z);
          this.glow = [X, G + y, Z];
        },
      },
    );
  }

  /* ---------- Fourth of July: rockets on the terrace by the lighthouse, and bunting along the viaduct ---------- */
  {
    const site = W.SITES.find((q) => q.key === 'camp'),
      X = site.x - 0.05,
      Z = site.z - 0.05,
      HY = H(X, Z),
      MID = [0, 3.0, 12];
    const flag = (x, y0, z) => {
      const w = 0.72,
        h = 0.44,
        n = 10,
        P = (i, j) => [x + 0.03 + (i / n) * w, y0 - j * h, z],
        p0 = K.piv; // red and white stripes, a navy corner
      for (let s = 0; s < 7; s++)
        for (let i = 0; i < n; i++) {
          const a = K.n;
          K.quad(
            P(i, (s + 1) / 7),
            P(i + 1, (s + 1) / 7),
            P(i + 1, s / 7),
            P(i, s / 7),
            i < 4 && s < 4 ? 31 : s % 2 ? 1 : 6,
            null,
            [0, 0, 1],
          );
          for (let k = a; k < K.n; k++) K.v[k * 14 + 13] = Math.max(0, K.v[k * 14] - x - 0.03) * 0.62;
        }
      K.piv = p0;
    };
    const rocket = (x, z, len, m, tilt) => {
      const y = 0.3,
        d = nrm([tilt, 1, 0.12]),
        a = [x, y, z],
        up = (h) => a.map((v, i) => v + d[i] * h);
      K.rod([x - d[0] * 0.2, 0.05, z], up(len * 0.4), 0.011, 0.011, 5, 4);
      K.lathe(
        a,
        d,
        [
          [0, 0],
          [0.058, 0.0],
          [0.058, len],
          [0.075, len],
          [0, len + 0.17],
        ],
        12,
        m,
      );
      K.lathe(
        up(len * 0.36),
        d,
        [
          [0.0605, 0],
          [0.0605, len * 0.26],
        ],
        12,
        m === 1 ? 31 : 1,
      );
    };
    find(
      'Rockets',
      2,
      [
        [-1.25, -0.1, -0.7],
        [1.45, 2.1, 0.85],
      ],
      () => {
        place(X, Z, -0.1, 1.12, () => {
          // an open crate of rockets, a rack of mortars, a flag
          for (const [c, h] of [
            [
              [0, 0.2, 0.24],
              [0.52, 0.15, 0.022],
            ],
            [
              [0, 0.2, -0.24],
              [0.52, 0.15, 0.022],
            ],
            [
              [0.5, 0.2, 0],
              [0.022, 0.15, 0.25],
            ],
            [
              [-0.5, 0.2, 0],
              [0.022, 0.15, 0.25],
            ],
            [
              [0, 0.07, 0],
              [0.5, 0.02, 0.24],
            ],
          ])
            K.box(c, h, 9, 0.008);
          for (const e of [-0.46, 0.46]) K.box([e, 0.2, 0.268], [0.035, 0.17, 0.012], 4, 0.004);
          [
            [-0.36, 0.05, 0.42, 6, -0.12],
            [-0.2, -0.08, 0.5, 1, -0.05],
            [-0.03, 0.06, 0.4, 31, 0.02],
            [0.13, -0.07, 0.54, 6, 0.04],
            [0.28, 0.07, 0.42, 1, 0.1],
            [0.4, -0.06, 0.46, 31, 0.14],
          ].forEach((r) => rocket(...r));
          K.box([-0.98, 0.09, 0.1], [0.3, 0.07, 0.17], 4, 0.012);
          [6, 1, 31].forEach((m, i) => {
            const x = -1.16 + i * 0.18;
            K.lathe(
              [x, 0.12, 0.1],
              [-0.1 + i * 0.1, 1, 0],
              [
                [0.074, 0],
                [0.074, 0.42],
                [0.058, 0.42],
                [0.058, 0.2],
                [0, 0.2],
              ],
              14,
              m,
            );
            K.lathe(
              [x, 0.12, 0.1],
              [-0.1 + i * 0.1, 1, 0],
              [
                [0.0775, 0.3],
                [0.0775, 0.36],
              ],
              14,
              m === 1 ? 6 : 1,
            );
          });
          K.rod([0.98, -0.05, 0.02], [0.98, 1.72, 0.02], 0.026, 0.018, 8, 1);
          ball(0.98, 1.75, 0.02, 0.042, 28, 10);
          flag(0.98, 1.68, 0.02);
        });
        on(1);
        const s0 = W.spans[0].s0,
          s1 = W.spans[0].s1,
          bays = Math.round((s1 - s0) / 3.25); // a pleated half-round hung under the parapet over every arch
        for (let b = 0; b < bays; b++) {
          const s = s0 + ((b + 0.5) * (s1 - s0)) / bays,
            n = 16,
            RR = 0.86,
            RG = [0, 0.4, 0.69, 1],
            T = (u, v, o) => W.track.at(s + u, 1.375 + o, -0.02 + v);
          for (let k = 0; k < n; k++)
            for (let j = 0; j < 3; j++) {
              const a = (q) => PI + (q / n) * PI,
                P = (q, r) => T(Math.cos(a(q)) * RR * r, Math.sin(a(q)) * RR * 0.74 * r, (q % 2 ? 0.055 : 0.0) * r);
              K.quad(P(k, RG[j + 1]), P(k + 1, RG[j + 1]), P(k + 1, RG[j]), P(k, RG[j]), [31, 1, 6][j]);
            }
        }
      },
      {
        own: true,
        still: [0],
        anchor: [X, HY, Z],
        from: [X, HY + 0.7, Z],
        pose(t, clock, fx) {
          grow(this.part(0), this.anchor, fx.w);
          grow(this.part(1), MID, fx.w);
          fPose(this.mat, X, HY, Z);
        },
      },
    );
  }

  /* ---------- Halloween: a ghost over the tunnel mouth, and lit pumpkins along the viaduct ---------- */
  {
    const s = W.tunnels[0].s0,
      f = W.track.frame(s),
      D = [f.fx, f.fz],
      perch = [f.p[0] + D[0] * 0.1, f.p[1] + 3.56, f.p[2] + D[1] * 0.1],
      FACE = Math.atan2(1, -0.12),
      GS = 1.25,
      sec = SECRETS[FIND.Ghost].secs,
      MID = [0, 3.3, 12];
    let turn = 0;
    const lamps = [],
      G = [],
      n = Math.ceil(sec / FDT) + 1,
      eng = (t) => {
        const q = W.track.frame(((GHOST.s(t) % W.track.len) + W.track.len) % W.track.len);
        return [[q.p[0], q.p[1] + 2.15, q.p[2]], Math.atan2(-q.fz, -q.fx)];
      };
    for (let i = 0; i < n; i++) {
      const t = i * FDT,
        [e, a] = eng(t),
        hop = fSm((t - 0.5) / 0.7) * (1 - fSm((t - 2.9) / 1.0)),
        k = fSm((t - 3.1) / 1.9),
        back = t > 15.1; // up with a start, down on to the engine, away with it; later it gathers over the wall again
      const y0 = back ? 0.35 * (1 - fEase((t - 15.5) / 2.6)) : 0,
        q = back ? 0 : k;
      G.push([
        perch[0] - D[0] * 0.9 * hop + (e[0] - perch[0]) * q,
        perch[1] + y0 + 0.85 * hop + (e[1] - perch[1]) * q,
        perch[2] - D[1] * 0.9 * hop + (e[2] - perch[2]) * q,
        FACE + (back ? 0 : (turn += fTurn(FACE + turn, a)) * k),
      ]);
    }
    const cut = Math.floor(15.1 / FDT) + 1,
      ways = [0, 1, 2, 3].map((d) => {
        const A = fSoft(
            G.slice(0, cut).map((g) => g[d]),
            9,
          ),
          B = fSoft(
            G.slice(cut).map((g) => g[d]),
            9,
          );
        return A.concat(B);
      });
    find(
      'Ghost',
      2,
      [
        [-0.55, -0.15, -0.55],
        [0.55, 1.05, 0.55],
      ],
      () => {
        const rings = [],
          m = 30;
        for (let j = 0; j <= 16; j++) {
          const u = j / 16,
            h = u < 0.62 ? (u / 0.62) * 0.6 : 0.6 + Math.sin((((u - 0.62) / 0.38) * PI) / 2) * 0.32,
            r = u < 0.62 ? 0.38 - 0.1 * fSm(u / 0.62) : 0.28 * Math.cos((((u - 0.62) / 0.38) * PI) / 2) + 0.002,
            hem = 1 - fSm(u / 0.55);
          rings.push(
            Array.from({ length: m }, (_, k) => {
              const a = (k / m) * PI * 2,
                w = Math.cos(a * 5 + 0.4);
              return [
                Math.cos(a) * r * (1 + 0.13 * w * hem),
                h - 0.07 * hem * (w * 0.5 + 0.5) + 0.02,
                Math.sin(a) * r * (1 + 0.13 * w * hem),
              ];
            }),
          );
        }
        skin(rings, 49);
        for (const e of [-1, 1]) {
          hull(
            [
              [0.1, 0.5, 0.01, 0.01],
              [0.16, 0.5, 0.075, 0.06],
              [0.26, 0.52, 0.08, 0.062],
              [0.36, 0.56, 0.06, 0.05],
              [0.42, 0.59, 0.02, 0.02],
            ],
            12,
            49,
            e * 0.24,
          );
          const x = 0.262;
          K.lathe(
            [x - 0.02, 0.7, e * 0.092],
            nrm([1, 0.18, e * 0.34]),
            [
              [0, 0.034],
              [0.028, 0.03],
              [0.044, 0.016],
              [0.048, -0.01],
            ],
            14,
            7,
          );
        }
        K.lathe(
          [0.262, 0.565, 0],
          nrm([1, 0.0, 0]),
          [
            [0, 0.036],
            [0.026, 0.031],
            [0.04, 0.014],
            [0.042, -0.01],
          ],
          14,
          7,
        );
        on(1);
        const s0 = W.spans[0].s0,
          s1 = W.spans[0].s1,
          bays = Math.round((s1 - s0) / 3.25); // one on the parapet over every other pier, lit as the ghost goes by
        for (let b = 1, i = 0; b < bays; b += 2, i++) {
          const v = s0 + (b * (s1 - s0)) / bays,
            q = W.track.frame(v),
            p = W.track.at(v, 1.21, 0.1);
          let t = GHOST.on;
          while (GHOST.s(t) > v && t < 13) t += 0.05;
          lamps.push([[p[0], p[1] + 0.24, p[2]], t - 0.4]);
          place(
            p[0],
            p[2],
            Math.atan2(-q.fz, q.fx) + [0.2, -0.15, 0.1, -0.2, 0.15][i % 5],
            1,
            () => pumpkin([0.25, 0.22, 0.26, 0.21, 0.24][i % 5], (t - 0.4) / sec, i % 3),
            p[1] - H(p[0], p[2]),
          );
        }
      },
      {
        own: true,
        lamps,
        anchor: [...perch],
        pose(t, clock, fx) {
          const j = t < 0 ? 0 : t / FDT,
            i = j > cut - 1 && j < cut ? cut : j,
            size = t < 0 ? 1 : GHOST.size(t),
            q = ways.map((w) => fRead(w, i)),
            sway = Math.sin(clock * 1.7) * 0.06,
            y = q[1] + Math.sin(clock * 1.3) * 0.05;
          fPose(this.part(0), q[0], y, q[2], q[3] + Math.sin(clock * 0.6) * 0.22, sway * 0.6, sway, GS * Math.max(0.001, fx.w * size));
          grow(this.part(1), MID, fx.w);
          fPose(this.mat, q[0], y, q[2], 0, 0, 0, GS);
          this.anchor = [q[0], y, q[2]];
        },
      },
    );
  }

  /* ---------- Christmas: a tree beside the Rotunda, dark until it is asked, with presents under it ---------- */
  {
    const site = W.SITES.find((q) => q.key === 'patch'),
      X = site.x - 0.05,
      Z = site.z + 0.05,
      HY = H(X, Z),
      S = 1.1,
      sec = SECRETS[FIND['Christmas tree']].secs,
      r2 = W.mkRng(1225);
    const TIER = [
        [0.34, 1.02, 0.8],
        [0.78, 1.44, 0.66],
        [1.2, 1.82, 0.52],
        [1.58, 2.14, 0.38],
        [1.92, 2.46, 0.24],
      ],
      lights = [],
      wide = (y) => Math.max(...TIER.map(([a, b, r]) => (y < a || y > b ? 0 : r * Math.pow(1 - (y - a) / (b - a), 0.86))), 0.02); // [skirt, tip, radius] of each layer of boughs
    find(
      'Christmas tree',
      1,
      [
        [-1.05, -0.1, -0.95],
        [1.05, 3.05, 1.05],
      ],
      () => {
        place(
          X,
          Z,
          0,
          S,
          () => {
            K.lathe(
              [0, -0.06, 0],
              Y,
              [
                [0.1, 0],
                [0.085, 0.5],
              ],
              10,
              4,
            );
            K.lathe(
              [0, -0.04, 0],
              Y,
              [
                [0.2, 0],
                [0.24, 0.22],
                [0.26, 0.22],
                [0.26, 0.27],
                [0.1, 0.27],
              ],
              14,
              6,
            );
            TIER.forEach(([a, b, r], t) => {
              const n = 44,
                row = 6,
                P = (j, k) => {
                  const u = j / row,
                    tip = k % 2 ? 1 : 0.83,
                    rr = r * Math.pow(u, 0.86) * (1 - (1 - tip) * u * u) * (1 + 0.05 * Math.sin(k * 2.1 + t * 3)),
                    y = b - (b - a) * u - (k % 2 ? 0.055 : 0) * u * u;
                  const g = (k / n) * PI * 2 + t * 0.35;
                  return [Math.cos(g) * rr, y, Math.sin(g) * rr];
                };
              for (let j = 0; j < row; j++)
                for (let k = 0; k < n; k++)
                  K.quad(
                    P(j + 1, k + 1),
                    P(j + 1, k),
                    P(j, k),
                    P(j, k + 1),
                    46,
                    [
                      [k, j + 1],
                      [k + 1, j + 1],
                      [k + 1, j],
                      [k, j],
                    ],
                    [k + 1, k, k, k + 1].map((q) => {
                      const g = (q / n) * PI * 2 + t * 0.35;
                      return nrm([Math.cos(g), 0.55, Math.sin(g)]);
                    }),
                  );
              for (let k = 0; k < n; k++) K.quad(P(row, k), P(row, k + 1), [0, a + 0.1, 0], [0, a + 0.1, 0], 46, null, [0, -1, 0]);
            });
            const N = 96;
            for (let i = 0; i < N; i++) {
              const u = i / (N - 1),
                hue = i % 5,
                when = (Math.round(((2.5 + 4.5 * u) / sec) * 800) * 5 + hue) / 4000,
                y = 0.37 + 2.02 * Math.pow(u, 0.9),
                a = 7.6 * PI * 2 * Math.pow(u, 0.82) + 0.4,
                r = wide(y) + 0.02;
              bulb(Math.cos(a) * r, y, Math.sin(a) * r, 0.03, when);
              lights.push([
                X + Math.cos(a) * (r + 0.05) * S,
                HY + y * S,
                Z + Math.sin(a) * (r + 0.05) * S,
                when * sec,
                [0, 1, 2, 3, 5][hue],
              ]);
            } // one string, wound from the bottom to the top
            for (let i = 0; i < 34; i++) {
              const y = 0.42 + 1.75 * Math.pow(i / 33, 1.15),
                a = i * 2.39996,
                r = wide(y) + 0.012;
              ball(Math.cos(a) * r, y - 0.03, Math.sin(a) * r, 0.058 - (0.012 * i) / 33, [6, 28, 1][i % 3], 12);
            }
            on(0, 7.1 / sec);
            {
              const c = [0, 2.58, 0],
                O = [],
                z = 0.055;
              for (let k = 0; k < 10; k++) {
                const a = PI / 2 + (k / 10) * PI * 2,
                  r = k % 2 ? 0.085 : 0.205;
                O.push([Math.cos(a) * r, c[1] + Math.sin(a) * r, 0]);
              }
              for (const e of [-1, 1])
                for (let k = 0; k < 10; k++) {
                  const p = O[k],
                    q = O[(k + 1) % 10],
                    m = [0, c[1], e * z];
                  e > 0 ? K.quad(p, q, m, m, 50) : K.quad(q, p, m, m, 50);
                }
            }
            on(0);
            const gift = (x, z, w, h, d, yaw, m, rb) => {
              const C = Math.cos(yaw),
                N = Math.sin(yaw),
                F = { o: [x, h, z], x: [C, 0, -N], y: [0, 1, 0], z: [N, 0, C] };
              K.box([0, 0, 0], [w, h, d], m, 0.012, F);
              K.box([0, h - 0.02, 0], [w + 0.01, 0.03, d + 0.01], m, 0.006, F);
              K.box([0, 0.004, 0], [0.026, h + 0.01, d + 0.014], rb, 0.004, F);
              K.box([0, 0.004, 0], [w + 0.014, h + 0.01, 0.026], rb, 0.004, F);
              for (const e of [-1, 1])
                slab(
                  [
                    [0, 0.012],
                    [0.05, 0.04],
                    [0.1, 0.036],
                    [0.125, 0.006],
                  ].map(([q, a]) => [[x + C * e * q, h * 2 + 0.035 + q * 0.35, z - N * e * q], [0, 1, 0], [N, 0, C], a, 0.03]),
                  rb,
                );
            };
            gift(-0.62, 0.52, 0.17, 0.13, 0.15, 0.3, 6, 28);
            gift(-0.24, 0.74, 0.12, 0.17, 0.12, -0.25, 1, 6);
            gift(0.22, 0.72, 0.19, 0.09, 0.14, 0.12, 31, 1);
            gift(0.62, 0.5, 0.14, 0.15, 0.14, -0.4, 28, 6);
            gift(0.24, 0.72, 0.09, 0.07, 0.08, 0.5, 6, 1);
            void r2;
          },
          0,
        );
      },
      {
        own: true,
        still: [0],
        lights,
        anchor: [X, HY, Z],
        glow: [X, HY + 1.35 * S, Z],
        star: [X, HY + 2.58 * S, Z],
        pose(t, clock, fx) {
          grow(this.part(0), this.anchor, fx.w);
          fPose(this.mat, X, HY, Z);
        },
      },
    );
  }
  return {
    list: finds,
    clear,
    buildRest() {
      const out = [];
      for (const [idx, entry, build] of deferred) {
        runBuild(entry, build);
        const rec = { idx, v: entry.v, i: entry.i };
        if (entry.lamps) rec.lamps = entry.lamps;
        if (entry.lights) rec.lights = entry.lights;
        out.push(rec);
      }
      deferred.length = 0;
      return out;
    },
  };
}
