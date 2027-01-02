/* Runtime state, metadata, and frame-by-frame poses for island finds (no geometry builders).
   Heavy spline motion tables initialize lazily on first pose() so startup and off-season visits pay zero cost. */
import { fClamp, fEase, fSm } from './ease';
import {
  FIND,
  KITE_DIM,
  MOOR,
  PENGUIN_BACK,
  PENGUIN_ICE,
  PENGUIN_RUN,
  SECRETS,
  flow,
  fPose,
  scarecrowSpots,
} from './findsMeta';
import { BALL, GHOST } from './holidays';

export { FIND, MOOR, SECRETS };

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

/* The seaplane's round trip, worked out lazily on first summer render: a long straight run with the wings level, a shallow climb, once round the island, and a landing the same way. */
let planeData = null;
function getPlane() {
  if (planeData) return planeData;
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
    REST = C.dir(0);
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
  yaw = fSoft(yaw, 7);
  yaw[0] = REST;
  const y = (i) => C.at(R[Math.min(Math.max(0, i), R.length - 1)][0])[1];
  let bank = yaw.map((_, i) => {
    const w = (yaw[Math.min(n - 1, i + 1)] - yaw[Math.max(0, i - 1)]) / (2 * DT),
      vv = R[Math.min(i, R.length - 1)][1];
    return fClamp(Math.atan((w * vv) / 7.5), -0.5, 0.5) * fSm((y(i) - 0.5) / 1.8);
  });
  bank = fSoft(bank, 14);
  let nose = tilt.map((t, i) => {
    const vv = i < R.length ? R[i][1] : 0,
      h = y(i),
      run = fSm(vv / 3) * (1 - fSm((vv - 3.4) / 2)) * (1 - fSm(h / 0.3));
    return t * 0.76 + 0.075 * run + 0.05 * fSm(h / 0.6) + 0.05 * fSm(h / 0.5) * (1 - fSm((h - 0.8) / 2.4));
  });
  nose = fSoft(nose, 9);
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
  return (planeData = { T, pose, pos, FLY, L: C.L });
}

export const PLANE = {
  T: SECRETS[FIND.Seaplane].secs,
  get FLY() {
    return getPlane().FLY;
  },
  pose: (m, t, clock) => getPlane().pose(m, t, clock),
  pos: (t) => getPlane().pos(t),
};

