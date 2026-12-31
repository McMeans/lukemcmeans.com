/* Island world: pure geometry data, no GL.
   Irregular eroded island, spline railway, scatter. South (+Z) faces the hero camera. */
export function createWorld(pre) {
  // pre: finished arrays from the worker, which skips every heavy stage
  const N = 433,
    SIZE = 78,
    HALF = SIZE / 2,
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
  const mkRng = (a) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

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
      zf = z - zi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10),
      v = zf * zf * zf * (zf * (zf * 6 - 15) + 10);
    const X = xi & 255,
      Z = zi & 255;
    const a = perm[perm[X] + Z],
      b = perm[perm[X + 1] + Z],
      c = perm[perm[X] + Z + 1],
      d = perm[perm[X + 1] + Z + 1];
    const n0 = gx[a] * xf + gz[a] * zf,
      n1 = gx[b] * (xf - 1) + gz[b] * zf;
    const n2 = gx[c] * xf + gz[c] * (zf - 1),
      n3 = gx[d] * (xf - 1) + gz[d] * (zf - 1);
    return 1.5 * lerp(lerp(n0, n1, u), lerp(n2, n3, u), v);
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
    for (let it = 0; it < 260; it++) {
      const m = fine.length,
        prev = fine.map((p) => p.slice());
      for (let i = 0; i < m; i++)
        for (let c = 0; c < 3; c++) fine[i][c] = prev[i][c] * 0.5 + (prev[(i + m - 4) % m][c] + prev[(i + 4) % m][c]) * 0.25;
    }
    const cum = [0],
      m = fine.length;
    for (let i = 1; i <= m; i++) {
      const a = fine[i - 1],
        b = fine[i % m];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    const len = cum[m],
      count = Math.round(len / DS),
      pts = new Float32Array(count * 3);
    let j = 0;
    for (let i = 0; i < count; i++) {
      const s = (i / count) * len;
      while (cum[j + 1] < s) j++;
      const t = (s - cum[j]) / (cum[j + 1] - cum[j]),
        a = fine[j],
        b = fine[(j + 1) % m];
      for (let c = 0; c < 3; c++) pts[i * 3 + c] = lerp(a[c], b[c], t);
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
  const ell = (x, z, cx, cz, rx, rz, rot = 0) => {
    let dx = x - cx,
      dz = z - cz;
    if (rot) {
      const c = Math.cos(rot),
        s = Math.sin(rot);
      [dx, dz] = [dx * c + dz * s, -dx * s + dz * c];
    }
    return (Math.hypot(dx / rx, dz / rz) - 1) * Math.min(rx, rz);
  };
  const coast = (x, z) => {
    const wx = x + fbm(x * 0.11 + 3, z * 0.11, 3) * 5.0,
      wz = z + fbm(x * 0.11 - 8, z * 0.11 + 5, 3) * 5.0;
    let d = ell(wx, wz, -6, -8.5, 17.5, 13);
    d = smin(d, ell(wx, wz, 18.5, -2.5, 7.0, 13.5, 0.12), 4);
    d = smin(d, ell(wx, wz, -19, 6, 6.5, 8.0, -0.4), 3);
    d = smin(d, ell(wx, wz, 11, -16.5, 9, 5.5), 3);
    d = smin(d, ell(wx, wz, -13, -20.5, 10, 5.5, 0.15), 3);
    d = smax(d, -ell(wx, wz, 0.4, 8.0, 13.0, 12.2), 2.2); // south cove
    d = smax(d, -ell(wx, wz, 3.4, -24, 5.6, 11.0, -0.12), 1.6); // north fjord
    d = smax(d, -ell(wx, wz, -25, -3.0, 6.4, 4.0, 0.2), 1.8); // west bay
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
  const natural = (x, z) => {
    const d = coast(x, z),
      inland = -d;
    const cliff = clamp(
      0.42 + 0.95 * noise(x * 0.09 + 2.2, z * 0.09 - 4.0) + 0.35 * sstep(8, 18, x) - 0.75 * Math.exp(-((x + 13) ** 2 + (z - 5) ** 2) / 26),
    );
    if (d > 0) {
      // sea bed: a shelf, then dunes and low reefs that flatten out towards the open sea
      const deep = Math.min(4.2, d * lerp(0.5, 1.5, cliff)),
        edge = 1 - sstep(29, 37, Math.max(Math.abs(x), Math.abs(z)));
      const relief = fbm(x * 0.2 + 17, z * 0.2, 3) * 1.5 + Math.max(0, ridged(x * 0.17 + 5, z * 0.17 + 9, 3) - 0.6) * 2.6;
      return Math.min(-deep + relief * sstep(0.7, 2.6, deep) * edge, -Math.min(0.55, deep)) - 0.04;
    }
    let h = lerp(0.42 * Math.pow(inland, 0.92), 2.9 * sstep(0, 1.5, inland) + 0.1 * inland, cliff);
    h = Math.min(h, 3.6 + 0.05 * inland);
    const wx = x + fbm(x * 0.17 + 40, z * 0.17, 3) * 3.4,
      wz = z + fbm(x * 0.17, z * 0.17 + 60, 3) * 3.4;
    let m = 0;
    for (const R of RIDGES)
      for (let i = 0; i < R.p.length - 1; i++) {
        const a = R.p[i],
          b = R.p[i + 1],
          ex = b[0] - a[0],
          ez = b[1] - a[1];
        const t = clamp(((wx - a[0]) * ex + (wz - a[1]) * ez) / (ex * ex + ez * ez));
        const dist = Math.hypot(wx - a[0] - ex * t, wz - a[1] - ez * t),
          H = lerp(a[2], b[2], t),
          k = Math.max(0, 1 - dist / R.w);
        m = smax(m, H * Math.pow(k, 1.22), 1.1);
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
        W = [],
        R = 2;
      let sum = 0;
      for (let y = -R; y <= R; y++)
        for (let x = -R; x <= R; x++) {
          const w = Math.max(0, R + 0.5 - Math.hypot(x, y));
          if (w > 0) {
            W.push([y * N + x, w]);
            sum += w;
          }
        }
      W.forEach((w) => (w[1] /= sum));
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
          const l = Math.hypot(dx, dz);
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
            for (const [o, wt] of W) H[id + o] -= er * wt;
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
  const tarnD = (x, z) =>
    Math.hypot((x - TARN.x) / 1.25, z - TARN.z) + noise(x * 0.42 + 2, z * 0.42) * 0.95 + noise(x * 1.25, z * 1.25 + 7) * 0.28;
  if (!pre)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = X(i),
          z = X(j),
          id = j * N + i;
        let h = H[id];
        const td = tarnD(x, z);
        if (td < TARN.r + 2.6) {
          h = lerp(h, Math.max(h, TARN.y + 0.4), 1 - sstep(TARN.r + 0.6, TARN.r + 2.6, td));
          const bowl = 0.42 * sstep(TARN.r + 0.1, TARN.r - 0.35, td) + 1.75 * sstep(TARN.r - 0.5, TARN.r - 1.9, td); // shallow ledge, then a deep middle
          if (td < TARN.r + 0.35)
            h = lerp(TARN.y + 0.02 - bowl + noise(x * 1.1, z * 1.1) * 0.12, h, sstep(TARN.r - 0.1, TARN.r + 0.35, td));
        }
        const fx = Math.abs(x - FALL.x + noise(z * 0.9, 3) * 0.35);
        if (fx < 3.4 && z > TARN.z && z < 1) {
          // spill notch, then a sheer drop into the pool
          const dam = (1 - sstep(0.3, 0.8, Math.abs(z + 5.2))) * sstep(0.55, 0.95, fx) * (1 - sstep(2.6, 3.4, fx)); // rock lip that holds the lake in
          h = Math.max(h, lerp(h, TARN.y + 0.3 + noise(x * 1.4, z * 1.4) * 0.3, dam));
          const notch = 1 - sstep(0.45, 0.9, fx);
          if (z < FALL.z0) h = lerp(h, Math.min(h, TARN.y - 0.24), notch * sstep(-6.3, -5.6, z));
          const drop = sstep(FALL.z0 - 0.05, FALL.z0 + 0.75, z),
            wide = 1 - sstep(1.5, 3.3, fx);
          h = lerp(h, Math.min(h, -1.0), drop * wide * (1 - sstep(-1.6, 1, z)));
        }
        const ia = Math.atan2((z - LM.z) * 1.7, x - LM.x),
          wob = noise(Math.cos(ia) * 1.7 + 9, Math.sin(ia) * 1.7) * 0.9 + noise(x * 0.8, z * 0.8) * 0.45;
        const ir = Math.hypot((x - LM.x) / 2.25, z - LM.z) + wob * 0.42;
        if (ir < 5) {
          const top = LM.top + noise(x * 0.7 + 4, z * 0.7) * 0.22 * sstep(1.4, 2.4, ir);
          const step = ir < 2.75 ? top : lerp(top, -2.6, sstep(2.7, 4.1, ir) * 0.72 + sstep(2.7, 3.05, ir) * 0.28);
          h = Math.max(h, step + noise(x * 1.5, z * 1.5) * 0.24 * sstep(2.4, 3, ir));
          const pd = Math.max(Math.abs(x - LM.x) - 5.75, Math.abs(z - LM.z) - 1.8) + wob * 0.3; // solid footing under the podium
          if (pd < 1.3) h = Math.max(h, lerp(LM.top, -2.6, sstep(0.05, 1.3, pd)));
        }
        for (const [sx, sz, sr, sh] of STACKS) {
          const q = Math.hypot(x - sx, z - sz) / (sr * (1 + 0.32 * noise(x * 0.9 + sx, z * 0.9)));
          if (q < 2.2) h = Math.max(h, lerp(sh + noise(x * 1.9, z * 1.9) * 0.7, -3, Math.pow(sstep(0.25, 1.75, q), 0.8)));
        }
        H[id] = h;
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
  if (!pre)
    for (let i = 0; i < nS; i += 2) {
      const x = track.pts[i * 3],
        z = track.pts[i * 3 + 2],
        ci = Math.round((x + HALF) / CELL),
        cj = Math.round((z + HALF) / CELL),
        r = Math.ceil(7 / CELL);
      for (let j = cj - r; j <= cj + r; j++)
        for (let k = ci - r; k <= ci + r; k++) {
          const d = Math.hypot(X(k) - x, X(j) - z),
            id = j * N + k;
          if (d < nearD[id]) {
            nearD[id] = d;
            nearI[id] = i;
          }
        }
    }
  if (!pre)
    for (let id = 0; id < N * N; id++) {
      const i = nearI[id];
      if (i < 0 || nearD[id] > 7) continue;
      const d = nearD[id],
        rail = track.pts[i * 3 + 1],
        h = H[id];
      if (kind[i] === 0) {
        const tgt = rail - 0.34;
        H[id] = lerp(tgt, h, sstep(1.35, Math.min(4.8, 2.0 + Math.abs(h - tgt) * 0.62), d));
      } else if (kind[i] === 1) H[id] = Math.min(h, lerp(rail - 1.15, h, sstep(1.2, 2.6, d)));
      else {
        const s = i * track.ds,
          deep = Math.max(0, ...tunnels.map((q) => Math.min(s - q.s0, q.s1 - s))) /* tolerant of rounding at the mouths */,
          px = X(id % N),
          pz = X((id / N) | 0); // hill crowns the bore and shoulders the headwall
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
      for (let j = b - 2; j <= b + 2; j++)
        for (const q of hash.get(i * 4096 + j) || []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < (r + q[2]) ** 2) return false;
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
  const nearPortal = (x, z) =>
    tunnels.some((t) =>
      [t.s0, t.s1].some((s) => {
        const p = track.pos(s);
        return Math.hypot(p[0] - x, p[2] - z) < (covered(x, z) ? 1.35 : 2.9);
      }),
    );
  if (!pre)
    for (let n = 0; n < 120000; n++) {
      const x = -31 + rng() * 60,
        z = -29 + rng() * 45,
        h = heightAt(x, z);
      if (h < 0.55) continue;
      const nY = normalAt(x, z)[1],
        td = trackDist(x, z),
        il = Math.hypot((x - LM.x) / 2.25, z - LM.z);
      if (
        nY < 0.48 ||
        Math.hypot((x - TARN.x) / 1.25, z - TARN.z) < TARN.r + 0.35 ||
        (h < TARN.y + 0.12 && Math.hypot((x - TARN.x) / 1.25, z - TARN.z) < TARN.r + 1.4)
      )
        continue;
      if (Math.abs(x - FALL.x) < 1.3 && z > TARN.z && z < 0) continue;
      if (td < 1.75 && !covered(x, z)) continue;
      if (nearPortal(x, z)) continue;
      if (STACKS.some((q) => Math.hypot(q[0] - x, q[1] - z) < 2.6)) continue;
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
      const nY = normalAt(x, z, 0.5)[1],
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
  const spurAt = (x, z) => {
    // [distance from its spine, height there, nearness 0..1]
    if (x < 14 || x > 25 || z < -3 || z > 12) return [9, 0, 0];
    let best = 1e9,
      y = 0,
      hw = 1;
    for (let i = 0; i < SPUR.length - 1; i++) {
      const a = SPUR[i],
        b = SPUR[i + 1],
        ex = b[0] - a[0],
        ez = b[1] - a[1],
        t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)),
        d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
      if (d < best) {
        best = d;
        y = lerp(a[2], b[2], t);
        hw = lerp(a[3], b[3], t);
      }
    }
    return [best / hw, y, clamp(1 - best / hw / 1.25) * sstep(0.9, 2.4, z)];
  };
  const siteDist = (S, x, z, pads = S.pads) => {
    const c = Math.cos(S.yaw),
      n = Math.sin(S.yaw),
      dx = x - S.x,
      dz = z - S.z,
      u = dx * c - dz * n,
      v = dx * n + dz * c;
    return Math.min(...pads.map(([a, b, hx, hz]) => Math.hypot(Math.max(0, Math.abs(u - a) - hx), Math.max(0, Math.abs(v - b) - hz))));
  };
  if (!pre) {
    const before = H.slice();
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = X(i),
          z = X(j),
          [d, y] = spurAt(x, z);
        if (d >= 3.2) continue;
        const id = j * N + i,
          bed = nearI[id] >= 0 && kind[nearI[id]] !== 2 ? sstep(1.5, 2.6, nearD[id]) : 1,
          mouth = Math.min(
            1,
            ...tunnels.map((t) => {
              const p = track.pos(t.s0);
              return sstep(1.5, 2.9, Math.hypot(p[0] - x, p[2] - z));
            }),
          );
        const to = y - 0.16 * d * d + fbm(x * 0.55 + 4, z * 0.55, 3) * 0.55 * sstep(0.1, 1.2, d) + noise(x * 1.5, z * 1.5) * 0.07,
          w = (1 - sstep(0.75, 3.1 + noise(x * 0.5, z * 0.5) * 0.5, d)) * bed * mouth * sstep(-0.6, 1.2, z); // full on the spine, then a long blend back into the hill
        H[id] = lerp(H[id], kind[nearI[id]] === 2 && nearD[id] < 2 ? Math.max(to, H[id] - 0.25) : to, w);
      }
    const mouths = tunnels.flatMap((t) => [track.pos(t.s0), track.pos(t.s1)]);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = X(i),
          z = X(j),
          id = j * N + i;
        for (const S of SITES) {
          if (Math.abs(x - S.x) > 9 || Math.abs(z - S.z) > 9) continue;
          const d =
            siteDist(S, x, z) +
            noise(x * 0.9, z * 0.9) *
              (S.key === 'depot'
                ? 0
                : S.key === 'lookout' || S.key === 'board' || S.key === 'camp' || S.key === 'patch' || S.key === 'spire'
                  ? 0.12
                  : 0.35);
          if (d >= S.skirt) continue;
          const bed = nearI[id] >= 0 && kind[nearI[id]] !== 2 ? sstep(1.25, 1.75, nearD[id]) : 1,
            mouth = Math.min(1, ...mouths.map((p) => sstep(1.6, 3.2, Math.hypot(p[0] - x, p[2] - z)))); // never touch the railway bed or a tunnel mouth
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
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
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
            d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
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
  const DIR = [...Array(8).keys()].map((k) => [Math.cos((k * Math.PI) / 4 + 0.2), Math.sin((k * Math.PI) / 4 + 0.2)]);
  if (!pre)
    for (let j = 0; j < N; j += 2)
      for (let i = 0; i < N; i += 2) {
        const h = H[j * N + i];
        if (h < -2.5) continue;
        let occ = 0;
        for (const [dx, dz] of DIR) {
          let m = 0;
          for (const r of [2, 4, 8, 15, 26]) {
            const a = clamp(Math.round(i + dx * r), 0, N - 1),
              b = clamp(Math.round(j + dz * r), 0, N - 1);
            m = Math.max(m, (H[b * N + a] - h) / (r * CELL));
          }
          occ += m / Math.sqrt(1 + m * m);
        }
        AO[j * N + i] = clamp(1.08 - (occ / 8) * 1.15, 0.12, 1);
      }
  if (!pre)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++)
        if ((i | j) & 1) {
          const i0 = i & ~1,
            j0 = j & ~1,
            i1 = Math.min(N - 1, i0 + (i & 1) * 2),
            j1 = Math.min(N - 1, j0 + (j & 1) * 2);
          AO[j * N + i] = (AO[j0 * N + i0] + AO[j0 * N + i1] + AO[j1 * N + i0] + AO[j1 * N + i1]) / 4;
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

// Tiling rock relief: gradient in rg, height in b, fractures in a
export function createRockRelief(mkRng, clamp) {
  const N = 512,
    h = new Float32Array(N * N),
    cr = new Float32Array(N * N),
    rr = mkRng(99),
    T = new Float32Array(4096).map(() => rr());
  const vn = (x, y, p, s) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy,
      ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
      uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10),
      g = (a, b) => T[(((a % p) * 73 + (b % p) * 179 + s * 53) * 31) & 4095];
    const a = g(ix, iy),
      b = g(ix + 1, iy),
      c = g(ix, iy + 1),
      d = g(ix + 1, iy + 1);
    return a + (b - a) * ux + (c + (d - c) * ux - a - (b - a) * ux) * uy;
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N,
        wx = (vn(u * 6, v * 6, 6, 1) - 0.5) * 0.1 + 1,
        wy = (vn(u * 6, v * 6, 6, 2) - 0.5) * 0.1 + 1;
      let s = 0,
        a = 0.5,
        f = 5,
        c = 0;
      for (let k = 0; k < 6; k++) {
        const n = vn((u + wx) * f, (v + wy) * f, f, k + 3),
          r = 1 - Math.abs(n * 2 - 1);
        s += a * (k < 3 ? 1 - r * r : n);
        if (k === 1 || k === 2) c = Math.max(c, r);
        a *= 0.54;
        f *= 2;
      }
      let hf = 0,
        ck = 0;
      for (const [m, am] of [
        [7, 0.5],
        [17, 0.26],
        [41, 0.12],
      ]) {
        const X0 = (u + wx * 0.6) * m,
          Y0 = (v + wy * 0.6) * m,
          ix = Math.floor(X0),
          iy = Math.floor(Y0);
        let d1 = 9,
          d2 = 9,
          val = 0;
        for (let b = -1; b < 2; b++)
          for (let e = -1; e < 2; e++) {
            const cx = (((ix + e) % m) + m) % m,
              cy = (((iy + b) % m) + m) % m,
              q = (cx * 127 + cy * 311 + m * 17) & 1023,
              dx = ix + e + T[q] - X0,
              dy = iy + b + T[q + 1024] - Y0,
              d = Math.hypot(dx, dy);
            if (d < d1) {
              d2 = d1;
              d1 = d;
              val = T[q + 2048] * 0.9 + dx * (T[q + 3072] - 0.5) * 1.7 + dy * (T[(q * 7) & 4095] - 0.5) * 1.7;
            } else if (d < d2) d2 = d;
          }
        hf += val * am;
        if (m < 30) ck = Math.max(ck, 1 - clamp((d2 - d1) * (m < 10 ? 9 : 6)));
      }
      h[y * N + x] = hf + s * 0.3;
      cr[y * N + x] = ck;
    }
  let lo = 9,
    hi = -9;
  for (const q of h) {
    lo = Math.min(lo, q);
    hi = Math.max(hi, q);
  }
  const D = new Uint8Array(N * N * 4),
    g = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      D[i] = 255 * clamp(0.5 + (g(x + 1, y) - g(x - 1, y)) * 3.4);
      D[i + 1] = 255 * clamp(0.5 + (g(x, y + 1) - g(x, y - 1)) * 3.4);
      D[i + 2] = (255 * (h[y * N + x] - lo)) / (hi - lo);
      D[i + 3] = 255 * cr[y * N + x];
    }
  return D;
}
