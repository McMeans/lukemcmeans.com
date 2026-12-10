/* Procedural backdrop engines (Glass chromatic waves, Aero day/night scenic,
   Brutalist stone textures). Ported verbatim from docs/v3-concepts.html.
   Engines bind to fixed element ids rendered by components/Backdrop.js. */

let engines = null;
const BUFFER_STEP = 256;
/* Aero draws its scene at 1x density while the window is being dragged and
   redraws at full density once resizing has been still this long. */
const SETTLE_MS = 150;

/* Run fn in the same frame as a viewport size change, so the backdrop never
   trails the window edge. ResizeObserver callbacks run after layout and before
   paint; the window resize event also catches pixel-ratio changes (zoom,
   moving between displays). Deduped so fn runs once per change. */
function onViewportResize(el, fn) {
  let lastKey = "";
  const run = () => {
    const key = `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`;
    if (key === lastKey) return;
    lastKey = key;
    fn();
  };
  window.addEventListener("resize", run);
  if (el && typeof ResizeObserver !== "undefined") new ResizeObserver(run).observe(el);
}
let boundCanvas = null;

export function getBackdropEngines() {
  if (typeof window === 'undefined') return null;
  const anchor = document.getElementById('chromatic-canvas');
  if (!anchor) return null;
  // Rebind if the backdrop DOM was remounted (e.g. site -> not-found shell).
  if (engines && boundCanvas === anchor) return engines;
  if (engines) {
    engines.ambientWaveEngine.sync(false, 'light', false);
    engines.aeroScenicEngine.sync(false, 'light', false);
  }
  boundCanvas = anchor;
  const ambientWaveEngine = (() => {
    const wrap = document.getElementById("chromatic-waves");
    const canvas = document.getElementById("chromatic-canvas");
    if (!wrap || !canvas) return { sync: () => {} };

    const PRESETS = {
      light: {
        frequency: 2,
        speed: 1,
        colors: [[0.890, 0.910, 0.929], [0.882, 0.914, 0.894]], /* #E3E8ED, #E1E9E4 */
        cellSize: 34,
        gamma: 5.5,
        paletteBias: -2.5,
      },
      dark: {
        frequency: 2,
        speed: 1,
        colors: [[0.071, 0.110, 0.157], [0.027, 0.102, 0.063]], /* #121C28, #071A10 */
        cellSize: 34,
        gamma: 6.0,
        paletteBias: -3.0,
      },
    };

    const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

    const PERLIN_FRAG = `#version 300 es
precision mediump float;
uniform float uFrequency;
uniform float uTime;
uniform float uSpeed;
uniform float uValue;
uniform vec2 uResolution;
in vec2 vUv;
out vec4 fragColor;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  uv = (uv - 0.5) * vec2(aspect, 1.0) + 0.5;
  float hue = abs(snoise(vec3(uv * uFrequency, uTime * uSpeed)));
  fragColor = vec4(hsv2rgb(vec3(hue, 1.0, uValue)), 1.0);
}`;

    const DOT_FRAG = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform vec2 uTexSize;
uniform sampler2D uTexture;
uniform vec3 uColor0;
uniform vec3 uColor1;
uniform float uCellSize;
uniform float uGamma;
uniform float uPaletteBias;
out vec4 fragColor;

void main() {
  vec2 pix = gl_FragCoord.xy - uOrigin;
  float cell = max(uCellSize, 1.0);
  vec2 cellIdx = floor(pix / cell);
  vec2 cellCenter = (cellIdx + 0.5) * cell;
  vec3 col = texture(uTexture, cellCenter / uTexSize).rgb;
  float gray = 0.3 * col.r + 0.59 * col.g + 0.11 * col.b;
  gray = pow(clamp(gray, 0.0001, 1.0), uGamma);

  vec2 cellUV = fract(pix / cell) - 0.5;
  float dist = length(cellUV);
  float radius = clamp(gray + uPaletteBias, 0.0, 1.0) * 0.5;
  /* Fixed ~0.75px edge: fwidth() is unreliable on Safari/Metal and drew rings/squares. */
  float aa = 0.75 / cell;
  float mark = 1.0 - smoothstep(radius - aa, radius + aa, dist);

  float g2 = clamp(gray + uPaletteBias, 0.0, 1.0);
  vec3 dotCol = mix(uColor0, uColor1, g2);
  fragColor = vec4(dotCol * mark, mark); /* premultiplied: Safari blends straight alpha wrong (bright rims) */
}`;

    let gl = null;
    let initFailed = false;
    let perlinProg = null;
    let dotProg = null;
    let vao = null;
    let fbo = null;
    let fboTex = null;
    let locs = null;
    let rafId = 0;
    let lastTime = 0;
    let active = false;
    let animate = false;
    let scheme = "light";

    const mapLin = (v, a, b, c, d) => c + ((v - a) / (b - a)) * (d - c);

    function compile(ctx, type, src) {
      const sh = ctx.createShader(type);
      ctx.shaderSource(sh, src);
      ctx.compileShader(sh);
      if (!ctx.getShaderParameter(sh, ctx.COMPILE_STATUS)) return null;
      return sh;
    }

    function link(ctx, vSrc, fSrc) {
      const vs = compile(ctx, ctx.VERTEX_SHADER, vSrc);
      const fs = compile(ctx, ctx.FRAGMENT_SHADER, fSrc);
      if (!vs || !fs) return null;
      const p = ctx.createProgram();
      ctx.attachShader(p, vs);
      ctx.attachShader(p, fs);
      ctx.linkProgram(p);
      if (!ctx.getProgramParameter(p, ctx.LINK_STATUS)) return null;
      return p;
    }

    function ensureInit() {
      if (gl || initFailed) return Boolean(gl);
      try {
        gl = canvas.getContext("webgl2", {
          alpha: true,
          depth: false,
          premultipliedAlpha: true,
          antialias: false,
          powerPreference: "low-power",
        });
        if (!gl) { initFailed = true; return false; }

        perlinProg = link(gl, VERT, PERLIN_FRAG);
        dotProg = link(gl, VERT, DOT_FRAG);
        if (!perlinProg || !dotProg) { initFailed = true; gl = null; return false; }

        vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        fbo = gl.createFramebuffer();
        fboTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, fboTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        locs = {
          pFreq: gl.getUniformLocation(perlinProg, "uFrequency"),
          pTime: gl.getUniformLocation(perlinProg, "uTime"),
          pSpeed: gl.getUniformLocation(perlinProg, "uSpeed"),
          pVal: gl.getUniformLocation(perlinProg, "uValue"),
          pRes: gl.getUniformLocation(perlinProg, "uResolution"),
          dRes: gl.getUniformLocation(dotProg, "uResolution"),
          dOrigin: gl.getUniformLocation(dotProg, "uOrigin"),
          dTexSize: gl.getUniformLocation(dotProg, "uTexSize"),
          dTex: gl.getUniformLocation(dotProg, "uTexture"),
          dC0: gl.getUniformLocation(dotProg, "uColor0"),
          dC1: gl.getUniformLocation(dotProg, "uColor1"),
          dCell: gl.getUniformLocation(dotProg, "uCellSize"),
          dGamma: gl.getUniformLocation(dotProg, "uGamma"),
          dBias: gl.getUniformLocation(dotProg, "uPaletteBias"),
        };

        resize();
        wrap.classList.add("chromatic-waves--ready");
        return true;
      } catch (err) {
        initFailed = true;
        gl = null;
        return false;
      }
    }

    /* Visible area in device pixels. The drawing buffer only ever grows (in
       256px steps) so most resizes never reallocate — reallocating clears the
       canvas, which is what made the backdrop flash while dragging. */
    let viewW = 1;
    let viewH = 1;
    let bufDpr = 0;

    function resize() {
      if (!gl) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = Math.max(1, Math.round(window.innerWidth * dpr));
      viewH = Math.max(1, Math.round(window.innerHeight * dpr));
      if (dpr === bufDpr && viewW <= canvas.width && viewH <= canvas.height) return false;
      const bw = Math.ceil(viewW / BUFFER_STEP) * BUFFER_STEP;
      const bh = Math.ceil(viewH / BUFFER_STEP) * BUFFER_STEP;
      bufDpr = dpr;
      canvas.width = bw;
      canvas.height = bh;
      canvas.style.width = `${bw / dpr}px`;
      canvas.style.height = `${bh / dpr}px`;
      gl.bindTexture(gl.TEXTURE_2D, fboTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    }

    function renderFrame(timeSec) {
      if (!gl) return;
      const p = PRESETS[scheme] || PRESETS.light;
      const w = viewW;
      const h = viewH;
      /* The visible region is the canvas's top-left corner; GL's origin is bottom-left. */
      const originY = canvas.height - h;
      gl.bindVertexArray(vao);

      /* Pass 1: Simplex Perlin field into FBO */
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
      gl.useProgram(perlinProg);
      gl.uniform1f(locs.pFreq, mapLin(p.frequency, 1, 10, 0.3, 6));
      gl.uniform1f(locs.pTime, timeSec);
      gl.uniform1f(locs.pSpeed, animate ? p.speed * 0.05 : 0);
      gl.uniform1f(locs.pVal, 1.0);
      gl.uniform2f(locs.pRes, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      /* Pass 2: Halftone dots to screen */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.viewport(0, originY, w, h);
      gl.useProgram(dotProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fboTex);
      gl.uniform1i(locs.dTex, 0);
      gl.uniform2f(locs.dRes, w, h);
      gl.uniform2f(locs.dOrigin, 0, originY);
      gl.uniform2f(locs.dTexSize, canvas.width, canvas.height);
      gl.uniform3fv(locs.dC0, p.colors[0]);
      gl.uniform3fv(locs.dC1, p.colors[1]);
      /* Cell size is in device px: scale by DPR so 1x screens get the same CSS-size dots as retina. */
      gl.uniform1f(locs.dCell, mapLin(p.cellSize, 1, 100, 6, 60) * (bufDpr || 2) / 2);
      gl.uniform1f(locs.dGamma, mapLin(p.gamma, 1, 20, 0.5, 8));
      gl.uniform1f(locs.dBias, p.paletteBias * 0.05);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const frameInterval = 1000 / 30;
    function tick(now) {
      if (!active || !animate || document.hidden) {
        rafId = 0;
        return;
      }
      if (now - lastTime >= frameInterval) {
        lastTime = now;
        renderFrame(now * 0.001);
      }
      rafId = requestAnimationFrame(tick);
    }

    function sync(isGlass, nextTheme, canAnimate) {
      active = isGlass;
      scheme = nextTheme;
      animate = Boolean(isGlass && canAnimate && !document.hidden);

      if (!active) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        return;
      }
      if (!ensureInit()) return;
      resize();
      renderFrame(performance.now() * 0.001);
      if (animate && !rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(tick);
      } else if (!animate && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    onViewportResize(wrap, () => {
      if (!active || !gl) return;
      resize();
      renderFrame(performance.now() * 0.001);
    });

    return { sync };
  })();

  /* =====================================================================
     SHARED SEEDED PRNG FOR PROCEDURAL SCENIC & SURFACE BACKDROPS
     ===================================================================== */
  function seededRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* =====================================================================
     CODE-PAINTED FRUTIGER AERO UNIFIED DAYTIME / NIGHTTIME ENGINE (Option 5)
     Same rolling meadow, leafy treeline, glass skyline, cumulus cloud banks,
     sun/moon, and chrome-crystal spheres — shifting cleanly from Day to Night.
     ===================================================================== */
  const aeroScenicEngine = (() => {
    const canvas = document.getElementById("aero-canvas");
    if (!canvas) return { sync: () => {} };
    const ctx = canvas.getContext("2d");
    if (!ctx) return { sync: () => {} };

    let active = false;
    let animate = false;
    let scheme = "light";
    let rafId = 0;
    let lastTime = 0;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let bufDpr = 0;
    /* One baked scene per scheme: { canvas, w, h, density, sw, sh }. Rebuilt at
       the new size in the same frame as a resize, so it is never stretched. The
       offscreen canvas is reused (grow-only) instead of reallocated each time. */
    const scenicCache = { light: null, dark: null };
    let dragging = false;
    let settleTimer = 0;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      const cw = Math.round(w * dpr);
      const ch = Math.round(h * dpr);
      /* Grow-only buffer: reallocating clears the canvas, so only do it when
         the window outgrows the buffer or the pixel ratio changes. */
      if (dpr !== bufDpr || cw > canvas.width || ch > canvas.height) {
        const bw = Math.ceil(cw / BUFFER_STEP) * BUFFER_STEP;
        const bh = Math.ceil(ch / BUFFER_STEP) * BUFFER_STEP;
        bufDpr = dpr;
        canvas.width = bw;
        canvas.height = bh;
        canvas.style.width = `${bw / dpr}px`;
        canvas.style.height = `${bh / dpr}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function paintCumulusCluster(nctx, cx, cy, sx, sy, rng, isDark) {
      const halo = nctx.createRadialGradient(cx, cy - sy * 0.25, sx * 0.08, cx, cy, Math.max(sx, sy) * 1.15);
      if (isDark) {
        halo.addColorStop(0, "rgba(188, 212, 238, 0.30)");
        halo.addColorStop(0.52, "rgba(86, 118, 162, 0.14)");
        halo.addColorStop(1, "rgba(10, 22, 42, 0)");
      } else {
        halo.addColorStop(0, "rgba(255, 255, 255, 0.42)");
        halo.addColorStop(0.52, "rgba(208, 240, 255, 0.18)");
        halo.addColorStop(1, "rgba(208, 240, 255, 0)");
      }
      nctx.fillStyle = halo;
      nctx.beginPath();
      nctx.arc(cx, cy, Math.max(sx, sy) * 1.15, 0, Math.PI * 2);
      nctx.fill();

      const puffs = [];
      for (let i = 0; i < 24; i++) {
        const u = (i / 23) * 2 - 1;
        const arch = Math.cos(u * Math.PI * 0.48);
        const px = cx + u * sx * (0.85 + rng() * 0.22);
        const py = cy + (1 - arch) * sy * 0.55 - rng() * sy * 0.42 * arch;
        const pr = (0.24 + arch * 0.34 + rng() * 0.16) * Math.min(sx, sy * 1.4);
        puffs.push({ px, py, pr, arch });
      }
      for (const p of puffs) {
        const g = nctx.createRadialGradient(p.px - p.pr * 0.12, p.py - p.pr * 0.36, p.pr * 0.05, p.px, p.py, p.pr);
        if (isDark) {
          g.addColorStop(0, `rgba(214, 230, 248, ${(0.52 + p.arch * 0.30).toFixed(2)})`);
          g.addColorStop(0.45, "rgba(124, 152, 188, 0.50)");
          g.addColorStop(0.82, "rgba(38, 58, 90, 0.36)");
          g.addColorStop(1, "rgba(14, 28, 50, 0)");
        } else {
          g.addColorStop(0, `rgba(255, 255, 255, ${(0.76 + p.arch * 0.20).toFixed(2)})`);
          g.addColorStop(0.48, "rgba(235, 248, 255, 0.68)");
          g.addColorStop(0.84, "rgba(178, 218, 246, 0.36)");
          g.addColorStop(1, "rgba(178, 218, 246, 0)");
        }
        nctx.fillStyle = g;
        nctx.beginPath();
        nctx.arc(p.px, p.py, p.pr, 0, Math.PI * 2);
        nctx.fill();
      }
      for (let i = 0; i < puffs.length; i += 2) {
        const p = puffs[i];
        const syOff = p.pr * 0.34;
        const g = nctx.createRadialGradient(p.px, p.py + syOff, p.pr * 0.08, p.px, p.py + syOff, p.pr * 0.92);
        if (isDark) {
          g.addColorStop(0, "rgba(16, 28, 50, 0.56)");
          g.addColorStop(0.65, "rgba(24, 42, 70, 0.24)");
          g.addColorStop(1, "rgba(16, 28, 50, 0)");
        } else {
          g.addColorStop(0, "rgba(142, 186, 224, 0.34)");
          g.addColorStop(0.65, "rgba(168, 208, 238, 0.14)");
          g.addColorStop(1, "rgba(168, 208, 238, 0)");
        }
        nctx.fillStyle = g;
        nctx.beginPath();
        nctx.arc(p.px, p.py + syOff, p.pr * 0.92, 0, Math.PI * 2);
        nctx.fill();
      }
    }

    function ensureScenicCache(isDark) {
      const key = isDark ? "dark" : "light";
      const cached = scenicCache[key];
      const density = dragging ? Math.min(dpr, 1) : dpr;
      if (cached && cached.w === w && cached.h === h && cached.density === density) return cached;
      const sw = Math.max(1, Math.round(w * density));
      const sh = Math.max(1, Math.round(h * density));
      const off = cached ? cached.canvas : document.createElement("canvas");
      if (off.width < sw || off.height < sh) {
        off.width = Math.ceil(sw / BUFFER_STEP) * BUFFER_STEP;
        off.height = Math.ceil(sh / BUFFER_STEP) * BUFFER_STEP;
      }
      const nctx = off.getContext("2d");
      if (!nctx) return null;
      if (nctx.reset) {
        nctx.reset();
      } else {
        nctx.setTransform(1, 0, 0, 1, 0, 0);
        nctx.globalAlpha = 1;
        nctx.globalCompositeOperation = "source-over";
        nctx.lineCap = "butt";
        nctx.clearRect(0, 0, off.width, off.height);
      }
      nctx.setTransform(density, 0, 0, density, 0, 0);

      /* Identical seed + identical geometry across Light & Dark = true Daytime ↔ Nighttime */
      const rng = seededRng(20070419);

      /* 1. Sky gradient */
      const sky = nctx.createLinearGradient(0, 0, 0, h * 0.78);
      if (isDark) {
        sky.addColorStop(0, "#040812");
        sky.addColorStop(0.32, "#091529");
        sky.addColorStop(0.64, "#182f52");
        sky.addColorStop(0.88, "#3e5f87");
        sky.addColorStop(1, "#6c8db4");
      } else {
        sky.addColorStop(0, "#0c6ec9");
        sky.addColorStop(0.32, "#2ea0ee");
        sky.addColorStop(0.64, "#7ed2ff");
        sky.addColorStop(0.88, "#c5eeff");
        sky.addColorStop(1, "#e6f9ff");
      }
      nctx.fillStyle = sky;
      nctx.fillRect(0, 0, w, h);

      /* Horizon mist glow behind left & right cloud banks */
      const mistR = nctx.createRadialGradient(w * 0.80, h * 0.68, 12, w * 0.80, h * 0.68, Math.max(w, h) * 0.44);
      if (isDark) {
        mistR.addColorStop(0, "rgba(196, 218, 242, 0.40)");
        mistR.addColorStop(0.55, "rgba(92, 126, 168, 0.16)");
        mistR.addColorStop(1, "rgba(5, 10, 20, 0)");
      } else {
        mistR.addColorStop(0, "rgba(255, 252, 232, 0.56)");
        mistR.addColorStop(0.55, "rgba(188, 240, 255, 0.24)");
        mistR.addColorStop(1, "rgba(226, 248, 255, 0)");
      }
      nctx.fillStyle = mistR;
      nctx.fillRect(0, 0, w, h);

      const mistL = nctx.createRadialGradient(w * 0.24, h * 0.70, 12, w * 0.24, h * 0.70, Math.max(w, h) * 0.36);
      if (isDark) {
        mistL.addColorStop(0, "rgba(176, 204, 234, 0.28)");
        mistL.addColorStop(0.6, "rgba(68, 100, 142, 0.12)");
        mistL.addColorStop(1, "rgba(5, 10, 20, 0)");
      } else {
        mistL.addColorStop(0, "rgba(240, 250, 255, 0.44)");
        mistL.addColorStop(0.6, "rgba(164, 226, 255, 0.18)");
        mistL.addColorStop(1, "rgba(226, 248, 255, 0)");
      }
      nctx.fillStyle = mistL;
      nctx.fillRect(0, 0, w, h);

      /* 2. Upper-right celestial body: radiant Sun (Day) / shadowed Moon (Night) */
      const mx = w * 0.945;
      const my = h * 0.088;
      const mr = Math.max(18, Math.min(28, w * 0.022));
      if (!isDark) {
        const corona = nctx.createRadialGradient(mx, my, mr * 0.3, mx, my, mr * 4.5);
        corona.addColorStop(0, "rgba(255, 253, 224, 0.76)");
        corona.addColorStop(0.38, "rgba(255, 248, 198, 0.30)");
        corona.addColorStop(1, "rgba(255, 248, 198, 0)");
        nctx.fillStyle = corona;
        nctx.beginPath();
        nctx.arc(mx, my, mr * 4.5, 0, Math.PI * 2);
        nctx.fill();
      }
      const mg = nctx.createRadialGradient(mx + mr * 0.24, my - mr * 0.20, mr * 0.08, mx, my, mr);
      if (isDark) {
        mg.addColorStop(0, "#2f3f58");
        mg.addColorStop(0.62, "#192436");
        mg.addColorStop(1, "#0b1320");
      } else {
        mg.addColorStop(0, "#fffdf0");
        mg.addColorStop(0.62, "#fff4b8");
        mg.addColorStop(1, "#ffe27a");
      }
      nctx.beginPath();
      nctx.arc(mx, my, mr, 0, Math.PI * 2);
      nctx.fillStyle = mg;
      nctx.fill();
      nctx.lineWidth = 0.8;
      nctx.strokeStyle = isDark ? "rgba(182, 208, 238, 0.18)" : "rgba(255, 252, 235, 0.72)";
      nctx.stroke();

      /* 3. Identical sculptural cumulus cloud banks */
      paintCumulusCluster(nctx, w * 0.27, h * 0.20, w * 0.09, h * 0.06, rng, isDark);
      paintCumulusCluster(nctx, w * 0.16, h * 0.65, w * 0.20, h * 0.16, rng, isDark);
      paintCumulusCluster(nctx, w * 0.45, h * 0.70, w * 0.18, h * 0.11, rng, isDark);
      paintCumulusCluster(nctx, w * 0.82, h * 0.56, w * 0.26, h * 0.22, rng, isDark);

      /* 4. Identical futuristic glass city skyline on right horizon */
      const baseLine = h * 0.765;
      const towers = [
        { x: 0.665, w: 0.018, h: 0.115, style: "flat" },
        { x: 0.684, w: 0.021, h: 0.165, style: "slantL" },
        { x: 0.707, w: 0.024, h: 0.140, style: "step" },
        { x: 0.733, w: 0.022, h: 0.125, style: "flat" },
        { x: 0.758, w: 0.020, h: 0.155, style: "slantR" },
        { x: 0.781, w: 0.024, h: 0.185, style: "step" },
        { x: 0.808, w: 0.022, h: 0.235, style: "spire" },
        { x: 0.834, w: 0.020, h: 0.205, style: "spire" },
        { x: 0.858, w: 0.026, h: 0.175, style: "crown" },
        { x: 0.887, w: 0.024, h: 0.245, style: "spire" },
        { x: 0.914, w: 0.021, h: 0.215, style: "spire" },
        { x: 0.938, w: 0.025, h: 0.160, style: "crown" },
        { x: 0.965, w: 0.022, h: 0.120, style: "slantL" },
      ];
      nctx.save();
      for (const tw of towers) {
        const bx = w * tw.x;
        const bw = Math.max(12, w * tw.w);
        const bh = h * tw.h;
        const topY = baseLine - bh;
        const tg = nctx.createLinearGradient(bx, topY, bx + bw, topY);
        if (isDark) {
          tg.addColorStop(0, "#24354c");
          tg.addColorStop(0.45, "#4d6788");
          tg.addColorStop(0.84, "#8aa7c9");
          tg.addColorStop(1, "#bdd4ed");
        } else {
          tg.addColorStop(0, "#5b9cd0");
          tg.addColorStop(0.45, "#8bc4ee");
          tg.addColorStop(0.84, "#c6e6fa");
          tg.addColorStop(1, "#eff9ff");
        }
        nctx.fillStyle = tg;
        nctx.beginPath();
        nctx.moveTo(bx, baseLine);
        if (tw.style === "spire") {
          nctx.lineTo(bx + bw * 0.08, topY + 26);
          nctx.lineTo(bx + bw * 0.24, topY + 12);
          nctx.lineTo(bx + bw * 0.50, topY - 18);
          nctx.lineTo(bx + bw * 0.76, topY + 12);
          nctx.lineTo(bx + bw * 0.92, topY + 26);
        } else if (tw.style === "slantL") {
          nctx.lineTo(bx, topY + 14);
          nctx.lineTo(bx + bw, topY);
        } else if (tw.style === "slantR") {
          nctx.lineTo(bx, topY);
          nctx.lineTo(bx + bw, topY + 14);
        } else if (tw.style === "step") {
          nctx.lineTo(bx, topY + 14);
          nctx.lineTo(bx + bw * 0.22, topY + 14);
          nctx.lineTo(bx + bw * 0.22, topY);
          nctx.lineTo(bx + bw * 0.78, topY);
          nctx.lineTo(bx + bw * 0.78, topY + 10);
          nctx.lineTo(bx + bw, topY + 10);
        } else if (tw.style === "crown") {
          nctx.lineTo(bx, topY + 8);
          nctx.quadraticCurveTo(bx + bw * 0.5, topY - 8, bx + bw, topY + 8);
        } else {
          nctx.lineTo(bx, topY);
          nctx.lineTo(bx + bw, topY);
        }
        nctx.lineTo(bx + bw, baseLine);
        nctx.closePath();
        nctx.fill();

        nctx.strokeStyle = isDark ? "rgba(218, 236, 255, 0.24)" : "rgba(255, 255, 255, 0.68)";
        nctx.lineWidth = 0.75;
        nctx.stroke();
        nctx.beginPath();
        nctx.moveTo(bx + bw * 0.5, topY + 16);
        nctx.lineTo(bx + bw * 0.5, baseLine);
        nctx.strokeStyle = isDark ? "rgba(18, 30, 48, 0.35)" : "rgba(42, 98, 148, 0.24)";
        nctx.stroke();
      }
      nctx.restore();

      /* 5. Identical organic multi-layered leafy forest treeline */
      function meadowY(x) {
        const u = x / Math.max(1, w);
        return h * (0.758 + 0.014 * Math.sin(u * Math.PI * 1.1 - 0.25) - 0.018 * Math.pow(u - 0.54, 2));
      }

      nctx.beginPath();
      nctx.moveTo(-10, h);
      for (let x = -10; x <= w + 12; x += 6) {
        const base = meadowY(x);
        const crown =
          14 +
          Math.sin(x * 0.031) * 7 +
          Math.cos(x * 0.073 + 1.1) * 5 +
          Math.sin(x * 0.16) * 3.5 +
          (rng() - 0.5) * 4.5;
        nctx.lineTo(x, base - Math.max(8, crown));
      }
      nctx.lineTo(w + 12, h);
      nctx.closePath();
      nctx.fillStyle = isDark ? "#091b07" : "#1c6115";
      nctx.fill();

      const bushColors = isDark
        ? ["#112b0b", "#183a0f", "#214b14", "#2a5d19"]
        : ["#257819", "#2f8d1f", "#3ea426", "#50bd2f"];
      for (let i = 0; i < 240; i++) {
        const tx = -12 + (i / 239) * (w + 24) + (rng() - 0.5) * 14;
        const base = meadowY(tx);
        const clumpH = 6 + rng() * 20;
        const rx = 5 + rng() * 11;
        const ry = 4 + rng() * 8;
        nctx.fillStyle = bushColors[Math.floor(rng() * bushColors.length)];
        nctx.beginPath();
        nctx.ellipse(tx, base - clumpH * 0.55, rx, ry, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
        nctx.fill();
      }

      for (let i = 0; i < 160; i++) {
        const tx = rng() * w;
        const base = meadowY(tx);
        const yOff = 10 + rng() * 14;
        nctx.fillStyle = isDark
          ? `rgba(104, 168, 48, ${(0.14 + rng() * 0.22).toFixed(2)})`
          : `rgba(176, 245, 76, ${(0.24 + rng() * 0.26).toFixed(2)})`;
        nctx.beginPath();
        nctx.ellipse(tx, base - yOff, 3 + rng() * 5, 2 + rng() * 3.5, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
        nctx.fill();
      }

      /* 6. Identical rolling meadow field with fine painterly grass-blade texture */
      nctx.save();
      nctx.beginPath();
      nctx.moveTo(0, meadowY(0));
      for (let x = 16; x <= w; x += 16) {
        nctx.lineTo(x, meadowY(x));
      }
      nctx.lineTo(w, h);
      nctx.lineTo(0, h);
      nctx.closePath();

      const meadow = nctx.createLinearGradient(0, h * 0.74, 0, h);
      if (isDark) {
        meadow.addColorStop(0, "#2f6617");
        meadow.addColorStop(0.18, "#224d11");
        meadow.addColorStop(0.55, "#122e09");
        meadow.addColorStop(1, "#071604");
      } else {
        meadow.addColorStop(0, "#8ae838");
        meadow.addColorStop(0.18, "#5ec724");
        meadow.addColorStop(0.55, "#2d9b1b");
        meadow.addColorStop(1, "#166615");
      }
      nctx.fillStyle = meadow;
      nctx.fill();

      nctx.clip();
      const crestGlow = nctx.createRadialGradient(w * 0.84, h * 0.76, 10, w * 0.84, h * 0.76, w * 0.42);
      if (isDark) {
        crestGlow.addColorStop(0, "rgba(132, 198, 62, 0.30)");
        crestGlow.addColorStop(0.55, "rgba(74, 134, 34, 0.10)");
        crestGlow.addColorStop(1, "rgba(12, 34, 8, 0)");
      } else {
        crestGlow.addColorStop(0, "rgba(214, 255, 118, 0.38)");
        crestGlow.addColorStop(0.55, "rgba(126, 226, 62, 0.16)");
        crestGlow.addColorStop(1, "rgba(45, 155, 27, 0)");
      }
      nctx.fillStyle = crestGlow;
      nctx.fillRect(0, h * 0.70, w, h * 0.32);

      nctx.lineCap = "round";
      const bladeCount = Math.min(2400, Math.max(900, Math.round(w * 1.6)));
      for (let i = 0; i < bladeCount; i++) {
        const gx = rng() * w;
        const depth = Math.pow(rng(), 0.78);
        const top = meadowY(gx);
        const gy = top + depth * (h - top + 6);
        const len = 3 + depth * 12;
        const lean = (rng() - 0.5) * 4.5;
        if (isDark) {
          nctx.strokeStyle =
            rng() > 0.45
              ? `rgba(6, 18, 4, ${(0.18 + depth * 0.18).toFixed(2)})`
              : `rgba(118, 182, 54, ${(0.05 + (1 - depth) * 0.11).toFixed(2)})`;
        } else {
          nctx.strokeStyle =
            rng() > 0.45
              ? `rgba(18, 86, 14, ${(0.14 + depth * 0.14).toFixed(2)})`
              : `rgba(196, 252, 92, ${(0.08 + (1 - depth) * 0.14).toFixed(2)})`;
        }
        nctx.lineWidth = 0.6 + depth * 0.7;
        nctx.beginPath();
        nctx.moveTo(gx, gy);
        nctx.lineTo(gx + lean, gy - len);
        nctx.stroke();
      }
      nctx.restore();

      const entry = { canvas: off, w, h, density, sw, sh };
      scenicCache[key] = entry;
      return entry;
    }

    function drawChromeOrb(cx, cy, r, isDark) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      const base = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      if (isDark) {
        base.addColorStop(0, "#091322");
        base.addColorStop(0.56, "#132642");
        base.addColorStop(0.84, "#5d80aa");
        base.addColorStop(1, "#e6f2ff");
      } else {
        base.addColorStop(0, "#1b65a6");
        base.addColorStop(0.56, "#4ca9e8");
        base.addColorStop(0.84, "#b9e6ff");
        base.addColorStop(1, "#f4fbff");
      }
      ctx.fillStyle = base;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      const band = ctx.createLinearGradient(cx - r, cy - r * 0.12, cx + r, cy + r * 0.18);
      if (isDark) {
        band.addColorStop(0, "rgba(232, 244, 255, 0.92)");
        band.addColorStop(0.24, "rgba(148, 180, 218, 0.48)");
        band.addColorStop(0.50, "rgba(10, 22, 42, 0.78)");
        band.addColorStop(0.76, "rgba(164, 198, 232, 0.56)");
        band.addColorStop(1, "rgba(238, 248, 255, 0.94)");
      } else {
        band.addColorStop(0, "rgba(255, 255, 255, 0.94)");
        band.addColorStop(0.24, "rgba(178, 230, 255, 0.62)");
        band.addColorStop(0.50, "rgba(44, 146, 56, 0.76)");
        band.addColorStop(0.76, "rgba(196, 240, 255, 0.66)");
        band.addColorStop(1, "rgba(255, 255, 255, 0.96)");
      }
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.06, r * 0.96, r * 0.34, -0.05, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.24, r * 0.72, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? "rgba(7, 16, 30, 0.62)" : "rgba(24, 112, 42, 0.42)";
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(cx - r * 0.24, cy - r * 0.42, r * 0.42, r * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? "rgba(244, 250, 255, 0.86)" : "rgba(255, 255, 255, 0.92)";
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = isDark ? "rgba(226, 240, 255, 0.80)" : "rgba(255, 255, 255, 0.88)";
      ctx.stroke();
      ctx.restore();
    }

    function renderFrame(timeSec) {
      const isDark = scheme === "dark";
      const bg = ensureScenicCache(isDark);
      if (bg) ctx.drawImage(bg.canvas, 0, 0, bg.sw, bg.sh, 0, 0, w, h);

      const orbR = Math.max(24, Math.min(40, w * 0.031));
      drawChromeOrb(w * 0.885 + Math.sin(timeSec * 0.32) * 5, h * 0.165 + Math.cos(timeSec * 0.42) * 4, orbR, isDark);

      const orb2R = Math.max(14, Math.min(22, w * 0.017));
      drawChromeOrb(w * 0.955 + Math.cos(timeSec * 0.28) * 4, h * 0.60 + Math.sin(timeSec * 0.36) * 5, orb2R, isDark);
    }

    const frameInterval = 1000 / 30;
    function tick(now) {
      if (!active || !animate || document.hidden) {
        rafId = 0;
        return;
      }
      if (now - lastTime >= frameInterval) {
        lastTime = now;
        renderFrame(now * 0.001);
      }
      rafId = requestAnimationFrame(tick);
    }

    function sync(isAero, nextTheme, canAnimate) {
      active = isAero;
      scheme = nextTheme;
      animate = Boolean(isAero && canAnimate && !document.hidden);
      if (!active) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        return;
      }
      resize();
      renderFrame(performance.now() * 0.001);
      if (animate && !rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(tick);
      } else if (!animate && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    onViewportResize(canvas.parentElement, () => {
      if (!active) return;
      dragging = true;
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = 0;
        dragging = false;
        if (active) renderFrame(performance.now() * 0.001);
      }, SETTLE_MS);
      resize();
      renderFrame(performance.now() * 0.001);
    });

    return { sync };
  })();

  /* =====================================================================
     ONE-SHOT CACHED PROCEDURAL STONE & CELLULOID FILM ENGINE (Options 6, 7 & 8)
     - Option 6 (brutal):  Precast architectural panels (preserved for comparison)
     - Option 7 (brutalv2): Multi-octave toroidal fBm porous stone, board-formed
                            timber shuttering impressions, 3D relief air-void
                            bugholes, mineral flecks & weathering streaks on
                            both wall canvas and card/spine CSS data-URL tiles.
     - Option 8 (film):    Photographic silver-halide emulsion print tiles,
                            whole-viewport 4-step animated grain sprite,
                            projector beam vignette, and a code-painted 35mm
                            metal cinema reel with trailing sprocketed leader.
     ===================================================================== */
  const surfaceTextureEngine = (() => {
    const canvas = document.getElementById("texture-canvas");
    if (!canvas) return { sync: () => {} };
    const ctx = canvas.getContext("2d");
    if (!ctx) return { sync: () => {} };

    let mode = "";
    let scheme = "light";
    let lastKey = "";
    const tileCache = {};

    /* Seamless toroidal integer hash + quintic Hermite value noise */
    function hash2D(ix, iy, seed) {
      let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
      n = (n ^ (n >>> 13)) | 0;
      n = Math.imul(n, 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }

    function torNoise(u, v, px, py, seed) {
      const fx = u * px;
      const fy = v * py;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
      const sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
      const ix0 = ((x0 % px) + px) % px;
      const iy0 = ((y0 % py) + py) % py;
      const ix1 = (ix0 + 1) % px;
      const iy1 = (iy0 + 1) % py;
      const a = hash2D(ix0, iy0, seed);
      const b = hash2D(ix1, iy0, seed);
      const c = hash2D(ix0, iy1, seed);
      const d = hash2D(ix1, iy1, seed);
      const top = a + (b - a) * sx;
      const bot = c + (d - c) * sx;
      return top + (bot - top) * sy;
    }

    function makeConcreteTile({ size, baseRgb, minRgb, maxRgb, fbmAmp, grainAmp, fleckAmp, poreCount, poreDepth, boardCourses, seed }) {
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const tctx = off.getContext("2d");
      if (!tctx) return off;
      const img = tctx.createImageData(size, size);
      const data = img.data;
      const rng = seededRng(seed + 911);

      /* Pre-generate toroidal air-void bugholes (pores) for crisp 3D relief stamping */
      const pores = [];
      for (let i = 0; i < poreCount; i++) {
        pores.push({
          x: rng() * size,
          y: rng() * size,
          rx: 0.9 + rng() * 1.9,
          ry: 0.8 + rng() * 1.6,
          d: poreDepth * (0.65 + rng() * 0.55),
        });
      }

      const [br, bg, bb] = baseRgb;
      for (let y = 0; y < size; y++) {
        const v = y / size;
        const plankF = v * boardCourses;
        const plankIdx = Math.floor(plankF);
        const plankLocal = plankF - plankIdx;
        const plankTone = (((plankIdx * 7 + seed) % 5) - 2) * (fbmAmp * 0.05);
        const seamDelta = plankLocal < 0.012 ? -fbmAmp * 0.22 : plankLocal < 0.024 ? fbmAmp * 0.11 : 0;

        for (let x = 0; x < size; x++) {
          const u = x / size;
          /* 4-octave toroidal fBm porous stone matrix */
          const fbm =
            torNoise(u, v, 4, 4, seed) * 0.42 +
            torNoise(u, v, 16, 16, seed + 17) * 0.30 +
            torNoise(u, v, 64, 64, seed + 31) * 0.18 +
            hash2D(x, y, seed + 53) * 0.10 -
            0.5;

          /* Anisotropic rough-sawn cedar board-formed wood-grain imprint */
          const grain =
            torNoise(u, v, 4, 64, seed + 101 + plankIdx * 41) * 0.65 +
            torNoise(u, v, 8, 128, seed + 157 + plankIdx * 73) * 0.35 -
            0.5;

          /* Fine mineral quartz & dark basalt aggregate flecks */
          const hf = hash2D(x, y, seed + 223);
          const fleck = hf > 0.975 ? fleckAmp : hf < 0.035 ? -fleckAmp * 1.15 : 0;

          const delta = fbm * fbmAmp + grain * grainAmp + fleck + plankTone + seamDelta;
          const idx = (y * size + x) * 4;
          data[idx] = Math.max(minRgb, Math.min(maxRgb, Math.round(br + delta)));
          data[idx + 1] = Math.max(minRgb, Math.min(maxRgb, Math.round(bg + delta * 0.98)));
          data[idx + 2] = Math.max(minRgb, Math.min(maxRgb, Math.round(bb + delta * 0.94)));
          data[idx + 3] = 255;
        }
      }

      /* Stamp 3D-relief recessed concrete bugholes (upper-left dark pit + lower-right catchlight) */
      for (const p of pores) {
        const rad = Math.ceil(Math.max(p.rx, p.ry)) + 2;
        for (let dy = -rad; dy <= rad; dy++) {
          const py = ((Math.round(p.y) + dy) % size + size) % size;
          for (let dx = -rad; dx <= rad; dx++) {
            const px = ((Math.round(p.x) + dx) % size + size) % size;
            const nx = dx / p.rx;
            const ny = dy / p.ry;
            const dist2 = nx * nx + ny * ny;
            if (dist2 < 1.0) {
              const fall = 1 - Math.sqrt(dist2);
              const shift = -p.d * (0.65 + 0.55 * fall) * (dx <= 0 || dy <= 0 ? 1.1 : 0.72);
              const idx = (py * size + px) * 4;
              data[idx] = Math.max(minRgb, Math.min(maxRgb, Math.round(data[idx] + shift)));
              data[idx + 1] = Math.max(minRgb, Math.min(maxRgb, Math.round(data[idx + 1] + shift)));
              data[idx + 2] = Math.max(minRgb, Math.min(maxRgb, Math.round(data[idx + 2] + shift)));
            } else if (dist2 < 1.85 && dx > 0 && dy > 0) {
              const rim = p.d * 0.42 * (1 - (dist2 - 1.0) / 0.85);
              const idx = (py * size + px) * 4;
              data[idx] = Math.max(minRgb, Math.min(maxRgb, Math.round(data[idx] + rim)));
              data[idx + 1] = Math.max(minRgb, Math.min(maxRgb, Math.round(data[idx + 1] + rim)));
              data[idx + 2] = Math.max(minRgb, Math.min(maxRgb, Math.round(data[idx + 2] + rim)));
            }
          }
        }
      }

      tctx.putImageData(img, 0, 0);
      return off;
    }

    function ensureBrutalV2Assets(isDark) {
      const key = isDark ? "b2-dark" : "b2-light";
      if (!tileCache[key]) {
        const slabTile = makeConcreteTile(
          isDark
            ? { size: 256, baseRgb: [28, 29, 27], minRgb: 21, maxRgb: 36, fbmAmp: 8.5, grainAmp: 5, fleckAmp: 3.5, poreCount: 36, poreDepth: 3.4, boardCourses: 2, seed: 4109 }
            : { size: 256, baseRgb: [223, 220, 214], minRgb: 214, maxRgb: 234, fbmAmp: 9.5, grainAmp: 5.5, fleckAmp: 4, poreCount: 38, poreDepth: 3.8, boardCourses: 2, seed: 4109 }
        );
        const spineTile = makeConcreteTile(
          isDark
            ? { size: 256, baseRgb: [24, 25, 23], minRgb: 17, maxRgb: 32, fbmAmp: 9.5, grainAmp: 5.5, fleckAmp: 4, poreCount: 38, poreDepth: 3.6, boardCourses: 2, seed: 6203 }
            : { size: 256, baseRgb: [215, 213, 207], minRgb: 207, maxRgb: 229, fbmAmp: 11, grainAmp: 6.5, fleckAmp: 4.5, poreCount: 40, poreDepth: 4.2, boardCourses: 2, seed: 6203 }
        );
        const wallTile = makeConcreteTile(
          isDark
            ? { size: 256, baseRgb: [16, 17, 16], minRgb: 10, maxRgb: 27, fbmAmp: 13.5, grainAmp: 8.5, fleckAmp: 5.5, poreCount: 52, poreDepth: 5.2, boardCourses: 2, seed: 8317 }
            : { size: 256, baseRgb: [194, 191, 184], minRgb: 176, maxRgb: 214, fbmAmp: 17, grainAmp: 10.5, fleckAmp: 7, poreCount: 56, poreDepth: 6.2, boardCourses: 2, seed: 8317 }
        );
        tileCache[key] = {
          slabUrl: `url(${slabTile.toDataURL("image/png")})`,
          spineUrl: `url(${spineTile.toDataURL("image/png")})`,
          wallTile,
        };
      }
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty("--brutal2-slab-tex", tileCache[key].slabUrl);
      rootStyle.setProperty("--brutal2-spine-tex", tileCache[key].spineUrl);
      return tileCache[key];
    }

    function drawBrutal(w, h, isDark) {
      const rng = seededRng(19670720);
      ctx.fillStyle = isDark ? "#121312" : "#d0ceca";
      ctx.fillRect(0, 0, w, h);

      /* Horizontal 84px concrete shuttering courses (Option 6 preserved) */
      const courseH = 84;
      for (let y = 0, idx = 0; y < h; y += courseH, idx++) {
        const shift = ((idx % 3) - 1) * (isDark ? 0.018 : 0.020);
        if (shift > 0) {
          ctx.fillStyle = isDark ? `rgba(237, 234, 226, ${shift})` : `rgba(255, 252, 245, ${shift})`;
          ctx.fillRect(0, y, w, courseH);
        } else if (shift < 0) {
          ctx.fillStyle = isDark ? `rgba(0, 0, 0, ${Math.abs(shift) * 1.4})` : `rgba(38, 35, 30, ${Math.abs(shift)})`;
          ctx.fillRect(0, y, w, courseH);
        }
        ctx.fillStyle = isDark ? "rgba(0, 0, 0, 0.34)" : "rgba(42, 39, 34, 0.14)";
        ctx.fillRect(0, y, w, 1);
        ctx.fillStyle = isDark ? "rgba(237, 234, 226, 0.05)" : "rgba(250, 248, 242, 0.38)";
        ctx.fillRect(0, y + 1, w, 1);
      }
      const colW = 252;
      for (let x = colW; x < w; x += colW) {
        ctx.fillStyle = isDark ? "rgba(0, 0, 0, 0.22)" : "rgba(42, 39, 34, 0.08)";
        ctx.fillRect(x, 0, 1, h);
      }
      for (let y = 42; y < h; y += 168) {
        for (let x = 126; x < w; x += 252) {
          ctx.beginPath();
          ctx.arc(x, y, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = isDark ? "rgba(0, 0, 0, 0.34)" : "rgba(42, 39, 34, 0.13)";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x + 0.6, y + 0.6, 3.2, 0.2, Math.PI * 0.9);
          ctx.strokeStyle = isDark ? "rgba(237, 234, 226, 0.08)" : "rgba(250, 248, 242, 0.35)";
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
      const specks = Math.min(2600, Math.max(1000, Math.round((w * h) / 420)));
      for (let i = 0; i < specks; i++) {
        const px = rng() * w;
        const py = rng() * h;
        const s = 0.8 + rng() * 1.4;
        const light = rng() > 0.5;
        ctx.fillStyle = isDark
          ? light ? `rgba(235, 232, 224, ${(0.018 + rng() * 0.032).toFixed(3)})` : `rgba(0, 0, 0, ${(0.06 + rng() * 0.08).toFixed(3)})`
          : light ? `rgba(252, 250, 244, ${(0.05 + rng() * 0.06).toFixed(3)})` : `rgba(38, 35, 30, ${(0.03 + rng() * 0.05).toFixed(3)})`;
        ctx.fillRect(px, py, s, s);
      }
    }

    function drawBrutalV2(w, h, isDark) {
      const assets = ensureBrutalV2Assets(isDark);
      const rng = seededRng(19710314);

      /* 1. Fill full architectural wall with high-detail multi-octave board-formed stone pattern */
      const pat = ctx.createPattern(assets.wallTile, "repeat");
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.fillStyle = isDark ? "#101110" : "#c6c0b4";
        ctx.fillRect(0, 0, w, h);
      }

      /* 2. Clean architectural 96px board-formed stone courses + quiet mortar reveals (dotless) */
      const courseH = 96;
      for (let y = 0, idx = 0; y < h; y += courseH, idx++) {
        const tone = ((idx % 4) - 1.5) * (isDark ? 0.012 : 0.014);
        if (tone > 0) {
          ctx.fillStyle = isDark ? `rgba(238, 233, 222, ${tone.toFixed(3)})` : `rgba(248, 244, 236, ${tone.toFixed(3)})`;
          ctx.fillRect(0, y, w, courseH);
        } else {
          ctx.fillStyle = isDark ? `rgba(4, 5, 4, ${(Math.abs(tone) * 1.3).toFixed(3)})` : `rgba(28, 25, 21, ${(Math.abs(tone) * 0.75).toFixed(3)})`;
          ctx.fillRect(0, y, w, courseH);
        }
        /* Recessed horizontal shuttering seam + subtle lower bevel lip */
        ctx.fillStyle = isDark ? "rgba(4, 5, 4, 0.32)" : "rgba(32, 29, 24, 0.15)";
        ctx.fillRect(0, y, w, 1);
        ctx.fillStyle = isDark ? "rgba(238, 233, 222, 0.05)" : "rgba(247, 243, 235, 0.34)";
        ctx.fillRect(0, y + 1, w, 1);

        /* Subtle vertical mineral weathering washes beneath seams */
        for (let s = 0; s < 3; s++) {
          const sx = rng() * w;
          const sw = 14 + rng() * 34;
          const sh = 18 + rng() * 40;
          const wg = ctx.createLinearGradient(sx, y + 2, sx, y + 2 + sh);
          wg.addColorStop(0, isDark ? `rgba(238, 233, 222, ${(0.008 + rng() * 0.011).toFixed(3)})` : `rgba(34, 30, 24, ${(0.016 + rng() * 0.020).toFixed(3)})`);
          wg.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = wg;
          ctx.fillRect(sx, y + 2, sw, sh);
        }
      }

      /* 3. Clean vertical 288px monolithic stone slab joints */
      const colW = 288;
      for (let x = colW; x < w; x += colW) {
        ctx.fillStyle = isDark ? "rgba(4, 5, 4, 0.26)" : "rgba(32, 29, 24, 0.11)";
        ctx.fillRect(x, 0, 1, h);
        ctx.fillStyle = isDark ? "rgba(238, 233, 222, 0.04)" : "rgba(247, 243, 235, 0.24)";
        ctx.fillRect(x + 1, 0, 1, h);
      }

      /* 4. Architectural top-left to bottom-right grazing light wash */
      const graze = ctx.createLinearGradient(0, 0, w, h);
      if (isDark) {
        graze.addColorStop(0, "rgba(238, 233, 222, 0.03)");
        graze.addColorStop(0.55, "rgba(0, 0, 0, 0)");
        graze.addColorStop(1, "rgba(4, 5, 4, 0.24)");
      } else {
        graze.addColorStop(0, "rgba(250, 246, 238, 0.10)");
        graze.addColorStop(0.55, "rgba(0, 0, 0, 0)");
        graze.addColorStop(1, "rgba(32, 28, 22, 0.08)");
      }
      ctx.fillStyle = graze;
      ctx.fillRect(0, 0, w, h);
    }

    function paint() {
      if (mode !== "brutal" && mode !== "brutalv2") return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const key = `${mode}|${scheme}|${w}|${h}|${dpr}`;
      if (key === lastKey) return;
      lastKey = key;

      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (mode === "brutal") drawBrutal(w, h, scheme === "dark");
      else drawBrutalV2(w, h, scheme === "dark");
    }

    function sync(nextMode, nextTheme) {
      mode = nextMode;
      scheme = nextTheme;
      paint();
    }

    onViewportResize(canvas.parentElement, paint);

    return { sync };
  })();

  /* Classic Mac CRT overlay (Retro, toggleable): 1px/3px scanlines, a faint
     RGB aperture grille, curved-tube corner vignette and an upper glass sheen.
     Static per viewport size and scheme. */
  const crtOverlayEngine = (() => {
    const canvas = document.getElementById("crt-overlay");
    if (!canvas) return { sync: () => {} };
    const ctx = canvas.getContext("2d");
    if (!ctx) return { sync: () => {} };

    let active = false;
    let scheme = "light";
    let lastKey = "";

    function paint() {
      if (!active) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const key = `${scheme}|${w}|${h}`;
      if (key === lastKey) return;
      lastKey = key;

      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      const isDark = scheme === "dark";

      ctx.fillStyle = isDark ? "rgba(6, 8, 12, 0.19)" : "rgba(18, 22, 30, 0.10)";
      for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);

      const grilleAlpha = isDark ? 0.042 : 0.026;
      for (let x = 0; x < w; x += 3) {
        ctx.fillStyle = `rgba(255, 70, 70, ${grilleAlpha})`;
        ctx.fillRect(x, 0, 1, h);
        ctx.fillStyle = `rgba(70, 255, 120, ${grilleAlpha})`;
        ctx.fillRect(x + 1, 0, 1, h);
        ctx.fillStyle = `rgba(80, 140, 255, ${grilleAlpha})`;
        ctx.fillRect(x + 2, 0, 1, h);
      }

      const cx = w * 0.5;
      const cy = h * 0.5;
      const outerR = Math.hypot(cx, cy);
      const vig = ctx.createRadialGradient(cx, cy, outerR * 0.54, cx, cy, outerR);
      vig.addColorStop(0, "rgba(10, 12, 18, 0)");
      vig.addColorStop(0.78, isDark ? "rgba(6, 8, 12, 0.18)" : "rgba(22, 26, 34, 0.09)");
      vig.addColorStop(1, isDark ? "rgba(4, 6, 10, 0.54)" : "rgba(20, 24, 32, 0.30)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      const sheen = ctx.createLinearGradient(0, 0, 0, h * 0.22);
      sheen.addColorStop(0, isDark ? "rgba(224, 234, 248, 0.065)" : "rgba(248, 250, 254, 0.14)");
      sheen.addColorStop(1, "rgba(224, 234, 248, 0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, w, h * 0.22);
    }

    function sync(isCrt, nextTheme) {
      active = Boolean(isCrt);
      scheme = nextTheme;
      if (active) paint();
    }

    onViewportResize(canvas, paint);

    return { sync };
  })();

  engines = { ambientWaveEngine, aeroScenicEngine, surfaceTextureEngine, crtOverlayEngine };
  return engines;
}