export function createFindsRuntime(W, preFinds) {
  const PI = Math.PI,
    H = (x, z) => (Math.abs(x) < 38 && Math.abs(z) < 38 ? W.heightAt(x, z) : -4.2),
    clear = [],
    finds = [];
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    nrm = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((v) => v / l);
    };
  const find = (name, parts, box, o) => {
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
    }
    finds[i] = entry;
  };
  const grow = (m, [x, y, z], w) => fPose(m, x * (1 - w), y * (1 - w), z * (1 - w), 0, 0, 0, Math.max(0.001, w));

  /* ---------- Winter: three penguins, a slide, and the way back up ---------- */
  {
    const run = flow(PENGUIN_RUN),
      ICE = PENGUIN_ICE;
    for (let q = 0; q <= run.L; q += 0.5) {
      const p = run.at(q);
      clear.push([p[0], p[2], 1.25]);
    }
    PENGUIN_BACK.forEach((p) => clear.push([...p, 0.75]));
    clear.push([...ICE, 1.7], [16.5, 8.4, 1.6]);
    const SIZE = [1.0, 0.9, 0.95],
      STEP = 0.46;
    let birds = null;
    const getBirds = () => {
      if (birds) return birds;
      const inShelf = (x, z) => Math.hypot((x - ICE[0]) / 1.32, z - ICE[1]) < 1.12,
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
      const HOME = [
          [16.25, 8.35],
          [16.95, 8.85],
          [17.7, 8.45],
        ],
        FACE = [1.05, 1.75, 2.15],
        WAIT = 1.35;
      return (birds = HOME.map((h, i) => {
        const P = flow([
            h,
            [(h[0] + 15.75) / 2 + 0.05, (h[1] + 8.35) / 2 - 0.05],
            ...PENGUIN_RUN.map((p) => [p[0], p[2]]),
            ...PENGUIN_BACK,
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
        );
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
      }));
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
      {
        still: [0],
        anchor: [16.0, 1.6, 9.2],
        pose(t, clock, fx) {
          fPose(this.mat, 16.2, 2.3, 8.35);
          getBirds().forEach((b, i) => {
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
            const flap = (Math.max(0, Math.sin(c * 0.31 + i) - 0.94) / 0.06) * calm;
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
      YAW = -0.1,
      CK = 0.7;
    for (const [x, z] of scarecrowSpots(X, Z)) clear.push([x, z, 0.45]);
    clear.push([X, Z, 1.0], [X + 0.95, Z - 0.5, 0.7]);
    let crows = null;
    const getCrows = () => {
      if (crows) return crows;
      const arm = (e, u) => [X + e * u * Math.cos(YAW) * S, HY + 1.335 * S, Z - e * u * Math.sin(YAW) * S],
        perch = [arm(-1, 0.58), arm(1, 0.6), [X + 0.95, HY + 0.345, Z - 0.5]];
      return (crows = perch.map((p, c) => {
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
        const ph = beat.map((b) => (f += (10 + 9 * b) * FDT));
        return { F, S1, n, yaw, climb, bank, out, beat, ph, REST };
      }));
    };
    find(
      'Scarecrow',
      17,
      [
        [-1.45, -0.25, -0.85],
        [1.45, 1.75, 1.15],
      ],
      {
        still: [0, 1],
        anchor: [X, HY, Z],
        pose(t, clock, fx) {
          fPose(this.mat, X, HY, Z, -YAW);
          const tip = t < 0 ? 0 : fEase(t / 0.7) * (1 - fEase((t - 1.9) / 1.1)),
            sw = Math.sin(clock * 0.9) * 0.025,
            base = fPose(Array(16), X, HY, Z, -YAW, 0, 0, S);
          fMul(this.part(1), base, fPose(Array(16), 0, 1.36 + tip * 0.02, 0, sw * 2, sw, tip * 0.34));
          getCrows().forEach((o, c) => {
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
              fMul(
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
    {
      anchor: [MOOR[0], 0, MOOR[1]],
      wake: 0,
      trailOn: 0,
      pose(t, clock, fx) {
        const m = this.part(0),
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
      k = 1.95,
      X0 = -1.72,
      X1 = 1.44,
      NB = 13,
      DX = (X1 - X0) / (NB - 1),
      WAVE = 17.5,
      LAG = 8.75,
      N = 2;
    let C = null;
    const getC = () =>
      (C ||= flow(
        Array.from({ length: 14 }, (_, j) => {
          const a = (-j / 14) * PI * 2;
          return [EL[0] + Math.cos(a) * EL[2], EL[1] - Math.sin(a) * EL[3]];
        }),
        true,
      ));
    find(
      'Dolphins',
      N * NB,
      [
        [-4.2, -0.8, -2.4],
        [4.2, 2.8, 2.4],
      ],
      {
        s: 3,
        last: 0,
        seen: -1,
        pace: 1.25,
        from: 1e9,
        wet: [1, 1, 1, 1],
        up(s) {
          const q = s - this.from,
            w = fSm(q / 5.5) * (1 - fSm((q - WAVE * 3 - 1) / 6)),
            idle = -0.3 * k + 0.15 * k * Math.sin(s * 0.52);
          return idle + (-0.02 * k - 1.22 * k * Math.cos(((q - 3.2) / WAVE) * PI * 2) - idle) * w;
        },
        pose(t, clock, fx) {
          const course = getC();
          const dt = t >= 0 && this.seen >= 0 ? fClamp(t - this.seen, 0, 0.06) : fClamp(clock - this.last, 0, 0.06);
          if (this.s > this.from + WAVE * 3 + 9 + LAG) this.from = 1e9;
          if (t >= 0 && this.seen < 0 && this.from > 1e8) this.from = this.s + 3.6;
          this.seen = t;
          this.last = clock;
          const q0 = this.s - this.from,
            fast = q0 > -9 && q0 < WAVE * 3 + 4 + LAG;
          this.pace += ((fast ? 5.6 : 1.25) - this.pace) * (1 - Math.exp(-dt * (fast ? 1.5 : 0.9)));
          this.s += this.pace * dt;
          if (this.from > 1e8) this.s %= course.L * 50;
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
                p = course.at(s),
                a = course.dir(s, 0.9),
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
          fPose(this.mat, mx, 0, mz, course.dir(this.s - 2.1, 1.5));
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
    const sec = SECRETS[FIND['Duck family']].secs;
    let C = null;
    const getC = () =>
      (C ||= flow(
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
      ));
    find(
      'Duck family',
      12,
      [
        [-2.9, -0.1, -1.0],
        [2.5, 1.0, 1.0],
      ],
      {
        was: Array(6).fill(0),
        bob: Array(6).fill(0),
        fast: Array(6).fill(0),
        last: 0,
        pose(t, clock, fx) {
          const course = getC();
          const base = 5.2 + clock * 0.26,
            dt = Math.max(fClamp(clock - this.last, 0, 0.05), t >= 0 ? fx.dt : 0);
          this.last = clock;
          let cx = 0,
            cz = 0;
          for (let i = 0; i < 6; i++) {
            const d = i ? 0.55 + i * 0.13 : 0,
              q = t < 0 ? 0 : fEase((t - d) / (i ? sec - 1.4 - (5 - i) * 0.12 : sec - 2.2)),
              s = base - (i ? 0.45 + i * 0.62 : 0) + course.L * q,
              p = course.at(s),
              v = t < 0 || dt <= 0 ? 0 : (s - this.was[i]) / dt;
            this.was[i] = s;
            this.fast[i] += (fClamp(v / 2.6) - this.fast[i]) * (1 - Math.exp(-dt * 7));
            const fast = this.fast[i];
            this.bob[i] += dt * (2.4 + 7 * fast);
            const k = i ? 0.62 : 1.18,
              a = course.dir(s, 0.95) + Math.sin(clock * 2.2 + i * 1.7) * (0.05 + 0.1 * fast * (i ? 1 : 0.3)),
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
          fPose(this.mat, cx, 0, cz, course.dir(base - 1.5 + (t < 0 ? 0 : course.L * fEase((t - 0.8) / (sec - 1.6))), 1));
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
      { KS, KX, KY, KZ } = KITE_DIM;
    find(
      'Kite',
      1,
      [
        [-0.6, -1.5, -0.4],
        [0.6, 0.62, 0.4],
      ],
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

  /* ---------- New Year: a lit ball that comes down a mast on the bare spire beside the lookout ---------- */
  {
    const S = W.SITES.find((s) => s.key === 'spire'),
      X = S.x,
      Z = S.z,
      G = H(X, Z),
      LOW = 0.68,
      TOP = 3.05,
      at = (t) => LOW + (TOP - LOW) * (1 - fEase((t - BALL.from) / (BALL.to - BALL.from)) + fEase((t - 16.4) / 3));
    find(
      'New Year ball',
      2,
      [
        [-0.55, -0.1, -0.55],
        [0.55, 3.6, 0.55],
      ],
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
    find(
      'Rockets',
      2,
      [
        [-1.25, -0.1, -0.7],
        [1.45, 2.1, 0.85],
      ],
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
      MID = [0, 3.3, 12],
      cut = Math.floor(15.1 / FDT) + 1;
    let ways = null;
    const getWays = () => {
      if (ways) return ways;
      let turn = 0;
      const G = [],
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
          back = t > 15.1;
        const y0 = back ? 0.35 * (1 - fEase((t - 15.5) / 2.6)) : 0,
          q = back ? 0 : k;
        G.push([
          perch[0] - D[0] * 0.9 * hop + (e[0] - perch[0]) * q,
          perch[1] + y0 + 0.85 * hop + (e[1] - perch[1]) * q,
          perch[2] - D[1] * 0.9 * hop + (e[2] - perch[2]) * q,
          FACE + (back ? 0 : (turn += fTurn(FACE + turn, a)) * k),
        ]);
      }
      return (ways = [0, 1, 2, 3].map((d) => {
        const A = fSoft(
            G.slice(0, cut).map((g) => g[d]),
            9,
          ),
          B = fSoft(
            G.slice(cut).map((g) => g[d]),
            9,
          );
        return A.concat(B);
      }));
    };
    find(
      'Ghost',
      2,
      [
        [-0.55, -0.15, -0.55],
        [0.55, 1.05, 0.55],
      ],
      {
        own: true,
        lamps: [],
        anchor: [...perch],
        pose(t, clock, fx) {
          const j = t < 0 ? 0 : t / FDT,
            i = j > cut - 1 && j < cut ? cut : j,
            size = t < 0 ? 1 : GHOST.size(t),
            q = getWays().map((w) => fRead(w, i)),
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
      S = 1.1;
    find(
      'Christmas tree',
      1,
      [
        [-1.05, -0.1, -0.95],
        [1.05, 3.05, 1.05],
      ],
      {
        own: true,
        still: [0],
        lights: [],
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

  return { list: finds, clear };
}
