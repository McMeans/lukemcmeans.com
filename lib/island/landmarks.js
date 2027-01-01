/* Island landmarks: the buildings that open each section. Geometry only, each in its own frame with +z facing out.
   mats: 0 brick 1 white trim 2 dome 3 window 4 timber 5 roof 6 red paint 7 iron 8 lamp 9 boards 10 stone 11 paper 12 painted door
         13 flag 14 warm room behind an open door 15 clock face 16 cinema screen 17 red cushion 18 brick paving 19 coping slabs 20 snow 21 carrot 22 pumpkin 23 light inside the pumpkin 26 ice 27 penguin back 28 penguin cheek 29 cream paint
   car: landmark number + 10 x motion. motions: 1 door hinge {x, turn, z}, 2 signal arm {x, y}, 3 flag {pole x}, 4 paper that lifts away {x, y, z}
   A lamp or window's piv.x is the point in the click animation (0..1) where it lights. */
export const LANDMARKS = ['rotunda', 'lookout', 'light', 'depot', 'board', 'cinema'];
export function createLandmarks(Kit, W, { add, mul, lerp }) {
  const K = new Kit(true),
    Y = [0, 1, 0],
    PI = Math.PI,
    boxes = [];
  const on = (id, motion = 0, piv = [0, 0, 0]) => {
    K.car = id + motion * 10;
    K.piv = piv;
  };
  const box = (x0, x1, y0, y1, z0, z1, m, b = 0.01) =>
    K.box([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], m, b);
  // Window in a wall frame F (z out of the wall): glass with nx by ny panes, casing, sill, and an arch or a flat head
  const pane = (F, x, y, hw, hh, nx, ny, arch, lit, trim = 1) => {
    const p = K.piv;
    K.piv = [lit, 0, 0];
    const P = (a, b, c) => add(F.o, add(add(mul(F.x, a), mul(F.y, b)), mul(F.z, c)));
    K.quad(P(x - hw, y - hh, 0.012), P(x + hw, y - hh, 0.012), P(x + hw, y + hh, 0.012), P(x - hw, y + hh, 0.012), 3, [
      [0, 0],
      [nx, 0],
      [nx, ny],
      [0, ny],
    ]);
    if (arch)
      for (let k = 0; k < 8; k++) {
        const t = (q) => [x - Math.cos((q / 8) * PI) * hw, y + hh + Math.sin((q / 8) * PI) * hw],
          a = t(k),
          b = t(k + 1),
          uv = (q) => [((q[0] - x + hw) / hw / 2) * nx, ((q[1] - y + hh) / hh / 2) * ny];
        K.quad(
          P(x, y + hh, 0.012),
          P(b[0], b[1], 0.012),
          P(a[0], a[1], 0.012),
          P(a[0], a[1], 0.012),
          3,
          [uv([x, y + hh]), uv(b), uv(a), uv(a)],
          F.z,
        );
      }
    K.piv = p;
    const t = 0.028;
    for (const s of [-1, 1]) K.box([x + s * (hw + t / 2), y, 0.02], [t / 2, hh, 0.02], trim, 0.004, F);
    K.box([x, y - hh - t / 2, 0.03], [hw + t * 1.6, t / 2, 0.035], trim, 0.004, F);
    if (arch)
      for (let k = 0; k < 8; k++) {
        const q = (r, j) => {
          const e = (j / 8) * PI;
          return P(x - Math.cos(e) * r, y + hh + Math.sin(e) * r, 0.04);
        };
        K.quad(q(hw, k), q(hw, k + 1), q(hw + t, k + 1), q(hw + t, k), trim, null, F.z);
      }
    else K.box([x, y + hh + t / 2, 0.025], [hw + t * 1.3, t / 2, 0.028], trim, 0.004, F);
  };
  const dial = (x, y, z, r = 0.12) => {
    for (let k = 0; k < 24; k++) {
      const p = (j) => {
          const a = (j / 24) * PI * 2;
          return [Math.cos(a), Math.sin(a)];
        },
        a = p(k),
        b = p(k + 1),
        q = (u) => [x + u[0] * r, y + u[1] * r, z];
      K.quad(q([0, 0]), q(a), q(b), q(b), 15, [[0, 0], a, b, b], [0, 0, 1]);
    }
  }; // round clock face
  const wall = (o, a) => ({ o, x: [Math.cos(a), 0, -Math.sin(a)], y: Y, z: [Math.sin(a), 0, Math.cos(a)] }); // frame facing angle a

  /* ---------- 0. The Rotunda, University of Virginia ----------
     Heights and radii follow surveyed proportions at 0.17 units a metre; the side terraces are drawn in to fit the hill. */
  const R = 1.98,
    FL = 0.45,
    CORN = 2.86;
  on(0);
  for (const s of [-1, 1]) {
    // terraces with their courts between
    const z0 = s > 0 ? 1.35 : -2.45,
      z1 = s > 0 ? 2.45 : -1.35;
    box(-3.6, 3.6, -0.9, FL - 0.05, z0, z1, 0, 0.012);
    box(-3.66, 3.66, FL - 0.05, FL + 0.01, z0 - 0.05, z1 + 0.05, 1, 0.012);
    box(-3.63, 3.63, -0.9, 0.05, z0 - 0.03, z1 + 0.03, 10, 0.01);
    for (const e of [-1, 1])
      for (let k = 0; k < 4; k++)
        pane(wall([0, 0, s > 0 ? z1 : z0], s > 0 ? 0 : PI), e * (1.78 + k * 0.5), 0.2, 0.1, 0.05, 2, 1, true, 0.5 + k * 0.1);
  }
  box(-2.2, 2.2, -0.9, FL - 0.02, -1.4, 1.4, 0);
  for (const s of [-1, 1]) {
    box(s > 0 ? 3.0 : -3.6, s > 0 ? 3.6 : -3.0, -0.9, FL - 0.05, -1.4, 1.4, 0);
    box(s > 0 ? 2.96 : -3.66, s > 0 ? 3.66 : -2.96, FL - 0.05, FL + 0.01, -1.3, 1.3, 1);
  }
  const rail = (a, b) => {
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.105)),
      dx = (b[0] - a[0]) / n,
      dz = (b[1] - a[1]) / n;
    K.beam([a[0], FL + 0.185, a[1]], [b[0], FL + 0.185, b[1]], 0.05, 0.03, 1, 0.006);
    K.beam([a[0], FL + 0.025, a[1]], [b[0], FL + 0.025, b[1]], 0.045, 0.03, 1, 0.006);
    for (let k = 0; k <= n; k++) {
      const x = a[0] + dx * k,
        z = a[1] + dz * k;
      if (k % 7 === 0 || k === n) box(x - 0.035, x + 0.035, FL, FL + 0.215, z - 0.035, z + 0.035, 1, 0.006);
      else K.rod([x, FL + 0.03, z], [x, FL + 0.175, z], 0.017, 0.012, 5, 1, false);
    }
  };
  for (const s of [-1, 1]) {
    rail([s * 1.62, 2.42], [s * 3.58, 2.42]);
    rail([s * 3.58, 2.42], [s * 3.58, -2.42]);
    rail([s * 1.62, -2.42], [s * 3.58, -2.42]);
  }
  // drum, entablature, blank brick attic, cornice
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [R, FL - 0.05],
      [R, 1.93],
    ],
    64,
    0,
  );
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [R + 0.03, FL],
      [R + 0.03, FL + 0.07],
      [R, FL + 0.08],
    ],
    64,
    1,
  );
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [R, 1.895],
      [R + 0.03, 1.9],
      [R + 0.03, 1.975],
      [R + 0.045, 1.98],
      [R + 0.045, 1.995],
      [R + 0.03, 2.0],
      [R + 0.03, 2.05],
      [R + 0.055, 2.065],
      [R + 0.055, 2.095],
      [R + 0.13, 2.1],
      [R + 0.14, 2.155],
      [R - 0.03, 2.175],
    ],
    64,
    1,
  );
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [R - 0.02, 2.15],
      [R - 0.02, 2.73],
    ],
    64,
    0,
  );
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [R - 0.01, 2.7],
      [R + 0.04, 2.72],
      [R + 0.05, 2.78],
      [R + 0.12, 2.82],
      [R + 0.13, CORN],
      [R - 0.3, CORN + 0.02],
    ],
    64,
    1,
  );
  const around = (a) => Math.min(Math.abs(Math.sin(a) * R), 9) < 1.36; // the north and south blocks cover this part of the drum
  for (let k = 0; k < 72; k++) {
    const a = ((k + 0.5) / 72) * PI * 2;
    if (around(a)) continue;
    K.box([0, 2.082, 0.09], [0.028, 0.017, 0.034], 1, 0.004, wall([Math.sin(a) * R, 0, Math.cos(a) * R], a));
  } // modillions under the cornice
  // a small pediment over an opening: frieze, shelf, two raking mouldings
  const hood = (F, x, y, hw) => {
    const P = (a, b, c) => add(F.o, add(add(mul(F.x, a + x), mul(F.y, b + y)), mul(F.z, c))),
      h = hw * 0.46;
    K.box([x, y + 0.03, 0.022], [hw * 0.8, 0.032, 0.022], 1, 0.003, F);
    K.box([x, y + 0.072, 0.04], [hw, 0.013, 0.04], 1, 0.003, F);
    K.quad(P(-hw * 0.93, 0.084, 0.034), P(hw * 0.93, 0.084, 0.034), P(0, 0.084 + h, 0.034), P(0, 0.084 + h, 0.034), 1, null, F.z);
    for (const s of [-1, 1]) K.beam(P(s * hw, 0.09, 0.04), P(0, 0.09 + h, 0.04), 0.075, 0.024, 1, 0.003);
  };
  // five bays a side in two rows of twelve over twelve sashes, the lower row under pediments, as on the building
  const lower = (F, x, lit) => {
      pane(F, x, 0.82, 0.12, 0.225, 4, 6, false, lit);
      hood(F, x, 1.075, 0.185);
    },
    upper = (F, x, lit) => pane(F, x, 1.56, 0.12, 0.205, 4, 6, false, lit);
  for (const s of [-1, 1])
    for (let k = -2; k <= 2; k++) {
      const a = (s * PI) / 2 + (k * PI) / 10,
        F = wall([Math.sin(a) * (R - 0.004), 0, Math.cos(a) * (R - 0.004)], a);
      lower(F, 0, 0.3 + (k + 2) * 0.1);
      upper(F, 0, 0.36 + (k + 2) * 0.1);
    }
  // The dome: two low steps, then one unbroken arc up to the glass eye. A single circle, a touch fuller than the survey's so it still reads round from above
  const D0 = 1.13,
    SR = 1.72 / Math.sin(D0),
    D1 = Math.asin(0.315 / SR),
    DY = CORN + 0.1 - SR * Math.cos(D0),
    CN = 20,
    cap = [];
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [1.88, CORN],
      [1.88, CORN + 0.05],
      [1.81, CORN + 0.055],
      [1.81, CORN + 0.1],
      [1.72, CORN + 0.105],
    ],
    64,
    1,
  );
  for (let k = 0; k <= CN; k++) {
    const t = lerp(D0, D1, k / CN);
    cap.push([SR * Math.sin(t), DY + SR * Math.cos(t), t]);
  }
  for (let j = 0; j < CN; j++) {
    const pt = (c, a) => [Math.sin(a) * c[0], c[1], Math.cos(a) * c[0]],
      nn = (c, a) => [Math.sin(a) * Math.sin(c[2]), Math.cos(c[2]), Math.cos(a) * Math.sin(c[2])],
      uv = (c, a) => [c[2] * SR * 1.5, a * 0.4];
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * PI * 2,
        b = ((k + 1) / 64) * PI * 2;
      K.quad(
        pt(cap[j], a),
        pt(cap[j], b),
        pt(cap[j + 1], b),
        pt(cap[j + 1], a),
        2,
        [uv(cap[j], a), uv(cap[j], b), uv(cap[j + 1], b), uv(cap[j + 1], a)],
        [nn(cap[j], a), nn(cap[j], b), nn(cap[j + 1], b), nn(cap[j + 1], a)],
      );
    }
  } // uv runs up the arc, so the copper courses lie in rings
  const top = cap[CN];
  K.lathe(
    [0, top[1], 0],
    Y,
    [
      [top[0] + 0.03, -0.02],
      [top[0] + 0.03, 0.05],
      [top[0] - 0.02, 0.06],
    ],
    28,
    1,
  );
  on(0, 0, [0.75, 0, 0]);
  K.lathe(
    [0, top[1], 0],
    Y,
    [
      [top[0] - 0.02, 0.05],
      [top[0] * 0.7, 0.13],
      [0, 0.17],
    ],
    24,
    3,
  );
  on(0);
  // attic block tying the portico to the drum, then the portico itself: six Corinthian columns, pediment, clock
  const PX = 1.32,
    PZ = 3.28,
    CT = 1.9,
    EAVE = 2.16,
    RIDGE = 2.72,
    HW = PX + 0.17;
  for (const s of [-1, 1]) {
    const zz = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    box(-PX + 0.02, PX - 0.02, s > 0 ? FL : FL - 0.2, 2.73, ...zz(1.2, 2.14), 0); // the square block behind each front rises to the cornice
    box(-PX - 0.06, PX + 0.06, 2.72, 2.79, ...zz(1.1, 2.2), 1, 0.006);
    box(-PX - 0.12, PX + 0.12, 2.785, CORN - 0.008, ...zz(1.1, 2.26), 1, 0.01);
  }
  box(-PX - 0.03, PX + 0.03, CT, 2.06, -2.19, -1.3, 1, 0.006);
  box(-PX - 0.12, PX + 0.12, 2.095, 2.16, -2.29, -1.3, 1, 0.01);
  for (let k = 0; k < 19; k++) {
    const x = lerp(-PX, PX, k / 18);
    box(x - 0.028, x + 0.028, 2.05, 2.1, -2.25, -2.15, 1, 0.004);
  }
  {
    const N = wall([0, 0, -2.142], PI);
    for (const s of [-1, 1]) {
      lower(N, s * 0.53, 0.6);
      upper(N, s * 0.53, 0.66);
    }
    upper(N, 0, 0.7);
    K.box([0, FL + 0.32, 0.01], [0.15, 0.32, 0.012], 12, 0.004, N);
    for (const s of [-1, 1]) K.box([s * 0.175, FL + 0.32, 0.022], [0.025, 0.33, 0.022], 1, 0.004, N);
    hood(N, 0, 1.09, 0.25);
  }
  box(-PX - 0.1, PX + 0.1, -0.88, FL + 0.024, 2.1, PZ + 0.18, 10); // porch floor: clear of the terrace trim that runs under it
  const column = (x, z) => {
    box(x - 0.115, x + 0.115, FL, FL + 0.04, z - 0.115, z + 0.115, 1, 0.006);
    K.lathe(
      [x, FL + 0.04, z],
      Y,
      [
        [0.112, 0],
        [0.114, 0.025],
        [0.094, 0.04],
        [0.1, 0.06],
        [0.086, 0.075],
        [0.085, 0.45],
        [0.074, 1.18],
        [0.082, 1.19],
        [0.076, 1.21],
        [0.09, 1.27],
        [0.088, 1.29],
        [0.112, 1.35],
        [0.1, 1.36],
      ],
      14,
      1,
    );
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * PI * 2,
        c = Math.sin(a),
        s = Math.cos(a);
      K.beam([x + c * 0.08, FL + 1.27, z + s * 0.08], [x + c * 0.118, FL + 1.37, z + s * 0.118], 0.035, 0.018, 1, 0.004);
    }
    box(x - 0.115, x + 0.115, CT - 0.045, CT, z - 0.115, z + 0.115, 1, 0.006);
  };
  for (let k = 0; k < 6; k++) column(-PX + (k * PX * 2) / 5, PZ);
  for (const s of [-1, 1]) {
    column(s * PX, PZ - 0.53);
    box(s * PX - 0.085, s * PX + 0.085, FL, CT, 2.12, 2.2, 1, 0.006);
  }
  box(-HW + 0.05, HW - 0.05, CT, EAVE - 0.08, 1.3, PZ + 0.12, 1);
  box(-HW + 0.02, HW - 0.02, CT + 0.08, CT + 0.1, 1.31, PZ + 0.145, 1, 0.004);
  box(-HW - 0.05, HW + 0.05, EAVE - 0.08, EAVE, 1.29, PZ + 0.24, 1, 0.012);
  for (let k = 0; k < 24; k++) {
    const x = lerp(-HW + 0.06, HW - 0.06, k / 23);
    box(x - 0.025, x + 0.025, EAVE - 0.125, EAVE - 0.08, PZ + 0.12, PZ + 0.18, 1, 0.004);
  }
  const zf = PZ + 0.1,
    rise = (RIDGE - EAVE) / (HW + 0.05),
    W1 = HW + 0.05;
  K.quad([-W1 + 0.08, EAVE, zf], [W1 - 0.08, EAVE, zf], [0, RIDGE - 0.04, zf], [0, RIDGE - 0.04, zf], 1, null, [0, 0, 1]);
  for (const s of [-1, 1]) {
    const a = [s * W1, EAVE + 0.03, 0],
      b = [0, RIDGE + 0.03, 0],
      up = [-s * rise, 1, 0],
      q = Math.hypot(...up),
      n = [(s * rise) / q, 1 / q, 0],
      A = (z) => [a[0], a[1], z],
      B = (z) => [b[0], b[1], z],
      v = s > 0 ? [A(PZ + 0.26), A(1.0), B(1.0), B(PZ + 0.26)] : [A(1.0), A(PZ + 0.26), B(PZ + 0.26), B(1.0)];
    K.quad(
      ...v,
      2,
      [
        [0, 0],
        [2.4, 0],
        [2.4, 1.4],
        [0, 1.4],
      ],
      n,
    );
    K.beam([a[0], a[1] - 0.03, PZ + 0.17], [b[0], b[1] - 0.03, PZ + 0.17], 0.18, 0.07, 1, 0.01);
  }
  K.lathe(
    [0, EAVE + 0.235, zf],
    [0, 0, 1],
    [
      [0.14, 0],
      [0.14, 0.03],
      [0.118, 0.032],
    ],
    24,
    1,
  );
  dial(0, EAVE + 0.235, zf + 0.034);
  // portico wall: a window either side between the columns, three above, the great door with a lit room behind it
  const pw = wall([0, 0, 2.142], 0);
  for (const s of [-1, 1]) {
    lower(pw, s * 0.53, 0.3);
    upper(pw, s * 0.53, 0.4);
  }
  upper(pw, 0, 0.45);
  hood(pw, 0, 1.1, 0.25);
  on(0, 0, [0.12, 0, 0]);
  K.quad([-0.17, FL, 2.15], [0.17, FL, 2.15], [0.17, 1.08, 2.15], [-0.17, 1.08, 2.15], 14, [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]);
  on(0);
  for (const s of [-1, 1]) box(s * 0.2 - 0.03, s * 0.2 + 0.03, FL, 1.1, 2.14, 2.19, 1, 0.006);
  box(-0.23, 0.23, 1.08, 1.13, 2.14, 2.195, 1, 0.006);
  for (const s of [-1, 1]) {
    on(0, 1, [s * 0.17, s, 2.165]);
    box(s > 0 ? 0.004 : -0.17, s > 0 ? 0.17 : -0.004, FL + 0.01, 1.08, 2.155, 2.175, 12, 0.003);
    for (let k = 0; k < 4; k++)
      box(s * 0.087 - 0.05, s * 0.087 + 0.05, FL + 0.05 + k * 0.148, FL + 0.16 + k * 0.148, 2.17, 2.182, 12, 0.006);
  }
  on(0);
  for (let k = 0; k < 7; k++) box(-PX - 0.02, PX + 0.02, -0.4, FL - 0.02 - k * 0.064, PZ + 0.12, PZ + 0.24 + k * 0.105, 10, 0.006); // the long steps
  for (const s of [-1, 1]) box(s * (PX + 0.13) - 0.12, s * (PX + 0.13) + 0.12, -0.5, FL + 0.02, PZ + 0.1, PZ + 0.95, 10, 0.012);
  boxes.push([
    [-3.7, 0, -2.5],
    [3.7, 4.2, 3.9],
  ]);

  /* ---------- 1. Summit lookout: four storeys, one for each role ---------- */
  on(1);
  const LV = [0.05, 0.86, 1.67, 2.48],
    half = (y) => lerp(0.74, 0.46, y / 2.5),
    post = (x, z) => K.beam([x * half(-0.3), -0.35, z * half(-0.3)], [x * half(2.5), 2.5, z * half(2.5)], 0.075, 0.075, 4);
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      post(x, z);
      const fx = x * half(0),
        fz = z * half(0),
        pad = (r, y0, y1, m, b) => box(fx - r, fx + r, y0, y1, fz - r, fz + r, m, b);
      pad(0.17, -0.5, 0.045, 10, 0.03);
      pad(0.115, 0, 0.12, 10, 0.02);
      pad(0.062, 0.1, 0.17, 7, 0.006);
    } // a low stone footing in level ground, a plinth, an iron shoe
  for (const s of [-1, 1]) {
    const h = half(0.2);
    K.beam([-h, 0.215, s * h], [h, 0.215, s * h], 0.045, 0.06, 4, 0.006);
    K.beam([s * h, 0.215, -h], [s * h, 0.215, h], 0.052, 0.054, 4, 0.006);
  } // sills tie the four legs together
  for (let l = 0; l < 3; l++) {
    const y0 = LV[l],
      y1 = LV[l + 1],
      a = half(y0),
      b = half(y1);
    for (const s of [-1, 1])
      for (const ax of [0, 1]) {
        const P = (u, y, h) => (ax ? [s * h, y, u * h] : [u * h, y, s * h]);
        const f = l ? 0.08 : 0.2;
        K.beam(P(-1, y0 + f, a), P(1, y1 - 0.1, b), 0.03, 0.05, 4, 0.006);
        K.beam(P(1, y0 + f, a), P(-1, y1 - 0.1, b), 0.038, 0.05, 4, 0.006);
        K.beam(P(-1, y1 - 0.05, b), P(1, y1 - 0.05, b), 0.06, 0.08, 4, 0.008);
      }
    if (l < 2) {
      for (let k = 0; k < 5; k++) {
        const z = lerp(-b, b, (k + 0.5) / 5);
        box(-b, b * 0.35, y1 - 0.02, y1 + 0.02, z - b / 5.4, z + b / 5.4, 4, 0.005);
      }
    }
    const dir = l % 2 ? -1 : 1,
      zq = (l % 2 ? -1 : 1) * b * 0.5;
    for (let k = 0; k < 8; k++) {
      const t = (k + 0.5) / 8;
      box(
        lerp(-0.42, 0.42, t) * dir - 0.055,
        lerp(-0.42, 0.42, t) * dir + 0.055,
        lerp(y0, y1, t) - 0.012,
        lerp(y0, y1, t) + 0.012,
        zq - 0.12,
        zq + 0.12,
        4,
        0.004,
      );
    }
    for (const e of [-0.13, 0.13]) K.beam([-0.46 * dir, y0, zq + e], [0.46 * dir, y1, zq + e], 0.02, 0.06, 4, 0.004);
  }
  const lantern = (id, x, y, z, lit) => {
    on(id);
    K.lathe(
      [x, y + 0.055, z],
      Y,
      [
        [0.05, 0],
        [0.015, 0.04],
        [0, 0.045],
      ],
      8,
      7,
    );
    K.lathe(
      [x, y - 0.065, z],
      Y,
      [
        [0, 0],
        [0.042, 0.002],
        [0.042, 0.015],
      ],
      8,
      7,
    );
    on(id, 0, [lit, 0, 0]);
    K.lathe(
      [x, y - 0.052, z],
      Y,
      [
        [0.034, 0],
        [0.042, 0.05],
        [0.034, 0.108],
      ],
      8,
      8,
    );
    on(id);
  };
  for (let l = 0; l < 3; l++) {
    const y = LV[l] + (l ? 0.62 : 0.6),
      h = half(y) + 0.05;
    for (const s of [-1, 1]) lantern(1, s * h, y, h, 0.1 + l * 0.2);
  }
  const CB = 0.52,
    cy = 2.5;
  box(-0.84, 0.84, cy - 0.04, cy, -0.84, 0.84, 4, 0.01);
  for (const s of [-1, 1])
    for (const ax of [0, 1])
      for (const [y, w] of [
        [cy + 0.27, 0.035],
        [cy + 0.14, 0.022],
      ]) {
        const P = (u) => (ax ? [s * 0.81, y, u * 0.81] : [u * 0.81, y, s * 0.81]);
        K.beam(P(-1), P(1), w, w, 4, 0.004);
      }
  for (let k = 0; k < 12; k++) {
    const e = Math.floor(k / 3),
      u = ((k % 3) / 3) * 2 - 1,
      p = [
        [u, 1],
        [1, -u],
        [-u, -1],
        [-1, u],
      ][e];
    box(p[0] * 0.81 - 0.02, p[0] * 0.81 + 0.02, cy, cy + 0.29, p[1] * 0.81 - 0.02, p[1] * 0.81 + 0.02, 4, 0.004);
  }
  box(-CB, CB, cy, cy + 0.24, -CB, CB, 9, 0.006);
  for (const x of [-1, 1])
    for (const z of [-1, 1]) box(x * CB - 0.035, x * CB + 0.035, cy, cy + 0.7, z * CB - 0.035, z * CB + 0.035, 4, 0.006);
  box(-CB - 0.02, CB + 0.02, cy + 0.62, cy + 0.7, -CB - 0.02, CB + 0.02, 4, 0.006);
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2,
      F = wall([Math.sin(a) * (CB - 0.03), 0, Math.cos(a) * (CB - 0.03)], a);
    pane(F, 0, cy + 0.43, CB - 0.07, 0.17, 5, 2, false, 0.75, 4);
  }
  const hip = (y, hw, hz, rx, h, m) => {
    const c = [
        [-hw, y, hz],
        [hw, y, hz],
        [hw, y, -hz],
        [-hw, y, -hz],
      ],
      r0 = [-rx, y + h, 0],
      r1 = [rx, y + h, 0]; // hipped roof with a closed underside
    const f = (a, b, c1, d, w, s) =>
      K.quad(a, b, c1, d, m, [
        [-w, 0],
        [w, 0],
        [rx && w === hw ? rx : 0, s],
        [rx && w === hw ? -rx : 0, s],
      ]);
    f(c[0], c[1], r1, r0, hw, Math.hypot(h, hz));
    f(c[1], c[2], r1, r1, hz, Math.hypot(h, hw - rx));
    f(c[2], c[3], r0, r1, hw, Math.hypot(h, hz));
    f(c[3], c[0], r0, r0, hz, Math.hypot(h, hw - rx));
    K.box([0, y - 0.02, 0], [hw, 0.022, hz], 4, 0.006);
  };
  hip(cy + 0.72, 0.8, 0.8, 0, 0.5, 5);
  K.rod([0, cy + 1.18, 0], [0, cy + 1.85, 0], 0.018, 0.012, 6, 7);
  K.lathe(
    [0, cy + 1.85, 0],
    Y,
    [
      [0.03, 0],
      [0.03, 0.03],
      [0, 0.045],
    ],
    8,
    7,
  );
  on(1, 3, [0.015, 0, 0]);
  for (let k = 0; k < 8; k++) {
    const a = 0.015 + k * 0.06,
      b = a + 0.06,
      h = (x) => 0.13 - (x - 0.015) * 0.12;
    K.quad([a, cy + 1.68 - h(a), 0], [b, cy + 1.68 - h(b), 0], [b, cy + 1.68 + h(b), 0], [a, cy + 1.68 + h(a), 0], 13, null, [0, 0, 1]);
  }
  boxes.push([
    [-0.84, 0, -0.84],
    [0.84, 4.3, 0.84],
  ]);

  /* ---------- 2. Lighthouse ---------- */
  on(2);
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [0.95, -1.4],
      [0.9, 0.12],
      [0.84, 0.18],
      [0, 0.18],
    ],
    28,
    10,
  );
  const LR = (y) => lerp(0.62, 0.38, Math.pow((y - 0.18) / 2.72, 0.85));
  const bands = [0.18, 0.72, 1.27, 1.81, 2.36, 2.9];
  for (let k = 0; k < 5; k++) {
    const prof = [];
    for (let i = 0; i <= 3; i++) {
      const y = lerp(bands[k], bands[k + 1], i / 3);
      prof.push([LR(y), y]);
    }
    K.lathe([0, 0, 0], Y, prof, 32, k % 2 ? 6 : 1);
  }
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [0.66, 0.18],
      [0.66, 0.26],
      [0.61, 0.3],
    ],
    32,
    10,
  );
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [0.38, 2.86],
      [0.52, 2.95],
      [0.58, 2.97],
      [0.58, 3.02],
      [0, 3.02],
    ],
    28,
    7,
  );
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * PI * 2,
      c = Math.sin(a) * 0.55,
      s = Math.cos(a) * 0.55;
    K.rod([c, 3.02, s], [c, 3.24, s], 0.01, 0.01, 5, 7, false);
  }
  for (const y of [3.13, 3.24])
    K.lathe(
      [0, y, 0],
      Y,
      [
        [0.54, 0],
        [0.56, 0],
        [0.56, 0.018],
        [0.54, 0.018],
        [0.54, 0],
      ],
      28,
      7,
    );
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [0.31, 3.02],
      [0.31, 3.14],
    ],
    16,
    1,
  );
  on(2, 0, [0.05, 0, 0]);
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [0.1, 3.2],
      [0.17, 3.3],
      [0.17, 3.42],
      [0.1, 3.52],
    ],
    16,
    8,
  );
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [0.1, 3.14],
      [0.1, 3.2],
    ],
    12,
    7,
  );
  on(2);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * PI * 2 + 0.2,
      b = a + PI / 4,
      p = (t, y) => [Math.sin(t) * 0.3, y, Math.cos(t) * 0.3];
    K.rod(p(a, 3.14), p(a, 3.6), 0.014, 0.014, 5, 7, false);
    K.beam(p(a, 3.37), p(b, 3.37), 0.014, 0.014, 7, 0.002);
  }
  K.lathe(
    [0, 0, 0],
    Y,
    [
      [0.3, 3.56],
      [0.4, 3.58],
      [0.4, 3.62],
      [0.32, 3.72],
      [0.18, 3.84],
      [0.06, 3.9],
      [0.05, 3.96],
      [0.075, 4.0],
      [0.05, 4.05],
      [0, 4.07],
    ],
    28,
    6,
  );
  K.rod([0, 4.05, 0], [0, 4.32, 0], 0.01, 0.006, 5, 7);
  for (const [y, a] of [
    [0.98, 0.5],
    [1.55, -0.35],
    [2.12, 0.5],
  ])
    pane(wall([Math.sin(a) * (LR(y) - 0.012), 0, Math.cos(a) * (LR(y) - 0.012)], a), 0, y, 0.055, 0.075, 2, 2, true, 0.2 + y * 0.12);
  box(-0.13, 0.13, 0.18, 0.62, 0.5, 0.63, 1, 0.01);
  box(-0.09, 0.09, 0.18, 0.55, 0.6, 0.645, 12, 0.006);
  for (let k = 0; k < 3; k++) box(-0.2 - k * 0.008, 0.2 + k * 0.008, -0.3, 0.14 - k * 0.08, 0.7, 0.93 + k * 0.1, 10);
  boxes.push([
    [-0.62, 0, -0.62],
    [0.62, 4.2, 0.62],
  ]);

  /* ---------- 3. Railway depot: platform following the curve, hipped canopy, signal, luggage ---------- */
  on(3);
  const P0 = 0.72,
    BX = 1.12,
    bx = -0.55,
    Z0 = -0.78,
    Z1 = 0.22,
    WT = P0 + 1.06,
    XL = -2.4,
    XR = 2.4,
    ZB = -0.98,
    NOSE = 1.14; // NOSE: platform edge to track centre. Ties end at 0.76, ballast at 1.02
  const edge = (() => {
    // front edge at a given x, `back` further from the rails. Read off the track itself, so the gap never changes along the bend
    const d = W.SITES.find((s) => s.key === 'depot'),
      c = Math.cos(d.yaw),
      n = Math.sin(d.yaw),
      row = (back) =>
        [-1, 1]
          .map((q) =>
            [...Array(81).keys()].map((k) => {
              const p = W.track.at(W.depotS + (k - 40) * 0.1, q * (NOSE + back), 0),
                x = p[0] - d.x,
                z = p[2] - d.z;
              return [x * c - z * n, x * n + z * c];
            }),
          )
          .sort((a, b) => a[40][1] - b[40][1])[0]
          .sort((a, b) => a[0] - b[0]),
      memo = {};
    return (x, back = 0) => {
      const r = memo[back] || (memo[back] = row(back));
      let k = 1;
      while (k < r.length - 1 && r[k][0] < x) k++;
      const [a, b] = [r[k - 1], r[k]];
      return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
    };
  })();
  {
    const LIP = 0.03,
      x0 = XL - LIP,
      x1 = XR + LIP,
      zb = ZB - LIP,
      low = P0 - 0.07,
      cols = [x0, XL + 0.12];
    for (let k = 1; k < 28; k++) cols.push(lerp(XL + 0.12, XR - 0.12, k / 28));
    cols.push(XR - 0.12, x1);
    const flat = (xa, xb, za, zb2, m, uv) => {
      const p = (x, z) => [x, P0, z(x)],
        q = [p(xa, zb2), p(xb, zb2), p(xb, za), p(xa, za)];
      K.quad(...q, m, q.map(uv), Y);
    }; // za: far side, zb2: near side
    for (let k = 0; k < cols.length - 1; k++) {
      const a = cols[k],
        b = cols[k + 1];
      if (!k || k === cols.length - 2)
        flat(
          a,
          b,
          () => zb,
          (x) => edge(x),
          19,
          (p) => [p[2], p[0]],
        ); // coping across each end
      else {
        flat(
          a,
          b,
          (x) => edge(x, 0.16),
          (x) => edge(x),
          19,
          (p) => [p[0], p[2]],
        );
        flat(
          a,
          b,
          (x) => edge(x, 0.25),
          (x) => edge(x, 0.16),
          18,
          (p) => [p[0], p[2]],
        );
        flat(
          a,
          b,
          (x) => edge(x, 0.285),
          (x) => edge(x, 0.25),
          1,
          (p) => [p[0], p[2]],
        );
        flat(
          a,
          b,
          () => ZB + 0.12,
          (x) => edge(x, 0.285),
          18,
          (p) => [p[0], p[2]],
        );
        flat(
          a,
          b,
          () => zb,
          () => ZB + 0.12,
          19,
          (p) => [p[0], p[2]],
        );
      }
      K.quad([a, low, edge(a)], [b, low, edge(b)], [b, P0, edge(b)], [a, P0, edge(a)], 19, [
        [a, 0],
        [b, 0],
        [b, 0.07],
        [a, 0.07],
      ]);
      const A = Math.max(a, XL),
        B = Math.min(b, XR),
        f = (x) => edge(x, 0.045);
      K.quad([A, low, f(A)], [B, low, f(B)], [B, low, edge(B)], [A, low, edge(A)], 19);
      K.quad([A, -1.9, f(A)], [B, -1.9, f(B)], [B, low, f(B)], [A, low, f(A)], 10, [
        [A, -1.9],
        [B, -1.9],
        [B, low],
        [A, low],
      ]);
    }
    K.quad([x1, low, zb], [x0, low, zb], [x0, P0, zb], [x1, P0, zb], 19, [
      [x1, 0],
      [x0, 0],
      [x0, 0.07],
      [x1, 0.07],
    ]);
    K.quad([XR, -1.9, ZB], [XL, -1.9, ZB], [XL, low, ZB], [XR, low, ZB], 10, [
      [XR, -1.9],
      [XL, -1.9],
      [XL, low],
      [XR, low],
    ]);
    for (const [x, o] of [
      [XL, x0],
      [XR, x1],
    ]) {
      const s = x > 0,
        side = (X, y0, y1, za, zc, m) => {
          const q = [
            [X, y0, zc],
            [X, y0, za],
            [X, y1, za],
            [X, y1, zc],
          ];
          s
            ? K.quad(
                ...q,
                m,
                q.map((p) => [p[2], p[1]]),
              )
            : K.quad(
                q[1],
                q[0],
                q[3],
                q[2],
                m,
                [q[1], q[0], q[3], q[2]].map((p) => [p[2], p[1]]),
              );
        };
      side(o, low, P0, zb, edge(o), 19);
      side(x, -1.9, low, ZB, edge(x, 0.045), 10);
    }
    for (let k = 0; k < 3; k++) box(x0 - 0.17 * (k + 1), x0 - 0.17 * k + 0.004, -0.6, P0 - 0.18 * (k + 1), -0.93, -0.44, 19, 0.008); // steps down to the grass
    const post = (x, z) => {
        box(x - 0.022, x + 0.022, P0, P0 + 0.42, z - 0.022, z + 0.022, 1, 0.005);
        box(x - 0.03, x + 0.03, P0 + 0.42, P0 + 0.445, z - 0.03, z + 0.03, 1, 0.005);
      },
      rails = (a, b) => {
        for (const y of [0.17, 0.34]) K.beam([a[0], P0 + y, a[1]], [b[0], P0 + y, b[1]], 0.02, 0.035, 1, 0.004);
      };
    const zf = ZB + 0.06,
      xr = XR - 0.06,
      xl = XL + 0.06,
      ze = edge(xr) - 0.42,
      zl = edge(xl) - 0.36;
    for (let k = 0; k <= 3; k++) post(lerp(0.85, xr, k / 3), zf);
    rails([0.85, zf], [xr, zf]);
    for (let k = 1; k <= 2; k++) post(xr, lerp(zf, ze, k / 2));
    rails([xr, zf], [xr, ze]);
    for (let k = 0; k <= 1; k++) post(xl, lerp(-0.4, zl, k));
    rails([xl, -0.4], [xl, zl]);
  }
  box(bx - BX, bx + BX, P0, P0 + 0.36, Z0, Z1, 0, 0.006);
  box(bx - BX - 0.015, bx + BX + 0.015, P0 + 0.36, P0 + 0.4, Z0 - 0.015, Z1 + 0.015, 1, 0.006);
  box(bx - BX + 0.01, bx + BX - 0.01, P0 + 0.4, WT, Z0 + 0.01, Z1 - 0.01, 9, 0.004);
  for (const x of [-1, 1])
    for (const z of [Z0, Z1]) box(bx + x * BX - 0.03, bx + x * BX + 0.03, P0 + 0.4, WT, z - 0.03, z + 0.03, 1, 0.006);
  box(bx - BX - 0.02, bx + BX + 0.02, WT - 0.06, WT, Z0 - 0.02, Z1 + 0.02, 1, 0.006);
  const front = wall([bx, 0, Z1], 0),
    back = wall([bx, 0, Z0], PI),
    gE = wall([bx + BX, 0, (Z0 + Z1) / 2], PI / 2),
    gW = wall([bx - BX, 0, (Z0 + Z1) / 2], -PI / 2);
  for (const s of [-1, 1]) {
    pane(front, s * 0.68, P0 + 0.68, 0.2, 0.2, 4, 4, false, 0.35 + s * 0.1);
    pane(back, s * 0.55, P0 + 0.68, 0.2, 0.2, 4, 4, false, 0.5);
  }
  pane(gE, 0, P0 + 0.68, 0.2, 0.2, 4, 4, false, 0.55);
  pane(gW, 0, P0 + 0.68, 0.2, 0.2, 4, 4, false, 0.3);
  box(bx - 0.19, bx + 0.19, P0, P0 + 0.86, Z1 - 0.02, Z1 + 0.03, 1, 0.008);
  box(bx - 0.145, bx + 0.145, P0, P0 + 0.62, Z1, Z1 + 0.045, 12, 0.006);
  on(3, 0, [0.3, 0, 0]);
  K.quad(
    [bx - 0.14, P0 + 0.65, Z1 + 0.034],
    [bx + 0.14, P0 + 0.65, Z1 + 0.034],
    [bx + 0.14, P0 + 0.82, Z1 + 0.034],
    [bx - 0.14, P0 + 0.82, Z1 + 0.034],
    3,
    [
      [0, 0],
      [3, 0],
      [3, 1],
      [0, 1],
    ],
  );
  on(3);
  {
    const n = K.v.length,
      st = 14;
    hip(WT + 0.03, BX + 0.42, 0.95, 0.72, 0.56, 5);
    for (let k = n; k < K.v.length; k += st) {
      K.v[k] += bx;
      K.v[k + 2] -= 0.28;
    }
  }
  for (const x of [-1.05, -0.35, 0.35, 1.05]) {
    K.beam([bx + x, WT - 0.34, Z1 + 0.02], [bx + x, WT, Z1 + 0.42], 0.035, 0.045, 4, 0.005);
    K.beam([bx + x, WT - 0.02, Z1], [bx + x, WT - 0.02, Z1 + 0.5], 0.035, 0.045, 4, 0.005);
  }
  box(bx + 0.46, bx + 0.68, WT + 0.3, WT + 0.86, -0.32, -0.1, 0, 0.01);
  box(bx + 0.42, bx + 0.72, WT + 0.84, WT + 0.9, -0.36, -0.06, 1, 0.01);
  {
    const z = Z1 + 0.56,
      y = WT - 0.12;
    K.rod([bx, y + 0.13, z - 0.1], [bx, y + 0.3, z - 0.1], 0.01, 0.01, 5, 7);
    K.lathe(
      [bx, y, z - 0.13],
      [0, 0, 1],
      [
        [0, 0],
        [0.13, 0],
        [0.14, 0.03],
        [0.14, 0.05],
        [0.118, 0.055],
      ],
      24,
      7,
    );
    dial(bx, y, z - 0.073);
  } // platform clock
  // bench, trunks, lamp posts
  for (const y of [0.17, 0.25, 0.32])
    box(bx - 1.0, bx - 0.36, P0 + y, P0 + y + 0.02, y < 0.2 ? Z1 + 0.09 : Z1 + 0.06, y < 0.2 ? Z1 + 0.25 : Z1 + 0.08, 4, 0.004);
  for (const x of [-0.96, -0.4]) box(bx + x - 0.015, bx + x + 0.015, P0, P0 + 0.17, Z1 + 0.08, Z1 + 0.24, 7, 0.003);
  box(0.92, 1.28, P0, P0 + 0.24, -0.45, -0.2, 6, 0.012);
  box(0.96, 1.22, P0 + 0.24, P0 + 0.4, -0.43, -0.22, 4, 0.012);
  box(0.91, 1.29, P0 + 0.1, P0 + 0.125, -0.46, -0.19, 7, 0.002);
  for (const x of [1.0, 1.2]) box(x - 0.012, x + 0.012, P0, P0 + 0.245, -0.46, -0.19, 7, 0.002);
  for (const x of [-1.98, 1.3]) {
    const z = edge(x) - 0.4;
    K.lathe(
      [x, P0, z],
      Y,
      [
        [0.06, 0],
        [0.045, 0.06],
        [0.022, 0.1],
        [0.018, 1.0],
      ],
      10,
      7,
    );
    lantern(3, x, P0 + 1.07, z, 0.15);
  }
  // semaphore: arm level at rest, drops to "line clear" when the depot is opened
  const SX = 1.75,
    SZ = -0.62;
  K.rod([SX, P0, SZ], [SX, P0 + 2.3, SZ], 0.05, 0.035, 8, 1);
  K.lathe(
    [SX, P0 + 2.3, SZ],
    Y,
    [
      [0.05, 0],
      [0.05, 0.03],
      [0.012, 0.09],
      [0, 0.16],
    ],
    8,
    6,
  );
  for (let k = 0; k < 9; k++)
    K.beam([SX - 0.09, P0 + 0.25 + k * 0.2, SZ - 0.07], [SX + 0.09, P0 + 0.25 + k * 0.2, SZ - 0.07], 0.014, 0.014, 7, 0.002);
  for (const s of [-1, 1]) K.beam([SX + s * 0.09, P0, SZ - 0.07], [SX + s * 0.09, P0 + 1.95, SZ - 0.07], 0.016, 0.016, 7, 0.002);
  on(3, 2, [SX, P0 + 2.05, 0]);
  box(SX - 0.72, SX + 0.1, P0 + 1.98, P0 + 2.12, SZ + 0.05, SZ + 0.075, 6, 0.004);
  box(SX - 0.6, SX - 0.54, P0 + 1.982, P0 + 2.118, SZ + 0.07, SZ + 0.08, 1, 0.002);
  K.lathe(
    [SX + 0.12, P0 + 2.05, SZ + 0.05],
    [0, 0, 1],
    [
      [0.075, 0],
      [0.075, 0.03],
      [0, 0.032],
    ],
    14,
    7,
  );
  on(3, 0, [0.3, 0, 0]);
  K.lathe(
    [SX + 0.12, P0 + 2.05, SZ + 0.02],
    [0, 0, 1],
    [
      [0.05, 0],
      [0.045, 0.09],
      [0, 0.1],
    ],
    12,
    8,
  );
  on(3);
  boxes.push([
    [bx - 1.18, P0 - 0.06, -0.8],
    [bx + 1.12, P0 + 1.54, 0.25],
  ]);

  /* ---------- 4. Notice board: one sheet of paper under a small roof, on its own flagstones across the line ---------- */
  on(4);
  box(-0.74, 0.74, -0.4, 0.05, -0.3, 0.5, 19, 0.02);
  for (const s of [-1, 1]) box(s * 0.5 - 0.04, s * 0.5 + 0.04, -0.1, 1.42, -0.04, 0.04, 4, 0.008);
  box(-0.5, 0.5, 0.4, 1.28, -0.025, 0.02, 4, 0.006);
  for (const y of [0.4, 1.28]) box(-0.53, 0.53, y - 0.03, y + 0.03, -0.046, 0.048, 1, 0.006);
  for (const s of [-1, 1]) box(s * 0.44 - 0.025, s * 0.44 + 0.025, 0.42, 1.26, 0.0, 0.035, 1, 0.004);
  for (const s of [-1, 1]) {
    const a = [-0.68, 1.4, s * 0.26],
      b = [0.68, 1.4, s * 0.26],
      c = [0.68, 1.66, 0],
      d = [-0.68, 1.66, 0];
    s > 0
      ? K.quad(a, b, c, d, 5, [
          [0, 0],
          [1.36, 0],
          [1.36, 0.36],
          [0, 0.36],
        ])
      : K.quad(b, a, d, c, 5, [
          [0, 0],
          [1.36, 0],
          [1.36, 0.36],
          [0, 0.36],
        ]);
    {
      const dn = (p) => [p[0], p[1] - 0.022, p[2]];
      K.quad(dn(b), dn(a), dn(d), dn(c), 4);
    }
    K.beam([-0.69, 1.39, s * 0.26], [0.69, 1.39, s * 0.26], 0.025, 0.04, 4, 0.004);
    K.beam([s * 0.66, 1.4, -0.25], [s * 0.66, 1.65, 0], 0.03, 0.04, 4, 0.004);
    K.beam([s * 0.66, 1.4, 0.25], [s * 0.66, 1.65, 0], 0.03, 0.04, 4, 0.004);
  }
  lantern(4, 0, 1.33, 0.17, 0.1);
  on(4, 4, [0, 0.84, 0.03]);
  K.quad(
    [-0.265, 0.5, 0.032],
    [0.265, 0.5, 0.032],
    [0.265, 1.19, 0.032],
    [-0.265, 1.19, 0.032],
    11,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    [0, 0, 1],
  );
  boxes.push([
    [-0.68, 0, -0.26],
    [0.68, 1.66, 0.3],
  ]);

  /* ---------- 5. Open-air cinema: screen, projector, three rows of benches, a string of bulbs ---------- */
  on(5);
  const SW = 1.4,
    SY0 = 0.74,
    SY1 = SY0 + (SW * 2 * 9) / 16,
    SZ5 = -1.12;
  for (const s of [-1, 1]) {
    box(s * (SW + 0.1) - 0.05, s * (SW + 0.1) + 0.05, -0.5, SY1 + 0.22, SZ5 - 0.06, SZ5 + 0.04, 4, 0.008);
    K.beam([s * (SW - 0.1), 0.04, SZ5 - 0.85], [s * (SW - 0.1), SY1 - 0.25, SZ5 - 0.05], 0.05, 0.05, 4, 0.006);
    box(s * (SW - 0.1) - 0.09, s * (SW - 0.1) + 0.09, -0.4, 0.08, SZ5 - 0.95, SZ5 - 0.77, 10);
  }
  for (const [y, h] of [
    [SY0 - 0.05, 0.05],
    [SY1 + 0.05, 0.05],
  ])
    box(-SW - 0.05, SW + 0.05, y - h, y + h, SZ5 - 0.05, SZ5 + 0.03, 4, 0.008);
  for (let k = 0; k < 9; k++)
    box(-SW - 0.02 + (k * 2.84) / 9, -SW - 0.02 + ((k + 1) * 2.84) / 9 - 0.012, SY0, SY1, SZ5 - 0.045, SZ5 - 0.02, 9, 0.004);
  K.quad(
    [-SW, SY0, SZ5],
    [SW, SY0, SZ5],
    [SW, SY1, SZ5],
    [-SW, SY1, SZ5],
    16,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    [0, 0, 1],
  );
  for (let r = 0; r < 3; r++)
    for (const s of [-1, 1]) {
      const z = -0.28 + r * 0.44,
        a = s > 0 ? 0.17 : -1.02,
        b = a + 0.85,
        y = 0.2 + r * 0.03; // benches with red cushions, an aisle between
      box(a, b, y, y + 0.03, z - 0.09, z + 0.09, 4, 0.005);
      for (let k = 0; k < 3; k++) box(a + 0.025 + k * 0.275, a + 0.275 + k * 0.275, y + 0.03, y + 0.07, z - 0.08, z + 0.08, 17, 0.014);
      box(a, b, y + 0.16, y + 0.27, z + 0.1, z + 0.125, 4, 0.005);
      for (const x of [a + 0.05, b - 0.05]) {
        box(x - 0.018, x + 0.018, -0.1, y, z - 0.07, z + 0.07, 4, 0.004);
        box(x - 0.015, x + 0.015, y, y + 0.27, z + 0.085, z + 0.11, 4, 0.003);
      }
    }
  // projector on its stand, two reels, lens towards the screen
  const PY = 0.98,
    PZ5 = 1.3;
  for (const [x, z] of [
    [-0.17, 0.2],
    [0.17, 0.2],
    [0, -0.2],
  ])
    K.rod([x, -0.1, PZ5 + z], [0, PY - 0.14, PZ5], 0.018, 0.018, 6, 7);
  box(-0.12, 0.12, PY - 0.16, PY - 0.12, PZ5 - 0.16, PZ5 + 0.16, 4, 0.006);
  box(-0.085, 0.085, PY - 0.12, PY + 0.12, PZ5 - 0.16, PZ5 + 0.16, 7, 0.014);
  for (const z of [-0.12, 0.14]) {
    K.beam([0, PY + 0.1, PZ5 + z * 0.6], [0, PY + 0.26, PZ5 + z], 0.03, 0.03, 7, 0.003);
    K.lathe(
      [-0.025, PY + 0.27, PZ5 + z],
      [1, 0, 0],
      [
        [0, 0],
        [0.125, 0],
        [0.13, 0.01],
        [0.13, 0.04],
        [0.125, 0.05],
        [0, 0.05],
      ],
      20,
      6,
    );
    K.lathe(
      [0.026, PY + 0.27, PZ5 + z],
      [1, 0, 0],
      [
        [0.05, 0],
        [0.05, 0.012],
        [0, 0.014],
      ],
      14,
      7,
    );
  }
  K.lathe(
    [0, PY, PZ5 - 0.16],
    [0, 0, -1],
    [
      [0.05, 0],
      [0.05, 0.05],
      [0.062, 0.06],
      [0.062, 0.1],
      [0.045, 0.1],
    ],
    14,
    7,
  );
  on(5, 0, [0.02, 0, 0]);
  K.lathe(
    [0, PY, PZ5 - 0.25],
    [0, 0, -1],
    [
      [0.045, 0],
      [0, 0.012],
    ],
    14,
    8,
  );
  on(5);
  for (const s of [-1, 1]) {
    const x = s * 1.62,
      z = 1.25;
    K.rod([x, -0.4, z], [x, 1.72, z], 0.03, 0.022, 7, 4);
    K.lathe(
      [x, 1.72, z],
      Y,
      [
        [0.035, 0],
        [0.035, 0.03],
        [0, 0.05],
      ],
      8,
      7,
    ); // bulbs sag from the screen to a pole on each side
    const a = [s * (SW + 0.1), SY1 + 0.18, SZ5],
      b = [x, 1.7, z],
      at5 = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - Math.sin(t * PI) * 0.26, lerp(a[2], b[2], t)];
    for (let k = 0; k < 12; k++) K.rod(at5(k / 12), at5((k + 1) / 12), 0.006, 0.006, 4, 7, false);
    for (let k = 1; k < 9; k++) {
      const p = at5(k / 9);
      on(5, 0, [0.02 + k * 0.012, 0, 0]);
      K.lathe(
        [p[0], p[1] - 0.062, p[2]],
        Y,
        [
          [0, 0],
          [0.024, 0.014],
          [0.026, 0.032],
          [0.012, 0.054],
        ],
        8,
        8,
      );
    }
    on(5);
  }
  for (const s of [-1, 1]) {
    box(s * 1.18 - 0.1, s * 1.18 + 0.1, 0, 0.42, SZ5 + 0.14, SZ5 + 0.32, 4, 0.01);
    K.lathe(
      [s * 1.18, 0.27, SZ5 + 0.32],
      [0, 0, 1],
      [
        [0.075, 0],
        [0.075, 0.012],
        [0.06, 0.014],
        [0, 0.004],
      ],
      16,
      7,
    );
  }
  boxes.push([
    [-1.6, 0, -1.2],
    [1.6, 2.6, 1.45],
  ]);

  // World frame for each landmark
  const S = Object.fromEntries(W.SITES.map((s) => [s.key, s])),
    frame = (s) => {
      const k = s.scale || 1,
        c = Math.cos(s.yaw) * k,
        n = Math.sin(s.yaw) * k;
      return [c, 0, -n, 0, 0, k, 0, 0, n, 0, c, 0, s.x, s.y, s.z, 1];
    };
  const at = (m, p) => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]);
  const mats = [frame(S.rotunda), frame(S.lookout), frame(S.light), frame(S.depot), frame(S.board), frame(S.cinema)];
  return { kit: K, mats, boxes, at, lens: at(mats[2], [0, 3.36, 0]), film: { lens: [0, PY, PZ5 - 0.26], x: SW, y0: SY0, y1: SY1, z: SZ5 } };
}
