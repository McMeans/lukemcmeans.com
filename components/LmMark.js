'use client';

import { useEffect, useRef } from 'react';
import { useAppearance } from './AppearanceProvider';

/* Exact flat-cap geometry traced from public/images/lm-mark.png (274x144, stroke 21.5) */
const LM_L = 'M 1 11 A 30.5 30.5 0 0 1 31.5 41.5 L 31.5 102.5 A 30.5 30.5 0 0 0 62 133 L 75 133';
const LM_M1 = 'M 93 133 A 30 30 0 0 0 123 103 L 123 40.5 A 29.5 29.5 0 0 1 182 40.5 L 182 144';
const LM_M2 = 'M 182 40.5 A 29.75 29.75 0 0 1 241.5 40.5 L 241.5 103 A 30 30 0 0 0 271.5 133 L 273 133';
/* Brutalist: same stems, baseline and ends, with each curve cut to a 45° chamfer. */
const LM_CHAMFER = [
  'M 1 11 H 13.5 L 31.5 29 V 115 L 49.5 133 H 75',
  'M 93 133 H 105 L 123 115 V 29 L 141 11 H 164 L 182 29 V 144',
  'M 182 29 L 200 11 H 223.5 L 241.5 29 V 115 L 259.5 133 H 273',
];

function lmPathsFor(opt) {
  return opt === 'brutalv2' ? LM_CHAMFER : [LM_L, LM_M1, LM_M2];
}

/* 8-bit lm for Retro. The stroke is exactly LM_PIX_STROKE pixels wide. */
const LM_PIX_STROKE = 3;
const LM_PIX = 21.5 / LM_PIX_STROKE;
let lmPixelMap = null;
let drawRaf = 0;

/* The lm geometry snapped to the pixel grid: stem and baseline centrelines sit
   where a stroke covers whole pixels, flat ends sit on pixel edges, and every
   curve is a true circle, so straight runs are exactly LM_PIX_STROKE pixels. */
function snappedLmPaths() {
  const u = LM_PIX;
  const odd = LM_PIX_STROKE % 2 === 1;
  const c = (v) => (odd ? Math.round(v / u - 0.5) + 0.5 : Math.round(v / u)) * u;
  const e = (v) => Math.round(v / u) * u;
  const yTop = c(11), yBase = c(133), yBot = e(144);
  const xL0 = e(1), xL = c(31.5), xLEnd = e(75);
  const xM0 = e(93), x1 = c(123), x2 = c(182), x3 = c(241.5), xMEnd = e(273);
  const rL = xL - xL0;
  const rM0 = x1 - xM0;
  const h1 = (x2 - x1) / 2, h2 = (x3 - x2) / 2;
  const rEnd = Math.min(rL, xMEnd - x3);
  return [
    `M ${xL0} ${yTop} A ${rL} ${rL} 0 0 1 ${xL} ${yTop + rL} L ${xL} ${yBase - rL} A ${rL} ${rL} 0 0 0 ${xL + rL} ${yBase} L ${xLEnd} ${yBase}`,
    `M ${xM0} ${yBase} A ${rM0} ${rM0} 0 0 0 ${x1} ${yBase - rM0} L ${x1} ${yTop + h1} A ${h1} ${h1} 0 0 1 ${x2} ${yTop + h1} L ${x2} ${yBot}`,
    `M ${x2} ${yTop + h2} A ${h2} ${h2} 0 0 1 ${x3} ${yTop + h2} L ${x3} ${yBase - rEnd} A ${rEnd} ${rEnd} 0 0 0 ${x3 + rEnd} ${yBase} L ${xMEnd} ${yBase}`,
  ];
}

/* A grid cell is lit when its centre falls inside a stroke. Each pixel keeps
   its stroke and how far along it sits, so the draw-on reveals it in order.
   Computed once in an offscreen, rendered-but-invisible SVG, because stroke
   hit-testing needs a rendered element (the mobile lm is display:none). */
function getLmPixelMap() {
  if (lmPixelMap) return lmPixelMap;
  const ns = 'http://www.w3.org/2000/svg';
  const u = LM_PIX;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '-12 -6 298 160');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;left:-9999px;top:0;width:298px;height:160px;visibility:hidden;pointer-events:none';
  const paths = snappedLmPaths().map((d) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', '#000');
    p.setAttribute('stroke-width', String(LM_PIX_STROKE * u));
    p.setAttribute('stroke-linecap', 'butt');
    svg.appendChild(p);
    return p;
  });
  document.body.appendChild(svg);
  const pt = svg.createSVGPoint();
  const samples = paths.map((p) => {
    const len = p.getTotalLength();
    const out = [];
    for (let d = 0; d <= len; d += 1) {
      const q = p.getPointAtLength(d);
      out.push([q.x, q.y, d / len]);
    }
    return out;
  });
  const map = [];
  for (let j = -2; j * u < 154; j++) {
    for (let i = -2; i * u < 286; i++) {
      pt.x = (i + 0.5) * u;
      pt.y = (j + 0.5) * u;
      const seg = paths.findIndex((p) => p.isPointInStroke(pt));
      if (seg < 0) continue;
      let best = Infinity, t = 0;
      for (const [sx, sy, st] of samples[seg]) {
        const dd = (sx - pt.x) ** 2 + (sy - pt.y) ** 2;
        if (dd < best) { best = dd; t = st; }
      }
      map.push({ x: i * u, y: j * u, seg, t });
    }
  }
  svg.remove();
  lmPixelMap = map;
  return map;
}

