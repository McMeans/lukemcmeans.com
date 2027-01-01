import { createFinds } from './finds';
import { createLandmarks } from './landmarks';

export const MESH_CONST = { BW: 1.12, SPR: 1.42, CR: 2.72, DR: 0.43, LM_BASE: 3.41, MAX_FIND_PARTS: 26, MAX_LAMPS: 24 };

function makeBuildLogos(SLOTS, logoY, logoZ, lerp) {
  return (alphaOf, uvOf) => {
    // alphaOf(slot) -> {n,m,a:Float32Array}
    const V = [],
      I = [];
    let n = 0;
    const DEPTH = 0.075;
    SLOTS.forEach((sl, c) => {
      const G = alphaOf(c);
      if (!G) return;
      const w = sl.w,
        h = w / sl.ar,
        x0 = sl.x || 0,
        cy = sl.y || logoY,
        z0 = sl.z || logoZ,
        uv = uvOf(c),
        at = (i, j) => (i < 0 || j < 0 || i >= G.n || j >= G.m ? 0 : G.a[j * G.n + i]);
      const emit = (px, py, s, z, nx, ny, nz, side) => {
        const u = px / (G.n - 1),
          v = py / (G.m - 1),
          us = u - (nx * side * 5) / G.n,
          vs = v + (ny * side * 5) / G.m;
        V.push(
          x0 + (u - 0.5) * w * s,
          cy + (0.5 - v) * h,
          s * z,
          nx * s,
          ny,
          nz * s,
          lerp(uv.u0, uv.u1, us),
          lerp(uv.v0, uv.v1, vs),
          side,
          c,
        );
        return n++;
      };
      for (const s of [1, -1]) {
        const a = emit(0, G.m - 1, s, z0 + DEPTH, 0, 0, 1, 0),
          b = emit(G.n - 1, G.m - 1, s, z0 + DEPTH, 0, 0, 1, 0),
          d = emit(G.n - 1, 0, s, z0 + DEPTH, 0, 0, 1, 0),
          e = emit(0, 0, s, z0 + DEPTH, 0, 0, 1, 0);
        I.push(a, b, d, a, d, e);
        const T0 = 0.5;
        for (let j = -1; j < G.m; j++)
          for (let i = -1; i < G.n; i++) {
            const A = at(i, j),
              B = at(i + 1, j),
              C = at(i + 1, j + 1),
              D = at(i, j + 1),
              k = (A > T0) | ((B > T0) << 1) | ((C > T0) << 2) | ((D > T0) << 3);
            if (k === 0 || k === 15) continue;
            const f = (p, q) => (T0 - p) / (q - p),
              E = [() => [i + f(A, B), j], () => [i + 1, j + f(B, C)], () => [i + f(D, C), j + 1], () => [i, j + f(A, D)]];
            const SEG = {
              1: [3, 0],
              2: [0, 1],
              3: [3, 1],
              4: [1, 2],
              5: [3, 0, 1, 2],
              6: [0, 2],
              7: [3, 2],
              8: [2, 3],
              9: [2, 0],
              10: [0, 1, 2, 3],
              11: [2, 1],
              12: [1, 3],
              13: [1, 0],
              14: [0, 3],
            }[k];
            for (let q = 0; q < SEG.length; q += 2) {
              const p = E[SEG[q]](),
                r = E[SEG[q + 1]]();
              const gn = (x, y) => {
                  const gx0 = at(Math.round(x) - 1, Math.round(y)) - at(Math.round(x) + 1, Math.round(y)),
                    gy0 = at(Math.round(x), Math.round(y) - 1) - at(Math.round(x), Math.round(y) + 1),
                    l = Math.hypot(gx0, gy0) || 1;
                  return [gx0 / l, -gy0 / l];
                },
                N0 = gn(...p),
                N1 = gn(...r);
              const a1 = emit(p[0], p[1], s, z0 - 0.02, N0[0], N0[1], 0, 1),
                b1 = emit(r[0], r[1], s, z0 - 0.02, N1[0], N1[1], 0, 1),
                c1 = emit(r[0], r[1], s, z0 + DEPTH, N1[0], N1[1], 0, 1),
                d1 = emit(p[0], p[1], s, z0 + DEPTH, N0[0], N0[1], 0, 1);
              I.push(a1, b1, c1, a1, c1, d1);
            }
          }
      }
    });
    return { v: new Float32Array(V), i: new Uint32Array(I) };
  };
}

