/* Pure geometry builders for seasonal and holiday finds. Runs in the worker or lazy main-thread fallback; no runtime pose/animation code. */
import { fClamp, fSm } from './ease';
import { BALL, FIND, GHOST, KITE_DIM, PENGUIN_ICE, PENGUIN_RUN, SECRETS, fFine, flow, scarecrowSpots } from './findsMeta';

export function buildFinds(Kit, W, opts) {
  const only = opts && opts.only;
  const PI = Math.PI,
    Y = [0, 1, 0],
    rng = W.mkRng(77),
    H = (x, z) => (Math.abs(x) < 38 && Math.abs(z) < 38 ? W.heightAt(x, z) : -4.2),
    finds = Array(SECRETS.length).fill(null),
    deferred = [];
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
  const runBuild = (build) => {
    K = new Kit(true);
    on(0);
    const extra = build();
    const rec = { v: new Float32Array(K.v), i: new Uint32Array(K.i) };
    if (extra && extra.lamps) rec.lamps = extra.lamps;
    if (extra && extra.lights) rec.lights = extra.lights;
    return rec;
  };
  const register = (name, build) => {
    const idx = FIND[name];
    if (!only || only.has(idx)) finds[idx] = runBuild(build);
    else deferred.push([idx, build]);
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
  const bulb = (x, y, z, r, lit) => {
    const p0 = K.piv;
    on(K.car, lit);
    ball(x, y, z, r, 47, 8);
    K.piv = p0;
  };

  /* ---------- Winter: Penguins ---------- */
  register('Penguins', () => {
    const run = flow(PENGUIN_RUN),
      ICE = PENGUIN_ICE,
      rim = (a) => 1.22 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5);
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
  });

  /* ---------- Fall: Scarecrow ---------- */
  {
    const site = W.SITES.find((q) => q.key === 'patch'),
      X = site.x - 0.05,
      Z = site.z - 0.05,
      S = 0.8,
      YAW = -0.1,
      spots = scarecrowSpots(X, Z);
    register('Scarecrow', () => {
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
    });
  }

  /* ---------- Fall: Bonfire ---------- */
  {
    const site = W.SITES.find((q) => q.key === 'camp'),
      X = site.x - 0.05,
      Z = site.z - 0.1;
    register('Bonfire', () => {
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
    });
  }

  /* ---------- Summer: Seaplane ---------- */
  register('Seaplane', () => {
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
  });

  /* ---------- Summer: Dolphins ---------- */
  register('Dolphins', () => {
    const X0 = -1.72,
      X1 = 1.44,
      NB = 13,
      DX = (X1 - X0) / (NB - 1),
      N = 2;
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
  });

  /* ---------- Spring: Rain cloud ---------- */
  register('Rain cloud', () => {
    K.quad([0, -99, 0], [0, -99, 0], [0, -99, 0], [0, -99, 0], 1, null, Y);
  });

  /* ---------- Spring: Duck family ---------- */
  {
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
    register('Duck family', () => {
        for (let i = 0; i < 6; i++) {
          on(i * 2);
          duck(i ? 37 : 1);
          on(i * 2 + 1);
          head(i ? 37 : 1);
        }
    });
  }

  /* ---------- Spring: Kite ---------- */
  {
    const { KX, KY, KZ } = KITE_DIM;
    register('Kite', () => {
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
    });
  }

  /* ---------- New Year: New Year ball ---------- */
  {
    const S = W.SITES.find((s) => s.key === 'spire'),
      X = S.x,
      Z = S.z,
      G = H(X, Z),
      R = 0.46,
      sec = SECRETS[FIND['New Year ball']].secs;
    register('New Year ball', () => {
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
    });
  }

  /* ---------- Fourth of July: Rockets ---------- */
  {
    const site = W.SITES.find((q) => q.key === 'camp'),
      X = site.x - 0.05,
      Z = site.z - 0.05;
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
    register('Rockets', () => {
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
    });
  }

  /* ---------- Halloween: Ghost ---------- */
  {
    const sec = SECRETS[FIND.Ghost].secs;
    register('Ghost', () => {
      const lamps = [];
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
      return { lamps };
    });
  }

  /* ---------- Christmas: Christmas tree ---------- */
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
      wide = (y) => Math.max(...TIER.map(([a, b, r]) => (y < a || y > b ? 0 : r * Math.pow(1 - (y - a) / (b - a), 0.86))), 0.02);
    register('Christmas tree', () => {
      const lights = [];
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
      return { lights };
    });
  }

  return {
    list: finds,
    buildRest() {
      const out = [];
      for (const [idx, build] of deferred) out.push({ idx, ...runBuild(build) });
      deferred.length = 0;
      return out;
    },
  };
}
