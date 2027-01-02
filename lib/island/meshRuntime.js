/* Shared mesh constants, worker-payload hydration, and fast single-pass marching-squares logo builder (no heavy mesh generation). */
export const MESH_CONST = { BW: 1.12, SPR: 1.42, CR: 2.72, DR: 0.43, LM_BASE: 3.41, MAX_FIND_PARTS: 26, MAX_LAMPS: 24 };

const SEG_LUT = [null, [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [2, 3], [2, 0], [0, 1, 2, 3], [2, 1], [1, 3], [1, 0], [0, 3], null];

// Incremental single-pass marching-squares logo extruder backed by growable typed arrays (emits front + back sides in one grid scan)
export function createLogoBuilder(SLOTS, logoY, logoZ) {
  let vCap = 16384 * 10,
    iCap = 24576,
    V = new Float32Array(vCap),
    I = new Uint32Array(iCap),
    vn = 0,
    il = 0,
    cnt = 0;
  const DEPTH = 0.075,
    T0 = 0.5;
  const growV = (need) => {
    if (vn + need <= vCap) return;
    while (vn + need > vCap) vCap *= 2;
    const nV = new Float32Array(vCap);
    nV.set(V);
    V = nV;
  };
  const growI = (need) => {
    if (il + need <= iCap) return;
    while (il + need > iCap) iCap *= 2;
    const nI = new Uint32Array(iCap);
    nI.set(I);
    I = nI;
  };
  const emitQuad = (a, b, d, e) => {
    growI(6);
    I[il++] = a;
    I[il++] = b;
    I[il++] = d;
    I[il++] = a;
    I[il++] = d;
    I[il++] = e;
  };
  return {
    count: SLOTS.length,
    addSlot(c, G, uv) {
      if (!G) return;
      const sl = SLOTS[c],
        w = sl.w,
        h = w / sl.ar,
        x0 = sl.x || 0,
        cy = sl.y || logoY,
        z0 = sl.z || logoZ;
      const gn = G.n,
        gm = G.m,
        ga = G.a,
        invN1 = 1 / (gn - 1),
        invM1 = 1 / (gm - 1),
        sx5 = 5 / gn,
        sy5 = 5 / gm,
        u0 = uv.u0,
        du = uv.u1 - u0,
        v0 = uv.v0,
        dv = uv.v1 - v0;
      const emit = (px, py, s, z, nx, ny, nz, side) => {
        growV(10);
        const u = px * invN1,
          v = py * invM1;
        V[vn++] = x0 + (u - 0.5) * w * s;
        V[vn++] = cy + (0.5 - v) * h;
        V[vn++] = s * z;
        V[vn++] = nx * s;
        V[vn++] = ny;
        V[vn++] = nz * s;
        V[vn++] = u0 + du * (u - nx * side * sx5);
        V[vn++] = v0 + dv * (v + ny * side * sy5);
        V[vn++] = side;
        V[vn++] = c;
        return cnt++;
      };
      for (let s = 1; s >= -1; s -= 2) {
        const a = emit(0, gm - 1, s, z0 + DEPTH, 0, 0, 1, 0),
          b = emit(gn - 1, gm - 1, s, z0 + DEPTH, 0, 0, 1, 0),
          d = emit(gn - 1, 0, s, z0 + DEPTH, 0, 0, 1, 0),
          e = emit(0, 0, s, z0 + DEPTH, 0, 0, 1, 0);
        emitQuad(a, b, d, e);
      }
      const at = (x, y) => (x < 0 || y < 0 || x >= gn || y >= gm ? 0 : ga[y * gn + x]);
      for (let j = -1; j < gm; j++) {
        const j0 = j >= 0 && j < gm,
          j1 = j + 1 >= 0 && j + 1 < gm,
          r0 = j * gn,
          r1 = r0 + gn;
        for (let i = -1; i < gn; i++) {
          const i0 = i >= 0 && i < gn,
            i1 = i + 1 >= 0 && i + 1 < gn;
          const A = j0 && i0 ? ga[r0 + i] : 0;
          const B = j0 && i1 ? ga[r0 + i + 1] : 0;
          const C = j1 && i1 ? ga[r1 + i + 1] : 0;
          const D = j1 && i0 ? ga[r1 + i] : 0;
          const k = (A > T0) | ((B > T0) << 1) | ((C > T0) << 2) | ((D > T0) << 3);
          if (k === 0 || k === 15) continue;
          const seg = SEG_LUT[k];
          for (let q = 0; q < seg.length; q += 2) {
            let px, py, rx, ry;
            const e0 = seg[q],
              e1 = seg[q + 1];
            if (e0 === 0) {
              px = i + (T0 - A) / (B - A);
              py = j;
            } else if (e0 === 1) {
              px = i + 1;
              py = j + (T0 - B) / (C - B);
            } else if (e0 === 2) {
              px = i + (T0 - D) / (C - D);
              py = j + 1;
            } else {
              px = i;
              py = j + (T0 - A) / (D - A);
            }
            if (e1 === 0) {
              rx = i + (T0 - A) / (B - A);
              ry = j;
            } else if (e1 === 1) {
              rx = i + 1;
              ry = j + (T0 - B) / (C - B);
            } else if (e1 === 2) {
              rx = i + (T0 - D) / (C - D);
              ry = j + 1;
            } else {
              rx = i;
              ry = j + (T0 - A) / (D - A);
            }
            const pxi = Math.round(px),
              pyi = Math.round(py);
            const g0x = at(pxi - 1, pyi) - at(pxi + 1, pyi),
              g0y = at(pxi, pyi - 1) - at(pxi, pyi + 1),
              l0 = Math.hypot(g0x, g0y) || 1,
              n0x = g0x / l0,
              n0y = -g0y / l0;
            const rxi = Math.round(rx),
              ryi = Math.round(ry);
            const g1x = at(rxi - 1, ryi) - at(rxi + 1, ryi),
              g1y = at(rxi, ryi - 1) - at(rxi, ryi + 1),
              l1 = Math.hypot(g1x, g1y) || 1,
              n1x = g1x / l1,
              n1y = -g1y / l1;
            for (let s = 1; s >= -1; s -= 2) {
              const a1 = emit(px, py, s, z0 - 0.02, n0x, n0y, 0, 1),
                b1 = emit(rx, ry, s, z0 - 0.02, n1x, n1y, 0, 1),
                c1 = emit(rx, ry, s, z0 + DEPTH, n1x, n1y, 0, 1),
                d1 = emit(px, py, s, z0 + DEPTH, n0x, n0y, 0, 1);
              emitQuad(a1, b1, c1, d1);
            }
          }
        }
      }
    },
    finish() {
      return { v: V.subarray(0, vn), i: I.subarray(0, il) };
    },
  };
}

export function hydrateMeshes(p, finds) {
  const mats = p.land.mats.slice(),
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
    createLogoBuilder: () => createLogoBuilder(p.SLOTS, p.logoY, p.logoZ),
  };
}
