'use client';

/* Exact flat-cap geometry traced from public/images/lm-mark.png (274x144, stroke 21.5) */
const LM_L = 'M 1 11 A 30.5 30.5 0 0 1 31.5 41.5 L 31.5 102.5 A 30.5 30.5 0 0 0 62 133 L 75 133';
const LM_M1 = 'M 93 133 A 30 30 0 0 0 123 103 L 123 40.5 A 29.5 29.5 0 0 1 182 40.5 L 182 144';
const LM_M2 = 'M 182 40.5 A 29.75 29.75 0 0 1 241.5 40.5 L 241.5 103 A 30 30 0 0 0 271.5 133 L 273 133';

let drawRaf = 0;

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* Draws every mounted lm mark in sync (729ms total, 25% slower than v2). */
export function drawAllLm(animate) {
  cancelAnimationFrame(drawRaf);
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
      .map((s) => ({ ...s, len: s.p.getTotalLength() }));
  });

  const clear = () =>
    segs.forEach((s) => {
      s.p.style.strokeDasharray = '';
      s.p.style.strokeDashoffset = '';
    });

  if (!animate) {
    clear();
    return;
  }
  segs.forEach((s) => {
    s.p.style.strokeDasharray = s.len;
    s.p.style.strokeDashoffset = s.len;
  });

  const t0 = performance.now();
  const totalDur = 729;
  const step = (now) => {
    const elapsed = now - t0;
    segs.forEach((s) => {
      const t = Math.max(0, Math.min(1, (elapsed - s.start) / s.dur));
      const e = 1 - Math.pow(1 - t, 2.35);
      s.p.style.strokeDashoffset = s.len * (1 - e);
    });
    if (elapsed < totalDur) drawRaf = requestAnimationFrame(step);
    else clear();
  };
  drawRaf = requestAnimationFrame(step);
}

export function replayLm() {
  drawAllLm(!prefersReducedMotion());
}

export default function LmMark() {
  return (
    <button type="button" className="lm-btn" data-replay-lm aria-label="Replay drawing of the lm mark" onClick={replayLm}>
      <svg viewBox="-12 -6 298 160" aria-hidden="true">
        <path d={LM_L} />
        <path d={LM_M1} />
        <path d={LM_M2} />
      </svg>
    </button>
  );
}
