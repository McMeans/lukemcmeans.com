/* Island world: pure geometry data, no GL.
   Irregular eroded island, spline railway, scatter. South (+Z) faces the hero camera. */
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

export function createWorld(pre) {
  // pre: finished arrays from the worker, which skips every heavy stage
  const N = WORLD_CONST.N,
    SIZE = WORLD_CONST.SIZE,
    HALF = WORLD_CONST.HALF,
    CELL = SIZE / (N - 1);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const smin = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  };
  const smax = (a, b, k) => -smin(-a, -b, k);

  // --- Gradient noise ---
  const perm = new Uint8Array(512),
    gx = new Float32Array(256),
    gz = new Float32Array(256);
  {
    const r = mkRng(90210);
    const p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    for (let i = 0; i < 256; i++) {
      const a = r() * Math.PI * 2;
      gx[i] = Math.cos(a);
      gz[i] = Math.sin(a);
    }
  }
  const noise = (x, z) => {
    const xi = Math.floor(x),
      zi = Math.floor(z),
      xf = x - xi,
      zf = z - zi,
      u = xf * xf * xf * (xf * (xf * 6 - 15) + 10),
      v = zf * zf * zf * (zf * (zf * 6 - 15) + 10),
      X = xi & 255,
      Z = zi & 255,
      pX = perm[X],
      pX1 = perm[X + 1],
      a = perm[pX + Z],
      b = perm[pX1 + Z],
      c = perm[pX + Z + 1],
      d = perm[pX1 + Z + 1],
      xf1 = xf - 1,
      zf1 = zf - 1,
      n0 = gx[a] * xf + gz[a] * zf,
      n1 = gx[b] * xf1 + gz[b] * zf,
      n2 = gx[c] * xf + gz[c] * zf1,
      n3 = gx[d] * xf1 + gz[d] * zf1,
      l0 = n0 + (n1 - n0) * u;
    return 1.5 * (l0 + (n2 + (n3 - n2) * u - l0) * v);
  };
  const fbm = (x, z, o) => {
    let s = 0,
      a = 0.5;
    for (let i = 0; i < o; i++) {
      s += a * noise(x, z);
      x = x * 2.03 + 17.1;
      z = z * 2.03 - 9.4;
      a *= 0.5;
    }
    return s;
  };
  const ridged = (x, z, o) => {
    let s = 0,
      a = 0.5,
      w = 1;
    for (let i = 0; i < o; i++) {
      let n = 1 - Math.abs(noise(x, z)) * 1.5;
      n = Math.max(0, n);
      n *= n * w;
      w = clamp(n * 1.6);
      s += n * a;
      x = x * 2.07 + 5.3;
      z = z * 2.07 + 11.9;
      a *= 0.5;
    }
    return s;
  };

  // --- Railway: closed centripetal-ish Catmull-Rom, deliberately not a ring ---
  const CP = [
    [-17.6, 3.2, 8.6],
    [-12.2, 3.2, 12.4],
    [-5.2, 3.2, 13.0],
    [2.4, 3.2, 10.9],
    [9.0, 3.2, 9.6],
    [14.4, 3.2, 6.9],
    [17.7, 3.3, 1.2],
    [18.9, 3.5, -5.2],
    [17.6, 3.9, -11.6],
    [12.8, 4.4, -16.6],
    [7.4, 4.8, -16.4],
    [2.6, 5.0, -14.9],
    [-2.6, 5.1, -16.2],
    [-7.4, 5.1, -20.2],
    [-13.2, 4.9, -20.4],
    [-17.9, 4.6, -16.6],
    [-19.6, 4.3, -10.6],
    [-17.4, 4.0, -4.6],
    [-18.2, 3.6, 0.6],
    [-20.0, 3.3, 4.6],
  ];
  const DS = 0.1;
  const track = (() => {
    let len, count, pts;
    if (pre && pre.track) {
      ({ len, count, pts } = pre.track);
    } else {
      const fine = [],
        n = CP.length;
      for (let i = 0; i < n; i++) {
        const p0 = CP[(i + n - 1) % n],
          p1 = CP[i],
          p2 = CP[(i + 1) % n],
          p3 = CP[(i + 2) % n];
        for (let k = 0; k < 60; k++) {
          const t = k / 60,
            t2 = t * t,
            t3 = t2 * t;
          fine.push(
            [0, 1, 2].map(
              (c) =>
                0.5 *
                (2 * p1[c] +
                  (p2[c] - p0[c]) * t +
                  (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
                  (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3),
            ),
          );
        }
      }
      // Relax to even out curvature so long stock tracks cleanly
      const m = fine.length,
        fx = new Float64Array(m),
        fy = new Float64Array(m),
        fz = new Float64Array(m),
        px = new Float64Array(m),
        py = new Float64Array(m),
        pz = new Float64Array(m);
      for (let i = 0; i < m; i++) {
        fx[i] = fine[i][0];
        fy[i] = fine[i][1];
        fz[i] = fine[i][2];
      }
      for (let it = 0; it < 260; it++) {
        px.set(fx);
        py.set(fy);
        pz.set(fz);
        for (let i = 0; i < m; i++) {
          const a = (i + m - 4) % m,
            b = (i + 4) % m;
          fx[i] = px[i] * 0.5 + (px[a] + px[b]) * 0.25;
          fy[i] = py[i] * 0.5 + (py[a] + py[b]) * 0.25;
          fz[i] = pz[i] * 0.5 + (pz[a] + pz[b]) * 0.25;
        }
      }
      const cum = new Float64Array(m + 1);
      for (let i = 1; i <= m; i++) {
        const j = i % m;
        cum[i] = cum[i - 1] + Math.hypot(fx[j] - fx[i - 1], fy[j] - fy[i - 1], fz[j] - fz[i - 1]);
      }
      len = cum[m];
      count = Math.round(len / DS);
      pts = new Float32Array(count * 3);
      let j = 0;
      for (let i = 0; i < count; i++) {
        const s = (i / count) * len;
        while (cum[j + 1] < s) j++;
        const t = (s - cum[j]) / (cum[j + 1] - cum[j]),
          k = (j + 1) % m;
        pts[i * 3] = fx[j] + (fx[k] - fx[j]) * t;
        pts[i * 3 + 1] = fy[j] + (fy[k] - fy[j]) * t;
        pts[i * 3 + 2] = fz[j] + (fz[k] - fz[j]) * t;
      }
    }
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
  })();
  const tunnels = [
    { s0: track.nearest(16.3, 4.4), s1: track.nearest(18.6, -7.0) },
    { s0: track.nearest(-18.6, -14.9), s1: track.nearest(-18.9, -7.9) },
  ];
  const inTunnel = (s) => {
    s = ((s % track.len) + track.len) % track.len;
    return tunnels.some((t) => s > t.s0 && s < t.s1);
  };

  // --- Natural island ---
  const LM = { x: -0.6, z: 1.8, top: 3.05 };
  const TARN = { x: 6.3, z: -7.6, y: 4.35, r: 2.6 };
  const FALL = { x: 6.5, z0: -4.75, z1: -3.7 };
  const ell = (x, z, cx, cz, irx, irz, m, c = 1, s = 0) => {
    let dx = x - cx,
      dz = z - cz;
    if (s) {
      const nx = dx * c + dz * s;
      dz = -dx * s + dz * c;
      dx = nx;
    }
    const u = dx * irx,
      v = dz * irz;
    return (Math.sqrt(u * u + v * v) - 1) * m;
  };
  const C12 = Math.cos(0.12),
    S12 = Math.sin(0.12),
    CM4 = Math.cos(-0.4),
    SM4 = Math.sin(-0.4),
    C15 = Math.cos(0.15),
    S15 = Math.sin(0.15),
    C20 = Math.cos(0.2),
    S20 = Math.sin(0.2);
  const coast = (x, z) => {
    const wx = x + fbm(x * 0.11 + 3, z * 0.11, 3) * 5.0,
      wz = z + fbm(x * 0.11 - 8, z * 0.11 + 5, 3) * 5.0;
    let d = ell(wx, wz, -6, -8.5, 1 / 17.5, 1 / 13, 13);
    d = smin(d, ell(wx, wz, 18.5, -2.5, 1 / 7.0, 1 / 13.5, 7.0, C12, S12), 4);
    d = smin(d, ell(wx, wz, -19, 6, 1 / 6.5, 1 / 8.0, 6.5, CM4, SM4), 3);
    d = smin(d, ell(wx, wz, 11, -16.5, 1 / 9, 1 / 5.5, 5.5), 3);
    d = smin(d, ell(wx, wz, -13, -20.5, 1 / 10, 1 / 5.5, 5.5, C15, S15), 3);
    d = smax(d, -ell(wx, wz, 0.4, 8.0, 1 / 13.0, 1 / 12.2, 12.2), 2.2); // south cove
    d = smax(d, -ell(wx, wz, 3.4, -24, 1 / 5.6, 1 / 11.0, 5.6, C12, -S12), 1.6); // north fjord
    d = smax(d, -ell(wx, wz, -25, -3.0, 1 / 6.4, 1 / 4.0, 4.0, C20, S20), 1.8); // west bay
    if (d > 9.4) return d; // far open sea: deep is already capped at 4.2 regardless of ±0.95 fine coast noise
    return d + fbm(x * 0.42, z * 0.42, 3) * 0.95;
  };
  const RIDGES = [
    {
      w: 11.0,
      p: [
        [-16, -13.5, 6.4],
        [-9.4, -10.4, 15.6],
        [-3.4, -11.8, 10.4],
        [3.0, -10.6, 6.8],
        [10.6, -11.4, 9.0],
        [15.8, -9.0, 5.6],
      ],
    },
    {
      w: 6.8,
      p: [
        [-16.4, -15.2, 6.2],
        [-19.0, -11.4, 9.0],
        [-17.4, -8.0, 6.6],
      ],
    },
    {
      w: 6.8,
      p: [
        [-9.2, -10.0, 14.0],
        [-12.6, -4.2, 8.2],
        [-15.0, 1.8, 4.8],
      ],
    },
    {
      w: 5.0,
      p: [
        [-9.2, -10.0, 13.0],
        [-9.6, -17.0, 5.2],
      ],
    },
    {
      w: 6.4,
      p: [
        [-9.2, -10.0, 13.6],
        [-5.0, -5.6, 5.6],
      ],
    },
    {
      w: 6.4,
      p: [
        [17.0, -8.0, 5.6],
        [20.0, -2.4, 9.4],
        [20.6, 4.4, 5.4],
      ],
    },
  ];
  const RIDGE_SEGS = [];
  for (const R of RIDGES)
    for (let i = 0; i < R.p.length - 1; i++) {
      const a = R.p[i],
        b = R.p[i + 1],
        ex = b[0] - a[0],
        ez = b[1] - a[1];
      RIDGE_SEGS.push([a[0], a[1], ex, ez, 1 / (ex * ex + ez * ez), a[2], b[2] - a[2], 1 / R.w]);
    }
  const natural = (x, z) => {
    const d = coast(x, z),
      inland = -d;
    if (d > 0) {
      // sea bed: a shelf, then dunes and low reefs that flatten out towards the open sea
      const deep =
          d > 8.4
            ? 4.2
            : Math.min(
                4.2,
                d *
                  lerp(
                    0.5,
                    1.5,
                    clamp(
                      0.42 +
                        0.95 * noise(x * 0.09 + 2.2, z * 0.09 - 4.0) +
                        0.35 * sstep(8, 18, x) -
                        0.75 * Math.exp(-((x + 13) ** 2 + (z - 5) ** 2) / 26),
                    ),
                  ),
              ),
        edge = 1 - sstep(29, 37, Math.max(Math.abs(x), Math.abs(z)));
      if (edge <= 0 || deep <= 0.7) return Math.min(-deep, -Math.min(0.55, deep)) - 0.04;
      const relief = fbm(x * 0.2 + 17, z * 0.2, 3) * 1.5 + Math.max(0, ridged(x * 0.17 + 5, z * 0.17 + 9, 3) - 0.6) * 2.6;
      return Math.min(-deep + relief * sstep(0.7, 2.6, deep) * edge, -Math.min(0.55, deep)) - 0.04;
    }
    const cliff = clamp(
      0.42 + 0.95 * noise(x * 0.09 + 2.2, z * 0.09 - 4.0) + 0.35 * sstep(8, 18, x) - 0.75 * Math.exp(-((x + 13) ** 2 + (z - 5) ** 2) / 26),
    );
    let h = lerp(0.42 * Math.pow(inland, 0.92), 2.9 * sstep(0, 1.5, inland) + 0.1 * inland, cliff);
    h = Math.min(h, 3.6 + 0.05 * inland);
    const wx = x + fbm(x * 0.17 + 40, z * 0.17, 3) * 3.4,
      wz = z + fbm(x * 0.17, z * 0.17 + 60, 3) * 3.4;
    let m = 0;
    for (let s = 0; s < RIDGE_SEGS.length; s++) {
      const S = RIDGE_SEGS[s],
        t = clamp(((wx - S[0]) * S[2] + (wz - S[1]) * S[3]) * S[4]),
        dx = wx - S[0] - S[2] * t,
        dz = wz - S[1] - S[3] * t,
        k = 1 - Math.sqrt(dx * dx + dz * dz) * S[7];
      if (k > 0 || m < 1.1) m = smax(m, k > 0 ? (S[5] + S[6] * t) * Math.pow(k, 1.22) : 0, 1.1);
    }
    const rg = ridged(x * 0.15 + 7, z * 0.15 - 3, 5);
    m *= 0.8 + 0.4 * rg;
    const k = sstep(0.0, 4.6, inland);
    h = lerp(h, Math.max(h, h * 0.55 + m), k) + fbm(x * 0.33, z * 0.33, 4) * 0.85 * sstep(0.4, 3, inland);
    return h;
  };
  const H = new Float32Array(N * N);
  const X = (i) => -HALF + i * CELL;
  if (pre) H.set(pre.H);
  else for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = natural(X(i), X(j));

  // --- Hydraulic erosion: carves gullies and fans so slopes stop reading as smooth mounds ---
  if (!pre)
    (() => {
      const rng = mkRng(4711),
        wOffArr = [],
        wWtArr = [],
        R = 2;
      let sum = 0;
      for (let y = -R; y <= R; y++)
        for (let x = -R; x <= R; x++) {
          const w = Math.max(0, R + 0.5 - Math.hypot(x, y));
          if (w > 0) {
            wOffArr.push(y * N + x);
            wWtArr.push(w);
            sum += w;
          }
        }
      const wLen = wOffArr.length,
        wOff = Int32Array.from(wOffArr),
        wWt = Float64Array.from(wWtArr, (v) => v / sum);
      for (let n = 0; n < 52000; n++) {
        let px = (0.1 + rng() * 0.8) * (N - 1),
          pz = (0.1 + rng() * 0.8) * (N - 1);
        let i0 = (pz | 0) * N + (px | 0);
        if (H[i0] < 1.2) continue;
        let dx = 0,
          dz = 0,
          v = 1,
          water = 1,
          sed = 0;
        for (let life = 0; life < 34; life++) {
          const xi = px | 0,
            zi = pz | 0,
            u = px - xi,
            w = pz - zi,
            id = zi * N + xi;
          const a = H[id],
            b = H[id + 1],
            c = H[id + N],
            d = H[id + N + 1];
          const gxx = (b - a) * (1 - w) + (d - c) * w,
            gzz = (c - a) * (1 - u) + (d - b) * u;
          const h0 = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + d * u * w;
          dx = dx * 0.08 - gxx * 0.92;
          dz = dz * 0.08 - gzz * 0.92;
          const l = Math.sqrt(dx * dx + dz * dz);
          if (l < 1e-6) break;
          dx /= l;
          dz /= l;
          px += dx;
          pz += dz;
          if (px < 4 || pz < 4 || px > N - 6 || pz > N - 6) break;
          const xj = px | 0,
            zj = pz | 0,
            u2 = px - xj,
            w2 = pz - zj,
            jd = zj * N + xj;
          const h1 = H[jd] * (1 - u2) * (1 - w2) + H[jd + 1] * u2 * (1 - w2) + H[jd + N] * (1 - u2) * w2 + H[jd + N + 1] * u2 * w2;
          const dh = h1 - h0,
            cap = Math.max((-dh / CELL) * 0.17, 0.008) * v * water * 0.9;
          if (sed > cap || dh > 0) {
            const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.28;
            sed -= dep;
            H[id] += dep * (1 - u) * (1 - w);
            H[id + 1] += dep * u * (1 - w);
            H[id + N] += dep * (1 - u) * w;
            H[id + N + 1] += dep * u * w;
          } else {
            const er = Math.min((cap - sed) * 0.26, -dh);
            for (let k = 0; k < wLen; k++) H[id + wOff[k]] -= er * wWt[k];
            sed += er;
          }
          v = Math.sqrt(Math.max(0, v * v - dh * 9));
          water *= 0.985;
          if (h1 < 0) break;
        }
      }
    })();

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

  // --- Hand-placed features: tarn basin, plunge pool, monument islet, sea stacks ---
  const STACKS = [
    [-27.5, 11.5, 1.5, 4.9],
    [-25.3, 14.2, 0.95, 2.5],
    [28.6, 8.6, 1.25, 3.4],
    [-29.5, -13, 1.6, 4.6],
    [-27.6, -16.2, 0.9, 2.2],
    [20.5, -24.2, 1.5, 4.2],
    [23.2, -22.0, 0.9, 2.1],
    [-9.6, 17.8, 0.7, 0.75],
    [12.2, 15.8, 0.9, 0.95],
  ];
  const tarnD = (x, z) => {
    const dx = (x - TARN.x) / 1.25,
      dz = z - TARN.z;
    return Math.sqrt(dx * dx + dz * dz) + noise(x * 0.42 + 2, z * 0.42) * 0.95 + noise(x * 1.25, z * 1.25 + 7) * 0.28;
  };
  const gBox = (v) => clamp(Math.floor((v + HALF) / CELL), 0, N - 1);
  if (!pre) {
    // Tarn basin
    for (let j = gBox(TARN.z - 8.5), j1 = Math.min(N - 1, gBox(TARN.z + 8.5) + 1); j <= j1; j++) {
      const z = X(j);
      if (Math.abs(z - TARN.z) >= 8.5) continue;
      for (let i = gBox(TARN.x - 10.5), i1 = Math.min(N - 1, gBox(TARN.x + 10.5) + 1); i <= i1; i++) {
        const x = X(i);
        if (Math.abs(x - TARN.x) >= 10.5) continue;
        const td = tarnD(x, z);
        if (td < TARN.r + 2.6) {
          const id = j * N + i;
          let h = lerp(H[id], Math.max(H[id], TARN.y + 0.4), 1 - sstep(TARN.r + 0.6, TARN.r + 2.6, td));
          const bowl = 0.42 * sstep(TARN.r + 0.1, TARN.r - 0.35, td) + 1.75 * sstep(TARN.r - 0.5, TARN.r - 1.9, td); // shallow ledge, then a deep middle
          if (td < TARN.r + 0.35)
            h = lerp(TARN.y + 0.02 - bowl + noise(x * 1.1, z * 1.1) * 0.12, h, sstep(TARN.r - 0.1, TARN.r + 0.35, td));
          H[id] = h;
        }
      }
    }
    // Waterfall spill notch and plunge pool
    for (let j = gBox(TARN.z), j1 = Math.min(N - 1, gBox(1) + 1); j <= j1; j++) {
      const z = X(j);
      if (z <= TARN.z || z >= 1) continue;
      const zWob = noise(z * 0.9, 3) * 0.35;
      for (let i = gBox(FALL.x - 4.2), i1 = Math.min(N - 1, gBox(FALL.x + 4.2) + 1); i <= i1; i++) {
        const x = X(i);
        if (Math.abs(x - FALL.x) >= 4.2) continue;
        const fx = Math.abs(x - FALL.x + zWob);
        if (fx < 3.4) {
          const id = j * N + i;
          let h = H[id];
          // spill notch, then a sheer drop into the pool
          const dam = (1 - sstep(0.3, 0.8, Math.abs(z + 5.2))) * sstep(0.55, 0.95, fx) * (1 - sstep(2.6, 3.4, fx)); // rock lip that holds the lake in
          h = Math.max(h, lerp(h, TARN.y + 0.3 + noise(x * 1.4, z * 1.4) * 0.3, dam));
          const notch = 1 - sstep(0.45, 0.9, fx);
          if (z < FALL.z0) h = lerp(h, Math.min(h, TARN.y - 0.24), notch * sstep(-6.3, -5.6, z));
          const drop = sstep(FALL.z0 - 0.05, FALL.z0 + 0.75, z),
            wide = 1 - sstep(1.5, 3.3, fx);
          H[id] = lerp(h, Math.min(h, -1.0), drop * wide * (1 - sstep(-1.6, 1, z)));
        }
      }
    }
    // Monument islet
    for (let j = gBox(LM.z - 9), j1 = Math.min(N - 1, gBox(LM.z + 9) + 1); j <= j1; j++) {
      const z = X(j);
      if (Math.abs(z - LM.z) >= 9) continue;
      for (let i = gBox(LM.x - 15), i1 = Math.min(N - 1, gBox(LM.x + 15) + 1); i <= i1; i++) {
        const x = X(i);
        if (Math.abs(x - LM.x) >= 15) continue;
        const ia = Math.atan2((z - LM.z) * 1.7, x - LM.x),
          wob = noise(Math.cos(ia) * 1.7 + 9, Math.sin(ia) * 1.7) * 0.9 + noise(x * 0.8, z * 0.8) * 0.45;
        const idx = (x - LM.x) / 2.25,
          idz = z - LM.z,
          ir = Math.sqrt(idx * idx + idz * idz) + wob * 0.42;
        if (ir < 5) {
          const id = j * N + i;
          const top = LM.top + noise(x * 0.7 + 4, z * 0.7) * 0.22 * sstep(1.4, 2.4, ir);
          const step = ir < 2.75 ? top : lerp(top, -2.6, sstep(2.7, 4.1, ir) * 0.72 + sstep(2.7, 3.05, ir) * 0.28);
          let h = Math.max(H[id], step + noise(x * 1.5, z * 1.5) * 0.24 * sstep(2.4, 3, ir));
          const pd = Math.max(Math.abs(x - LM.x) - 5.75, Math.abs(z - LM.z) - 1.8) + wob * 0.3; // solid footing under the podium
          if (pd < 1.3) h = Math.max(h, lerp(LM.top, -2.6, sstep(0.05, 1.3, pd)));
          H[id] = h;
        }
      }
    }
    // Sea stacks (bounded to each stack's radius instead of scanning the full 433x433 grid 9 times)
    for (let k = 0; k < STACKS.length; k++) {
      const S = STACKS[k],
        sx = S[0],
        sz = S[1],
        sr = S[2],
        sh = S[3],
        lim = sr * 3.3;
      for (let j = gBox(sz - lim), j1 = Math.min(N - 1, gBox(sz + lim) + 1); j <= j1; j++) {
        const z = X(j),
          dz = z - sz;
        if (Math.abs(dz) >= lim) continue;
        for (let i = gBox(sx - lim), i1 = Math.min(N - 1, gBox(sx + lim) + 1); i <= i1; i++) {
          const x = X(i),
            dx = x - sx;
          if (Math.abs(dx) >= lim) continue;
          const q = Math.sqrt(dx * dx + dz * dz) / (sr * (1 + 0.32 * noise(x * 0.9 + sx, z * 0.9)));
          if (q < 2.2) {
            const id = j * N + i;
            H[id] = Math.max(H[id], lerp(sh + noise(x * 1.9, z * 1.9) * 0.7, -3, Math.pow(sstep(0.25, 1.75, q), 0.8)));
          }
        }
      }
    }
  }

  // --- Conform land to the railway: benches, cuttings, spans, tunnel cover ---
  const nS = track.count,
    rawAt = new Float32Array(nS),
    kind = new Uint8Array(nS); // 0 bench, 1 span, 2 tunnel
  for (let i = 0; i < nS; i++) {
    const x = track.pts[i * 3],
      y = track.pts[i * 3 + 1],
      z = track.pts[i * 3 + 2];
    if (pre) {
      kind[i] = pre.kind[i];
      continue;
    }
    rawAt[i] = sample(H, x, z);
    kind[i] = inTunnel(i * track.ds) ? 2 : rawAt[i] < y - 2.3 ? 1 : 0;
  }
  const closeGaps = (val, maxLen) => {
    // absorb runs shorter than maxLen into their neighbours
    for (let i = 0; i < nS; i++)
      if (kind[i] === val && kind[(i + nS - 1) % nS] !== val) {
        let n = 0;
        while (n < nS && kind[(i + n) % nS] === val) n++;
        if (n * track.ds < maxLen) {
          const to = kind[(i + nS - 1) % nS] === 2 ? kind[(i + n) % nS] : kind[(i + nS - 1) % nS];
          for (let k = 0; k < n; k++) kind[(i + k) % nS] = to === 2 ? 0 : to;
        }
      }
  };
  if (!pre) {
    closeGaps(0, 2.2);
    closeGaps(1, 2.4);
  }
  const spans = [];
  for (let i = 0; i < nS; i++)
    if (kind[i] === 1 && kind[(i + nS - 1) % nS] !== 1) {
      let n = 0;
      while (kind[(i + n) % nS] === 1) n++;
      const s0 = i * track.ds - 0.5,
        s1 = (i + n) * track.ds + 0.5,
        mid = track.pos((s0 + s1) / 2);
      spans.push({ s0, s1, stone: mid[2] > 4 });
    }
  const nearD = pre ? pre.nearD : new Float32Array(N * N).fill(99),
    nearI = new Int32Array(N * N).fill(-1);
  if (!pre) {
    const nearD2 = new Float32Array(N * N).fill(49.001),
      invCell = 1 / CELL;
    for (let i = 0; i < nS; i += 2) {
      const x = track.pts[i * 3],
        z = track.pts[i * 3 + 2],
        j0 = Math.max(0, Math.ceil((z - 7 + HALF) * invCell)),
        j1 = Math.min(N - 1, Math.floor((z + 7 + HALF) * invCell));
      for (let j = j0; j <= j1; j++) {
        const dz = -HALF + j * CELL - z,
          dz2 = dz * dz,
          rem = 49.001 - dz2;
        if (rem <= 0) continue;
        const dxLim = Math.sqrt(rem),
          k0 = Math.max(0, Math.ceil((x - dxLim + HALF) * invCell)),
          k1 = Math.min(N - 1, Math.floor((x + dxLim + HALF) * invCell)),
          row = j * N;
        let dx = -HALF + k0 * CELL - x;
        for (let k = k0; k <= k1; k++, dx += CELL) {
          const d2 = dx * dx + dz2,
            id = row + k;
          if (d2 < nearD2[id]) {
            nearD2[id] = d2;
            nearI[id] = i;
          }
        }
      }
    }
    const t0s0 = tunnels[0].s0,
      t0s1 = tunnels[0].s1,
      t1s0 = tunnels[1].s0,
      t1s1 = tunnels[1].s1;
    for (let j = 0; j < N; j++) {
      const pz = -HALF + j * CELL,
        row = j * N;
      for (let k = 0; k < N; k++) {
        const id = row + k,
          i = nearI[id];
        if (i < 0) continue;
        const d = Math.sqrt(nearD2[id]);
        nearD[id] = d;
        if (d > 7) continue;
        const rail = track.pts[i * 3 + 1],
          h = H[id];
        if (kind[i] === 0) {
          const tgt = rail - 0.34;
          H[id] = lerp(tgt, h, sstep(1.35, Math.min(4.8, 2.0 + Math.abs(h - tgt) * 0.62), d));
        } else if (kind[i] === 1) H[id] = Math.min(h, lerp(rail - 1.15, h, sstep(1.2, 2.6, d)));
        else {
          const s = i * track.ds,
            deep = Math.max(0, Math.min(s - t0s0, t0s1 - s), Math.min(s - t1s0, t1s1 - s)), // tolerant of rounding at the mouths
            px = -HALF + k * CELL; // hill crowns the bore and shoulders the headwall
          H[id] = Math.max(
            h,
            lerp(
              rail + 3.45 + 1.5 * sstep(0.2, 3.2, deep) + 0.55 * noise(px * 0.8, pz * 0.8),
              h,
              sstep(2.7, 6.8, d + noise(px * 0.5, pz * 0.5) * 1.2),
            ),
          );
        }
      }
    }
  }

  // Craggy ledges on steep ground, kept clear of the railway bed
  if (!pre) {
    const src = H.slice();
    for (let j = 1; j < N - 1; j++)
      for (let i = 1; i < N - 1; i++) {
        const id = j * N + i,
          h = src[id];
        if (h < -1 || (nearD[id] < 1.9 && kind[nearI[id]] !== 2)) continue;
        const sl = Math.hypot(src[id + 1] - src[id - 1], src[id + N] - src[id - N]) / (2 * CELL),
          k = sstep(0.55, 1.3, sl) * sstep(1.9, 3.2, nearD[id]);
        if (k <= 0) continue;
        const x = X(i),
          z = X(j);
        const st = 0.85,
          q = (h + x * 0.2 - z * 0.12 + noise(x * 0.3, z * 0.3) * 0.8) / st,
          f = q - Math.floor(q),
          led = (sstep(0.25, 0.8, f) - f) * st;
        H[id] = h + k * (led * 0.75 + (ridged(x * 0.75, z * 0.75, 3) - 0.45) * 0.55);
      }
  }
  const heightAt = (x, z) => sample(H, x, z);
  const normalAt = (x, z, e = 0.25) => {
    const nx = heightAt(x - e, z) - heightAt(x + e, z),
      nz = heightAt(x, z - e) - heightAt(x, z + e),
      l = Math.hypot(nx, 2 * e, nz);
    return [nx / l, (2 * e) / l, nz / l];
  };
  const normalY = (x, z, e = 0.25) => {
    const nx = heightAt(x - e, z) - heightAt(x + e, z),
      nz = heightAt(x, z - e) - heightAt(x, z + e),
      e2 = 2 * e;
    return e2 / Math.sqrt(nx * nx + e2 * e2 + nz * nz);
  };
  const trackDist = (x, z) => sample(nearD, x, z);

  // --- Scatter ---
  const rng = mkRng(20261229),
    trees = pre ? pre.trees : { con: [], leaf: [], shrub: [], rock: [] };
  const cellR = 0.4,
    hash = new Map();
  const free = (x, z, r) => {
    const a = Math.floor(x / cellR),
      b = Math.floor(z / cellR);
    for (let i = a - 2; i <= a + 2; i++)
      for (let j = b - 2; j <= b + 2; j++) {
        const list = hash.get(i * 4096 + j);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const q = list[k],
            dx = q[0] - x,
            dz = q[1] - z,
            rr = r + q[2];
          if (dx * dx + dz * dz < rr * rr) return false;
        }
      }
    return true;
  };
  const put = (x, z, r) => {
    const k = Math.floor(x / cellR) * 4096 + Math.floor(z / cellR);
    (hash.get(k) || hash.set(k, []).get(k)).push([x, z, r]);
  };
  const covered = (x, z) => {
    const i = nearI[Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)];
    return i >= 0 && kind[i] === 2;
  };
  const portalPts = tunnels.flatMap((t) => [track.pos(t.s0), track.pos(t.s1)]);
  const nearPortal = (x, z) => {
    const r = covered(x, z) ? 1.35 : 2.9,
      r2 = r * r;
    for (let k = 0; k < portalPts.length; k++) {
      const p = portalPts[k],
        dx = p[0] - x,
        dz = p[2] - z;
      if (dx * dx + dz * dz < r2) return true;
    }
    return false;
  };
  if (!pre)
    for (let n = 0; n < 120000; n++) {
      const x = -31 + rng() * 60,
        z = -29 + rng() * 45,
        h = heightAt(x, z);
      if (h < 0.55) continue;
      const nY = normalY(x, z),
        td = trackDist(x, z),
        ilx = (x - LM.x) / 2.25,
        ilz = z - LM.z,
        il = Math.sqrt(ilx * ilx + ilz * ilz),
        tx = (x - TARN.x) / 1.25,
        tz = z - TARN.z,
        tdist = Math.sqrt(tx * tx + tz * tz);
      if (nY < 0.48 || tdist < TARN.r + 0.35 || (h < TARN.y + 0.12 && tdist < TARN.r + 1.4)) continue;
      if (Math.abs(x - FALL.x) < 1.3 && z > TARN.z && z < 0) continue;
      if (td < 1.75 && !covered(x, z)) continue;
      if (nearPortal(x, z)) continue;
      let hitStack = false;
      for (let k = 0; k < STACKS.length; k++) {
        const dx = STACKS[k][0] - x,
          dz = STACKS[k][1] - z;
        if (dx * dx + dz * dz < 6.76) {
          hitStack = true;
          break;
        }
      }
      if (hitStack) continue;
      const wood = fbm(x * 0.13 + 11, z * 0.13 - 6, 3) * 1.9 + sstep(2.5, 6, h) * 0.55 - (1 - nY) * 0.55,
        tall = sstep(12.2, 8.6, h + noise(x * 0.4, z * 0.4) * 1.6);
      const roll = rng();
      if (il < 3.4) {
        if (il > 1.75 && il < 2.7 && roll < 0.16 && free(x, z, 0.2)) {
          trees.shrub.push([x, h, z, 0.55 + rng() * 0.5, rng() * 6.28, rng()]);
          put(x, z, 0.2);
        }
        continue;
      }
      if (roll < clamp(0.16 + wood * 1.7) * tall) {
        const conP = clamp(0.3 + (h - 3.6) * 0.11 + noise(x * 0.21 + 30, z * 0.21) * 0.85),
          isCon = rng() < conP;
        const sc = (isCon ? 1.35 + rng() * 1.05 : 0.95 + rng() * 0.75) * lerp(0.62, 1, tall) * (td < 3 ? 0.78 : 1),
          r = isCon ? 0.088 * sc : 0.17 * sc;
        if (!free(x, z, r)) continue;
        put(x, z, r);
        (isCon ? trees.con : trees.leaf).push([x, h - 0.06, z, sc, rng() * 6.28, rng()]);
      } else if (roll > 0.965 && free(x, z, 0.14)) {
        put(x, z, 0.12);
        trees.shrub.push([x, h, z, 0.4 + rng() * 0.55, rng() * 6.28, rng()]);
      }
    }
  if (!pre)
    for (let n = 0; n < 9000 && trees.rock.length < 620; n++) {
      const x = -33 + rng() * 66,
        z = -31 + rng() * 50,
        h = heightAt(x, z),
        td = trackDist(x, z);
      if (h < -0.7 || h > 11 || td < 1.7) continue;
      const nY = normalY(x, z, 0.5),
        shore = h < 0.7,
        p = shore ? 0.5 : nY > 0.62 && nY < 0.88 ? 0.16 : 0;
      if (rng() > p) continue;
      if (Math.hypot((x - LM.x) / 1.72, z - LM.z) < 2.4 || nearPortal(x, z)) continue;
      trees.rock.push([x, h - 0.05, z, shore ? 0.16 + rng() * rng() * 0.75 : 0.12 + rng() * rng() * 0.5, rng() * 6.28, rng()]);
    }

  if (!pre) {
    // under water and round the lake: boulders, weed beds, the rocks that frame the waterfall
    for (let n = 0, rocks = 0, weed = 0; n < 9000; n++) {
      const x = -31 + rng() * 62,
        z = -30 + rng() * 54,
        h = heightAt(x, z),
        p = rng(),
        s = rng(),
        a = rng() * 6.28,
        q = rng();
      if (h > -0.55 || h < -4) continue;
      const bed = noise(x * 0.3 + 4, z * 0.3) + 0.3;
      if (p < 0.12 && rocks < 230) {
        rocks++;
        trees.rock.push([x, h - 0.08, z, 0.2 + s * s * 0.95, a, q]);
      } else if (bed > 0.25 && h > -3.2 && weed < 420) {
        weed++;
        trees.shrub.push([x, h - 0.03, z, 0.45 + s * 0.7, a, q]);
      }
    }
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * 6.283 + rng() * 0.08;
      let r = 1.6;
      while (r < 4.4 && tarnD(TARN.x + Math.cos(a) * r * 1.25, TARN.z + Math.sin(a) * r) < TARN.r - 0.06 + rng() * 0.14) r += 0.05;
      const x = TARN.x + Math.cos(a) * r * 1.25,
        z = TARN.z + Math.sin(a) * r;
      if ((Math.abs(x - FALL.x) < 0.85 && z > -6.4) || rng() < 0.38) continue;
      trees.rock.push([x, Math.min(heightAt(x, z), TARN.y + 0.1) - 0.05, z, 0.13 + rng() * rng() * 0.42, rng() * 6.28, rng()]);
    }
    for (let k = 0; k < 16; k++) {
      const x = TARN.x + (rng() - 0.5) * 4.4,
        z = TARN.z + (rng() - 0.5) * 3.2;
      trees.rock.push([x, heightAt(x, z) - 0.05, z, 0.14 + rng() * 0.26, rng() * 6.28, rng()]);
    }
    for (const [dx, y, dz, s] of [
      [-0.98, 4.2, -0.2, 0.44],
      [1.0, 4.16, -0.12, 0.5],
      [-1.5, -0.15, 0.95, 0.72],
      [1.55, -0.2, 1.0, 0.62],
      [-0.95, -0.3, 1.5, 0.36],
      [1.05, -0.3, 1.75, 0.3],
      [0.1, -0.42, 0.95, 0.4],
      [-2.2, -0.3, 1.6, 0.46],
      [2.3, -0.25, 1.5, 0.5],
    ])
      trees.rock.push([FALL.x + dx, y, FALL.z0 + dz, s, rng() * 6.28, rng()]);
  }

  // --- Landmark sites. Levelled after the planting so the rest of the island stays exactly as it was ---
  // yaw turns a site's front (+z) towards the viewer. pads: [cx, cz, half x, half z] in the site's own frame.
  const depotS = track.nearest(-16.9, 8.4) - 1.75,
    depotF = track.frame(depotS),
    inward = Math.sign(-depotF.p[0] * -depotF.fz - depotF.p[2] * depotF.fx),
    depotP = track.at(depotS, inward * 2.12, 0);
  const SITES = [
    {
      key: 'rotunda',
      x: 18.9,
      z: -1.9,
      y: 8.3,
      yaw: -0.24,
      scale: 0.67,
      skirt: 1.9,
      clear: 0.7,
      open: [0, 4.6, 1.8, 2.2],
      pads: [
        [0, 0, 3.1, 2.3],
        [0, 2.4, 1.6, 1.5],
      ],
    },
    { key: 'lookout', x: -6.36, z: -11.9, y: 14.1, yaw: 0.12, skirt: 1.25, clear: 0.7, pads: [[0, 0, 1.12, 1.12]] },
    { key: 'light', x: 19.0, z: 8.7, y: 2.45, yaw: -0.3, skirt: 1.5, clear: 1.2, pads: [[0, 0, 0.8, 0.8]] },
    {
      key: 'depot',
      x: depotP[0],
      z: depotP[2],
      y: depotP[1] - 0.45,
      yaw: Math.atan2(inward * depotF.fz, -inward * depotF.fx),
      skirt: 1.1,
      clear: 0.9,
      pads: [[-0.2, -0.1, 2.8, 1.0]],
    },
    {
      key: 'board',
      x: -19.85,
      z: 7.75,
      y: 2.62,
      yaw: -0.36,
      skirt: 1.3,
      clear: 0.8,
      open: [0, 2.4, 1.1, 1.8],
      pads: [[0, 0.1, 0.95, 0.65]],
    },
    { key: 'camp', x: 16.55, z: 8.35, y: 2.3, yaw: -0.25, skirt: 1.7, clear: 0.9, pads: [[0, 0, 1.55, 1.05]] },
    { key: 'patch', x: 20.45, z: 2.35, y: 7.85, yaw: -0.2, skirt: 1.7, clear: 0.7, pads: [[0, 0, 1.25, 0.85]] },
    { key: 'spire', x: -12.15, z: -11.7, y: 14.5, yaw: 0, skirt: 0.75, clear: 0.5, pads: [[0, 0, 0.3, 0.3]] },
    {
      key: 'cinema',
      x: 11.0,
      z: -6.5,
      y: 4.75,
      yaw: -0.06,
      skirt: 1.3,
      clear: 0.55,
      foot: [0, -0.33, 1.72, 1.8],
      open: [0, 2.6, 1.7, 1.2],
      pads: [[0, 0.1, 1.75, 1.45]],
    },
  ];
  // A grassy shoulder that carries the hill down from the Rotunda's steps, past the tunnel mouth, to the lighthouse headland. [x, z, height, half width]
  const SPUR = (() => {
    const P = [
        [18.25, 0.2, 8.3, 1.5],
        [18.35, 1.7, 8.22, 1.5],
        [18.9, 3.1, 7.75, 1.3],
        [19.85, 4.2, 6.85, 1.15],
        [20.65, 5.25, 5.7, 1.1],
        [20.75, 6.35, 4.5, 1.15],
        [20.1, 7.3, 3.45, 1.25],
        [19.3, 8.1, 2.6, 1.3],
      ],
      out = [],
      n = P.length;
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < 8; k++) {
        const [a, b, c, d] = [P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(n - 1, i + 2)]],
          t = k / 8;
        out.push(
          b.map(
            (v, q) =>
              0.5 *
              (2 * v + (c[q] - a[q]) * t + (2 * a[q] - 5 * v + 4 * c[q] - d[q]) * t * t + (3 * v - a[q] - 3 * c[q] + d[q]) * t * t * t),
          ),
        );
      }
    out.push(P[n - 1]);
    return out;
  })();
  const SPUR_SEGS = [];
  for (let i = 0; i < SPUR.length - 1; i++) {
    const a = SPUR[i],
      b = SPUR[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1];
    SPUR_SEGS.push([a[0], a[1], ex, ez, 1 / (ex * ex + ez * ez), a[2], b[2] - a[2], a[3], b[3] - a[3]]);
  }
  const spurAt = (x, z) => {
    // [distance from its spine, height there, nearness 0..1]
    if (x < 14 || x > 25 || z < -3 || z > 12) return [9, 0, 0];
    let best2 = 1e18,
      y = 0,
      hw = 1;
    for (let i = 0; i < SPUR_SEGS.length; i++) {
      const S = SPUR_SEGS[i],
        t = clamp(((x - S[0]) * S[2] + (z - S[1]) * S[3]) * S[4]),
        dx = x - S[0] - S[2] * t,
        dz = z - S[1] - S[3] * t,
        d2 = dx * dx + dz * dz;
      if (d2 < best2) {
        best2 = d2;
        y = S[5] + S[6] * t;
        hw = S[7] + S[8] * t;
      }
    }
    const best = Math.sqrt(best2);
    return [best / hw, y, clamp(1 - best / hw / 1.25) * sstep(0.9, 2.4, z)];
  };
  for (const S of SITES) {
    S._c = Math.cos(S.yaw);
    S._s = Math.sin(S.yaw);
  }
  const siteDist = (S, x, z, pads = S.pads) => {
    const dx = x - S.x,
      dz = z - S.z,
      u = dx * S._c - dz * S._s,
      v = dx * S._s + dz * S._c;
    let best = 1e9;
    for (let k = 0; k < pads.length; k++) {
      const p = pads[k],
        qx = Math.max(0, Math.abs(u - p[0]) - p[2]),
        qz = Math.max(0, Math.abs(v - p[1]) - p[3]),
        d = Math.sqrt(qx * qx + qz * qz);
      if (d < best) best = d;
    }
    return best;
  };
  const gIdx = (v) => clamp(Math.floor((v + HALF) / CELL), 0, N - 1);
  if (!pre) {
    const before = H.slice(),
      s0Pts = tunnels.map((t) => track.pos(t.s0));
    for (let j = gIdx(-3), j1 = gIdx(12) + 1; j <= j1 && j < N; j++)
      for (let i = gIdx(14), i1 = gIdx(25) + 1; i <= i1 && i < N; i++) {
        const x = X(i),
          z = X(j),
          [d, y] = spurAt(x, z);
        if (d >= 3.2) continue;
        const id = j * N + i,
          bed = nearI[id] >= 0 && kind[nearI[id]] !== 2 ? sstep(1.5, 2.6, nearD[id]) : 1;
        let mouth = 1;
        for (let k = 0; k < s0Pts.length; k++) {
          const p = s0Pts[k],
            dx = p[0] - x,
            dz = p[2] - z;
          mouth = Math.min(mouth, sstep(1.5, 2.9, Math.sqrt(dx * dx + dz * dz)));
        }
        const to = y - 0.16 * d * d + fbm(x * 0.55 + 4, z * 0.55, 3) * 0.55 * sstep(0.1, 1.2, d) + noise(x * 1.5, z * 1.5) * 0.07,
          w = (1 - sstep(0.75, 3.1 + noise(x * 0.5, z * 0.5) * 0.5, d)) * bed * mouth * sstep(-0.6, 1.2, z); // full on the spine, then a long blend back into the hill
        H[id] = lerp(H[id], kind[nearI[id]] === 2 && nearD[id] < 2 ? Math.max(to, H[id] - 0.25) : to, w);
      }
    for (const S of SITES) {
      const nAmp =
        S.key === 'depot'
          ? 0
          : S.key === 'lookout' || S.key === 'board' || S.key === 'camp' || S.key === 'patch' || S.key === 'spire'
            ? 0.12
            : 0.35;
      for (let j = gIdx(S.z - 9), j1 = Math.min(N - 1, gIdx(S.z + 9) + 1); j <= j1; j++)
        for (let i = gIdx(S.x - 9), i1 = Math.min(N - 1, gIdx(S.x + 9) + 1); i <= i1; i++) {
          const x = X(i),
            z = X(j);
          if (Math.abs(x - S.x) > 9 || Math.abs(z - S.z) > 9) continue;
          const d = siteDist(S, x, z) + (nAmp ? noise(x * 0.9, z * 0.9) * nAmp : 0);
          if (d >= S.skirt) continue;
          const id = j * N + i,
            bed = nearI[id] >= 0 && kind[nearI[id]] !== 2 ? sstep(1.25, 1.75, nearD[id]) : 1;
          let mouth = 1;
          for (let k = 0; k < portalPts.length; k++) {
            const p = portalPts[k],
              dx = p[0] - x,
              dz = p[2] - z;
            mouth = Math.min(mouth, sstep(1.6, 3.2, Math.sqrt(dx * dx + dz * dz)));
          } // never touch the railway bed or a tunnel mouth
          H[id] = lerp(H[id], S.y + noise(x * 1.3, z * 1.3) * 0.05, (1 - sstep(0.05, S.skirt, d)) * bed * mouth);
        }
    }
    // A graded way up from the ice to the camp terrace, for the penguins' walk home
    const RAMP = [
      [17.55, 9.2, 2.29],
      [17.75, 10.3, 1.85],
      [17.5, 11.3, 1.35],
      [16.85, 12.1, 0.9],
      [16.0, 12.7, 0.5],
      [15.2, 13.0, 0.28],
    ];
    for (let j = gIdx(9.0), j1 = Math.min(N - 1, gIdx(14.8) + 1); j <= j1; j++)
      for (let i = gIdx(13.5), i1 = Math.min(N - 1, gIdx(19.6) + 1); i <= i1; i++) {
        const x = X(i),
          z = X(j),
          id = j * N + i;
        if (x < 13.5 || x > 19.6 || z < 9.0 || z > 14.8) continue;
        let best = 9,
          y = 0;
        for (let k = 0; k < RAMP.length - 1; k++) {
          const a = RAMP[k],
            b = RAMP[k + 1],
            ex = b[0] - a[0],
            ez = b[1] - a[1],
            t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)),
            dx = x - a[0] - ex * t,
            dz = z - a[1] - ez * t,
            d = Math.sqrt(dx * dx + dz * dz);
          if (d < best) {
            best = d;
            y = lerp(a[2], b[2], t);
          }
        }
        const bed = nearI[id] >= 0 && kind[nearI[id]] !== 2 ? sstep(1.25, 1.75, nearD[id]) : 1;
        H[id] = lerp(
          H[id],
          y + noise(x * 1.7, z * 1.7) * 0.03 + fbm(x * 1.1 + 9, z * 1.1, 3) * 0.5 * sstep(0.45, 1.1, best),
          (1 - sstep(0.42, 1.55, best + noise(x * 1.3, z * 1.3) * 0.32)) * bed,
        );
      }
    const crown = { con: 0.48, leaf: 0.72, shrub: 0.5, rock: 0 }; // widest reach at scale 1; nothing may grow through a site's foot
    for (const [x, z, s, r] of [
      [17.75, 3.3, 0.26, 1],
      [19.9, 2.9, 0.34, 4],
      [18.75, 4.75, 0.42, 2],
      [21.35, 4.6, 0.3, 5],
      [19.6, 5.95, 0.36, 3],
      [21.9, 6.5, 0.44, 0.5],
      [19.1, 6.9, 0.28, 2.6],
      [20.95, 7.7, 0.24, 1.7],
    ])
      trees.rock.push([x, sample(before, x, z), z, s, r, (r * 0.37) % 1]); // boulders shed along its flanks
    for (const [x, z, s, r] of [
      [17.35, 2.9, 0.55, 1],
      [20.35, 2.55, 0.6, 3],
      [20.95, 3.7, 0.7, 2],
      [18.85, 5.35, 0.6, 5],
      [22.1, 5.3, 0.7, 4],
      [19.5, 6.55, 0.55, 0.6],
      [22.0, 7.1, 0.6, 2.2],
      [18.4, 7.4, 0.5, 3.7],
    ])
      trees.shrub.push([x, sample(before, x, z), z, s, r, (r * 0.61) % 1]);
    for (const k of ['con', 'leaf', 'shrub', 'rock']) {
      const list = trees[k].filter(
        (t) =>
          !(spurAt(t[0], t[2])[2] > (k === 'rock' ? 0.7 : 0.5)) &&
          !SITES.some(
            (S) =>
              (S.foot && siteDist(S, t[0], t[2], [S.foot]) < crown[k] * t[3] + 0.08) ||
              siteDist(S, t[0], t[2]) < (k === 'shrub' || k === 'rock' ? 0.15 : S.clear) ||
              (S.open && k !== 'rock' && siteDist(S, t[0], t[2], [S.open]) <= 0),
          ),
      );
      for (const t of list) t[1] += heightAt(t[0], t[2]) - sample(before, t[0], t[2]);
      trees[k].length = 0;
      for (const t of list) trees[k].push(t);
    }
  }

  // --- Baked ambient occlusion: terrain horizon + canopy density ---
  const canopy = pre ? pre.canopy : new Float32Array(N * N);
  if (!pre)
    for (const [list, r, k] of [
      [trees.con, 0.75, 0.5],
      [trees.leaf, 0.85, 0.5],
    ])
      for (const t of list) {
        const ci = Math.round((t[0] + HALF) / CELL),
          cj = Math.round((t[2] + HALF) / CELL),
          R = Math.ceil(r / CELL);
        for (let j = -R; j <= R; j++)
          for (let i = -R; i <= R; i++) {
            const q = (Math.hypot(i, j) * CELL) / r;
            if (q < 1) canopy[(cj + j) * N + ci + i] += k * (1 - q * q);
          }
      }
  const AO = pre ? pre.AO : new Float32Array(N * N).fill(1);
  if (!pre) {
    const TAPS = [...Array(8).keys()].map((k) => {
      const dx = Math.cos((k * Math.PI) / 4 + 0.2),
        dz = Math.sin((k * Math.PI) / 4 + 0.2);
      return [2, 4, 8, 15, 26].map((r) => [Math.round(dx * r), Math.round(dz * r), 1 / (r * CELL)]);
    });
    const N1 = N - 1;
    for (let j = 0; j < N; j += 2)
      for (let i = 0; i < N; i += 2) {
        const h = H[j * N + i];
        if (h < -2.5) continue;
        let occ = 0;
        for (let k = 0; k < 8; k++) {
          const ray = TAPS[k];
          let m = 0;
          for (let q = 0; q < 5; q++) {
            const tap = ray[q];
            let a = i + tap[0],
              b = j + tap[1];
            if (a < 0) a = 0;
            else if (a > N1) a = N1;
            if (b < 0) b = 0;
            else if (b > N1) b = N1;
            const s = (H[b * N + a] - h) * tap[2];
            if (s > m) m = s;
          }
          occ += m / Math.sqrt(1 + m * m);
        }
        AO[j * N + i] = clamp(1.08 - (occ / 8) * 1.15, 0.12, 1);
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++)
        if ((i | j) & 1) {
          const i0 = i & ~1,
            j0 = j & ~1,
            i1 = Math.min(N1, i0 + (i & 1) * 2),
            j1 = Math.min(N1, j0 + (j & 1) * 2);
          AO[j * N + i] = (AO[j0 * N + i0] + AO[j0 * N + i1] + AO[j1 * N + i0] + AO[j1 * N + i1]) / 4;
        }
  }
  return {
    SITES,
    spurAt,
    depotS,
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
    noise,
    fbm,
    mkRng,
    clamp,
    lerp,
    sstep,
  };
}

