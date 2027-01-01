import { fEase, fSm } from './ease';

/* Island holidays: which one it is today, and the timing of each show.
   A holiday shows only in its own season and only around its own date. `where` says what to press. */
export const HOLIDAYS = [
  {
    id: 'newyear',
    season: 'winter',
    on: (m, d) => (m === 12 && d >= 30) || (m === 1 && d <= 2),
  },
  { id: 'april', season: 'spring', on: (m, d) => m === 4 && d === 1 },
  { id: 'july4', season: 'summer', on: (m, d) => m === 7 && d <= 5 },
  {
    id: 'halloween',
    season: 'fall',
    on: (m, d) => (m === 10 && d >= 24) || (m === 11 && d === 1),
  },
  { id: 'christmas', season: 'winter', on: (m, d) => m === 12 && d < 30 },
];
export const holidayOn = (day) => (HOLIDAYS.find((h) => h.on(day.getMonth() + 1, day.getDate())) || { id: '' }).id;
const NEW_YEAR = (() => {
  const d = new Date();
  return d.getFullYear() + (d.getMonth() > 5 ? 1 : 0);
})();
// Colours a spark or a bulb can have; the shaders know them by number
export const GLOW = [
  [1, 0.73, 0.32],
  [1, 0.16, 0.09],
  [0.3, 0.52, 1],
  [0.34, 0.95, 0.42],
  [0.78, 0.42, 1],
  [1, 0.58, 0.16],
  [0.92, 0.95, 1],
  [0.42, 1, 0.86],
];
export const DARK_S = 2.4; // night falls over this long, and leaves over as long at the end

/* Fireworks. Each burst: when, where (across, up and beyond the island, seen from where the visitor stood when it began), how wide, its colours and its kind.
   Every spark's place is worked out from the time alone, so a show can be paused and picked up again. */