/* Island geometry: masonry, trestles, bored tunnels, monument, steam train. No GL. */
export function createMeshes(W, opts) {
  const { track, tunnels, spans, LM, heightAt, lerp, sstep } = W;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]),
    nrm = (a) => mul(a, 1 / (len(a) || 1)),
    mid = (a, b) => mul(add(a, b), 0.5);

  // Vertex: pos3 nrm3 uv2 mat1 ex1 [car1 piv3]
  class Kit {
    constructor(train) {
      this.v = [];
      this.i = [];
      this.n = 0;
      this.train = train;
      this.car = 0;
      this.piv = [0, 0, 0];
      this.ex = 1;
    }
    vert(p, n, u, v, m, ex = this.ex) {
      this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, m, ex);
      if (this.train) this.v.push(this.car, this.piv[0], this.piv[1], this.piv[2]);
      return this.n++;
    }
    tri(a, b, c) {
      this.i.push(a, b, c);
    }
    quad(a, b, c, d, m, uv, n, ex) {
      // a b c d counter-clockwise from outside
      n = n || nrm(cross(sub(b, a), sub(d, a)));
      if (!uv) {
        const w = len(sub(b, a)),
          h = len(sub(d, a));
        uv = [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ];
      }
      const N = Array.isArray(n[0]) ? n : [n, n, n, n],
        E = Array.isArray(ex) ? ex : [ex, ex, ex, ex];
      const q = [a, b, c, d].map((p, k) => this.vert(p, N[k], uv[k][0], uv[k][1], m, E[k]));
      this.tri(q[0], q[1], q[2]);
      this.tri(q[0], q[2], q[3]);
    }
    // Chamfered box in a frame {o, x, y, z}; edges catch light so parts read as separate pieces
    box(c, h, m, bev = 0.02, F = null) {
      const T = F ? (p) => add(F.o, add(add(mul(F.x, p[0]), mul(F.y, p[1])), mul(F.z, p[2]))) : (p) => p;
      const b = Math.min(bev, h[0] * 0.45, h[1] * 0.45, h[2] * 0.45),
        P = (sx, sy, sz, ax) =>
          T([c[0] + sx * (h[0] - (ax === 0 ? 0 : b)), c[1] + sy * (h[1] - (ax === 1 ? 0 : b)), c[2] + sz * (h[2] - (ax === 2 ? 0 : b))]);
      const uvw = (p, q) => [
        [-p, -q],
        [p, -q],
        [p, q],
        [-p, q],
      ];
      for (const s of [1, -1]) {
        this.quad(
          P(s, -1, s, 0),
          P(s, -1, -s, 0),
          P(s, 1, -s, 0),
          P(s, 1, s, 0),
          m,
          uvw(h[2], h[1]).map((q) => [q[0] + c[2], q[1] + c[1]]),
        );
        this.quad(
          P(-1, s, s, 1),
          P(1, s, s, 1),
          P(1, s, -s, 1),
          P(-1, s, -s, 1),
          m,
          uvw(h[0], h[2]).map((q) => [q[0] + c[0], q[1] + c[2]]),
        );
        this.quad(
          P(-s, -1, s, 2),
          P(s, -1, s, 2),
          P(s, 1, s, 2),
          P(-s, 1, s, 2),
          m,
          uvw(h[0], h[1]).map((q) => [q[0] + c[0], q[1] + c[1]]),
        );
      }
      if (b < 0.004) return;
      for (const s of [1, -1])
        for (const t of [1, -1]) {
          const e = (a, b2, c2, d, f) => (f ? this.quad(a, b2, c2, d, m) : this.quad(b2, a, d, c2, m));
          e(P(s, -1, t, 0), P(s, 1, t, 0), P(s, 1, t, 2), P(s, -1, t, 2), s * t > 0);
          e(P(-1, s, t, 1), P(1, s, t, 1), P(1, s, t, 2), P(-1, s, t, 2), s * t < 0);
          e(P(s, t, -1, 0), P(s, t, 1, 0), P(s, t, 1, 1), P(s, t, -1, 1), s * t < 0);
        }
    }
    // Swept ring between two points; radii may differ
    rod(a, b, ra, rb, seg, m, cap = true) {
      const d = nrm(sub(b, a)),
        u = nrm(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)),
        w = cross(d, u),
        L = len(sub(b, a)),
        ring = [];
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2,
          n = add(mul(u, Math.cos(t)), mul(w, Math.sin(t)));
        ring.push([this.vert(add(a, mul(n, ra)), n, t, 0, m), this.vert(add(b, mul(n, rb)), n, t, L, m), n]);
      }
      for (let k = 0; k < seg; k++) {
        this.tri(ring[k][0], ring[k + 1][0], ring[k + 1][1]);
        this.tri(ring[k][0], ring[k + 1][1], ring[k][1]);
      }
      if (cap)
        for (const [p, r, n] of [
          [a, ra, mul(d, -1)],
          [b, rb, d],
        ])
          if (r > 0.003) {
            const c = this.vert(p, n, 0, 0, m),
              o = ring.map((q) => this.vert(add(p, mul(q[2], r)), n, 0, 0, m));
            for (let k = 0; k < seg; k++) this.tri(c, o[k], o[k + 1]);
          }
    }
    // Lathe around axis d from origin o. prof: [[radius, height]...]
    lathe(o, d, prof, seg, m) {
      const u = nrm(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)),
        w = cross(d, u);
      for (let j = 0; j < prof.length - 1; j++) {
        const [r0, h0] = prof[j],
          [r1, h1] = prof[j + 1],
          sl = nrm([h1 - h0, r0 - r1, 0]),
          row = [];
        for (let k = 0; k <= seg; k++) {
          const t = (k / seg) * Math.PI * 2,
            c = add(mul(u, Math.cos(t)), mul(w, Math.sin(t))),
            n = add(mul(c, sl[0]), mul(d, sl[1]));
          row.push([
            this.vert(add(o, add(mul(c, r0), mul(d, h0))), n, t, h0, m),
            this.vert(add(o, add(mul(c, r1), mul(d, h1))), n, t, h1, m),
          ]);
        }
        for (let k = 0; k < seg; k++) {
          this.tri(row[k][0], row[k + 1][0], row[k + 1][1]);
          this.tri(row[k][0], row[k + 1][1], row[k][1]);
        }
      }
    }
    beam(a, b, w, h, m, bev = 0.012) {
      const x = nrm(sub(b, a)),
        z = nrm(cross(x, Math.abs(x[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])),
        y = cross(z, x);
      this.box([0, 0, 0], [len(sub(b, a)) / 2, h / 2, w / 2], m, bev, { o: mid(a, b), x, y, z });
    }
  }

  if (opts && opts.pre) {
    const p = opts.pre,
      finds = createFinds(Kit, W, { pre: p.finds }),
      mats = p.land.mats.slice(),
      boxes = p.land.boxes.slice();
    for (const f of finds.list) {
      mats.push(f.mat);
      boxes.push(f.box);
    }
    const at = (m, q) => [0, 1, 2].map((i) => m[i] * q[0] + m[4 + i] * q[1] + m[8 + i] * q[2] + m[12 + i]);
    return {
      ...p,
      land: { ...p.land, mats, boxes, at },
      finds,
      buildLogos: makeBuildLogos(p.SLOTS, p.logoY, p.logoZ, lerp),
    };
  }

  /* ---------- Static structures ----------
     mats: 0 ashlar 1 soffit/brick lining 2 dressed stone 3 steel rail 4 ballast 5 timber 6 lamp 7 iron 8 slab 9 rough rock */
  const K = new Kit(false),
    T = (s, lat, y) => track.at(s, lat, y);
  const sweep = (s0, s1, step, prof, m, cap = true, ex) => {
    // prof: closed loop of [lat, y]
    const n = Math.max(1, Math.round((s1 - s0) / step));
    let per = 0;
    const pu = prof.map((p, k) => {
      const q = prof[(k + 1) % prof.length],
        a = per;
      per += Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [a, per];
    });
    for (let i = 0; i < n; i++) {
      const a = lerp(s0, s1, i / n),
        b = lerp(s0, s1, (i + 1) / n);
      prof.forEach((p, k) => {
        const q = prof[(k + 1) % prof.length];
        K.quad(
          T(b, p[0], p[1]),
          T(a, p[0], p[1]),
          T(a, q[0], q[1]),
          T(b, q[0], q[1]),
          m,
          [
            [b, pu[k][0]],
            [a, pu[k][0]],
            [a, pu[k][1]],
            [b, pu[k][1]],
          ],
          null,
          ex,
        );
      });
    }
    if (cap)
      for (const [s, f] of [
        [s0, 0],
        [s1, 1],
      ]) {
        const c = prof.reduce((o, p) => [o[0] + p[0] / prof.length, o[1] + p[1] / prof.length], [0, 0]);
        prof.forEach((p, k) => {
          const q = prof[(k + 1) % prof.length],
            A = T(s, c[0], c[1]),
            B = T(s, p[0], p[1]),
            C = T(s, q[0], q[1]);
          f
            ? K.quad(A, B, C, C, m, [[c[0], c[1]], p, q, q], mul(nrm(cross(sub(B, A), sub(C, A))), 1))
            : K.quad(A, C, B, B, m, [[c[0], c[1]], q, p, p], nrm(cross(sub(C, A), sub(B, A))));
        });
      }
  };
  const rect = (l0, l1, y0, y1) => [
    [l0, y0],
    [l0, y1],
    [l1, y1],
    [l1, y0],
  ];

  // Track: chamfered rail heads, tie plates, timber ties, shouldered ballast
  const L = track.len;
  sweep(
    0,
    L,
    0.5,
    [
      [-1.02, -0.36],
      [-0.72, -0.1],
      [0.72, -0.1],
      [1.02, -0.36],
    ],
    4,
    false,
  );
  for (const c of [-0.44, 0.44])
    sweep(
      0,
      L,
      0.4,
      [
        [c - 0.055, -0.045],
        [c - 0.018, -0.03],
        [c - 0.018, 0.0],
        [c - 0.034, 0.012],
        [c - 0.026, 0.045],
        [c + 0.026, 0.045],
        [c + 0.034, 0.012],
        [c + 0.018, 0.0],
        [c + 0.018, -0.03],
        [c + 0.055, -0.045],
      ],
      3,
      false,
    );
  const nTie = Math.round(L / 0.42);
  for (let i = 0; i < nTie; i++) {
    const s = (i * L) / nTie,
      f = track.frame(s),
      wob = Math.sin(i * 12.99) * 0.02;
    K.box([0, -0.085, wob], [0.085, 0.045, 0.74 + wob], 5, 0.012, { o: f.p, x: [f.fx, 0, f.fz], y: [0, 1, 0], z: [-f.fz, 0, f.fx] });
  }

  // Stone viaduct: battered piers with cutwaters, true voussoir rings, string course, corbelled parapet
  const piers = [];
  const viaduct = (sp) => {
    const s0 = sp.s0,
      s1 = sp.s1,
      bays = Math.round((s1 - s0) / 3.25),
      bay = (s1 - s0) / bays,
      half = 1.12,
      ph = 0.36,
      spring = -1.72,
      crown = -0.62,
      SEG = 14;
    for (let b = 0; b <= bays; b++) {
      const s = s0 + b * bay,
        f = track.frame(s),
        g = Math.min(heightAt(f.p[0], f.p[2]), 0.4) - 1.2,
        F = { o: f.p, x: [f.fx, 0, f.fz], y: [0, 1, 0], z: [-f.fz, 0, f.fx] },
        G = (p) => add(F.o, add(add(mul(F.x, p[0]), [0, p[1], 0]), mul(F.z, p[2])));
      const yb = g - f.p[1],
        yt = spring;
      if (b > 0 && b < bays) piers.push([f.p[0], f.p[2], f.fx, f.fz]);
      const wb = ph * 1.42,
        wt = ph,
        zb = half * 1.13,
        zt = half; // batter
      for (const q of [1, -1]) {
        K.quad(G([-q * wb, yb, q * zb]), G([q * wb, yb, q * zb]), G([q * wt, yt, q * zt]), G([-q * wt, yt, q * zt]), 0, [
          [-wb, yb],
          [wb, yb],
          [wt, yt],
          [-wt, yt],
        ]);
        K.quad(G([q * wb, yb, q * zb]), G([q * wb, yb, -q * zb]), G([q * wt, yt, -q * zt]), G([q * wt, yt, q * zt]), 0, [
          [-zb, yb],
          [zb, yb],
          [zt, yt],
          [-zt, yt],
        ]);
      }
      const wl = -f.p[1]; // waterline
      if (b > 0 && b < bays)
        for (const q of [1, -1]) {
          // pointed cutwater noses
          const z0 = q * (half * 1.12),
            tip = q * (half * 1.12 + 0.52),
            top = wl + 0.62;
          const A = [-wb * 0.98, yb, z0],
            B = [wb * 0.98, yb, z0],
            C = [0, yb, tip],
            A1 = [-wb * 0.9, top, z0],
            B1 = [wb * 0.9, top, z0],
            C1 = [0, top, tip * 0.98],
            D = [0, top + 0.42, z0 * 0.98];
          const face = (a, b2, c, d, m) => (q > 0 ? K.quad(G(a), G(b2), G(c), G(d), m) : K.quad(G(b2), G(a), G(d), G(c), m));
          face(A, C, C1, A1, 2);
          face(C, B, B1, C1, 2);
          face(A1, C1, D, D, 2);
          face(C1, B1, D, D, 2);
        }
      K.box([0, spring + 0.02, 0], [ph + 0.09, 0.075, half + 0.09], 2, 0.03, F);
      K.box([0, wl + 0.1, 0], [wb + 0.05, 0.13, half * 1.13 + 0.05], 2, 0.04, F);
      if (b % 3 === 0)
        for (const q of [1, -1]) {
          K.box([0, 0.02, q * 1.31], [0.2, 0.5, 0.15], 0, 0.03, F);
          K.box([0, 0.55, q * 1.31], [0.26, 0.05, 0.2], 2, 0.02, F);
        }
    }
    for (let b = 0; b < bays; b++) {
      const a0 = s0 + b * bay + ph,
        a1 = s0 + (b + 1) * bay - ph,
        arc = (u) => {
          const t = u * Math.PI;
          return [lerp(a0, a1, (1 - Math.cos(t)) / 2), spring + Math.sin(t) * (crown - spring)];
        };
      const out = (u) => {
        const t = u * Math.PI,
          m = (a0 + a1) / 2,
          r = (a1 - a0) / 2;
        return [m - Math.cos(t) * (r + 0.2), spring + Math.sin(t) * (crown - spring + 0.2)];
      };
      for (let k = 0; k < SEG; k++) {
        const p = arc(k / SEG),
          q = arc((k + 1) / SEG),
          P = out(k / SEG),
          Q = out((k + 1) / SEG),
          top = -0.36;
        K.quad(
          T(p[0], half, p[1]),
          T(p[0], -half, p[1]),
          T(q[0], -half, q[1]),
          T(q[0], half, q[1]),
          1,
          [
            [-half, k * 0.2],
            [half, k * 0.2],
            [half, k * 0.2 + 0.2],
            [-half, k * 0.2 + 0.2],
          ],
          null,
          0.55,
        );
        for (const e of [1, -1]) {
          const l = e * half,
            lv = e * (half + 0.055),
            f2 = (a, b2, c, d, m, uv) => (e > 0 ? K.quad(a, b2, c, d, m, uv) : K.quad(b2, a, d, c, m, [uv[1], uv[0], uv[3], uv[2]]));
          f2(T(p[0], l, p[1]), T(q[0], l, q[1]), T(q[0], l, top), T(p[0], l, top), 0, [p, q, [q[0], top], [p[0], top]]);
          const sh = 0.94 + (0.12 * ((k * 7) % 3)) / 2;
          K.ex = sh;
          f2(T(p[0], lv, p[1]), T(q[0], lv, q[1]), T(Q[0], lv, Q[1]), T(P[0], lv, P[1]), 2, [
            [0.03, 0.03],
            [0.3, 0.03],
            [0.3, 0.2],
            [0.03, 0.2],
          ]);
          f2(T(P[0], lv, P[1]), T(Q[0], lv, Q[1]), T(Q[0], l, Q[1]), T(P[0], l, P[1]), 2, [
            [0, 0],
            [0.2, 0],
            [0.2, 0.05],
            [0, 0.05],
          ]);
          K.ex = 1;
        }
      }
      for (const [x0, x1] of [
        [a0 - ph, a0],
        [a1, a1 + ph],
      ])
        for (const e of [1, -1]) {
          const q = [T(x0, e * half, spring), T(x1, e * half, spring), T(x1, e * half, -0.36), T(x0, e * half, -0.36)],
            uv = [
              [x0, spring],
              [x1, spring],
              [x1, -0.36],
              [x0, -0.36],
            ];
          e > 0 ? K.quad(...q, 0, uv) : K.quad(q[1], q[0], q[3], q[2], 0, [uv[1], uv[0], uv[3], uv[2]]);
        }
    }
    sweep(s0 - 0.5, s1 + 0.5, 0.55, rect(-1.2, 1.2, -0.4, -0.3), 2);
    for (const e of [1, -1]) {
      const r = (a, b2, c, d) => (e > 0 ? rect(a, b2, c, d) : rect(-b2, -a, c, d));
      sweep(s0 - 0.5, s1 + 0.5, 0.55, r(1.02, 1.36, -0.31, -0.2), 2);
      sweep(s0 - 0.5, s1 + 0.5, 0.55, r(1.12, 1.3, -0.2, 0.05), 0);
      sweep(s0 - 0.5, s1 + 0.5, 0.55, r(1.08, 1.35, 0.05, 0.115), 2);
    }
    for (let i = 0, n = Math.round((s1 - s0) / 0.36); i < n; i++) {
      const f = track.frame(s0 + (i + 0.5) * 0.36),
        F = { o: f.p, x: [f.fx, 0, f.fz], y: [0, 1, 0], z: [-f.fz, 0, f.fx] };
      for (const e of [1, -1]) K.box([0, -0.42, e * 1.2], [0.06, 0.07, 0.09], 2, 0.015, F);
    }
    // Solid abutments bedding the span into rock
    for (const s of [s0, s1]) {
      const f = track.frame(s),
        F = { o: f.p, x: [f.fx, 0, f.fz], y: [0, 1, 0], z: [-f.fz, 0, f.fx] };
      K.box([s === s0 ? -0.75 : 0.75, -2.35, 0], [0.8, 2.15, 1.3], 0, 0.05, F);
    }
  };

  // Timber trestle: raked bents, sash and cross braces, stringers
  const trestle = (sp) => {
    const n = Math.max(2, Math.round((sp.s1 - sp.s0) / 1.45));
    for (const e of [-0.44, 0.44, -0.9, 0.9]) sweep(sp.s0, sp.s1, 0.7, rect(e - 0.06, e + 0.06, -0.5, -0.3), 5);
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const s = lerp(sp.s0, sp.s1, i / n),
        f = track.frame(s),
        at = (l, y) => add(f.p, [-f.fz * l, y, f.fx * l]);
      K.beam(at(-1.15, -0.57), at(1.15, -0.57), 0.16, 0.15, 5);
      const legs = [];
      for (const [t, k] of [
        [-0.95, -0.24],
        [-0.36, -0.05],
        [0.36, 0.05],
        [0.95, 0.24],
      ]) {
        let y = -0.6;
        for (; y > -9; y -= 0.15) {
          const p = at(t + k * -y, y);
          if (heightAt(p[0], p[2]) > p[1] || p[1] < -1.2) break;
        }
        const q = at(t + k * -y, y - 0.25);
        K.beam(at(t, -0.62), q, 0.13, 0.13, 5);
        legs.push([t, k, -y]);
      }
      const deep = Math.min(legs[0][2], legs[3][2]);
      for (let y = 1.0; y < deep - 0.25; y += 1.15) {
        const y1 = Math.min(deep - 0.1, y + 1.05),
          w = (v) => 0.95 + 0.24 * v;
        K.beam(at(-w(y), -y), at(w(y), -y), 0.07, 0.11, 5);
        K.beam(at(-w(y), -y), at(w(y1), -y1), 0.05, 0.09, 5);
        K.beam(at(w(y), -y), at(-w(y1), -y1), 0.062, 0.09, 5);
      } // braces differ in thickness, so where they cross one is clearly in front
      if (prev && deep > 1.4 && prev.deep > 1.4)
        for (const e of [-1, 1]) {
          const w = (v) => e * (0.95 + 0.24 * v);
          K.beam(prev.at(w(1), -1), at(w(1), -1), 0.06, 0.1, 5);
          const dd = Math.min(deep, prev.deep);
          for (let y = 1; y < dd - 0.5; y += 1.7) {
            const y1 = Math.min(dd - 0.15, y + 1.7);
            if (y > 1) K.beam(prev.at(w(y), -y), at(w(y), -y), 0.06, 0.1, 5);
            if (i % 2) K.beam(prev.at(w(y), -y), at(w(y1), -y1), 0.05, 0.08, 5);
            else K.beam(prev.at(w(y1), -y1), at(w(y), -y), 0.05, 0.08, 5);
          }
        }
      prev = { at, deep };
    }
  };
  spans.forEach((sp) => (sp.stone ? viaduct : trestle)(sp));

  // Bored tunnels: horseshoe portal, raised voussoirs, buttresses, splayed wings, brick-lined barrel through the hill
  const BW = 1.12,
    SPR = 1.42,
    CR = 2.72,
    ARC = 18,
    portals = [];
  const bore = (u) => {
    const t = u * Math.PI;
    return [-Math.cos(t) * BW, SPR + Math.sin(t) * (CR - SPR)];
  };
  const lining = [
    [-BW * 0.93, -0.3],
    [-BW, 0.5],
  ];
  for (let k = 0; k <= ARC; k++) lining.push(bore(k / ARC));
  lining.push([BW, 0.5], [BW * 0.93, -0.3]);
  const lamps = [];
  for (const tn of tunnels) {
    const n = Math.round((tn.s1 - tn.s0) / 0.4);
    for (let i = 0; i < n; i++) {
      const a = lerp(tn.s0, tn.s1, i / n),
        b = lerp(tn.s0, tn.s1, (i + 1) / n),
        da = Math.min(a - tn.s0, tn.s1 - a),
        db = Math.min(b - tn.s0, tn.s1 - b),
        ea = Math.exp(-da * 0.62),
        eb = Math.exp(-db * 0.62);
      let v = 0;
      for (let k = 0; k < lining.length - 1; k++) {
        const p = lining[k],
          q = lining[k + 1],
          v1 = v + Math.hypot(q[0] - p[0], q[1] - p[1]);
        K.quad(
          T(a, p[0], p[1]),
          T(b, p[0], p[1]),
          T(b, q[0], q[1]),
          T(a, q[0], q[1]),
          1,
          [
            [a, v],
            [b, v],
            [b, v1],
            [a, v1],
          ],
          null,
          [ea, eb, eb, ea],
        );
        v = v1;
      }
    }
    for (let s = tn.s0 + 1.4; s < tn.s1 - 1; s += 2.6) lamps.push([...T(s, 0.92, 1.72), 0.35]);
    for (const [s, dir] of [
      [tn.s0, 1],
      [tn.s1, -1],
    ]) {
      const f = track.frame(s),
        o = f.p,
        x = [f.fx * dir, 0, f.fz * dir],
        z = cross(x, [0, 1, 0]),
        F = { o, x, y: [0, 1, 0], z }; // x points into the hill
      const G = (d, l, y) => add(o, add(mul(x, d), add([0, y, 0], mul(z, l))));
      portals.push({ p: o, d: x });
      const HW = 2.3,
        TOP = 3.3,
        FR = -0.34,
        BK = 0.42;
      // headwall face as fan strips from arch to outline
      const inner = [[-BW, -0.6], ...Array.from({ length: ARC + 1 }, (_, k) => bore(k / ARC)), [BW, -0.6]];
      const outline = (p) => {
        const [l, y] = p;
        if (y <= SPR + 0.001) return [Math.sign(l) * HW, y];
        const a = Math.atan2(y - SPR, l),
          c = Math.cos(a),
          sn = Math.sin(a),
          r = Math.min(HW / Math.max(1e-4, Math.abs(c)), (TOP - SPR) / Math.max(1e-4, sn));
        return [c * r, SPR + sn * r];
      };
      for (let k = 0; k < inner.length - 1; k++) {
        const p = inner[k],
          q = inner[k + 1],
          P = outline(p),
          Q = outline(q);
        K.quad(G(FR, p[0], p[1]), G(FR, q[0], q[1]), G(FR, Q[0], Q[1]), G(FR, P[0], P[1]), 0, [p, q, Q, P], mul(x, -1));
        K.quad(
          G(FR, p[0], p[1]),
          G(BK, p[0], p[1]),
          G(BK, q[0], q[1]),
          G(FR, q[0], q[1]),
          2,
          [
            [0.05, k * 0.23],
            [0.8, k * 0.23],
            [0.8, k * 0.23 + 0.2],
            [0.05, k * 0.23 + 0.2],
          ],
          null,
          0.8,
        );
      }
      const cy = [-1, 1];
      for (const c of cy) {
        let gb = -2.68;
        for (const d of [-0.5, 0.1, 0.6])
          for (const l of [HW - 0.3, HW + 0.4]) {
            const q = G(d, c * l, 0);
            gb = Math.min(gb, heightAt(q[0], q[2]) - o[1] - 0.4);
          }
        gb = Math.max(gb, -o[1] - 1.2); // buttress feet reach the ground
        K.box([0.05, (3.52 + gb) / 2, c * (HW + 0.02)], [0.5, (3.52 - gb) / 2, 0.3], 0, 0.04, F);
        K.box([0.05, 3.58, c * (HW + 0.02)], [0.58, 0.08, 0.38], 2, 0.03, F);
        K.box([0.05, 3.76, c * (HW + 0.02)], [0.34, 0.11, 0.22], 2, 0.05, F);
        K.box([0.02, 0.1, c * (HW + 0.02)], [0.58, 0.55, 0.38], 2, 0.05, F);
      }
      K.box([0.0, TOP + 0.03, 0], [0.46, 0.09, HW - 0.25], 2, 0.03, F);
      K.box([0.04, TOP + 0.2, 0], [0.32, 0.1, HW - 0.3], 0, 0.02, F);
      K.box([0.04, TOP + 0.34, 0], [0.4, 0.05, HW - 0.24], 2, 0.03, F);
      for (let l = -1.8; l <= 1.81; l += 0.4) K.box([-0.4, TOP - 0.12, l], [0.08, 0.07, 0.08], 2, 0.015, F); // dentils
      // voussoirs: alternating long and short wedges with a proud keystone
      const VN = 13;
      for (let k = 0; k < VN; k++) {
        const key = k === 6,
          t0 = (k / VN) * Math.PI + 0.012,
          t1 = ((k + 1) / VN) * Math.PI - 0.012,
          R = key ? 0.62 : k % 2 ? 0.34 : 0.44,
          d = key ? 0.24 : 0.13,
          pt = (t, r) => [-Math.cos(t) * (BW + r), SPR + Math.sin(t) * (CR - SPR + r)];
        const a = pt(t0, -0.02),
          b = pt(t1, -0.02),
          c = pt(t1, R),
          e = pt(t0, R),
          g = (p, q) => G(FR - q, p[0], p[1]);
        K.ex = 0.92 + ((k * 5) % 4) * 0.045;
        K.quad(g(a, d), g(b, d), g(c, d), g(e, d), 2, [
          [0.04, 0.04],
          [0.3, 0.04],
          [0.3, 0.4],
          [0.04, 0.4],
        ]);
        for (const [p, q] of [
          [b, a],
          [c, b],
          [e, c],
          [a, e],
        ])
          K.quad(g(p, d), g(q, d), g(q, 0), g(p, 0), 2, [
            [0.04, 0.04],
            [0.3, 0.04],
            [0.3, 0.1],
            [0.04, 0.1],
          ]);
      }
      K.ex = 1;
      for (const c of cy)
        for (let k = 0; k < 5; k++) {
          const w = k % 2 ? 0.17 : 0.25;
          K.box([FR - 0.05, -0.12 + k * 0.33, c * (BW + w - 0.02)], [0.1, 0.15, w], 2, 0.025, F);
        } // quoins
      // splayed wing walls stepping down
      for (const c of cy)
        for (let k = 0; k < 5; k++) {
          const h = 1.55 - k * 0.42,
            wp = G(-0.75 - k * 0.62, c * (HW + 0.5 + k * 0.17), 0),
            g0 = heightAt(wp[0], wp[2]) - o[1];
          if (g0 < -1.0 || g0 > h + 0.15 || W.SITES.some((S) => S.key === 'camp' && Math.hypot(wp[0] - S.x, wp[2] - S.z) < 2.5)) break;
          let lo = h - 3;
          for (const d of [-0.4, 0.4])
            for (const l of [-0.3, 0.3]) {
              const q = G(-0.75 - k * 0.62 + d, c * (HW + 0.02 + k * 0.17) + l, 0);
              lo = Math.min(lo, heightAt(q[0], q[2]) - o[1] - 0.4);
            }
          K.box([-0.75 - k * 0.62, (h + 0.2 + lo) / 2, c * (HW + 0.02 + k * 0.17)], [0.34, (h + 0.2 - lo) / 2, 0.2], 0, 0.03, F);
          K.box([-0.75 - k * 0.62, h + 0.24, c * (HW + 0.02 + k * 0.17)], [0.37, 0.05, 0.26], 2, 0.02, F);
        }
      // iron bracket lanterns
      for (const c of cy) {
        const l = c * 1.86;
        K.beam(G(FR, l, 2.3), G(FR - 0.42, l, 2.3), 0.035, 0.035, 7);
        K.beam(G(FR, l, 2.0), G(FR - 0.36, l, 2.28), 0.025, 0.025, 7);
        K.box([FR - 0.42, 2.12, l], [0.075, 0.11, 0.075], 6, 0.01, F);
        K.lathe(
          G(FR - 0.42, l, 2.23),
          [0, 1, 0],
          [
            [0.13, 0],
            [0.03, 0.1],
            [0, 0.12],
          ],
          8,
          7,
        );
        lamps.push([...G(FR - 0.42, l, 2.12), 1]);
      }
    }
  }

  // Monument podium: two broad weathered slabs settled into the islet
  const slab = (hx, hz, y0, y1) => K.box([LM.x, (y0 + y1) / 2, LM.z], [hx, (y1 - y0) / 2, hz], 8, 0.05);
  slab(5.35, 1.42, LM.top - 0.7, LM.top + 0.14);
  slab(5.1, 1.12, LM.top + 0.14, LM.top + 0.36);
  for (let k = 0; k < 4; k++) K.box([LM.x, LM.top - 0.02 - k * 0.16, LM.z + 1.62 + k * 0.2], [0.85, 0.12, 0.14], 8, 0.02);
  const LM_BASE = LM.top + 0.36;

  /* ---------- LM monument: chamfered sweep of the site's own mark ----------
     The m is drawn as two strokes. They meet edge to edge on the centre line of the middle leg, so it is one piece of stone. */
  const lm = (() => {
    const P = [],
      I = [],
      SC = 5.0 / 144,
      HW = 11 * SC,
      HD = 0.52,
      B = 0.09;
    let n = 0;
    const arc = (cx, cy, r, a, b, k) =>
      Array.from({ length: k + 1 }, (_, i) => {
        const t = ((a + ((b - a) * i) / k) * Math.PI) / 180;
        return [cx + Math.cos(t) * r, cy + Math.sin(t) * r, -Math.sin(t) * Math.sign(b - a), Math.cos(t) * Math.sign(b - a)];
      });
    const strokes = [
      [...arc(1, 41.5, 30.5, -90, 0, 26), ...arc(62, 102.5, 30.5, 180, 90, 26), [75, 133, 1, 0]],
      [...arc(93, 103, 30, 90, 0, 26), ...arc(152.5, 40.5, 29.5, 180, 360, 44), [182, 144, 0, 1]],
      [...arc(211.75, 40.5, 29.75, 180, 360, 44), ...arc(271.5, 103, 30, 180, 90, 26), [273, 133, 1, 0]],
    ];
    const prof = [
      [-(HW - B), HD, 0, 1],
      [0, HD, 0, 1],
      [0, HD, 0, 1],
      [HW - B, HD, 0, 1],
      [HW - B, HD, 0.7, 0.7],
      [HW, HD - B, 0.7, 0.7],
      [HW, HD - B, 1, 0],
      [HW, B - HD, 1, 0],
      [HW, B - HD, 0.7, -0.7],
      [HW - B, -HD, 0.7, -0.7],
      [HW - B, -HD, 0, -1],
      [0, -HD, 0, -1],
      [0, -HD, 0, -1],
      [B - HW, -HD, 0, -1],
      [B - HW, -HD, -0.7, -0.7],
      [-HW, B - HD, -0.7, -0.7],
      [-HW, B - HD, -1, 0],
      [-HW, HD - B, -1, 0],
      [-HW, HD - B, -0.7, 0.7],
      [B - HW, HD, -0.7, 0.7],
    ];
    const X0 = (182 - 137) * SC + LM.x;
    let arcEnd = 0;
    const trim = (from, to, side) => {
      // keep the part of these triangles on one side of the centre line
      const tail = I.splice(to),
        T = I.splice(from),
        d = (v) => (P[v * 8] - X0) * side;
      for (let t = 0; t < T.length; t += 3) {
        const out = [];
        for (let k = 0; k < 3; k++) {
          const a = T[t + k],
            b = T[t + ((k + 1) % 3)],
            da = d(a),
            db = d(b);
          if (da >= -1e-6) out.push(a);
          if ((da > 1e-6 && db < -1e-6) || (da < -1e-6 && db > 1e-6)) {
            const f = da / (da - db);
            for (let j = 0; j < 8; j++) P.push(lerp(P[a * 8 + j], P[b * 8 + j], f));
            out.push(n++);
          }
        }
        for (let k = 2; k < out.length; k++) I.push(out[0], out[k - 1], out[k]);
      }
      I.push(...tail);
    };
    strokes.forEach((S, si) => {
      const pts = S.map((p) => [(p[0] - 137) * SC + LM.x, LM_BASE + (144 - p[1]) * SC, p[2], -p[3]]),
        cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const base = n,
        first = I.length;
      pts.forEach((p, i) =>
        prof.forEach((q) => {
          const nx = p[3],
            ny = -p[2];
          P.push(p[0] + nx * q[0], p[1] + ny * q[0], LM.z + q[1], nx * q[2], ny * q[2], q[3], si, cum[i] / cum[cum.length - 1]);
          n++;
        }),
      );
      const m = prof.length;
      for (let i = 0; i < pts.length - 1; i++)
        for (let k = 0; k < m; k += 2) {
          const a = base + i * m + k,
            b = a + 1,
            c = a + m,
            d = b + m;
          I.push(a, b, d, a, d, c);
          if (i === pts.length - 3 && k === m - 2) arcEnd = I.length;
        }
      if (si === 1) trim(first, arcEnd, -1);
      else if (si === 2) trim(first, I.length, 1);
      for (const [i, sg] of [
        [0, -1],
        [pts.length - 1, 1],
      ]) {
        if (si === 2 && !i) continue;
        const p = pts[i],
          c = n;
        P.push(p[0], p[1], LM.z, p[2] * sg, p[3] * sg, 0, si, i ? 1 : 0);
        n++;
        prof.forEach((q) => {
          P.push(p[0] + p[3] * q[0], p[1] - p[2] * q[0], LM.z + q[1], p[2] * sg, p[3] * sg, 0, si, i ? 1 : 0);
          n++;
        });
        for (let k = 0; k < m; k++) I.push(c, c + 1 + k, c + 1 + ((k + 1) % m));
      }
    });
    // The route of the light that runs through the letters, in the order they are drawn. The m's second arch leaves where the first one lands.
    const len = strokes.map((S) => S.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - S[i - 1][0], p[1] - S[i - 1][1]) : 0), 0)),
      fork = len[1] - 103.5,
      start = [0, len[0] + 16, len[0] + 16 + fork],
      route = [];
    strokes.forEach((S, si) => {
      let d = 0;
      S.forEach((p, i) => {
        if (i) d += Math.hypot(p[0] - S[i - 1][0], p[1] - S[i - 1][1]);
        if (si !== 1 || d <= fork + 1) route.push([start[si] + d, (p[0] - 137) * SC + LM.x, LM_BASE + (144 - p[1]) * SC]);
      });
    });
    return {
      run: { len, start, end: start[2] + len[2], route },
      v: new Float32Array(P),
      i: new Uint32Array(I),
      box: [
        [LM.x - 137 * SC, LM_BASE, LM.z - HD],
        [LM.x + 137 * SC, LM_BASE + 5.0, LM.z + HD],
      ],
    };
  })();

  /* ---------- Train ----------
     mats: 0 livery planked 1 iron 2 steel 3 brass 4 roof 5 timber 6 glass 7 red 8 board 9 cream 10 coal 11 lamp 12 livery sheet
     piv: [px, py, k]. k>0 wheel spins about pivot at rate k; k<0 crank motion, |k| amplitude, px = vertical weight */
  const R = new Kit(true),
    WR = 0.175,
    DR = 0.43,
    CRANK = 0.17;
  const wheel = (x, y, z, r, spokes, w = 0.05, col = 1) => {
    R.piv = [x, y, 1 / r];
    const s = Math.sign(z),
      Z = [0, 0, s];
    R.lathe(
      [x, y, z - s * w],
      Z,
      [
        [r + 0.035, 0],
        [r + 0.035, 0.028],
        [r, 0.036],
        [r, w * 2],
        [r * 0.86, w * 2],
        [r * 0.84, w * 1.3],
        [r * 0.84, 0],
      ],
      spokes ? 26 : 16,
      2,
    );
    if (spokes) {
      for (let k = 0; k < spokes; k++) {
        const t = (k / spokes) * Math.PI * 2,
          c = Math.cos(t),
          q = Math.sin(t);
        R.beam([x + c * r * 0.16, y + q * r * 0.16, z], [x + c * r * 0.87, y + q * r * 0.87, z], 0.05, 0.05, col, 0.012);
      }
      const cw = [];
      for (let k = 0; k <= 6; k++) {
        const t = Math.PI + (k / 6 - 0.5) * 1.35;
        cw.push([x + Math.cos(t) * r * 0.85, y + Math.sin(t) * r * 0.85, z + s * 0.045]);
      }
      for (let k = 0; k < 6; k++) R.quad([x - r * 0.42, y, z + s * 0.045], cw[k], cw[k + 1], cw[k + 1], col, null, Z);
    } else
      R.lathe(
        [x, y, z - s * w * 0.2],
        Z,
        [
          [r * 0.85, w * 0.5],
          [r * 0.5, w * 0.3],
          [r * 0.3, w * 1.3],
          [0, w * 1.5],
        ],
        14,
        1,
      );
    R.lathe(
      [x, y, z],
      Z,
      [
        [r * 0.24, 0],
        [r * 0.24, w * 1.3],
        [r * 0.12, w * 1.7],
        [0, w * 1.75],
      ],
      10,
      col,
    );
    R.rod([x, y, z], [x, y, 0], 0.04, 0.04, 6, 1, false);
    R.piv = [0, 0, 0];
  };
  const truck = (x, wb = 0.29) => {
    // arch-bar truck
    for (const d of [-wb, wb]) for (const z of [-0.44, 0.44]) wheel(x + d, WR + 0.045, z, WR, 0);
    for (const s of [-1, 1]) {
      const z = s * 0.545,
        y = WR + 0.045;
      for (const d of [-wb, wb]) {
        R.box([x + d, y + 0.01, z], [0.062, 0.07, 0.04], 1, 0.015);
        R.rod([x + d, y, z + s * 0.03], [x + d, y, z + s * 0.062], 0.036, 0.03, 8, 2);
      }
      R.beam([x - wb - 0.06, y + 0.09, z], [x - 0.13, y + 0.13, z], 0.05, 0.03, 1);
      R.beam([x - 0.13, y + 0.13, z], [x + 0.13, y + 0.13, z], 0.05, 0.03, 1);
      R.beam([x + 0.13, y + 0.13, z], [x + wb + 0.06, y + 0.09, z], 0.05, 0.03, 1);
      R.beam([x - wb, y - 0.03, z], [x - 0.12, y - 0.1, z], 0.05, 0.028, 1);
      R.beam([x - 0.12, y - 0.1, z], [x + 0.12, y - 0.1, z], 0.05, 0.028, 1);
      R.beam([x + 0.12, y - 0.1, z], [x + wb, y - 0.03, z], 0.05, 0.028, 1);
      for (const d of [-0.055, 0.055])
        for (let k = 0; k < 4; k++) R.rod([x + d, y - 0.08 + k * 0.045, z], [x + d, y - 0.055 + k * 0.045, z], 0.036, 0.036, 7, 2, false);
      R.box([x, y + 0.02, z], [0.13, 0.03, 0.05], 1, 0.01);
    }
    R.box([x, 0.33, 0], [0.12, 0.05, 0.46], 1, 0.015);
  };
  const coupler = (x, s) => {
    R.box([x + s * 0.08, 0.42, 0], [0.12, 0.045, 0.05], 1, 0.012);
    R.box([x + s * 0.2, 0.42, 0.02], [0.05, 0.06, 0.075], 2, 0.02);
    R.rod([x + s * 0.02, 0.36, -0.2], [x + s * 0.17, 0.2, -0.16], 0.016, 0.016, 5, 1);
  };
  const ladder = (x, z, y0, y1, w, n, ax) => {
    const o = (d) => (ax === 'x' ? [x + d, 0, z] : [x, 0, z + d]);
    for (const d of [-w, w]) {
      const p = o(d);
      R.rod([p[0], y0, p[2]], [p[0], y1, p[2]], 0.011, 0.011, 5, 1, false);
    }
    for (let k = 0; k < n; k++) {
      const y = lerp(y0 + 0.06, y1 - 0.06, k / (n - 1)),
        a = o(-w),
        b = o(w);
      R.rod([a[0], y, a[2]], [b[0], y, b[2]], 0.012, 0.012, 5, 9, false);
    }
  };

  const CL = 1.42,
    CW = 0.56,
    Y0 = 0.5,
    Y1 = 1.74;
  // Arched roof as a closed shell: top, soffit, both ends and the eaves. `arc` gives the underside height at z.
  const arc = (z, hz, y, rise) => y + rise * (1 - (z / hz) ** 2);
  const roofArc = (x0, x1, hz, y, rise, m, seg = 12, th = 0.04) => {
    for (let k = 0; k < seg; k++) {
      const a = lerp(-hz, hz, k / seg),
        b = lerp(-hz, hz, (k + 1) / seg),
        ya = arc(a, hz, y, rise),
        yb = arc(b, hz, y, rise),
        nA = nrm([0, hz, (a * 2 * rise) / hz]),
        nB = nrm([0, hz, (b * 2 * rise) / hz]);
      R.quad(
        [x0, yb + th, b],
        [x1, yb + th, b],
        [x1, ya + th, a],
        [x0, ya + th, a],
        m,
        [
          [x0, b],
          [x1, b],
          [x1, a],
          [x0, a],
        ],
        [nB, nB, nA, nA],
      );
      R.quad([x0, ya, a], [x1, ya, a], [x1, yb, b], [x0, yb, b], m, null, [0, -1, 0], 0.5);
      R.quad([x1, yb, b], [x1, ya, a], [x1, ya + th, a], [x1, yb + th, b], m, null, [1, 0, 0]);
      R.quad([x0, ya, a], [x0, yb, b], [x0, yb + th, b], [x0, ya + th, a], m, null, [-1, 0, 0]);
    }
    for (const s of [-1, 1]) R.box([(x0 + x1) / 2, y + th / 2, s * hz], [(x1 - x0) / 2, th / 2 + 0.008, 0.012], m, 0.006);
  };
  // End wall between the top of a square body and the arch above it; planks line up with the wall below
  const gable = (x, s, hw, hz, y, rise, m, seg = 12) => {
    for (let k = 0; k < seg; k++) {
      const a = lerp(-hw, hw, k / seg),
        b = lerp(-hw, hw, (k + 1) / seg),
        p = [
          [a, y - 0.01],
          [b, y - 0.01],
          [b, arc(b, hz, y, rise) + 0.01],
          [a, arc(a, hz, y, rise) + 0.01],
        ],
        q = s > 0 ? [p[1], p[0], p[3], p[2]] : p;
      R.quad(
        ...q.map(([z, h]) => [x, h, z]),
        m,
        q.map(([z, h]) => [-s * z, h]),
        [s, 0, 0],
      );
    }
  };
  // One frame holds the whole wagon: corner posts, sills and top rails share a face, two door posts split each side into
  // panel | sign | panel, and the sign board sits inside that middle bay with a thin brass bead.
  const FR = 0.034,
    RISE = 0.17,
    HZ = CW + 0.075,
    BAY = 0.7,
    RAIL = [Y0 + 0.05, Y1 - 0.02];
  const boxcar = (c) => {
    R.car = c;
    const ribbed = c % 2 === 1,
      m = ribbed ? 12 : 0,
      T = 9,
      ym = (Y0 + Y1) / 2,
      y0 = RAIL[0] + 0.05,
      y1 = RAIL[1] - 0.05,
      hh = (y1 - y0) / 2,
      yc = (y0 + y1) / 2;
    R.box([0, ym, 0], [CL, (Y1 - Y0) / 2, CW], m, 0.004);
    R.box([0, Y0 - 0.045, 0], [CL + 0.05, 0.05, CW + 0.05], 1, 0.015);
    R.box([0, 0.38, 0], [CL * 0.92, 0.05, 0.12], 1, 0.02);
    for (const s of [-1, 1]) {
      R.beam([-0.62, 0.3, s * 0.3], [0.62, 0.3, s * 0.3], 0.025, 0.025, 2);
      for (const d of [-1, 1]) {
        R.beam([d * 0.62, 0.3, s * 0.3], [d * 1.0, 0.44, s * 0.3], 0.025, 0.025, 2);
        R.box([d * 0.62, 0.37, s * 0.3], [0.03, 0.07, 0.03], 1, 0.008);
      }
    }
    R.rod([-0.3, 0.3, -0.14], [0.22, 0.3, -0.14], 0.075, 0.075, 10, 1); // brake cylinder
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        R.box([sx * (CL + FR - 0.05), ym + 0.01, sz * (CW + FR - 0.05)], [0.05, (Y1 - Y0) / 2 + 0.01, 0.05], T, 0.01);
    for (const s of [-1, 1]) {
      const z = s * CW,
        xe = s * CL;
      for (const y of RAIL) {
        R.box([0, y, z + (s * FR) / 2], [CL + FR - 0.1, 0.05, FR / 2], T, 0.008);
        R.box([xe + (s * FR) / 2, y, 0], [FR / 2, 0.05, CW + FR - 0.1], T, 0.008);
      }
      for (const d of [-1, 1]) {
        R.box([d * BAY, yc, z + (s * FR) / 2], [0.035, hh, FR / 2], T, 0.008);
        if (ribbed) for (let k = 0; k < 4; k++) R.box([d * (0.82 + k * 0.158), yc, z + s * 0.008], [0.02, hh, 0.012], m, 0.008);
      }
      R.box([xe + (s * FR) / 2, yc, 0], [FR / 2, hh, 0.035], T, 0.008);
      // sign board and bead
      const bw = BAY - 0.035,
        bead = 0.012;
      R.box([0, yc, z + s * 0.005], [bw, hh, 0.006], 8, 0.001);
      for (const d of [-1, 1]) {
        R.box([d * (bw - bead), yc, z + s * 0.016], [bead, hh, 0.01], 3, 0.004);
        R.box([0, yc + d * (hh - bead), z + s * 0.016], [bw - 2 * bead, bead, 0.01], 3, 0.004);
      }
      ladder(s * 1.06, z + s * 0.062, Y0 - 0.08, Y1 - 0.06, 0.09, 6, 'x');
      gable(xe, s, CW, HZ, Y1, RISE, m);
      ladder(xe + s * 0.062, -0.3 * s, Y0 - 0.05, Y1 - 0.02, 0.09, 6, 'z');
      coupler(s * (CL + 0.05), s);
      truck(s * 0.92);
    }
    roofArc(-CL - 0.09, CL + 0.09, HZ, Y1, RISE, 4);
    if (ribbed)
      for (let k = 0; k < 10; k++) {
        const x = -1.35 + k * 0.3;
        roofArc(x - 0.012, x + 0.012, HZ, Y1 + 0.022, RISE, 4);
      } // standing seams
    const yr = Y1 + RISE + 0.04;
    for (let i = 0; i < 3; i++) R.box([0, yr + 0.03, (i - 1) * 0.085], [CL + 0.07, 0.012, 0.037], 5, 0.006);
    for (let x = -1.25; x <= 1.26; x += 0.5) R.box([x, yr + 0.004, 0], [0.025, 0.02, 0.14], 1, 0.005);
    R.lathe(
      [CL + 0.09, 1.42, 0.27],
      [1, 0, 0],
      [
        [0.13, 0],
        [0.145, 0.012],
        [0.13, 0.024],
      ],
      16,
      2,
    );
    for (let k = 0; k < 4; k++) {
      const t = (k * Math.PI) / 4;
      R.beam(
        [CL + 0.1, 1.42 - Math.sin(t) * 0.13, 0.27 - Math.cos(t) * 0.13],
        [CL + 0.1, 1.42 + Math.sin(t) * 0.13, 0.27 + Math.cos(t) * 0.13],
        0.014,
        0.014,
        2,
        0.003,
      );
    }
    R.rod([CL + 0.02, 1.42, 0.27], [CL + 0.12, 1.42, 0.27], 0.02, 0.02, 6, 2);
  };
  for (let c = 0; c < 5; c++) boxcar(c);

  // Tender (car 5): flared tank, coal; the play / pause sign sits straight on the side
  R.car = 5;
  const TL = 1.02;
  R.box([0, 0.94, 0], [TL, 0.42, CW], 12, 0.05);
  R.box([0, 0.47, 0], [TL + 0.08, 0.055, CW + 0.03], 1, 0.015);
  for (const s of [-1, 1]) {
    R.beam([-TL, 1.42, s * (CW + 0.025)], [TL, 1.42, s * (CW + 0.025)], 0.05, 0.15, 12, 0.02);
    R.beam([-TL, 1.505, s * (CW + 0.03)], [TL, 1.505, s * (CW + 0.03)], 0.06, 0.03, 3, 0.01);
    for (const y of [0.6, 1.3]) R.box([0, y, s * (CW + 0.004)], [TL - 0.08, 0.01, 0.006], 3, 0.003);
    for (const x of [-TL + 0.08, TL - 0.08]) R.box([x, 0.95, s * (CW + 0.004)], [0.01, 0.35, 0.006], 3, 0.003);
  }
  R.box([-TL, 1.42, 0], [0.03, 0.075, CW], 12, 0.02);
  R.box([-TL + 0.24, 1.44, 0], [0.2, 0.05, 0.42], 1, 0.02);
  R.lathe(
    [-TL + 0.26, 1.49, 0],
    [0, 1, 0],
    [
      [0.13, 0],
      [0.13, 0.05],
      [0.05, 0.07],
      [0, 0.07],
    ],
    12,
    1,
  );
  {
    const g = 11,
      h = 8,
      V = [];
    for (let i = 0; i <= g; i++) {
      V.push([]);
      for (let j = 0; j <= h; j++) {
        const u = i / g,
          v = j / h;
        V[i].push([
          lerp(-0.5, TL - 0.05, u),
          1.34 + Math.sin(u * 2.6 + 0.35) * Math.sin(v * Math.PI) * 0.34 + (Math.sin(i * 5.1 + j * 7.7) * 0.5 + 0.5) * 0.075,
          lerp(-0.5, 0.5, v),
        ]);
      }
    }
    for (let i = 0; i < g; i++)
      for (let j = 0; j < h; j++) {
        const a = V[i][j],
          b = V[i][j + 1],
          c = V[i + 1][j + 1],
          d = V[i + 1][j];
        R.quad(a, b, c, c, 10);
        R.quad(a, c, d, d, 10);
      }
  }
  ladder(-TL - 0.05, 0.36, 0.42, 1.5, 0.08, 6, 'z');
  truck(-0.58, 0.25);
  truck(0.58, 0.25);
  coupler(-TL - 0.05, -1);

  // Locomotive (car 6): 2-6-2 with working rods
  R.car = 6;
  const BY = 1.25,
    BR = 0.43;
  R.box([0.1, 0.56, 0], [2.0, 0.075, 0.27], 1, 0.02);
  const X = [1, 0, 0];
  R.lathe(
    [-1.0, BY, 0],
    X,
    [
      [0, 0],
      [BR + 0.05, 0.01],
      [BR + 0.05, 0.55],
      [BR, 0.86],
      [BR - 0.025, 2.42],
    ],
    28,
    12,
  );
  for (const x of [-0.92, -0.42, 0.0, 0.42, 0.84, 1.24]) {
    const r = x < -0.4 ? BR + 0.055 : BR - (x + 0.14) * 0.016 + 0.006;
    R.lathe(
      [x, BY, 0],
      X,
      [
        [r - 0.02, 0],
        [r + 0.008, 0.004],
        [r + 0.008, 0.032],
        [r - 0.02, 0.036],
      ],
      28,
      3,
    );
  }
  R.lathe(
    [1.4, BY, 0],
    X,
    [
      [0.4, 0],
      [0.445, 0.005],
      [0.445, 0.6],
      [0.43, 0.63],
      [0.35, 0.645],
      [0.345, 0.67],
      [0.2, 0.72],
      [0, 0.735],
    ],
    28,
    1,
  );
  R.lathe(
    [2.13, BY, 0],
    X,
    [
      [0.05, 0],
      [0.05, 0.05],
      [0, 0.06],
    ],
    8,
    3,
  );
  for (let k = 0; k < 12; k++) {
    const t = (k / 12) * Math.PI * 2;
    R.lathe(
      [2.035, BY + Math.sin(t) * 0.39, Math.cos(t) * 0.39],
      X,
      [
        [0.018, 0],
        [0.01, 0.018],
        [0, 0.02],
      ],
      5,
      2,
    );
  }
  for (const y of [-0.12, 0.12]) R.beam([2.07, BY + y, -0.36], [2.12, BY + y, 0.02], 0.02, 0.035, 2, 0.005);
  const Y = [0, 1, 0];
  R.lathe(
    [1.72, BY + 0.38, 0],
    Y,
    [
      [0.2, 0],
      [0.13, 0.08],
      [0.115, 0.38],
      [0.125, 0.4],
      [0.165, 0.43],
      [0.17, 0.47],
      [0.13, 0.48],
      [0.1, 0.4],
    ],
    18,
    1,
  );
  R.lathe(
    [1.72, BY + 0.8, 0],
    Y,
    [
      [0.168, 0],
      [0.176, 0.01],
      [0.176, 0.035],
      [0.166, 0.045],
    ],
    18,
    3,
  );
  R.lathe(
    [0.86, BY + 0.34, 0],
    Y,
    [
      [0.22, 0],
      [0.18, 0.1],
      [0.18, 0.25],
      [0.15, 0.32],
      [0.07, 0.36],
      [0, 0.365],
    ],
    16,
    12,
  );
  R.lathe(
    [0.1, BY + 0.35, 0],
    Y,
    [
      [0.23, 0],
      [0.19, 0.09],
      [0.19, 0.22],
      [0.165, 0.31],
      [0.09, 0.36],
      [0, 0.37],
    ],
    18,
    3,
  );
  R.lathe(
    [0.48, BY + 0.5, 0],
    Y,
    [
      [0.1, 0],
      [0.085, 0.03],
      [0.055, 0.13],
      [0.02, 0.16],
      [0, 0.17],
    ],
    12,
    3,
  );
  for (const s of [-1, 1]) R.beam([0.48, BY + 0.4, s * 0.12], [0.48, BY + 0.68, s * 0.12], 0.025, 0.025, 1);
  R.beam([0.48, BY + 0.68, -0.12], [0.48, BY + 0.68, 0.12], 0.025, 0.025, 1);
  for (const z of [-0.05, 0.05])
    R.lathe(
      [-0.42, BY + 0.44, z],
      Y,
      [
        [0.03, 0],
        [0.03, 0.12],
        [0.012, 0.15],
        [0, 0.15],
      ],
      7,
      3,
    );
  // cab
  const cx = -1.36,
    ch = 0.45;
  R.box([cx, 0.97, 0.0], [ch, 0.33, 0.61], 12, 0.02);
  for (const s of [-1, 1]) {
    const z = s * 0.595;
    for (const [x, w] of [
      [cx - ch + 0.05, 0.05],
      [cx, 0.035],
      [cx + ch - 0.05, 0.05],
    ])
      R.box([x, 1.55, z], [w, 0.27, 0.018], 12, 0.008);
    R.box([cx, 1.8, z], [ch, 0.05, 0.018], 12, 0.008);
    for (const d of [-0.21, 0.21]) R.box([cx + d, 1.54, z - s * 0.008], [0.17, 0.22, 0.006], 6, 0.002);
    R.box([cx, 1.31, z + s * 0.03], [ch - 0.06, 0.02, 0.045], 5, 0.008);
    R.box([cx, 0.68, s * 0.622], [ch - 0.04, 0.012, 0.006], 3, 0.003);
    R.box([cx, 1.24, s * 0.622], [ch - 0.04, 0.012, 0.006], 3, 0.003);
  }
  for (const s of [-1, 1]) {
    R.box([cx + ch - 0.02, 1.55, s * 0.49], [0.02, 0.29, 0.11], 12, 0.008);
    R.box([cx + ch + 0.002, 1.58, s * 0.47], [0.006, 0.13, 0.065], 6, 0.002);
  }
  R.box([cx + ch - 0.02, 1.79, 0], [0.025, 0.06, 0.595], 12, 0.008);
  roofArc(cx - ch - 0.17, cx + ch + 0.1, 0.68, 1.85, 0.15, 4);
  for (const s of [-1, 1]) gable(cx + s * ch, s, 0.61, 0.68, 1.85, 0.15, 12);
  R.box([cx, 2.05, 0], [0.18, 0.03, 0.15], 4, 0.015);
  R.box([cx - 0.1, 0.62, 0], [0.5, 0.05, 0.6], 1, 0.015);
  // running boards, rails, pipes, steps
  for (const s of [-1, 1]) {
    R.box([0.55, 0.96, s * 0.53], [1.48, 0.018, 0.13], 1, 0.008);
    R.box([0.55, 0.95, s * 0.665], [1.48, 0.032, 0.012], 7, 0.006);
    R.rod([-0.85, BY + 0.3, s * 0.42], [1.95, BY + 0.26, s * 0.4], 0.013, 0.013, 6, 2, false);
    for (let x = -0.7; x < 2; x += 0.52) R.rod([x, BY + 0.24, s * 0.36], [x, BY + 0.29, s * 0.42], 0.011, 0.016, 5, 3, false);
    R.rod([1.5, BY + 0.05, s * 0.43], [1.5, 0.6, s * 0.56], 0.055, 0.055, 9, 1, false);
    R.rod([0.45, 0.86, s * 0.5], [1.1, 0.86, s * 0.5], 0.085, 0.085, 10, 1);
    R.rod([0.47, 0.86, s * 0.5], [0.49, 0.86, s * 0.5], 0.09, 0.09, 10, 3);
    R.rod([1.06, 0.86, s * 0.5], [1.08, 0.86, s * 0.5], 0.09, 0.09, 10, 3); // air tank
    // cylinder + valve chest
    R.rod([1.32, 0.46, s * 0.59], [1.86, 0.46, s * 0.59], 0.165, 0.165, 18, 12);
    for (const x of [1.3, 1.84]) R.rod([x, 0.46, s * 0.59], [x + 0.04, 0.46, s * 0.59], 0.18, 0.18, 18, 2);
    R.rod([1.36, 0.7, s * 0.57], [1.82, 0.7, s * 0.57], 0.09, 0.09, 12, 1);
    R.box([1.58, 0.6, s * 0.52], [0.24, 0.12, 0.12], 1, 0.02);
    R.beam([0.95, 0.53, s * 0.62], [1.32, 0.53, s * 0.62], 0.05, 0.03, 2);
    R.beam([0.95, 0.38, s * 0.62], [1.32, 0.38, s * 0.62], 0.05, 0.03, 2);
    for (const x of [-0.72, 0.1, 0.92]) wheel(x, DR + 0.045, s * 0.44, DR, 11, 0.05, 7);
    wheel(1.78, 0.2, s * 0.42, 0.155, 0);
    wheel(-1.5, 0.27, s * 0.42, 0.225, 8, 0.045, 7);
    const zc = s * 0.565,
      y = DR + 0.045; // side rod, main rod, crank pins
    R.piv = [1, s, -CRANK];
    R.beam([-0.8, y, zc], [1.0, y, zc], 0.03, 0.07, 2, 0.01);
    for (const x of [-0.72, 0.1, 0.92]) {
      R.rod([x, y, zc - 0.03], [x, y, zc + s * 0.045], 0.062, 0.062, 12, 2);
      R.rod([x, y, zc], [x, y, zc + s * 0.06], 0.025, 0.025, 8, 3);
    }
    {
      const z = zc + s * 0.055,
        a = R.n;
      R.beam([0.1, y, z], [1.12, y - 0.015, z], 0.03, 0.06, 2, 0.008);
      const st = 14;
      for (let k = a; k < R.n; k++) {
        const x = R.v[k * st];
        R.v[k * st + 11] = Math.max(0, 1 - (x - 0.1) / 1.02);
      }
    }
    R.piv = [0, s, -CRANK];
    R.box([1.13, 0.455, s * 0.62], [0.06, 0.06, 0.03], 1, 0.01);
    R.rod([1.13, 0.46, s * 0.6], [1.62, 0.46, s * 0.6], 0.02, 0.02, 7, 2, false);
    R.piv = [0, 0, 0];
    for (let k = 0; k < 2; k++) R.box([cx + 0.1, 0.3 + k * 0.2, s * 0.62], [0.11, 0.012, 0.06], 1, 0.005);
    R.beam([cx + 0.0, 0.28, s * 0.62], [cx + 0.0, 0.6, s * 0.62], 0.02, 0.02, 1);
    R.beam([cx + 0.2, 0.28, s * 0.62], [cx + 0.2, 0.6, s * 0.62], 0.02, 0.02, 1);
    R.rod([2.1, 0.46, s * 0.34], [2.27, 0.46, s * 0.34], 0.035, 0.035, 8, 1);
    R.rod([2.27, 0.46, s * 0.34], [2.3, 0.46, s * 0.34], 0.085, 0.085, 14, 2);
    R.beam([1.98, 0.62, s * 0.24], [1.9, BY - 0.25, s * 0.3], 0.03, 0.03, 2);
  }
  R.box([2.08, 0.48, 0], [0.045, 0.11, 0.58], 7, 0.015);
  R.box([1.95, 0.68, 0], [0.16, 0.018, 0.42], 1, 0.006); // buffer beam
  for (let k = -5; k <= 5; k++) {
    const z = k * 0.095;
    R.beam([2.12, 0.38, z * 0.95], [2.5 - Math.abs(k) * 0.05, 0.1, z * 0.72], 0.034, 0.03, 7, 0.006);
  }
  R.beam([2.24, 0.1, -0.42], [2.5, 0.1, 0], 0.035, 0.035, 1);
  R.beam([2.5, 0.1, 0], [2.24, 0.1, 0.42], 0.035, 0.035, 1);
  R.box([1.98, BY + 0.53, 0], [0.1, 0.1, 0.1], 1, 0.02);
  R.lathe(
    [2.06, BY + 0.54, 0],
    X,
    [
      [0.1, 0],
      [0.12, 0.05],
      [0.125, 0.09],
      [0.1, 0.09],
    ],
    16,
    3,
  );
  R.lathe(
    [2.13, BY + 0.54, 0],
    X,
    [
      [0.1, 0],
      [0.06, 0.02],
      [0, 0.028],
    ],
    14,
    11,
  );
  R.beam([1.98, BY + 0.38, 0], [1.98, BY + 0.5, 0], 0.08, 0.08, 1);
  R.box([2.08, BY - 0.02, 0], [0.02, 0.02, 0.02], 1);

  /* ---------- Logos: contour-traced solid lettering ---------- */
  const SLOTS = [
    { ar: 108 / 76, w: 1.12 },
    { ar: 1, w: 0.8 },
    { ar: 1, w: 0.88 },
    { ar: 1, w: 0.84 },
    { ar: 1, w: 0.94 },
    { ar: 306 / 168, w: 0.66, car: 6, x: cx, y: 0.96, z: 0.612 },
    { ar: 1, w: 0.6, car: 5, y: 0.95, z: CW + 0.002 },
    { ar: 1, w: 0.6, car: 5, y: 0.95, z: CW + 0.002 },
  ]; // wagon signs, lm on the cab side between its two gold lines, pause, play
  const logoY = (RAIL[0] + RAIL[1]) / 2,
    logoZ = CW + 0.012,
    buildLogos = makeBuildLogos(SLOTS, logoY, logoZ, lerp);

  /* ---------- Vegetation + rock prototypes. Vertex: pos3 nrm3 uv2 k1(0 bark,1 foliage) ao1 ---------- */
  const veg = () => ({
    v: [],
    i: [],
    n: 0,
    vert(p, nn, u, v, k, a) {
      this.v.push(...p, ...nn, u, v, k, a);
      return this.n++;
    },
    quad(a, b, c, d) {
      this.i.push(a, b, c, a, c, d);
    },
  });
  const trunk = (M, r, h, seg = 5) => {
    for (let k = 0; k < seg; k++) {
      const q = [k, k + 1].map((j) => {
        const t = (j / seg) * Math.PI * 2;
        return [Math.cos(t), Math.sin(t)];
      });
      const id = [
        [q[0], 0, 1],
        [q[1], 0, 1],
        [q[1], h, 0.35],
        [q[0], h, 0.35],
      ].map(([c, y, s]) => M.vert([c[0] * r * s, y, c[1] * r * s], [c[0], 0, c[1]], 0.5, 0.5, 0, y ? 0.45 : 0.8));
      M.quad(...id);
    }
  };
  const rnd = W.mkRng(77);
  const conifer = (() => {
    const M = veg();
    trunk(M, 0.045, 0.9);
    const tiers = 8;
    for (let t = 0; t < tiers; t++) {
      const u = t / (tiers - 1),
        y = lerp(0.16, 0.86, u),
        r = lerp(0.34, 0.06, Math.pow(u, 0.86)),
        cnt = t < 5 ? 7 : 5,
        off = rnd() * 6.28;
      for (let b = 0; b < cnt; b++) {
        const a = off + (b / cnt) * Math.PI * 2 + (rnd() - 0.5) * 0.3,
          c = Math.cos(a),
          s = Math.sin(a),
          R0 = r * (0.86 + rnd() * 0.32),
          dr = 0.085 + r * 0.26,
          w = R0 * 0.62,
          up = 0.075 + r * 0.05,
          nn = (l) => nrm([c * 1.15 * l, 0.62, s * 1.15 * l]);
        const P = (d, l, yy) => [c * d - s * l, yy, s * d + c * l],
          m1 = R0 * 0.55;
        const A = M.vert(P(0, -w * 0.4, y + up), nn(0.3), 0, 0.02, 1, 0.16),
          B = M.vert(P(0, w * 0.4, y + up), nn(0.3), 0.5, 0.02, 1, 0.16),
          C = M.vert(P(m1, w * 0.62, y + up * 0.35), nn(0.8), 0.5, 0.55, 1, 0.58),
          D = M.vert(P(m1, -w * 0.62, y + up * 0.35), nn(0.8), 0, 0.55, 1, 0.58),
          E = M.vert(P(R0, -w * 0.5, y - dr), nn(1.2), 0, 0.99, 1, 1),
          F = M.vert(P(R0, w * 0.5, y - dr), nn(1.2), 0.5, 0.99, 1, 1);
        M.quad(A, B, C, D);
        M.quad(D, C, F, E);
      }
    }
    for (let k = 0; k < 2; k++) {
      const a = (k * Math.PI) / 2 + 0.4,
        c = Math.cos(a) * 0.055,
        s = Math.sin(a) * 0.055;
      M.quad(
        M.vert([-c, 0.84, -s], [0, 1, 0], 0, 0.95, 1, 0.9),
        M.vert([c, 0.84, s], [0, 1, 0], 0.5, 0.95, 1, 0.9),
        M.vert([c * 0.2, 1.06, s * 0.2], [0, 1, 0], 0.32, 0.05, 1, 1),
        M.vert([-c * 0.2, 1.06, -s * 0.2], [0, 1, 0], 0.18, 0.05, 1, 1),
      );
    }
    return M;
  })();
  const leafy = (blobs, cards, size, hTrunk) => {
    const M = veg();
    if (hTrunk) trunk(M, 0.05, hTrunk);
    const tot = blobs.reduce((a, b) => a + b[3] ** 2, 0);
    for (const [bx, by, bz, br] of blobs) {
      const cnt = Math.round((cards * br * br) / tot);
      for (let k = 0; k < cnt; k++) {
        const f = (k + 0.5) / cnt,
          ph = Math.acos(1 - 1.86 * f),
          th = k * 2.39996 + rnd() * 0.5,
          d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)],
          rr = br * (0.82 + rnd() * 0.24),
          c = [bx + d[0] * rr, by + d[1] * rr * 0.86, bz + d[2] * rr];
        const face = nrm(add(d, [(rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9])),
          sp = rnd() * 6.28,
          u0 = nrm(cross(face, Math.abs(face[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
          v0 = cross(face, u0),
          sz = size * (0.8 + rnd() * 0.5),
          U = add(mul(u0, Math.cos(sp) * sz), mul(v0, Math.sin(sp) * sz)),
          V0 = add(mul(u0, -Math.sin(sp) * sz), mul(v0, Math.cos(sp) * sz)),
          nn = nrm(add(d, [0, 0.25, 0])),
          ao = lerp(0.42, 1, sstep(-0.75, 0.6, d[1] + (c[1] - 0.6) * 0.5));
        const q = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => M.vert(add(c, add(mul(U, a), mul(V0, b))), nn, 0.5 + (a + 1) / 4, (b + 1) / 2, 1, ao));
        M.quad(...q);
      }
    }
    return M;
  };
  const CROWN = [
      [0, 0.72, 0, 0.33],
      [0.22, 0.58, 0.08, 0.23],
      [-0.2, 0.6, 0.12, 0.24],
      [0.02, 0.56, -0.23, 0.24],
      [0.03, 0.95, 0.02, 0.2],
    ],
    broad = leafy(CROWN, 84, 0.135, 0.55);
  {
    // limbs and twigs inside the crown: hidden in leaf, the whole tree in winter
    const limb = (a, b, r0, r1) => {
      const ax = nrm(sub(b, a)),
        u = nrm(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
        v = cross(ax, u);
      for (let k = 0; k < 3; k++) {
        const n = [k, k + 1].map((j) => {
          const t = (j / 3) * Math.PI * 2;
          return add(mul(u, Math.cos(t)), mul(v, Math.sin(t)));
        });
        broad.quad(
          broad.vert(add(a, mul(n[0], r0)), n[0], 0.5, 0.5, 0, 0.6),
          broad.vert(add(a, mul(n[1], r0)), n[1], 0.5, 0.5, 0, 0.6),
          broad.vert(add(b, mul(n[1], r1)), n[1], 0.5, 0.5, 0, 0.95),
          broad.vert(add(b, mul(n[0], r1)), n[0], 0.5, 0.5, 0, 0.95),
        );
      }
    };
    CROWN.forEach(([x, y, z, r], i) => {
      const a = [0, 0.3 + i * 0.05, 0],
        m = [x * 0.75, y - r * 0.25, z * 0.75];
      limb(a, m, 0.024, 0.014);
      for (let k = 0; k < 4; k++) {
        const t = (k + i * 0.4) * 1.571,
          e = rnd() * 0.7 + 0.25;
        limb(m, [x + Math.cos(t) * r * 0.9, y + r * (e * 0.95 - 0.1), z + Math.sin(t) * r * 0.9], 0.012, 0.004);
      }
    });
  }
  const shrub = leafy(
    [
      [0, 0.13, 0, 0.2],
      [0.17, 0.09, 0.05, 0.13],
      [-0.13, 0.1, -0.08, 0.14],
    ],
    20,
    0.105,
    0,
  );
  const rock = (() => {
    const M = veg(),
      t = (1 + Math.sqrt(5)) / 2;
    let P = [
        [-1, t, 0],
        [1, t, 0],
        [-1, -t, 0],
        [1, -t, 0],
        [0, -1, t],
        [0, 1, t],
        [0, -1, -t],
        [0, 1, -t],
        [t, 0, -1],
        [t, 0, 1],
        [-t, 0, -1],
        [-t, 0, 1],
      ].map(nrm),
      F = [
        [0, 11, 5],
        [0, 5, 1],
        [0, 1, 7],
        [0, 7, 10],
        [0, 10, 11],
        [1, 5, 9],
        [5, 11, 4],
        [11, 10, 2],
        [10, 7, 6],
        [7, 1, 8],
        [3, 9, 4],
        [3, 4, 2],
        [3, 2, 6],
        [3, 6, 8],
        [3, 8, 9],
        [4, 9, 5],
        [2, 4, 11],
        [6, 2, 10],
        [8, 6, 7],
        [9, 8, 1],
      ];
    const out = [];
    for (const f of F) {
      const [a, b, c] = f.map((i) => P[i]),
        ab = nrm(add(a, b)),
        bc = nrm(add(b, c)),
        ca = nrm(add(c, a));
      out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    const dis = (p) => {
      const planes = [
        [1, 0.3, 0.2, 0.78],
        [-0.6, 0.7, 0.3, 0.74],
        [0.2, -0.2, 1, 0.8],
        [-0.3, 0.5, -1, 0.72],
        [0.4, 1, -0.1, 0.7],
        [-1, -0.1, 0.5, 0.82],
      ];
      let k = 1;
      for (const [x, y, z, d] of planes) {
        const l = Math.hypot(x, y, z),
          q = (p[0] * x + p[1] * y + p[2] * z) / l;
        if (q > d) k = Math.min(k, d / q);
      }
      return [p[0] * k, p[1] * k * 0.78, p[2] * k];
    };
    for (const f of out) {
      const q = f.map(dis),
        nn = nrm(cross(sub(q[1], q[0]), sub(q[2], q[0]))),
        id = q.map((p) => M.vert(p, nn, p[0], p[2], 2, 0.6 + (0.4 * (p[1] + 0.8)) / 1.6));
      M.i.push(...id);
    }
    return M;
  })();

  // Natural sea arch off the east headland: noisy swept tube, unique silhouette from every side
  const arch = (() => {
    const M = veg(),
      A = [24.6, -1.6, 9.2],
      ax = nrm([0.78, 0, 0.62]),
      S = 90,
      Q = 44,
      ring = [];
    for (let i = 0; i <= S; i++) {
      const u = i / S,
        t = u * Math.PI,
        c = add(A, add(mul(ax, -Math.cos(t) * 2.7 + 0.3), [0, Math.pow(Math.sin(t), 0.8) * 5.0, 0])),
        tg = nrm(add(mul(ax, Math.sin(t) * 2.7), [0, Math.cos(t) * 5, 0])),
        sd = [-ax[2], 0, ax[0]],
        up = nrm(cross(sd, tg)),
        rad = lerp(0.95, 1.65, Math.pow(Math.abs(u - 0.5) * 2, 2.2)) * (u < 0.5 ? 1.12 : 0.86);
      ring.push(
        Array.from({ length: Q + 1 }, (_, k) => {
          const a = ((k % Q) / Q) * Math.PI * 2,
            n0 = add(mul(sd, Math.cos(a) * 0.88), mul(up, Math.sin(a))),
            p = add(c, mul(n0, rad));
          const d =
            W.fbm(p[0] * 0.9 + p[1] * 0.4, p[2] * 0.9 + p[1] * 0.75, 4) * 0.75 + Math.sin(p[1] * 4.2 + W.noise(p[0], p[2]) * 2) * 0.055;
          return add(p, mul(n0, d));
        }),
      );
    }
    for (let i = 0; i < S; i++)
      for (let k = 0; k < Q; k++) {
        const a = ring[i][k],
          b = ring[i][k + 1],
          c = ring[i + 1][k + 1],
          d = ring[i + 1][k];
        const nAt = (ii, kk) => {
            const i0 = Math.max(0, ii - 1),
              i1 = Math.min(S, ii + 1),
              k0 = (kk + Q - 1) % Q,
              k1 = (kk + 1) % Q;
            return nrm(cross(sub(ring[i1][kk % Q], ring[i0][kk % Q]), sub(ring[ii][k1], ring[ii][k0])));
          },
          id = [
            [a, i, k],
            [b, i, k + 1],
            [c, i + 1, k + 1],
            [d, i + 1, k],
          ].map(([p, ii, kk]) => {
            const q = nAt(ii, kk);
            return M.vert(p, q, p[0], p[2], 2, lerp(0.5, 1, sstep(-0.7, 0.5, q[1])));
          });
        M.quad(id[0], id[3], id[2], id[1]);
      }
    return M;
  })();

  const land = createLandmarks(Kit, W, { add, mul, lerp }),
    finds = createFinds(Kit, W, opts && opts.only ? { only: opts.only } : null);
  for (const f of finds.list) {
    land.mats.push(f.mat);
    land.boxes.push(f.box);
  } // each find is picked and measured like a landmark

  const fin = (M) => ({ v: new Float32Array(M.v), i: new Uint32Array(M.i) });
  // A gull from above: a slim body, then each wing in seven lengths so it can bend as it beats
  const birdV = (() => {
    const V = [],
      tri = (...p) => p.forEach((q) => V.push(...q)),
      wing = (u, e) => [
        [e * (0.03 + u * 0.8), 0, 0.115 + 0.1 * Math.sin(Math.min(1, u * 1.7) * 1.57) - 0.4 * Math.max(0, u - 0.42) ** 1.25],
        [
          e * (0.03 + u * 0.8),
          0,
          0.115 + 0.1 * Math.sin(Math.min(1, u * 1.7) * 1.57) - 0.4 * Math.max(0, u - 0.42) ** 1.25 - 0.235 * (1 - u) ** 0.62,
        ],
      ];
    const body = [
      [0.36, 0.0],
      [0.31, 0.03],
      [0.2, 0.048],
      [0.02, 0.055],
      [-0.16, 0.03],
      [-0.22, 0.04],
      [-0.33, 0.075],
    ];
    for (let i = 0; i < 6; i++) {
      const [a, w] = body[i],
        [b, q] = body[i + 1];
      tri([-w, 0, a], [w, 0, a], [q, 0, b], [-w, 0, a], [q, 0, b], [-q, 0, b]);
    }
    for (const e of [-1, 1])
      for (let i = 0; i < 7; i++) {
        const [a, b] = wing(i / 7, e),
          [c, d] = wing((i + 1) / 7, e);
        tri(a, b, c, c, b, d);
      }
    return new Float32Array(V);
  })();
  return {
    fixed: fin(K),
    land: { ...land, ...fin(land.kit) },
    finds,
    train: fin(R),
    lm,
    piers,
    portals,
    lamps,
    conifer: fin(conifer),
    broad: fin(broad),
    shrub: fin(shrub),
    rock: fin(rock),
    arch: fin(arch),
    buildLogos,
    SLOTS,
    logoY,
    logoZ,
    birdV,
    LM_BASE,
    BORE: { w: BW, spr: SPR, cr: CR },
    stack: [1.72, BY + 0.9, 0],
    whistle: [-0.42, BY + 0.62, 0],
    lamp: [2.15, BY + 0.54, 0],
    DR,
    WR,
  };
}