// Pure-JS terrain vertex/index buffers + pier-stamped water-depth heightfield (runs in worker or main fallback)
export function buildTerrainData(W, piers) {
  const { N, H, AO, canopy, nearD, CELL, HALF } = W,
    v = new Float32Array(N * N * 10),
    I = [],
    I2 = [],
    c2 = 2 * CELL;
  for (let j = 0; j < N; j++) {
    const z = -HALF + j * CELL,
      row = j * N,
      uRow = Math.max(0, j - 1) * N,
      dRow = Math.min(N - 1, j + 1) * N;
    for (let i = 0; i < N; i++) {
      const k = row + i,
        x = -HALF + i * CELL,
        nx = H[row + Math.max(0, i - 1)] - H[row + Math.min(N - 1, i + 1)],
        nz = H[uRow + i] - H[dRow + i],
        invL = 1 / Math.sqrt(nx * nx + c2 * c2 + nz * nz),
        o = k * 10;
      v[o] = x;
      v[o + 1] = H[k];
      v[o + 2] = z;
      v[o + 3] = nx * invL;
      v[o + 4] = c2 * invL;
      v[o + 5] = nz * invL;
      v[o + 6] = AO[k];
      v[o + 7] = canopy[k];
      v[o + 8] = nearD[k];
      v[o + 9] = W.spurAt(x, z)[2];
    }
  }
  const tri = (T, i, j, s) => {
    const a = j * N + i,
      b = a + s,
      c = a + s * N,
      d = c + s;
    if (Math.abs(H[a] - H[d]) < Math.abs(H[b] - H[c])) T.push(a, c, d, a, d, b);
    else T.push(a, c, b, b, c, d);
  };
  const top = (i, j, s) => Math.max(H[j * N + i], H[j * N + i + s], H[(j + s) * N + i], H[(j + s) * N + i + s]);
  for (let j = 0; j + 2 < N; j += 2)
    for (let i = 0; i + 2 < N; i += 2) {
      const t = Math.max(top(i, j, 2), H[(j + 1) * N + i + 1]);
      if (t > -1.1) {
        tri(I, i, j, 1);
        tri(I, i + 1, j, 1);
        tri(I, i, j + 1, 1);
        tri(I, i + 1, j + 1, 1);
      } else tri(I, i, j, 2);
      if (t > -2.4) tri(I2, i, j, 2);
    }
  const hgt = new Float32Array(H);
  for (const [px, pz, fx, fz] of piers) {
    const cx = Math.round((px + HALF) / CELL),
      cz = Math.round((pz + HALF) / CELL);
    for (let j = -14; j <= 14; j++)
      for (let i = -14; i <= 14; i++) {
        const a = cx + i,
          b = cz + j,
          dx = -HALF + a * CELL - px,
          dz = -HALF + b * CELL - pz,
          u = Math.abs(dx * fx + dz * fz) - 0.52,
          vv = Math.abs(-dx * fz + dz * fx) - 1.6,
          d = Math.max(u, vv);
        if (d < 1) hgt[b * N + a] = Math.max(hgt[b * N + a], d < 0 ? 0.2 : -d * 1.6);
      }
  }
  const stamp = (x, z, r) => {
    const cx = Math.round((x + HALF) / CELL),
      cz = Math.round((z + HALF) / CELL);
    for (let j = -12; j <= 12; j++)
      for (let i = -12; i <= 12; i++) {
        const a = cx + i,
          b = cz + j;
        if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const d = Math.sqrt(i * i + j * j) * CELL - r;
        if (d < 1) hgt[b * N + a] = Math.max(hgt[b * N + a], d < 0 ? 0.2 : -d * 1.5);
      }
  };
  stamp(24.83 - 2.1, 9.2 - 1.68, 1.25);
  stamp(24.83 + 2.1, 9.2 + 1.68, 1.0);
  return { v, hi: new Uint32Array(I), lo: new Uint32Array(I2), hgt };
}
