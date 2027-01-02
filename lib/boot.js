/* Runs in the page before anything is painted, so the first frame already has the right season, light and layout.
   Class names on <html>: js, night, sky-dark, film-off, compact (menu button), docked and sheet (a section beside or over
   the island), no-gl (no island), intro (the opening), late (the opening is taking long: show the page's own controls). */
function boot() {
  const root = document.documentElement;
  const add = (on, ...names) => on && root.classList.add(...names);
  let kept = {};
  let back = false;
  try {
    kept = { season: localStorage.getItem('lm-season'), light: localStorage.getItem('lm-light'), film: localStorage.getItem('lm-film') };
    back = sessionStorage.getItem('lm-back') === '1';
    sessionStorage.removeItem('lm-back');
  } catch (e) {}
  const seasons = ['spring', 'summer', 'fall', 'winter'];
  const now = seasons[Math.floor(((new Date().getMonth() + 10) % 12) / 3)];
  const home = location.pathname === '/';
  // Keep in sync with lib/island/gl.js (boot runs inline as text and cannot import it)
  let gl = false;
  if ('WebGL2RenderingContext' in window) {
    try {
      const probe = document.createElement('canvas');
      probe.width = probe.height = 1;
      const ctx = probe.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: true,
      });
      if (ctx) {
        try {
          const info = ctx.getExtension('WEBGL_debug_renderer_info');
          const renderer = String(ctx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
          gl = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
        } finally {
          const lose = ctx.getExtension('WEBGL_lose_context');
          if (lose) lose.loseContext();
        }
      }
    } catch (e) {}
  }
  // Only where there is a season button (lib/preview.js); anywhere else a season kept from before would never move on
  root.dataset.palette = process.env.NEXT_PUBLIC_PREVIEW === '1' && seasons.includes(kept.season) ? kept.season : now;
  add(true, 'js');
  add(['day', 'night'].includes(kept.light) ? kept.light === 'night' : matchMedia('(prefers-color-scheme: dark)').matches, 'night', 'sky-dark');
  add(kept.film === 'off', 'film-off');
  add(innerWidth < 1140, 'compact');
  add(!gl, 'no-gl');
  add(!home && !gl, 'inside');
  add(!home && gl, 'docked');
  add(!home && gl && (innerWidth < 900 || innerHeight < 480), 'sheet');
  if (home && gl && !back && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    add(true, 'intro');
    setTimeout(() => add(root.classList.contains('intro') && !root.classList.contains('lifted'), 'late'), 5000);
  }
}

export const BOOT_SCRIPT = `(${boot})()`;
