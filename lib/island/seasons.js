/* Four seasons, each by day, at twilight and at night.
   A season sets the sky, the sunlight and the natural colours, plus how much snow lies, how bare the broadleaf trees are,
   how many of them carry the accent colour (blossom, crimson), what has fallen on the grass and what is in the air. */

// One solid mark per season, in the colour of the text beside it. Summer is a sun on the water, so it is not taken for the day and night switch
export const SEASON_ICON = (() => {
  const svg = (b) =>
    `<svg viewBox="0 0 24 24" fill="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${b}</svg>`;
  const turn = (n, y, g) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${(i * 360) / n} 12 ${y})">${g}</g>`).join('');
  return {
    spring: svg(
      turn(5, 12.4, '<path d="M12 11C8.7 9.1 8.2 5.5 10.2 3.100c.6-.8 1.3-.6 1.8.3.5-.9 1.2-1.1 1.8-.3 2 2.4 1.5 6-1.8 7.900z"/>'),
    ),
    summer: svg(
      '<path d="M5.7 14.200a6.3 6.3 0 0 1 12.6 0z"/><path d="M12 2.800v2.600M4 6.300l1.9 1.900M20 6.300l-1.9 1.900M3 17.800c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0M7.5 21.300c1.5-1.1 3-1.1 4.5 0s3 1.1 4.5 0" fill="none" stroke="currentColor" stroke-width="2"/>',
    ),
    fall: svg(
      '<path stroke="currentColor" d="M12 2.400l1.9 3.7 2.6-1.2-.4 4.4 4.5-1-1.3 2.9 2.1 1.4-4.9 3.4.4 1.8-4.9-.7-4.9.7.4-1.8-4.9-3.4 2.1-1.4-1.3-2.9 4.5 1-.4-4.4 2.6 1.200z"/><path d="M12 15v6.7" stroke="currentColor" stroke-width="2"/>',
    ),
    winter: svg(turn(6, 12, '<path d="M12 12V2.400M9.4 4.200L12 6.800l2.6-2.6" fill="none" stroke="currentColor" stroke-width="2.3"/>')),
  };
})();

export const SEASONS = ['spring', 'summer', 'fall', 'winter'];

const PALETTES = [
  {
    id: 'spring',
    name: 'Spring',
    air: 'petal',
    day: {
      skyTop: '#86c1e6',
      skyMid: '#c6e2ef',
      skyHor: '#fbe2dd',
      orbTop: '#fff0cf',
      orbBot: '#f7b39a',
      wash: '#ffd9c8',
      cloud: '#fdf8f4',
    },
    night: {
      skyTop: '#0b1220',
      skyMid: '#1a2844',
      skyHor: '#45507c',
      orbTop: '#f7f1de',
      orbBot: '#d9d2c0',
      wash: '#d9dcff',
      cloud: '#7686b2',
    },
    twilight: { skyTop: '#2a2a4e', skyMid: '#5a416a', skyHor: '#eb9a94', wash: '#f3a39a' },
  },
  {
    id: 'summer',
    name: 'Summer',
    air: 'firefly',
    day: {
      skyTop: '#4fa2da',
      skyMid: '#a5d5ec',
      skyHor: '#f3ecd4',
      orbTop: '#fff0b0',
      orbBot: '#ffb24d',
      wash: '#ffe2a0',
      cloud: '#fdf9ee',
    },
    night: {
      skyTop: '#070f1c',
      skyMid: '#10264a',
      skyHor: '#2b5480',
      orbTop: '#f7f1de',
      orbBot: '#d9d2c0',
      wash: '#d5e4ff',
      cloud: '#6f89b0',
    },
    twilight: { skyTop: '#1f2c54', skyMid: '#4b3b66', skyHor: '#f08c5a', wash: '#f9935c' },
  },
  {
    id: 'fall',
    name: 'Fall',
    air: 'leaf',
    day: {
      skyTop: '#86b2c8',
      skyMid: '#e2d7c2',
      skyHor: '#f8cf9b',
      orbTop: '#ffdc94',
      orbBot: '#ef8440',
      wash: '#ffcf8c',
      cloud: '#fbf1de',
    },
    night: {
      skyTop: '#0d0e18',
      skyMid: '#232238',
      skyHor: '#5a4250',
      orbTop: '#f8ecd0',
      orbBot: '#dccfb0',
      wash: '#ecdcc4',
      cloud: '#8d8294',
    },
    twilight: { skyTop: '#2b2440', skyMid: '#633a48', skyHor: '#ea8a4c', wash: '#ef9050' },
  },
  {
    id: 'winter',
    name: 'Winter',
    air: 'snow',
    day: {
      skyTop: '#8fb3d6',
      skyMid: '#c9dbea',
      skyHor: '#f1e4e4',
      orbTop: '#fff3dc',
      orbBot: '#f3b5a0',
      wash: '#ffe0d2',
      cloud: '#f6f8fb',
    },
    night: {
      skyTop: '#070d1a',
      skyMid: '#13233f',
      skyHor: '#3a5580',
      orbTop: '#f6f5ee',
      orbBot: '#d3d6da',
      wash: '#d3e2ff',
      cloud: '#6f86ac',
    },
    twilight: { skyTop: '#1f2a4c', skyMid: '#4a4470', skyHor: '#e7a0a0', wash: '#eea89c' },
  },
];