const festRnd = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
function sparksOf(b, rnd) {
  const n = b.kind === 'ring' ? 40 : b.kind === 'willow' ? 58 : 74,
    out = [];
  for (let i = 0; i < n; i++) {
    let d;
    if (b.kind === 'ring') {
      const a = (i / n) * Math.PI * 2,
        t = 0.5,
        x = Math.cos(a),
        y = Math.sin(a);
      d = [x * 0.98, y * Math.cos(t) + x * 0.25, y * Math.sin(t)];
    } else {
      const y = 1 - ((i + 0.5) / n) * 2,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996 + rnd() * 0.25,
        k = 0.9 + rnd() * 0.16;
      d = [Math.cos(a) * r * k, y * k, Math.sin(a) * r * k];
    }
    out.push({ d, i, c: b.kind === 'willow' ? 0 : i % 3 === 0 ? b.c2 : b.c, s: rnd() });
  }
  if (b.kind === 'ring')
    for (let i = 0; i < 16; i++) {
      const y = 1 - (i + 0.5) / 8,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996;
      out.push({ d: [Math.cos(a) * r * 0.4, y * 0.4, Math.sin(a) * r * 0.4], i, c: b.c2, s: rnd() });
    }
  return out;
}
const burst = (t, x, y, r, c, c2, kind = 'peony', d = 44) => {
  const R = r * 1.32;
  return {
    t,
    x,
    y: Math.min(y, (Math.abs(x) < 8 + R ? 20 : 24.5) - R, Math.abs(x - 18.5) < 3 + R ? 16.8 - R : 99),
    d,
    R,
    c,
    c2,
    kind,
    L: kind === 'willow' ? 4.0 : 3.1,
  };
}; // none may climb over the words at the top, or across the moon
// Numbers written in sparks: a 5 by 7 dot face, with a dot between each pair of neighbours
const FACE = {
  0: '0e11131519110e',
  1: '040c040404040e',
  2: '0e11010204081f',
  3: '1f02040201110e',
  4: '02060a121f0202',
  5: '1f101e0101110e',
  6: '0608101e11110e',
  7: '1f010204080808',
  8: '0e11110e11110e',
  9: '0e11110f01020c',
};
function numberDots(text, cell) {
  const out = [],
    W = text.length * 6 - 1;
  [...text].forEach((ch, k) => {
    const rows = FACE[ch].match(/../g).map((h) => parseInt(h, 16)),
      on = (x, y) => x >= 0 && x < 5 && y >= 0 && y < 7 && (rows[y] >> (4 - x)) & 1,
      put = (x, y) => out.push([(k * 6 + x - (W - 1) / 2) * cell, (3 - y) * cell]);
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 5; x++)
        if (on(x, y)) {
          put(x, y);
          if (on(x + 1, y)) put(x + 0.5, y);
          if (on(x, y + 1)) put(x, y + 0.5);
          if (on(x + 1, y + 1) && !on(x + 1, y) && !on(x, y + 1)) put(x + 0.5, y + 0.5);
          if (on(x - 1, y + 1) && !on(x - 1, y) && !on(x, y + 1)) put(x - 0.5, y + 0.5);
        }
  });
  return out;
}
export const BALL = { from: 2.0, to: 8.0 }; // the ball starts down once it is dark
export const SHOWS = {
  newyear: {
    bursts: [
      burst(8.1, -24, 17, 5.0, 0, 6),
      burst(8.5, 27, 18, 5.2, 4, 6),
      burst(9.3, -15, 14, 4.2, 2, 6, 'ring'),
      burst(10.1, 32, 14, 4.6, 5, 0),
      burst(10.9, -29, 13, 4.6, 7, 6),
      burst(11.6, 23, 18.5, 5.4, 0, 0, 'willow'),
      burst(12.6, -20, 18, 5.0, 4, 2),
      burst(13.4, 34, 16, 4.6, 7, 6, 'ring'),
      burst(14.2, -27, 17, 5.6, 0, 0, 'willow'),
      burst(14.8, 24, 15, 4.8, 2, 6),
      burst(15.5, 9, 13, 5.2, 0, 4),
      burst(15.8, -16, 15, 4.6, 5, 0),
    ],
    number: { t: 9.0, hold: 4.6, x: 4.0, y: 12.6, d: 44, dots: numberDots(String(NEW_YEAR), 0.92) },
  },
  july4: {
    bursts: [
      burst(3.3, 22, 16, 4.8, 1, 6),
      burst(4.3, -22, 17, 5.0, 2, 6),
      burst(5.2, 8, 13, 5.2, 6, 1),
      burst(6.1, 31, 18, 4.8, 2, 2, 'ring'),
      burst(6.9, -30, 13.5, 4.8, 1, 0),
      burst(7.9, 16, 14, 5.8, 0, 0, 'willow'),
      burst(8.8, -16, 15, 4.8, 6, 2),
      burst(9.7, 28, 14, 5.0, 1, 6),
      burst(10.5, 3, 12, 4.4, 2, 6, 'ring'),
      burst(11.3, -26, 18, 5.4, 0, 0, 'willow'),
      burst(12.2, 34, 17, 4.8, 6, 1),
      burst(12.9, 12, 14, 5.0, 1, 2),
      burst(14.4, -28, 16, 5.4, 1, 1),
      burst(14.75, -10, 14, 5.4, 6, 6),
      burst(15.1, 8, 13.5, 5.6, 2, 2),
      burst(15.45, 24, 16.5, 5.6, 1, 6),
      burst(15.9, 34, 15, 5.2, 6, 2),
      burst(16.4, 14, 14, 7.0, 0, 0, 'willow'),
      burst(16.5, -18, 16, 6.6, 0, 0, 'willow'),
    ],
  },
};
Object.values(SHOWS).forEach((s, k) => {
  const r = festRnd(91 + k);
  s.bursts.forEach((b) => {
    b.sparks = sparksOf(b, r);
  });
});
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
