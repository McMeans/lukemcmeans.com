/* Blue Ridge v8: the creature in the water. One long swept body, x forward, waterline at y = 0, about 8 units nose to tail.
   mats: 0 skin 1 eye 2 pupil and nostrils 3 horn tips 4 glint in the eye
   aC: how much each point sweeps with the tail, sways with the neck, turns with the head, beats with a flipper */
export function createCreature() {
  const V = [],
    I = [],
    sst = (a, b, x) => {
      x = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return x * x * (3 - 2 * x);
    };
  const put = (p, n, u, v, m, w, flap = 0) => {
    V.push(...p, ...n, u, v, m, 1, ...w, flap);
    return V.length / 14 - 1;
  };
  // x, y, radius from the tip of the tail to the nose
  // One back, like a seal or a plesiosaur: broad at the shoulders, easing into a tail that runs just under the surface and lifts at the tip
  const S = [
    [-5.05, 0.4, 0.012],
    [-4.93, 0.25, 0.045],
    [-4.68, 0.03, 0.078],
    [-4.25, -0.18, 0.115],
    [-3.7, -0.28, 0.165],
    [-3.1, -0.36, 0.23],
    [-2.5, -0.36, 0.32],
    [-1.95, -0.27, 0.43],
    [-1.4, -0.17, 0.545],
    [-0.8, -0.13, 0.62],
    [-0.2, -0.18, 0.615],
    [0.38, -0.31, 0.545],
    [0.82, -0.27, 0.44],
    [1.1, 0.08, 0.33],
    [1.22, 0.58, 0.25],
    [1.2, 1.1, 0.205],
    [1.24, 1.6, 0.185],
    [1.42, 2.0, 0.185],
    [1.66, 2.25, 0.235],
    [1.93, 2.31, 0.275],
    [2.17, 2.24, 0.245],
    [2.37, 2.16, 0.212],
    [2.54, 2.12, 0.188],
    [2.66, 2.1, 0.115],
    [2.7, 2.095, 0.004],
  ];
  const at = (t) => {
    const k = Math.min(S.length - 2, Math.floor(t)),
      f = t - k,
      P = (i) => S[Math.min(S.length - 1, Math.max(0, i))],
      [a, b, c, d] = [P(k - 1), P(k), P(k + 1), P(k + 2)];
    return [0, 1, 2].map(
      (j) =>
        0.5 *
        (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f),
    );
  };
  const weights = (x, y) => {
    const neck = x > 0.6 ? sst(-0.45, 0.5, y) : 0;
    return [sst(-1.2, -5.0, x), neck, x > 1.0 ? sst(1.35, 2.05, y + (x - 1.2) * 0.35) : 0];
  };
  const RINGS = 124,
    SEG = 20,
    N = S.length - 1,
    frame = (t) => {
      const e = 0.02,
        a = at(Math.max(0, t - e)),
        b = at(Math.min(N - 1e-4, t + e)),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { c: at(Math.min(N - 1e-4, t)), T: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], dr: (b[2] - a[2]) / l };
    };
  for (let r = 0; r <= RINGS; r++) {
    const t = (r / RINGS) * N,
      { c, T, dr } = frame(t),
      R = Math.max(0.003, c[2]),
      head = sst(1.75, 2.3, c[0]);
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * 6.28318,
        C = Math.cos(a),
        Z = Math.sin(a),
        h = 1 - head * 0.16,
        w = 1 + head * 0.1; // the muzzle is a little broader than it is deep
      const n = [-T[1] * C * w - T[0] * dr, T[0] * C * w - T[1] * dr, Z * h],
        l = Math.hypot(...n),
        p = [c[0] - T[1] * C * R * h, c[1] + T[0] * C * R * h, Z * R * w];
      put(
        p,
        n.map((v) => v / l),
        C,
        t / N,
        0,
        weights(c[0], c[1]),
      );
    }
    if (r)
      for (let s = 0; s < SEG; s++) {
        const a = (r - 1) * (SEG + 1) + s,
          b = a + SEG + 1;
        I.push(a, b, b + 1, a, b + 1, a + 1);
      }
  }
  const ball = (c, r, m, sq = [1, 1, 1]) => {
    const b0 = V.length / 14,
      w = weights(c[0], c[1]);
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 12; j++) {
        const a = (i / 8) * Math.PI,
          b = (j / 12) * 6.28318,
          n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        put([c[0] + n[0] * r * sq[0], c[1] + n[1] * r * sq[1], c[2] + n[2] * r * sq[2]], n, n[1], j / 12, m, w);
        if (i && j) {
          const q = b0 + i * 13 + j;
          I.push(q - 14, q - 13, q, q - 14, q, q - 1);
        }
      }
  };
  for (const s of [-1, 1]) {
    ball([1.99, 2.415, s * 0.2], 0.112, 1);
    ball([2.03, 2.425, s * 0.262], 0.066, 2, [1, 1.12, 0.66]);
    ball([2.055, 2.462, s * 0.3], 0.017, 4);
    ball([2.62, 2.185, s * 0.075], 0.02, 2);
    for (let k = 0; k < 4; k++) ball([1.79 - k * 0.018, 2.5 + k * 0.042, s * (0.11 + k * 0.012)], 0.04 - k * 0.003, 0);
    ball([1.715, 2.69, s * 0.162], 0.062, 3); // two short knobbed horns
  }
  // four flippers, only ever seen through the water, rowing slowly
  for (const s of [-1, 1])
    for (const [x, z, L, W] of [
      [0.42, 0.42, 1.15, 0.3],
      [-1.45, 0.36, 0.85, 0.23],
    ]) {
      const b0 = V.length / 14,
        A = 10,
        B = 10;
      for (let i = 0; i <= A; i++)
        for (let j = 0; j <= B; j++) {
          const t = i / A,
            a = (j / B) * 6.28318,
            w = W * Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 0.85, 2) / 1.33)) + 0.01,
            C = Math.cos(a),
            Z = Math.sin(a);
          put([x + C * w - t * L * 0.62, -0.46 - t * 0.12 + Z * w * 0.2, s * (z + t * L)], [C * 0.3, Z, 0], Z, t, 0, [0, 0, 0], s * t * L);
          if (i && j) {
            const q = b0 + i * (B + 1) + j,
              e = B + 1;
            I.push(q - e - 1, q - e, q, q - e - 1, q, q - 1);
          }
        }
    }
  return { v: new Float32Array(V), i: new Uint32Array(I) };
}