/* Wagon colours belong to the projects, so they stay the same all year:
   Mathematically Alive, Jogspin, Charlottesville Top 8s, Loggd, Recamán's. */
const LIVERY = { liv0: '#1f5f3f', liv1: '#cb4118', liv2: '#e8630a', liv3: '#1f50b8', liv4: '#648fda' };

/* Built things and bedrock keep their colours too. Night is produced by the lighting, not by a second set of paints. */
const BASE = {
  rockL: '#a39f96',
  rockD: '#4d5358',
  sand: '#e0cfa4',
  soil: '#6d5941',
  snow: '#eef3f7',
  stone: '#a9a294',
  stoneD: '#6e6c68',
  foam: '#eef5f3',
  loco: '#1d4a44',
  accent: '#a8322a',
  roof: '#4b4f52',
  monument: '#f3ede0',
  timber: '#6d5139',
  board: '#141d28',
  ...LIVERY,
};

/* c: colours; run: the light that runs through the lm. Amounts, 0 to 1: snow, bare (leaves gone), third (trees in the
   third leaf colour), litter (petals or leaves on the grass), bloom (flowers in the undergrowth),
   warm (how golden the film print is). */
const NAT = {
  spring: {
    snow: 0,
    bare: 0,
    third: 0.44,
    litter: 0.45,
    bloom: 1,
    warm: 0.5,
    c: {
      sunCol: '#ffeed2',
      grass: '#6b9142',
      dry: '#9db560',
      conA: '#27503c',
      conB: '#4a7a4a',
      leafA: '#86a946',
      leafB: '#a6c161',
      leafC: '#ff92a6',
      shallow: '#5fb8ae',
      deep: '#1b5570',
      flower: '#f6bcd6',
      run: '#ff3d8c',
    },
  },
  summer: {
    snow: 0,
    bare: 0,
    third: 0.16,
    litter: 0,
    bloom: 0.7,
    warm: 0.42,
    c: {
      sunCol: '#ffe8b8',
      grass: '#4f7b34',
      dry: '#879643',
      conA: '#1a4030',
      conB: '#2f5f3b',
      leafA: '#3f6d30',
      leafB: '#5a873a',
      leafC: '#7b9c42',
      shallow: '#3fb3ad',
      deep: '#0a4a6c',
      flower: '#ffd54a',
      run: '#ff8a00',
    },
  },
  fall: {
    snow: 0,
    bare: 0.12,
    third: 0.36,
    litter: 1,
    bloom: 0.15,
    warm: 1,
    c: {
      sunCol: '#ffdca4',
      grass: '#87823f',
      dry: '#b6984b',
      conA: '#21402f',
      conB: '#3f5c38',
      leafA: '#dfa02c',
      leafB: '#d06c1f',
      leafC: '#a5301c',
      shallow: '#4d9c96',
      deep: '#123f54',
      flower: '#d98b2b',
      run: '#ff5a10',
    },
  },
  winter: {
    snow: 1,
    bare: 1,
    third: 0.1,
    litter: 0,
    bloom: 0,
    warm: 0.08,
    c: {
      sunCol: '#f3dccb',
      snow: '#dbe5ef',
      monument: '#efd3a6',
      grass: '#93906f',
      dry: '#a9a284',
      conA: '#16382f',
      conB: '#2a5145',
      leafA: '#7d6b58',
      leafB: '#8d7c69',
      leafC: '#6b5645',
      rockL: '#a3a7ad',
      rockD: '#4b535e',
      shallow: '#5aa3ae',
      deep: '#123e5c',
      flower: '#d9dde2',
      run: '#0f78ff',
    },
  },
};
const AMOUNTS = ['snow', 'bare', 'third', 'litter', 'bloom', 'warm'];

function hexRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const PALETTE_MAP = Object.create(null);
for (const p of PALETTES) {
  p.rgb = {};
  p.nat = {};
  p.amt = {};
  for (const mode of ['day', 'night', 'twilight']) {
    p.rgb[mode] = {};
    for (const [k, v] of Object.entries(p[mode])) p.rgb[mode][k] = hexRgb(v);
  }
  for (const [k, v] of Object.entries({ ...BASE, ...NAT[p.id].c })) p.nat[k] = hexRgb(v);
  for (const k of AMOUNTS) p.amt[k] = NAT[p.id][k];
  PALETTE_MAP[p.id] = p;
}
