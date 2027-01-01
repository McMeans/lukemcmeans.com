// Clamp, smoothstep, position within a span, and a softer step with no jerk at either end
export const fClamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
  fSm = (t) => {
    t = fClamp(t);
    return t * t * (3 - 2 * t);
  },
  fSeg = (t, a, b) => fClamp((t - a) / (b - a)),
  fEase = (t) => {
    t = fClamp(t);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