function buildLmPixels(g) {
  if (!g || g._pix) return;
  const ns = 'http://www.w3.org/2000/svg';
  g._pix = getLmPixelMap().map(({ x, y, seg, t }) => {
    const r = document.createElementNS(ns, 'rect');
    r.setAttribute('x', x);
    r.setAttribute('y', y);
    /* Slight overlap hides anti-aliasing seams between neighbouring pixels. */
    r.setAttribute('width', LM_PIX + 0.3);
    r.setAttribute('height', LM_PIX + 0.3);
    g.appendChild(r);
    return { r, seg, t };
  });
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* Draws every mounted lm mark in sync (729ms total). Retro and Channel step the
   timing (66ms / 40ms frames); Retro reveals its pixels along each stroke. */
export function drawAllLm(animate) {
  cancelAnimationFrame(drawRaf);
  document.querySelectorAll('[data-replay-lm] [data-lm-pix]').forEach(buildLmPixels);
  const buttons = [...document.querySelectorAll('[data-replay-lm]')];
  if (!buttons.length) return;

  const segs = buttons.flatMap((btn) => {
    const paths = [...btn.querySelectorAll('path')];
    return [
      { p: paths[0], start: 0, dur: 293 },
      { p: paths[1], start: 260, dur: 400 },
      { p: paths[2], start: 396, dur: 333 },
    ]
      .filter((s) => s.p)
      .map((s) => ({ ...s, len: s.p.getTotalLength(), prog: animate ? 0 : 1 }));
  });
  /* Map each button's pixels to that button's three stroke segments. */
  const pixAll = buttons.flatMap((btn) => {
    const btnSegs = segs.filter((s) => btn.contains(s.p));
    return (btn.querySelector('[data-lm-pix]')?._pix || []).map((px) => Object.assign(px, { btnSegs }));
  });

  const clear = () => {
    segs.forEach((s) => {
      s.p.style.strokeDasharray = '';
      s.p.style.strokeDashoffset = '';
    });
    pixAll.forEach((px) => { px.r.style.visibility = ''; });
  };

  if (!animate) {
    clear();
    return;
  }
  segs.forEach((s) => {
    s.p.style.strokeDasharray = s.len;
    s.p.style.strokeDashoffset = s.len;
  });
  pixAll.forEach((px) => { px.r.style.visibility = 'hidden'; });

  const t0 = performance.now();
  const totalDur = 729;
  const step = (now) => {
    const rawElapsed = now - t0;
    const opt = document.documentElement.getAttribute('data-option');
    const stepMs = opt === 'mac' ? 66 : opt === 'wii' ? 40 : 0;
    const elapsed = stepMs ? Math.floor(rawElapsed / stepMs) * stepMs : rawElapsed;
    segs.forEach((s) => {
      const t = Math.max(0, Math.min(1, (elapsed - s.start) / s.dur));
      const e = 1 - Math.pow(1 - t, 2.35);
      s.p.style.strokeDashoffset = s.len * (1 - e);
      s.prog = e;
    });
    pixAll.forEach((px) => { px.r.style.visibility = px.t <= px.btnSegs[px.seg].prog ? '' : 'hidden'; });
    if (rawElapsed < totalDur) drawRaf = requestAnimationFrame(step);
    else clear();
  };
  drawRaf = requestAnimationFrame(step);
}

export function replayLm() {
  drawAllLm(!prefersReducedMotion());
}

export default function LmMark() {
  const { option, onLogoClick } = useAppearance();
  const pixRef = useRef(null);
  const [dL, dM1, dM2] = lmPathsFor(option);

  // Every mount (including marks rendered after navigation) gets its 8-bit pixels.
  useEffect(() => {
    buildLmPixels(pixRef.current);
  }, []);

  return (
    <button
      type="button"
      className="lm-btn"
      data-replay-lm
      aria-label="Replay drawing of the lm mark"
      onClick={() => {
        onLogoClick();
        replayLm();
      }}
    >
      <svg viewBox="-12 -6 298 160" aria-hidden="true">
        <path d={dL} />
        <path d={dM1} />
        <path d={dM2} />
        <g className="lm-pix" data-lm-pix ref={pixRef} />
      </svg>
    </button>
  );
}
