/* Shared metadata, spline helpers, and placement constants for seasonal finds (imported by both runtime and mesh builder). */
import { fClamp, fEase, fSm } from './ease';

export const BALL = { from: 2.0, to: 8.0 }; // the ball starts down once it is dark
/* The ghost train comes out of the right-hand tunnel and runs the wrong way round, straight through the real one. Distance along the line of its engine */
export const GHOST = {
  on: 3.4,
  off: 15.0,
  s: (t) => {
    const u = Math.max(0, t - 3.4);
    return 41.5 - (u < 1 ? (5.6 * (u * u)) / 2 : 5.6 * (u - 0.5));
  },
  k: (t) => fSm((t - 3.4) / 0.7) * (1 - fSm((t - 13.4) / 1.5)),
  size: (t) => (t < 15.1 ? 1 - fSm((t - 14.4) / 0.6) : fEase((t - 15.5) / 2.2)),
}; // size: the ghost thins to nothing deep in the far tunnel, and gathers itself again over the near one

export const SECRETS = [
  { season: 'winter', name: 'Penguins', secs: 18.45 },
  { season: 'fall', name: 'Scarecrow', secs: 11.383333333333335 },
  { season: 'fall', name: 'Bonfire', secs: 11 },
  { season: 'summer', name: 'Seaplane', secs: 34.7 },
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
export const MOOR = [6.5, 13.9];

// Shared placement points referenced by both geometry builders and runtime poses
export const PENGUIN_RUN = [
  [15.75, 2.36, 8.5],
  [15.5, 2.38, 9.05],
  [15.25, 2.2, 9.65],
  [14.98, 1.62, 10.3],
  [14.72, 0.98, 10.95],
  [14.52, 0.55, 11.6],
  [14.5, 0.37, 12.25],
  [14.85, 0.34, 12.72],
  [15.45, 0.34, 12.92],
];
export const PENGUIN_BACK = [
  [16.1, 12.72],
  [16.85, 12.1],
  [17.48, 11.3],
  [17.72, 10.35],
  [17.55, 9.45],
  [17.1, 9.05],
];
export const PENGUIN_ICE = [14.95, 12.55];
export const KITE_DIM = { KS: 1.55, KX: 3.1, KY: 1.45, KZ: 0.6 };

// A smooth course through guide points: a cubic B-spline, so neither heading nor bank ever jumps. Open ones start and end on their end points
export function flow(P, closed = false) {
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

// Rows of numbers -> more rows, on a smooth curve through them
export function fFine(R, m) {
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
}

// Frame at x y z, nose along `yaw`, `pitch` lifts the nose, `roll` dips the right side
export const fPose = (o, x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) => {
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

export const scarecrowSpots = (X, Z) => [
  [X - 0.72, Z + 0.52, 0.215, 0.1, 0],
  [X + 0.62, Z + 0.5, 0.25, 0.03, 1],
  [X + 0.12, Z + 0.78, 0.165, 0.17, 2],
  [X - 1.12, Z + 0.1, 0.175, 0.24, -1],
  [X + 1.1, Z + 0.22, 0.16, 0.38, -1],
];
