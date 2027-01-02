/* The island's controls: opening animation, orbit, zoom and keyboard, seasons, film look, day and night, the project train
   and its hit targets, the landmarks, and the things to find. Started once, after the page is up; returns `route`, to call
   whenever another section is open. */
import { isSheet, placePage } from '../page';
import { save, saved } from '../settings';
import { CARGO } from './cargo';
import { SECRETS } from './finds';
import { DARK_S, HOLIDAYS, holidayOn } from './holidays';
import { FILM, MOON, PAUSE, PLAY, RESET, SUN } from './icons';
import { createScene3D, openGL, prewarmScene3D } from './scene';
import { PREVIEW } from '../preview';
import { PALETTE_MAP, SEASON_ICON, SEASONS } from './seasons';

export function startIsland(earlyWorker) {
  const $ = (q) => document.querySelector(q);
  const all = (q) => [...document.querySelectorAll(q)];
  const root = document.documentElement;
  const sceneEl = $('#scene'),
    glCanvas = $('#gl'),
    trainEl = $('#train'),
    contentEl = $('#content');
  let covered = false; // mobile sheet scrolled far enough to cover the whole island
  const orbBtn = $('#orb'),
    markBtn = $('#mark3d');
  const lamp = $('#lamp');
  const seasonBtn = $('#season'),
    seasonIcon = $('#seasonIcon'),
    seasonBox = $('.season'),
    seasonRow = $('.season-row');
  const motionBtn = $('#motion'),
    filmBtn = $('#film'),
    resetBtn = $('#resetView'),
    orbitHint = $('#orbitHint');

  const stillQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let still = stillQuery.matches; // cached: reading MediaQueryList.matches in rAF swallows Chromium's change event
  const clamp = (t, a = 0, b = 1) => Math.min(b, Math.max(a, t));
  const ease = (t) => {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  };
  const DEG = Math.PI / 180;

  filmBtn.innerHTML = FILM;
  resetBtn.innerHTML = RESET + '<span>Reset view</span>';

  // --- Season Picker ---
  const askedFest = PREVIEW ? new URLSearchParams(location.search).get('holiday') : null; // ?holiday=christmas shows one at any time of year, ?holiday=off none
  const fest = askedFest === null ? holidayOn(new Date()) : HOLIDAYS.some((h) => h.id === askedFest) ? askedFest : '';
  if (askedFest && fest) root.dataset.palette = HOLIDAYS.find((h) => h.id === fest).season;
  let currentPalId = root.dataset.palette; // whatever season it is outside, or the last one chosen with the button
  let palFrom = PALETTE_MAP[currentPalId];
  let palTo = PALETTE_MAP[currentPalId];
  let palBlend = 1.0,
    palTimer = 0;
  const SEASON_S = 1.3;

  // One button, one click, one season on. Clicks that come while the island is still turning are caught up with afterwards, quicker, so it never jumps
  let palNext = null;
  function turnTo(id) {
    palFrom = palTo;
    palTo = PALETTE_MAP[id];
    palBlend = 0;
    palNext = null;
    updateSkyInk(phase);
  }
  if (PREVIEW) {
    seasonRow.innerHTML = SEASONS.map(
      (s) => `<button type="button" class="icon" data-season="${s}" aria-label="${PALETTE_MAP[s].name}">${SEASON_ICON[s]}</button>`,
    ).join('');
    function showSeason() {
      const name = PALETTE_MAP[currentPalId].name,
        next = SEASONS[(SEASONS.indexOf(currentPalId) + 1) % 4];
      seasonIcon.innerHTML = SEASON_ICON[currentPalId];
      for (const b of seasonRow.children) b.setAttribute('aria-pressed', String(b.dataset.season === currentPalId));
      seasonBtn.setAttribute('aria-label', `Season: ${name}. Change to ${next}`);
    }
    showSeason();
    function setPalette(id) {
      if (id !== currentPalId) {
        currentPalId = id;
        endShows();
        if (still || covered) {
          turnTo(id);
          palBlend = 1;
        } else {
          if (palBlend < 1) palNext = id;
          else turnTo(id);
          root.style.transitionDuration = SEASON_S + 's';
          clearTimeout(palTimer);
          palTimer = setTimeout(
            () => {
              root.style.transitionDuration = '';
            },
            SEASON_S * 1000 + 60,
          ); // the page turns with the island
        }
      }
      root.dataset.palette = id;
      save('season', id);
      showSeason();
      updateSkyInk(phase);
      scheduleRender();
    }
    function chooseSeason(id) {
      if (id === currentPalId) return;
      setPalette(id);
      if (!still)
        seasonIcon.animate(
          [
            { opacity: 0, scale: 0.6, rotate: '-40deg' },
            { opacity: 1, scale: 1, rotate: '0deg' },
          ],
          { duration: 260, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        );
    }
    seasonBtn.onclick = () => chooseSeason(SEASONS[(SEASONS.indexOf(currentPalId) + 1) % 4]);
    seasonRow.onclick = (e) => {
      const b = e.target.closest('[data-season]');
      if (b) chooseSeason(b.dataset.season);
    };
    for (const type of ['pointerenter', 'focusout'])
      seasonBox.addEventListener(type, (e) => {
        if (!seasonBox.contains(e.relatedTarget)) seasonBox.classList.remove('shut');
      }); // Escape puts the row away until the next visit
  }

  // --- Holidays. One shows by itself around its own date, in its own season ---
  const festW = Object.fromEntries(HOLIDAYS.map((h) => [h.id, h.id === fest ? 1 : 0]));
  const festNow = () => HOLIDAYS.find((h) => h.id === fest && h.season === currentPalId);
  function endShows() {
    SECRETS.forEach((s, i) => {
      if (s.holiday) secretT[i] = -1;
    });
    flopT = -1;
  }

  // --- Film look: on or off, faded rather than switched ---
  let film = !root.classList.contains('film-off'),
    filmAmt = film ? 1 : 0;
  function setFilm(on) {
    film = on;
    if (still) filmAmt = film ? 1 : 0;
    root.classList.toggle('film-off', !film); // the page colour follows the sky
    filmBtn.setAttribute('aria-pressed', String(film));
    filmBtn.title = `Turn film look ${film ? 'off' : 'on'} (F)`;
    scheduleRender();
  }
  const filmSettled = () => filmAmt === (film ? 1 : 0);
  const stepFilm = (dt) => {
    filmAmt = clamp(filmAmt + (film ? dt : -dt) / 0.35);
  };
  const chooseFilm = () => {
    setFilm(!film);
    save('film', film ? 'on' : 'off');
  };
  filmBtn.onclick = chooseFilm;

  // --- Day / Twilight / Night Cycle ---
  let phase = root.classList.contains('night') ? 1 : 0;
  let targetLight = phase;
  const FADE_S = 2.4;
  // A holiday show brings the night with it, and gives the day back as it ends. The visitor's own choice is left alone
  const lightGoal = () =>
    !still && SECRETS.some((s, i) => s.holiday && secretT[i] >= 0 && secretT[i] < s.secs - DARK_S) ? 1 : targetLight;

  function relLum(rgb) {
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  }
  function updateSkyInk(t) {
    const tint = ease((t - 0.08) / 0.84);
    const dusk = Math.pow(Math.sin(t * Math.PI), 3) * 0.8;
    const d = palTo.rgb.day.skyMid,
      n = palTo.rgb.night.skyMid,
      tw = palTo.rgb.twilight.skyMid;
    const b = [
      (d[0] + (n[0] - d[0]) * tint) * (1 - dusk * 0.88) + tw[0] * dusk * 0.88,
      (d[1] + (n[1] - d[1]) * tint) * (1 - dusk * 0.88) + tw[1] * dusk * 0.88,
      (d[2] + (n[2] - d[2]) * tint) * (1 - dusk * 0.88) + tw[2] * dusk * 0.88,
    ];
    root.classList.toggle('sky-dark', relLum(b) < 0.22 || t >= 0.36);
    root.classList.toggle('night', t >= 0.4);
  }
  function setLight(next, instant = false) {
    targetLight = next;
    if (next > 0) scene3d?.warmNight();
    const label = targetLight ? 'Switch to daytime' : 'Switch to nighttime';
    for (const b of [orbBtn, lamp]) {
      b.setAttribute('aria-label', label);
      b.title = label;
    }
    lamp.innerHTML = targetLight ? SUN : MOON;
    if (still || instant || covered) {
      phase = targetLight;
      updateSkyInk(phase);
    }
    scheduleRender();
  }
  orbBtn.onclick = lamp.onclick = () => {
    setLight(1 - targetLight);
    save('light', targetLight ? 'night' : 'day');
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    if (!['day', 'night'].includes(saved('light'))) setLight(e.matches ? 1 : 0);
  }); // until the visitor picks one, day and night follow the device

  // --- 3D Island World, Orbit Camera and Train ---
  const cars = all('.cargo');
  const coalBtn = $('#coal'),
    whistleBtn = $('#whistle'); // coal car: stop and go. Engine: whistle
  const allCarEls = [...cars, coalBtn, whistleBtn];

  // --- Opening: flat logo -> the same logo in stone -> the island ---
  // Times in seconds from the moment the renderer takes over from the page's flat logo
  const OPENING = { stone: [0.04, 0.42], turn: [0.2, 2.0], move: [0.3, 2.4], wash: [0.42, 1.8], controls: 1.3, train: 1.2, end: 2.4 };
  const introEl = $('#intro');
  let intro = root.classList.contains('intro') ? { t: 0, rate: 1, live: false } : null;
  const logoDrawn = intro ? Promise.allSettled(introEl.getAnimations({ subtree: true }).map((a) => a.finished)) : null;
  const span = (t, [a, b]) => clamp((t - a) / (b - a));

  // Preview-only load timing readout (?timing=1) for checking real-phone stage timings
  const timing =
    PREVIEW && new URLSearchParams(location.search).has('timing')
      ? (() => {
          const el = document.createElement('output');
          el.id = 'timing';
          el.setAttribute('aria-label', 'Load timing');
          document.body.appendChild(el);
          const m = { start: Math.round(performance.now()), maxGap: 0 };
          const draw = () => {
            el.textContent = [
              `start ${m.start}`,
              m.pre != null && `pre ${m.pre}`,
              m.par != null && `par ${m.par ? 'y' : 'n'}`,
              m.warm != null && `warm ${m.warm}`,
              m.work != null && `work ${m.work}`,
              m.lift != null && `lift ${m.lift}`,
              m.usable != null && `usable ${m.usable}`,
              m.maxGap > 0 && `gap ${m.maxGap}`,
            ]
              .filter(Boolean)
              .join(' · ');
          };
          draw();
          return {
            mark(k, v = Math.round(performance.now())) {
              m[k] = v;
              draw();
            },
            gap(dt) {
              if (m.lift != null && m.usable == null && dt > m.maxGap) {
                m.maxGap = Math.round(dt);
                draw();
              }
            },
          };
        })()
      : null;

  function liftIntro() {
    // the renderer is showing the same picture underneath: read where the flat logo is, then uncover it
    const css = getComputedStyle(introEl),
      rgb = (c) => {
        const n = c.match(/[\d.]+/g).slice(0, 3).map(Number);
        return c.startsWith('color(') ? n : n.map((v) => v / 255);
      };
    intro.ink = rgb(css.color);
    intro.paper = rgb(css.backgroundColor);
    scheduleRender();
    let frames = 0;
    const warm = () => {
      if (!intro) return;
      if (++frames < 2) requestAnimationFrame(warm);
      else {
        root.classList.add('lifted');
        intro.live = true;
        timing?.mark('lift');
      }
    };
    requestAnimationFrame(warm);
  }
  function stepIntro(dt) {
    if (!intro.live) return;
    intro.t += dt * intro.rate;
    if (intro.t >= OPENING.controls && root.classList.contains('intro')) {
      root.classList.remove('intro');
      timing?.mark('usable');
    }
    if (intro.t >= OPENING.end) endIntro();
  }
  function endIntro() {
    intro = null;
    root.classList.remove('intro', 'late', 'lifted');
    introEl.remove();
  }
  function introView() {
    const t = intro.t,
      box = introEl.firstElementChild.getBoundingClientRect(),
      snap = (v) => Math.round(v * devicePixelRatio) / devicePixelRatio,
      k = span(t, OPENING.move),
      turn = span(t, OPENING.turn);
    return {
      box: { w: box.width, y: (snap(box.top) + snap(box.bottom)) / 2 },
      ink: intro.ink,
      paper: intro.paper,
      stone: span(t, OPENING.stone),
      wash: Math.pow(span(t, OPENING.wash), 1.5),
      move: k * k * k * (k * (k * 6 - 15) + 10),
      turn: -24 * DEG * Math.sin(Math.PI * ease(turn)) * (1 - 0.35 * turn),
    };
  }
  function skipIntro() {
    // any click, scroll or key hurries the opening along
    if (!intro) return;
    introEl.getAnimations({ subtree: true }).forEach((a) => a.finish());
    intro.rate = 4;
  }
  for (const type of ['pointerdown', 'wheel', 'keydown']) addEventListener(type, skipIntro, { capture: true, passive: true });

  const gl = openGL(glCanvas);
  let scene3d = null,
    gone = false, // gone: the browser has taken the graphics away
    markReady;
  const ready = new Promise((r) => {
    markReady = r;
  });
  function goPlain() {
    // without 3D, sections are plain pages
    scene3d = null;
    gone = false;
    root.classList.add('no-gl');
    root.classList.remove('explored');
    if (intro) endIntro();
    placePage(location.pathname !== '/');
    route(true);
    markReady();
  }
  function bootScene(pre, warm) {
    try {
      scene3d = createScene3D(gl, CARGO, scheduleRender, pre, warm);
    } catch (e) {
      console.error(e);
      scene3d = null;
    }
    if (!scene3d) {
      goPlain();
      return;
    }
    // Phones drop the graphics of a page left in the background. Wait until the tab is visible again before giving up
    let back = 0;
    const syncLoss = () => {
      clearTimeout(back);
      back = 0;
      if (gone && !document.hidden) back = setTimeout(goPlain, 4000);
    };
    glCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      gone = true;
      setAimed(null);
      syncLoss();
    });
    document.addEventListener('visibilitychange', syncLoss);
    glCanvas.addEventListener('webglcontextrestored', () => {
      gone = false;
      syncLoss();
      try {
        sessionStorage.setItem('lm-back', '1');
      } catch {}
      location.reload();
    });
    trainS = scene3d.HERO_S;
    scene3d.resize(sceneEl.clientWidth, sceneEl.clientHeight);
    if (docked) frameSubject(true);
    if (intro) liftIntro();
    scheduleRender();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        root.classList.add('scene-ready');
        if (!intro) {
          timing?.mark('lift');
          timing?.mark('usable');
        }
        markReady();
        // Warm deferred night/beam shaders in the background once the opening is up, so switching to night never hitches
        setTimeout(() => scene3d?.warmNight(), 1500);
      }),
    );
  }
  // The island is generated off the main thread while shaders/textures pre-warm and the logo draws
  function loadWorld() {
    let warm = null,
      restFinds = null,
      stage2Done = false,
      booted = false;
    const fillMissingFinds = async () => {
      if (!PREVIEW || stage2Done) return;
      stage2Done = true;
      try {
        const [{ buildMissingFinds }] = await Promise.all([import('./buildIsland'), ready]);
        if (!scene3d) return;
        const missing = scene3d.getMissingFinds();
        if (missing.size) scene3d.hydrateFinds(buildMissingFinds(scene3d.world, missing));
      } catch (e) {
        console.error(e);
      }
    };
    const boot = async (pre) => {
      if (booted) {
        fillMissingFinds();
        return;
      }
      booted = true;
      if (!pre) {
        try {
          const { buildStage1, createWorld } = await import('./buildIsland');
          const built = buildStage1(createWorld(), currentPalId, fest, PREVIEW);
          pre = built.pre;
          if (PREVIEW) restFinds = built.buildRest().rest;
        } catch (e) {
          console.error(e);
          goPlain();
          return;
        }
      }
      await Promise.all([logoDrawn, warm?.ready]);
      bootScene(pre, warm);
      if (scene3d && restFinds) {
        scene3d.hydrateFinds(restFinds);
        restFinds = null;
      }
    }; // setting up the renderer blocks the page, so let the drawing and parallel shader compile finish
    try {
      const t0 = performance.now();
      warm = prewarmScene3D(gl, {
        season: currentPalId,
        holiday: fest,
        intro: !!intro,
        film,
        night: phase > 0,
        onWarm: () => timing?.mark('warm'),
      });
      timing?.mark('pre', Math.round(performance.now() - t0));
      timing?.mark('par', !!gl.getExtension('KHR_parallel_shader_compile'));
    } catch (e) {
      console.error(e);
    }
    // reuse the worker pre-spawned during hydration; if workers are refused or fail, fall back to lazy main-thread build
    const worker = earlyWorker && !earlyWorker.failed ? earlyWorker.worker : null;
    if (worker) {
      earlyWorker.worker = null;
      worker.onmessage = (e) => {
        if (e.data && e.data.stage === 2) {
          stage2Done = true;
          worker.terminate();
          if (scene3d) scene3d.hydrateFinds(e.data.finds);
          else restFinds = e.data.finds;
          return;
        }
        if (!PREVIEW) {
          stage2Done = true;
          worker.terminate(); // there is no second half to wait for
        }
        timing?.mark('work');
        boot(e.data);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        worker.terminate();
        boot(null);
      };
      worker.postMessage({ season: currentPalId, holiday: fest });
    } else {
      boot(null);
    }
  }

  // Camera spherical coordinates (Hero pose: serene horizon showing sky + sun/moon + full island!)
  const HERO_YAW = -4 * DEG;
  const portrait = () => clamp((1.15 - innerWidth / Math.max(1, innerHeight)) / 0.6);
  let HERO_PITCH = (11.5 + 1.5 * portrait()) * DEG; // tall screens look down slightly more
  const MIN_PITCH = 4 * DEG,
    MAX_PITCH = 68 * DEG;
  const MIN_ZOOM = 0.42,
    MAX_ZOOM = 1.4;

  let yaw = HERO_YAW,
    yawTgt = HERO_YAW,
    yawVel = 0;
  let pitch = HERO_PITCH,
    pitchTgt = HERO_PITCH,
    pitchVel = 0;
  let zoom = 1.0,
    zoomTgt = 1.0;
  let panX = 0,
    panY = 0,
    panZ = 0,
    panXT = 0,
    panYT = 0,
    panZT = 0; // zooming glides the orbit centre toward the pointer
  let hasExplored = false;

  function zoomAt(next, x, y) {
    endFlight();
    next = clamp(next, Math.min(MIN_ZOOM, zoomTgt), MAX_ZOOM);
    if (next < zoomTgt) {
      const p = scene3d && scene3d.pick(x, y),
        k = clamp(1 - next / zoomTgt) * 1.7;
      if (p) {
        panXT = clamp(panXT + (p[0] - panXT) * k, -19, 19);
        panZT = clamp(panZT + (p[1] - panZT) * k, -17, 14);
      }
    } else {
      const k = clamp((MAX_ZOOM * 0.72 - next) / (MAX_ZOOM * 0.72 - zoomTgt || 1)); // recentre while pulling back
      if (zoomTgt < 1) {
        panXT *= k;
        panYT *= k;
        panZT *= k;
      } else {
        panXT = panYT = panZT = 0;
      }
    }
    zoomTgt = next;
  }

  // Train state: distance along the railway, starting centred on the stone viaduct
  let trainS = 0;
  let trainV = 0;
  let roll = 0,
    simTime = 0;
  let hoverIdx = -1,
    focusIdx = -1;
  let markHover = false,
    markGlow = 0,
    markAnimTime = -1;
  const PULSE_S = 2.7; // matches runAt() in the renderer
  let stopped = still;

  function markExplored() {
    if (!hasExplored) {
      hasExplored = true;
      orbitHint.classList.add('gone');
    }
  }
  function checkCameraDeviation() {
    const dy = Math.abs(Math.atan2(Math.sin(yaw - HERO_YAW), Math.cos(yaw - HERO_YAW)));
    const dp = Math.abs(pitch - HERO_PITCH);
    const dz = Math.abs(zoom - 1.0);
    const moved = dy > 0.06 || dp > 0.05 || dz > 0.06;
    resetBtn.hidden = !moved || docked;
    // Fade sky tagline & activate protective header scrim before trees/water can reach header!
    root.classList.toggle('explored', !!scene3d && (dy > 4 * DEG || dp > 4 * DEG || zoom < 0.94));
  }
  function resetCamera(instant = false) {
    yawTgt = HERO_YAW + Math.round((yaw - HERO_YAW) / (2 * Math.PI)) * 2 * Math.PI;
    pitchTgt = HERO_PITCH;
    zoomTgt = 1.0;
    panXT = panYT = panZT = 0;
    yawVel = 0;
    pitchVel = 0;
    if (instant || still) {
      yaw = yawTgt;
      pitch = HERO_PITCH;
      zoom = 1.0;
      panX = panY = panZ = 0;
    }
    checkCameraDeviation();
    scheduleRender();
  }
  resetBtn.onclick = () => resetCamera(false);

  // A light runs through the letters of the `lm` monument; a click mid-run lets the current one finish
  function pulseMark() {
    if (still || markAnimTime >= 0) return;
    markAnimTime = 0.0;
    scheduleRender();
  }
  // April Fools': the letters tumble on to their heads, notice, and get themselves up again. [turn, lift, squash]
  const FLOP_S = 7.0;
  let flopT = -1,
    flopHeld = false;
  function flopPose(t) {
    const E = (a, b) => {
        const u = clamp((t - a) / (b - a));
        return u * u * u * (u * (u * 6 - 15) + 10);
      },
      bump = (a, b) => {
        const u = clamp((t - a) / (b - a));
        return Math.sin(Math.PI * u) ** 2;
      },
      thud = (a) => {
        const u = t - a;
        return u < 0 ? 0 : Math.exp(-5.5 * u) * Math.sin(u * 17);
      };
    const turn = Math.PI * (E(0.35, 1.35) + E(4.9, 5.95)) + bump(2.5, 3.0) * 0.05 - bump(3.0, 3.5) * 0.05 + bump(3.7, 4.6) * 0.42; // a look left, a look right, one try that slips back, then over
    const lift =
      Math.max(0, 4.76 * Math.abs(Math.sin(turn)) + 2.5 * Math.abs(Math.cos(turn)) - 2.5) +
      0.9 * (bump(0.35, 1.35) + bump(4.9, 5.95)) +
      0.35 * bump(1.35, 1.75) +
      0.3 * bump(5.95, 6.3);
    return [turn, lift, 1 - 0.1 * bump(0.0, 0.42) - 0.09 * bump(4.55, 4.98) - 0.1 * thud(1.35) - 0.1 * thud(5.95), t];
  }
  const flopMark = () => {
    if (still || (flopT >= 0 && !flopHeld)) return;
    markAnimTime = -1;
    flopT = Math.max(0, flopT);
    flopHeld = false;
    scheduleRender();
  };
  markBtn.onclick = () => (festNow()?.id === 'april' ? flopMark() : pulseMark());

  // Pointer 360° Orbit + Multi-Touch Pinch Zoom (works anywhere on canvas; respects car clicks!)
  const activePointers = new Map();
  let orbitDrag = null,
    pinchStart = null;

  function beginOrbit(e) {
    if (e.button && e.button !== 0) return;
    if (root.classList.contains('inside') || root.classList.contains('intro') || root.classList.contains('no-gl')) return;
    if (e.target.closest('header, .hud-left, .hud-right')) return;
    endFlight();
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      pinchStart = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        zoom: zoomTgt,
      };
      orbitDrag = null;
      return;
    }
    orbitDrag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY, startX: e.clientX, startY: e.clientY, moved: false };
    yawVel = 0;
    pitchVel = 0;
  }

  sceneEl.addEventListener('pointerdown', beginOrbit);
  addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointers.size === 2 && pinchStart) {
      const pts = [...activePointers.values()];
      const curDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      zoomAt(pinchStart.zoom * (pinchStart.dist / curDist), (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      markExplored();
      scheduleRender();
      return;
    }
    if (!orbitDrag || e.pointerId !== orbitDrag.id) return;
    const dx = e.clientX - orbitDrag.lastX;
    const dy = e.clientY - orbitDrag.lastY;
    if (!orbitDrag.moved && Math.hypot(e.clientX - orbitDrag.startX, e.clientY - orbitDrag.startY) > 6) {
      orbitDrag.moved = true;
      sceneEl.classList.add('orbiting');
      markExplored();
    }
    if (orbitDrag.moved) {
      const sensX = 0.0068,
        sensY = 0.0052;
      yawTgt -= dx * sensX;
      pitchTgt = clamp(pitchTgt + dy * sensY, MIN_PITCH, MAX_PITCH);
      if (!still) {
        yawVel = -dx * sensX * 16;
        pitchVel = dy * sensY * 14;
      }
      orbitDrag.lastX = e.clientX;
      orbitDrag.lastY = e.clientY;
      scheduleRender();
    }
  });
  function endPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchStart = null;
    if (orbitDrag && e.pointerId === orbitDrag.id) {
      const wasMoved = orbitDrag.moved;
      orbitDrag = null;
      sceneEl.classList.remove('orbiting');
      if (wasMoved) {
        // Suppress accidental click on car/monument after dragging to orbit
        sceneEl.dataset.suppressClick = '1';
        setTimeout(() => {
          delete sceneEl.dataset.suppressClick;
        }, 60);
        scheduleRender();
      }
    }
  }
  addEventListener('pointerup', endPointer);
  addEventListener('pointercancel', endPointer);
  sceneEl.addEventListener(
    'click',
    (e) => {
      if (sceneEl.dataset.suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!e.detail || !e.isTrusted || !scene3d || gone) return; // from the keyboard, or passed on from here
      const want = hitOf(e.clientX, e.clientY, touchLast),
        got = e.target.closest(TARGET);
      if (want !== got) {
        e.preventDefault();
        e.stopPropagation();
        want?.click();
      }
    },
    true,
  );

  // Smooth wheel zoom (only on home 3D view)
  sceneEl.addEventListener(
    'wheel',
    (e) => {
      if (root.classList.contains('inside') || root.classList.contains('intro') || root.classList.contains('no-gl')) return;
      e.preventDefault();
      const delta = clamp(e.deltaY, -120, 120);
      zoomAt(zoomTgt * Math.exp(delta * 0.0012), e.clientX, e.clientY);
      markExplored();
      scheduleRender();
    },
    { passive: false },
  );

  // Keyboard 360° exploration when on home screen
  addEventListener('keydown', (e) => {
    if (docked || root.classList.contains('inside') || root.classList.contains('intro') || root.classList.contains('browsing') || root.classList.contains('no-gl')) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      yawTgt -= 8 * DEG;
      markExplored();
      scheduleRender();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      yawTgt += 8 * DEG;
      markExplored();
      scheduleRender();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      pitchTgt = clamp(pitchTgt + 5 * DEG, MIN_PITCH, MAX_PITCH);
      markExplored();
      scheduleRender();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      pitchTgt = clamp(pitchTgt - 5 * DEG, MIN_PITCH, MAX_PITCH);
      markExplored();
      scheduleRender();
    } else if (e.key === '+' || e.key === '=') {
      zoomAt(zoomTgt * 0.9, innerWidth / 2, innerHeight / 2);
      markExplored();
      scheduleRender();
    } else if (e.key === '-' || e.key === '_') {
      zoomAt(zoomTgt * 1.11, 0, 0);
      markExplored();
      scheduleRender();
    } else if (e.key === 'r' || e.key === 'R' || e.key === '0') {
      resetCamera(false);
    } else if (e.key === 'f' || e.key === 'F') chooseFilm();
  });

  // --- Landmarks: each opens one section. The camera flies over, the building answers, the panel opens beside it ---
  // size: width and height to fit in the free part of the screen. turn, pitch: where to stand, relative to the building's front
  const SPOTS = [
    { key: 'education', size: [5.7, 3.7], turn: 0.42, pitch: 13 },
    { key: 'experience', size: [3.4, 5.6], turn: 0.55, pitch: 7 },
    { key: 'contact', size: [3.6, 5.4], turn: 0.1, pitch: 7 },
    { key: 'projects', size: [5.7, 3.9], turn: 0.84, pitch: 13 },
    { key: 'resume', size: [1.9, 2.3], turn: 0.12, pitch: 7 },
    { key: 'about', size: [3.9, 3.3], turn: 0.26, pitch: 10, secs: 3.6 }, // long enough for the countdown
  ];
  const spotEls = all('.spot'),
    FLIGHT_S = 1.9;
  const act = SPOTS.map(() => 0),
    hot = SPOTS.map(() => 0); // click animation and hover glow, 0..1
  const CINEMA = 5;
  let show = 0; // the projector's lamp. The film only runs forwards: closing fades the lamp, then rewinds in the dark
  let docked = false,
    openSpot = -1,
    openCar = -1,
    hotSpot = -1,
    beam = 0.6;
  let flight = null,
    dock = 0,
    homeView = null;
  const viewNow = () => ({ yaw, pitch, zoom, panX, panY, panZ, dock });

  let panelLeft = 0; // kept after the panel closes: the camera is still easing back from beside it
  function freeArea() {
    // the part of the screen the panel leaves for the island, as fractions
    const w = Math.max(1, sceneEl.clientWidth),
      h = Math.max(1, sceneEl.clientHeight);
    if (isSheet()) {
      const t = 72,
        b = 0.44 * h;
      return { w: 1, h: (b - t) / h, x: 0, y: (t + b) / h - 1 };
    }
    const panel = $('#content');
    if (!panel.hidden) panelLeft = panel.offsetLeft;
    const left = panelLeft - 12;
    return { w: left / w, h: 0.86, x: 1 - left / w, y: 0.03 };
  }
  // Where the picture sits on screen, sideways and up, as fractions. A flight goes straight from one place to the other;
  // if the view is grabbed on the way, what is left of the move eases out instead of snapping.
  let shown = [0, 0],
    slack = [0, 0];
  function offsetOf(v, area) {
    const lift = 0.17 * Math.max(0, 1 - Math.max(0, v.pitch - HERO_PITCH) / 0.5) * clamp((v.zoom - 0.4) / 0.5);
    return [area.x * v.dock, lift + (area.y - lift) * v.dock];
  }
  function screenOffset() {
    const area = flight || dock > 0 ? freeArea() : { x: 0, y: 0 };
    if (flight) {
      const to = offsetOf(flight.to, area);
      shown = flight.shown.map((a, i) => a + (to[i] - a) * easeFlight(flight.t / FLIGHT_S));
    } else shown = offsetOf(viewNow(), area).map((v, i) => v + slack[i]);
    return shown;
  }
  const easeFlight = (t) => {
    const u = clamp(t);
    return u * u * u * (u * (u * 6 - 15) + 10);
  };
  function flyTo(v, instant = false) {
    yawVel = pitchVel = 0;
    const to = { ...v, yaw: yaw + Math.atan2(Math.sin(v.yaw - yaw), Math.cos(v.yaw - yaw)) };
    flight = { from: viewNow(), to, t: 0, shown };
    slack = [0, 0];
    if (instant || still) stepFlight(FLIGHT_S);
    scheduleRender();
  }
  function stepFlight(dt) {
    flight.t += dt;
    const u = clamp(flight.t / FLIGHT_S),
      k = easeFlight(u),
      { from: a, to: b } = flight,
      mix = (n) => a[n] + (b[n] - a[n]) * k;
    yaw = yawTgt = mix('yaw');
    pitch = pitchTgt = mix('pitch');
    zoom = zoomTgt = a.zoom * Math.pow(b.zoom / a.zoom, k);
    panX = panXT = mix('panX');
    panY = panYT = mix('panY');
    panZ = panZT = mix('panZ');
    dock = mix('dock');
    if (u >= 1) flight = null;
  }
  function endFlight() {
    // grabbing the view takes over from wherever the camera is
    if (!flight) return;
    const was = shown;
    dock = flight.to.dock;
    flight = null;
    slack = [0, 0];
    scheduleRender();
    const now = screenOffset();
    slack = still ? [0, 0] : was.map((v, i) => v - now[i]);
    shown = was;
  }
  function frameSubject(instant = false) {
    if (!scene3d) return;
    const spot = SPOTS[openSpot],
      car = openCar >= 0 ? scene3d.viewCar(openCar, trainS, yaw) : null;
    if (!spot && !car) {
      flyTo({ yaw: HERO_YAW, pitch: HERO_PITCH, zoom: 1, panX: 0, panY: 0, panZ: 0, dock: 1 }, instant);
      return;
    }
    const near = car && !car.hidden ? car : scene3d.viewOf(openSpot),
      { size, turn, pitch: tilt } = near === car ? { size: [5.0, 3.4], turn: 0, pitch: 9 } : spot;
    const area = freeArea(),
      asp = sceneEl.clientWidth / Math.max(1, sceneEl.clientHeight),
      half = 2 * Math.tan(16.5 * DEG);
    const dist = Math.max(4.6, size[1] / (half * area.h), size[0] / (half * asp * area.w * 0.94));
    flyTo(
      {
        yaw: near.yaw + turn,
        pitch: tilt * DEG,
        zoom: dist / scene3d.heroDist(asp),
        panX: near.pan[0],
        panY: near.pan[1],
        panZ: near.pan[2],
        dock: 1,
      },
      instant,
    );
  }
  const settled = () =>
    show === (openSpot === CINEMA ? 1 : 0) &&
    SPOTS.every((_, i) => act[i] === (i === openSpot ? 1 : 0) && hot[i] === (i === hotSpot ? 1 : 0));
  let wasOpen = false;
  function stepSpots(dt, moving) {
    SPOTS.forEach((_, i) => {
      const a = i === openSpot,
        ready = !flight || flight.t > FLIGHT_S * 0.45; // the building answers once it is in view
      if (still) {
        act[i] = a ? 1 : 0;
        if (i === CINEMA) show = act[i];
        hot[i] = i === hotSpot ? 1 : 0;
        return;
      }
      if (i === CINEMA) {
        if (a && !wasOpen) act[i] = 0;
        wasOpen = a;
        if (!a || ready) show = clamp(show + (a ? dt / 0.22 : -dt / 0.5));
        if (a && ready) act[i] = clamp(act[i] + dt / SPOTS[i].secs);
        else if (!show) act[i] = 0;
      } else if (!a || ready) act[i] = clamp(act[i] + (a ? dt / (SPOTS[i].secs || 1.5) : -dt / 0.7));
      hot[i] = clamp(hot[i] + (i === hotSpot ? dt : -dt) / 0.1);
    });
    // the lighthouse turns on its own; opened, it swings round towards the viewer
    if (openSpot === 2 && act[2] > 0) {
      const d = yaw + 0.62 - beam,
        r = d - Math.PI * Math.round(d / Math.PI);
      beam += r * (still ? 1 : 1 - Math.exp(-2.6 * dt));
    } else if (moving) beam += dt * 0.5;
  }
  const FIND_LABEL = { 'New Year ball': 'New Year’s ball', Rockets: 'Fourth of July rockets' };
  // --- Small things to find in each season. Each answers a click ---
  const secretEls = SECRETS.map((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'secret';
    b.setAttribute('aria-label', FIND_LABEL[s.name] || s.name);
    return b;
  });
  $('#secrets').replaceChildren(...secretEls);
  const CALM = { Scarecrow: 0.6, Bonfire: 0.5, 'Rain cloud': 0.7, 'New Year ball': 0.5, 'Christmas tree': 0.7, Ghost: 0.85 }; // without motion lights still come on and the rainbow still shows; the rest stay as they are
  const secretT = SECRETS.map(() => -1),
    secretHot = SECRETS.map(() => 0);
  let secretPt = -1;
  const secretAct = () => secretT.map((t, i) => (t < 0 ? 0 : still ? CALM[SECRETS[i].name] || 0 : t / SECRETS[i].secs));
  const secretHeld = SECRETS.map(() => false); // stopped part way by Pause; a press, or Play, lets it carry on
  const secretsBusy = () => secretT.some((t, i) => t >= 0 && !secretHeld[i]) || secretHot.some((v, i) => v !== (i === secretPt ? 1 : 0));
  function stepSecrets(dt) {
    secretT.forEach((t, i) => {
      if (t >= 0 && !secretHeld[i]) secretT[i] = t + dt > SECRETS[i].secs ? -1 : t + dt;
    });
    secretHot.forEach((v, i) => {
      secretHot[i] = clamp(v + (i === secretPt ? dt : -dt) / 0.1);
    });
  }
  secretEls.forEach((el, i) => {
    el.onclick = () => {
      secretHeld[i] = false;
      if (secretT[i] < 0) secretT[i] = 0;
      scheduleRender();
    };
    el.onblur = () => {
      if (secretPt === i) {
        secretPt = -1;
        scheduleRender();
      }
    };
    el.onfocus = () => {
      if (el.matches(':focus-visible')) {
        secretPt = i;
        scheduleRender();
      }
    };
  });
  const syncSpotShow = (i) => {
    if (i < 0) return;
    const el = spotEls[i];
    el.classList.toggle('show', !!el._vis && i === hotSpot && !orbitDrag?.moved);
  };
  const pointAt = (i) => {
    if (hotSpot !== i) {
      const was = hotSpot;
      hotSpot = i;
      syncSpotShow(was);
      syncSpotShow(i);
      scheduleRender();
    }
  };
  const pointAway = (i) => {
    if (hotSpot === i) pointAt(-1);
  };
  spotEls.forEach((el, i) => {
    el.draggable = false;
    el.onblur = () => pointAway(i);
    el.onfocus = () => {
      if (el.matches(':focus-visible')) pointAt(i);
    };
  });
  $('#spots').addEventListener('dragstart', (e) => e.preventDefault());
  all('#sections a').forEach((a) => {
    // pointing at a menu item lights up its landmark
    const i = SPOTS.findIndex((s) => a.pathname === '/' + s.key);
    if (i < 0) return;
    a.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') pointAt(i);
    });
    a.addEventListener('pointerleave', () => pointAway(i));
  });

  // Train car hover, keyboard focus (auto-orbits camera to reveal car if on back side!), and click
  allCarEls.forEach((el, idx) => {
    el.onfocus = () => {
      if (el.matches(':focus-visible')) {
        focusIdx = idx;
        if (scene3d) {
          const want = scene3d.yawTo(trainS + scene3d.OFF[idx]);
          yawTgt = yaw + Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)); // swing the short way round to the focused car
        }
        scheduleRender();
      }
    };
    el.onblur = () => {
      if (focusIdx === idx) {
        focusIdx = -1;
        scheduleRender();
      }
    };
    el.draggable = false;
  });
  trainEl.addEventListener('dragstart', (e) => e.preventDefault());

  // --- What the pointer is on. The picture decides: whatever is drawn in front there is what gets the press ---
  const TARGET = '.cargo, .engine, .spot, .secret, #mark3d, #orb';
  const solidEls = [...allCarEls, ...spotEls, ...secretEls, markBtn]; // in the order the scene lists its solids
  const boxOf = new Map(); // where each one is on the screen: x, y, w, h
  const onShow = (el) => !el.hidden && el.style.visibility !== 'hidden' && !el.closest('[hidden]');
  const RING = [
    [0, 0],
    ...[0.5, 1].flatMap((r) => [...Array(8)].map((_, i) => [Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r])),
  ];
  const around = (x, y, touch) => RING.map(([a, b]) => [x + a * (touch ? 18 : 9), y + b * (touch ? 18 : 9)]); // small things may be missed by a little
  function hitOf(x, y, touch = false) {
    for (const el of spotEls) {
      const p = el.pipAt;
      if (p && onShow(el) && !docked && !el.classList.contains('veiled') && Math.hypot(p[0] - x, p[1] - y) < 16) return el;
    }
    const rays = scene3d.cast(around(x, y, touch));
    for (const r of rays) {
      let best = null,
        near = 1e9;
      solidEls.forEach((el, k) => {
        const t = onShow(el) && r.at(k);
        if (t && t[0] < near && r.clear(t[0])) {
          near = t[0];
          best = el;
        }
      });
      if (best) return best;
    }
    const o = boxOf.get(orbBtn);
    return o && onShow(orbBtn) && Math.hypot(x - o[0] - o[2] / 2, y - o[1] - o[3] / 2) <= o[2] / 2 && rays[0].sky() ? orbBtn : null;
  }
  let aim = null,
    aimed = null,
    offDirty = false,
    touchLast = false,
    veilKey = '',
    lastVeilAt = 0;
  function setAimed(el) {
    if (el !== aimed) {
      const was = aimed;
      aimed = el;
      was?.classList.remove('aim');
      el?.classList.add('aim');
      const spot = spotEls.indexOf(el),
        car = allCarEls.indexOf(el),
        secret = secretEls.indexOf(el);
      if (spotEls.includes(was)) pointAway(spotEls.indexOf(was));
      if (spot >= 0) pointAt(spot);
      sceneEl.classList.toggle('aiming', !!el);
      const prevCar = hoverIdx;
      hoverIdx = car;
      if (prevCar !== car) {
        const active = orbitDrag?.moved ? -1 : focusIdx >= 0 ? focusIdx : hoverIdx;
        if (prevCar >= 0 && prevCar < 5) cars[prevCar].classList.toggle('show', !!cars[prevCar]._vis && prevCar === active);
        if (car >= 0 && car < 5) cars[car].classList.toggle('show', !!cars[car]._vis && car === active);
      }
      secretPt = secret;
      markHover = el === markBtn;
      scheduleRender();
    }
    offDirty = false;
    for (const [e, [x, y, w, h]] of boxOf) {
      const off = !!aim && e !== el && aim[0] >= x && aim[1] >= y && aim[0] <= x + w && aim[1] <= y + h;
      e.classList.toggle('off', off);
      if (off) offDirty = true;
    }
  }
  function nearTarget(x, y) {
    for (const el of spotEls) {
      const p = el.pipAt;
      if (p && onShow(el) && !docked && !el.classList.contains('veiled') && Math.hypot(p[0] - x, p[1] - y) < 18) return true;
    }
    for (const [el, [bx, by, bw, bh]] of boxOf)
      if (onShow(el) && x >= bx - 10 && x <= bx + bw + 10 && y >= by - 10 && y <= by + bh + 10) return true;
    return false;
  }
  function updateAim() {
    if (!scene3d || gone || intro || root.classList.contains('inside') || covered || document.hidden) return;
    if (!aim || orbitDrag?.moved || flight || !nearTarget(aim[0], aim[1])) {
      if (aimed || offDirty) setAimed(null);
      return;
    }
    setAimed(hitOf(aim[0], aim[1], false));
  }
  const VEIL = [1, 3, 5, 7].flatMap((a) => [1, 3, 5, 7].map((b) => [a / 8, b / 8]));
  function syncVeil() {
    // a landmark lost behind trees or a ridge puts its marker out (pure CPU raycast, zero GPU readback)
    if (!scene3d || gone || intro || root.classList.contains('inside') || covered || document.hidden) return;
    const spots = !docked ? spotEls.map((_, i) => i).filter((i) => onShow(spotEls[i]) && boxOf.has(spotEls[i])) : [];
    const camKey = `${Math.round(yaw * 200)},${Math.round(pitch * 200)},${Math.round(zoom * 200)},${Math.round(panX * 20)},${Math.round(panY * 20)},${Math.round(panZ * 20)},${viewW},${viewH},${openSpot},${currentPalId},${palBlend < 1 ? Math.round(palBlend * 8) : 8}`;
    if (!spots.length || camKey === veilKey) return;
    const now = performance.now();
    const camStill =
      !orbitDrag?.moved &&
      !flight &&
      Math.abs(yawTgt - yaw) < 0.002 &&
      Math.abs(pitchTgt - pitch) < 0.002 &&
      Math.abs(zoomTgt - zoom) < 0.002;
    if (!camStill && now - lastVeilAt < 150) return;
    lastVeilAt = now;
    veilKey = camKey;
    const pts = [];
    for (const i of spots) {
      const [x, y, w, h] = boxOf.get(spotEls[i]);
      for (const [a, b] of VEIL) pts.push([x + w * a, y + h * b]);
    }
    const r = scene3d.cast(pts, true);
    let o = 0;
    for (const i of spots) {
      let lost = 0,
        on = 0;
      for (let k = 0; k < VEIL.length; k++) {
        const q = r[o++],
          t = q.at(7 + i);
        if (!t) continue;
        on++;
        if (!q.clear(t[0])) lost++;
      }
      const el = spotEls[i],
        veiled = el.classList.contains('veiled');
      if (on) el.classList.toggle('veiled', lost / on > (veiled ? 0.6 : 0.75));
    }
  }
  addEventListener(
    'pointermove',
    (e) => {
      touchLast = e.pointerType !== 'mouse';
      const on = !touchLast && sceneEl.contains(e.target);
      if (!on) {
        if (aim) {
          aim = null;
          setAimed(null);
        }
        return;
      }
      aim = [e.clientX, e.clientY];
      updateAim();
    },
    { passive: true },
  );
  addEventListener(
    'pointerdown',
    (e) => {
      touchLast = e.pointerType !== 'mouse';
    },
    { capture: true, passive: true },
  );
  root.addEventListener('pointerleave', () => {
    if (aim) {
      aim = null;
      setAimed(null);
    }
  });

  // Pause / Play control
  function setPaused(val) {
    stopped = val;
    if (val) {
      slowStreak = fastStreak = 0;
      frameDeltas.length = 0;
      if (quality < 1) {
        quality = 1;
        scene3d?.setQuality(1);
      }
    }
    secretT.forEach((t, i) => {
      secretHeld[i] = val && t >= 0;
    });
    flopHeld = val && flopT >= 0;
    root.classList.toggle('paused', val);
    coalBtn.title = val ? 'Start the train' : 'Stop the train';
    coalBtn.setAttribute('aria-label', coalBtn.title);
    motionBtn.title = val ? 'Play animation' : 'Pause animation';
    motionBtn.setAttribute('aria-label', motionBtn.title);
    motionBtn.innerHTML = val ? PLAY : PAUSE;
    scheduleRender();
  }
  coalBtn.onclick = motionBtn.onclick = () => setPaused(!stopped);

  // --- Engine: a click blows the whistle. One short, one long, with an echo off the hills ---
  const WHISTLE_S = 3.2,
    FLEE_S = 9; // steam has cleared; birds are back on their round
  let whistleT = -1,
    fleeT = -1,
    stopAmt = stopped ? 1 : 0,
    sound = null,
    noiseBuf = null;
  const blast = (t) =>
    t < 0 ? 0 : Math.max(clamp(t / 0.05) * clamp((0.3 - t) / 0.06), clamp((t - 0.42) / 0.08) * clamp((1.62 - t) / 0.22)); // how hard it blows at time t
  // Pre-warm AudioContext once after the visitor's first interaction so cold CoreAudio init (~180ms) never spikes whistle INP
  const warmSound = () => {
    if (sound || !scene3d) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      sound = new AC();
      sound.suspend().catch(() => {});
    } catch {}
  };
  for (const ev of ['pointerup', 'keydown'])
    addEventListener(
      ev,
      () => {
        if (!sound) setTimeout(warmSound, 300);
      },
      { once: true, passive: true },
    );
  function whistleSound() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = sound || (sound = new AC());
      if (ctx.state === 'suspended') ctx.resume();
      const t0 = ctx.currentTime + 0.02,
        out = ctx.createGain(),
        soft = ctx.createBiquadFilter(),
        echo = ctx.createDelay(1),
        back = ctx.createGain(),
        env = ctx.createGain(),
        all = [];
      out.gain.value = 0.15;
      soft.type = 'lowpass';
      soft.frequency.value = 2600;
      echo.delayTime.value = 0.31;
      back.gain.value = 0.26;
      env.connect(soft);
      soft.connect(out);
      soft.connect(echo);
      echo.connect(back);
      back.connect(echo);
      back.connect(out);
      out.connect(ctx.destination);
      env.gain.setValueAtTime(0, t0);
      for (let t = 0.02; t <= 1.7; t += 0.02) env.gain.linearRampToValueAtTime(blast(t), t0 + t);
      for (const f of [311.1, 370, 466.2, 554.4]) {
        // a chime whistle: four notes at once
        const o = ctx.createOscillator(),
          g = ctx.createGain();
        o.type = 'triangle';
        g.gain.value = 0.24;
        o.detune.value = Math.random() * 10 - 5;
        for (const [a, b] of [
          [0, 0.3],
          [0.42, 1.62],
        ]) {
          o.frequency.setValueAtTime(f * 0.94, t0 + a);
          o.frequency.linearRampToValueAtTime(f, t0 + a + 0.09);
          o.frequency.setValueAtTime(f, t0 + b - 0.2);
          o.frequency.linearRampToValueAtTime(f * 0.95, t0 + b);
        }
        o.connect(g);
        g.connect(env);
        all.push(o);
      }
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const n = ctx.createBufferSource(),
        hiss = ctx.createBiquadFilter(),
        hg = ctx.createGain();
      n.buffer = noiseBuf;
      n.loop = true;
      hiss.type = 'bandpass';
      hiss.frequency.value = 1900;
      hiss.Q.value = 0.8;
      hg.gain.value = 0.16;
      n.connect(hiss);
      hiss.connect(hg);
      hg.connect(env);
      all.push(n);
      all.forEach((o) => {
        o.start(t0);
        o.stop(t0 + 1.8);
      });
      setTimeout(() => {
        out.disconnect();
        back.gain.value = 0;
        back.disconnect();
        echo.disconnect();
        soft.disconnect();
        env.disconnect();
      }, 4500);
    } catch {}
  }
  whistleBtn.onclick = () => {
    if (whistleT >= 0 && whistleT < 1.7) return; // let it finish
    whistleT = 0;
    fleeT = fleeT > 1 ? 1 : Math.max(0, fleeT);
    whistleSound();
    scheduleRender();
  };
  stillQuery.addEventListener('change', (e) => {
    still = e.matches;
    if (still) {
      yawVel = pitchVel = 0;
      palTo = PALETTE_MAP[currentPalId];
      palNext = null;
      palBlend = 1.0;
      markAnimTime = -1;
      setFilm(film);
      setLight(targetLight, true);
    }
    setPaused(still);
  });

  // Project 3D hit targets & clamped floating tooltips onto screen
  // Cache tag dimensions across frames so updateDomOverlays never triggers forced synchronous layout
  let tagSizes = null;
  document.fonts?.ready.then(() => {
    tagSizes = null;
    scheduleRender();
  });
  function readTagSizes() {
    if (tagSizes) return tagSizes;
    const m = new Map();
    for (const el of cars) m.set(el, [el.firstElementChild.offsetWidth, el.firstElementChild.offsetHeight]);
    for (const el of spotEls) m.set(el, [el.lastElementChild.offsetWidth, el.lastElementChild.offsetHeight]);
    return (tagSizes = m);
  }
  let returnFocus = null;
  const setVis = (el, vis, ptr = false) => {
    if (el._vis === vis) return;
    el._vis = vis;
    el.style.visibility = vis ? 'visible' : 'hidden';
    if (ptr) el.style.pointerEvents = vis ? 'auto' : 'none';
    if (vis && el === returnFocus) {
      const at = document.activeElement;
      if (!at || at === document.body || at === document.querySelector('#home h1')) el.focus({ preventScroll: true });
      returnFocus = null;
    }
  };
  function updateDomOverlays(proj) {
    if (!proj) return;
    const sizes = readTagSizes();
    const vw = viewW || sceneEl.clientWidth;

    // Sun/Moon clickable orb
    const orbHidden = !proj.orbScreen.ok;
    if (orbBtn.hidden !== orbHidden) orbBtn.hidden = orbHidden;
    if (proj.orbScreen.ok) {
      const { x, y, d } = proj.orbScreen;
      boxOf.set(orbBtn, [x - d / 2, y - d / 2, d, d]);
      const ox = x.toFixed(1),
        oy = y.toFixed(1),
        od = d.toFixed(1),
        key = `${ox}|${oy}|${od}`;
      if (orbBtn._box !== key) {
        orbBtn._box = key;
        orbBtn.style.left = ox + 'px';
        orbBtn.style.top = oy + 'px';
        orbBtn.style.width = od + 'px';
        orbBtn.style.height = od + 'px';
      }
    }

    // Central 3D lm monument clickable target
    const mb = proj.markBox;
    const markHidden = !mb.ok || mb.w < 20;
    if (markBtn.hidden !== markHidden) markBtn.hidden = markHidden;
    if (!markHidden) {
      const mw = Math.max(48, mb.w),
        mh = Math.max(48, mb.h),
        mx = mb.x - (mw - mb.w) * 0.5,
        my = mb.y - (mh - mb.h) * 0.5;
      boxOf.set(markBtn, [mx, my, mw, mh]);
      const kx = mx.toFixed(1),
        ky = my.toFixed(1),
        kw = mw.toFixed(1),
        kh = mh.toFixed(1),
        key = `${kx}|${ky}|${kw}|${kh}`;
      if (markBtn._box !== key) {
        markBtn._box = key;
        markBtn.style.transform = `translate3d(${kx}px,${ky}px,0)`;
        markBtn.style.width = kw + 'px';
        markBtn.style.height = kh + 'px';
      }
    }

    // 5 project boxcars, coal car and engine hit targets (never auto-pop tooltip on touch mobile load!)
    const activeIdx = orbitDrag?.moved ? -1 : focusIdx >= 0 ? focusIdx : hoverIdx;
    for (let i = 0; i < 7; i++) {
      const el = allCarEls[i];
      const b = proj.carBoxes[i];
      const visible = b.ok && b.w > 12 && b.x + b.w > 0 && b.x < vw;
      setVis(el, visible, true);
      if (!visible) {
        if (i < 5) el.classList.remove('show');
        continue;
      }
      const w = Math.max(44, b.w),
        h = Math.max(44, b.h);
      const x = b.x - (w - b.w) * 0.5,
        y = b.y - (h - b.h) * 0.5;
      boxOf.set(el, [x, y, w, h]);
      const kx = x.toFixed(1),
        ky = y.toFixed(1),
        kw = Math.round(w / 4) * 4,
        kh = Math.round(h / 4) * 4;
      const pos = `${kx}|${ky}`;
      if (el._pos !== pos) {
        el._pos = pos;
        el.style.transform = `translate3d(${kx}px,${ky}px,0)`;
      }
      if (el._w !== kw || el._h !== kh) {
        el._w = kw;
        el._h = kh;
        el.style.width = kw + 'px';
        el.style.height = kh + 'px';
      }
      if (i < 5) {
        const mid = b.x + b.w * 0.5;
        const half = sizes.get(el)[0] * 0.5 + 12;
        const nudge = half * 2 > vw ? '0px' : (clamp(mid, half, vw - half) - mid).toFixed(1) + 'px';
        if (el._nudge !== nudge) {
          el._nudge = nudge;
          el.style.setProperty('--nudge', nudge);
        }
      }
    }
    {
      // the depot and the notice board line up from some sides: where they overlap on screen, each keeps its own half
      const [a, c] = [proj.landBoxes[3], proj.landBoxes[4]].sort((p, q) => p.x + p.w / 2 - q.x - q.w / 2),
        m = (a.x + a.w / 2 + c.x + c.w / 2) / 2,
        gap = c.x + c.w / 2 - a.x - a.w / 2;
      if (a.ok && c.ok && gap > 12 && a.x + Math.max(44, a.w) > m && c.x < m + 22) {
        const l = Math.min(a.x, m - 44),
          r = Math.max(c.x + c.w, m + 44);
        a.x = l;
        a.w = m - l;
        c.w = r - m;
        c.x = m;
      }
    }
    spotEls.forEach((el, i) => {
      const b = proj.landBoxes[i],
        show = b.ok && b.w > 6 && b.x + b.w > 0 && b.x < vw && i !== openSpot && !(flight && flight.t < FLIGHT_S * 0.8);
      setVis(el, show);
      el.classList.toggle('show', show && i === hotSpot && !orbitDrag?.moved);
      if (!show) return;
      const w = Math.max(44, b.w),
        h = Math.max(44, b.h),
        box = b.x + b.w / 2,
        mid = b.tip.x,
        [tw, th] = sizes.get(el),
        half = tw / 2 + 12;
      const sx = box - w / 2,
        sy = b.y + b.h / 2 - h / 2;
      boxOf.set(el, [sx, sy, w, h]);
      el.pipAt = [mid, b.tip.y - 10];
      const kx = sx.toFixed(1),
        ky = sy.toFixed(1),
        kw = w.toFixed(1),
        kh = h.toFixed(1),
        tx = (mid - box + w / 2).toFixed(1) + 'px',
        ty = (b.tip.y - b.y - b.h / 2 + h / 2).toFixed(1) + 'px',
        nudge = half * 2 > vw ? '0px' : (clamp(mid, half, vw - half) - mid).toFixed(1) + 'px',
        key = `${kx}|${ky}|${kw}|${kh}|${tx}|${ty}|${nudge}`;
      if (el._box !== key) {
        el._box = key;
        el.style.transform = `translate3d(${kx}px,${ky}px,0)`;
        el.style.setProperty('--tip-x', tx);
        el.style.setProperty('--tip-y', ty); // marker and label sit on the roof
        el.style.width = kw + 'px';
        el.style.height = kh + 'px';
        el.style.setProperty('--nudge', nudge);
      }
      const over = proj.carBoxes.filter((c) => c.ok && c.x < b.x + b.w && c.x + c.w > b.x && c.y < b.y + b.h && c.y + c.h > b.y),
        near = over.filter((c) => c.d < b.d),
        cy = b.y + b.h / 2,
        covers = (c, x, y) => c.x < x && c.x + c.w > x && c.y < y && c.y + c.h > y;
      el.classList.toggle('front', !near.length);
      el.classList.toggle('behind', near.some((c) => covers(c, box, cy)) || (near.length > 0 && over.some((c) => covers(c, mid, b.tip.y))));
      el.classList.toggle('below', b.y < th + 122); // no room above: hang the label underneath
    });
    if (returnFocus && !flight) returnFocus = null;
    secretEls.forEach((el, i) => {
      // too small to notice from afar: only a target once it is big enough to make out
      const b = proj.landBoxes[6 + i],
        show =
          SECRETS[i].season === currentPalId &&
          (!SECRETS[i].holiday || SECRETS[i].holiday === fest) &&
          b.ok &&
          Math.max(b.w, b.h) > 8 &&
          b.x + b.w > 0 &&
          b.x < vw &&
          !flight;
      setVis(el, show);
      if (!show) return;
      const w = Math.max(44, b.w + 8),
        h = Math.max(44, b.h + 8),
        sx = b.x + b.w / 2 - w / 2,
        sy = b.y + b.h / 2 - h / 2;
      boxOf.set(el, [sx, sy, w, h]);
      const kx = sx.toFixed(1),
        ky = sy.toFixed(1),
        kw = w.toFixed(1),
        kh = h.toFixed(1),
        key = `${kx}|${ky}|${kw}|${kh}`;
      if (el._box !== key) {
        el._box = key;
        el.style.transform = `translate3d(${kx}px,${ky}px,0)`;
        el.style.width = kw + 'px';
        el.style.height = kh + 'px';
      }
    });
    cars.forEach((c, i) => {
      c.classList.toggle('show', !!c._vis && i === activeIdx);
    });
  }

  // --- Something lives in the water. Leave the home view alone for a minute and it comes up for a look; it is shy, so any movement sends it down ---
  const IDLE_S = 60,
    STAY_S = 20,
    RISE_S = 5.5,
    SWIM = 0.3; // seconds of quiet, seconds until it turns to leave, seconds to surface, speed
  let lastTouch = performance.now(),
    beast = null,
    mouseAt = [0, 0];
  const stirred = () => {
    lastTouch = performance.now();
    if (beast) beast.scared = true;
  };
  for (const type of ['pointerdown', 'wheel', 'keydown', 'scroll', 'focusin', 'resize', 'popstate'])
    addEventListener(type, stirred, { capture: true, passive: true });
  addEventListener(
    'pointermove',
    (e) => {
      if (Math.hypot(e.clientX - mouseAt[0], e.clientY - mouseAt[1]) < 3) return;
      mouseAt = [e.clientX, e.clientY];
      stirred();
    },
    { capture: true, passive: true },
  );
  document.addEventListener('visibilitychange', () => {
    lastTouch = performance.now();
  });
  function stepBeast(dt, now, awake) {
    const home = !docked && !intro && !flight && !root.classList.contains('inside');
    if (!beast) {
      if (!awake || !home || root.classList.contains('browsing') || now - lastTouch < IDLE_S * 1000) return;
      const boxes = all('.hud-left, .hud-right, header, #orbitHint')
        .filter((e) => e.offsetWidth)
        .map((e) => e.getBoundingClientRect());
      let speed = SWIM,
        at = null;
      for (; !at && speed > 0.05; speed -= 0.1) at = scene3d.openWater(speed * (STAY_S + RISE_S), boxes); // a small screen gets a shorter swim
      if (at) beast = { ...at, speed: speed + 0.1, t: 0, up: 0, dash: 0, scared: false };
      else lastTouch = now - (IDLE_S - 15) * 1000; // no water in view: try again shortly
      return;
    }
    if (!home) beast.scared = true;
    beast.t += dt;
    const leaving = beast.scared || beast.t > STAY_S;
    beast.up = clamp(beast.up + (leaving ? -dt / (beast.scared ? 1.9 : RISE_S) : dt / RISE_S));
    if (leaving && beast.up <= 0) {
      if (!beast.scared) lastTouch = now;
      beast = null;
      return;
    }
    beast.dash += ((beast.scared ? 1.3 : 0) - beast.dash) * (1 - Math.exp(-3 * dt)); // a startled one kicks off
    const v = (beast.speed + beast.dash) * dt;
    beast.x += beast.dx * v;
    beast.z += beast.dz * v;
  }
  // It never comes out of the sea bed: it swims in under water with its neck stretched out, clearing out of the murk, then lifts its back and its head, and leaves the same way
  function beastPose() {
    // it glances at the viewer half way, blinks, and carries on
    const { t, up, side } = beast,
      u = ease((up - 0.3) / 0.52),
      look = ease((t - 7.5) / 1.4) * (1 - ease((t - 14.5) / 1.4)),
      blink = Math.max(...[5.2, 10.2, 10.65, 13.2, 17.5].map((b) => clamp(1 - Math.abs(t - b) / 0.13)));
    return {
      ...beast,
      up: u,
      neck: ease((up - 0.42) / 0.58),
      fade: ease(up / 0.42),
      look: look * 1.15 * side,
      blink,
      wake: ease((u - 0.55) / 0.4),
    };
  }

  // --- Adaptive 60fps Loop (sleeps cleanly when hidden/inside/covered/idle) ---
  function syncCover() {
    const next = root.classList.contains('sheet') && !contentEl.hidden && contentEl.getBoundingClientRect().top <= 12;
    if (next === covered) return;
    covered = next;
    root.classList.toggle('covered', covered);
    if (!covered) scheduleRender();
  }
  addEventListener('scroll', syncCover, { passive: true });
  let slowCheck = -900,
    slowStreak = 0,
    fastStreak = 0,
    quality = 1; // ms; negative = settling time after load
  let rafId = 0,
    lastNow = 0,
    needsFrame = true,
    sizeDue = false;
  const frameDeltas = [];

  function isContinuous() {
    if (document.hidden || covered) return false;
    if (intro) return true;
    if (slack[0] || slack[1]) return true;
    if (
      phase !== lightGoal() ||
      (flopT >= 0 && !flopHeld) ||
      palBlend < 1.0 ||
      markAnimTime >= 0 ||
      markGlow !== (markHover ? 1 : 0) ||
      !filmSettled()
    )
      return true;
    if (secretsBusy() || beast) return true;
    if (whistleT >= 0 || stopAmt !== (stopped ? 1 : 0)) return true;
    if (root.classList.contains('inside')) return false;
    if (flight || !settled()) return true;
    if (
      Math.abs(yawTgt - yaw) > 0.0006 ||
      Math.abs(pitchTgt - pitch) > 0.0006 ||
      Math.abs(zoomTgt - zoom) > 0.0006 ||
      Math.abs(panXT - panX) + Math.abs(panYT - panY) + Math.abs(panZT - panZ) > 0.01
    )
      return true;
    if (Math.abs(yawVel) > 0.005 || Math.abs(pitchVel) > 0.005) return true;
    return !!scene3d && !stopped;
  }

  function scheduleRender() {
    needsFrame = true;
    if (!rafId && !document.hidden) {
      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function tick(now) {
    rafId = 0;
    if (document.hidden || gone) return;
    if (covered) return;
    const rawDt = now - lastNow;
    timing?.gap(rawDt);
    const dt = Math.min(0.05, Math.max(0, rawDt / 1000));
    lastNow = now;
    if (!stopped && rawDt > 0 && rawDt < 200) {
      frameDeltas.push(rawDt);
      if (frameDeltas.length > 24) frameDeltas.shift();
      if (scene3d && (slowCheck += rawDt) >= 1000) {
        // step render resolution down on machines with sustained p75 drops, and recover if headroom returns
        slowCheck = 0;
        const last = frameDeltas.slice(-24).sort((a, b) => a - b),
          p75 = last[(last.length * 3) >> 2];
        slowStreak = last.length > 7 && p75 > 22 ? slowStreak + 1 : 0;
        fastStreak = last.length > 7 && p75 < 18 && quality < 1 ? fastStreak + 1 : 0;
        const next = slowStreak >= 2 ? Math.max(0.55, quality - 0.15) : fastStreak >= 3 ? Math.min(1, quality + 0.15) : quality;
        if (next !== quality) {
          quality = next;
          slowStreak = fastStreak = 0;
          scene3d.setQuality(quality);
          needsFrame = true;
        }
      }
    }

    // Day/Night & Palette transitions
    const goal = lightGoal();
    if (phase !== goal) {
      phase = clamp(phase + (goal > phase ? dt / FADE_S : -dt / FADE_S));
      updateSkyInk(phase);
    }
    if (palBlend < 1.0) palBlend = Math.min(1.0, palBlend + (dt / SEASON_S) * (palNext ? 3 : 1));
    if (palNext && palBlend === 1.0) {
      if (PALETTE_MAP[palNext] !== palTo) turnTo(palNext);
      else palNext = null;
    }

    if (!filmSettled()) stepFilm(dt);
    if (flopT >= 0 && !flopHeld && (flopT += dt) > FLOP_S) flopT = -1;
    if (intro) stepIntro(dt);

    // Running light and hover glow on the lm monument
    if (markAnimTime >= 0) {
      markAnimTime += dt;
      if (markAnimTime > PULSE_S) markAnimTime = -1;
    }
    const glowTo = markHover ? 1 : 0;
    markGlow = still || Math.abs(glowTo - markGlow) < 0.004 ? glowTo : markGlow + (glowTo - markGlow) * (1 - Math.exp(-9 * dt));

    if (whistleT >= 0 && (whistleT += dt) > WHISTLE_S) whistleT = -1;
    if (fleeT >= 0 && (fleeT += dt) > FLEE_S) fleeT = -1;
    stopAmt = still ? (stopped ? 1 : 0) : clamp(stopAmt + (stopped ? dt : -dt) / 0.28);

    // Smooth inertial 360° camera damping
    if (flight) stepFlight(dt);
    if (slack[0] || slack[1]) {
      slack = slack.map((v) => v * Math.exp(-4 * dt));
      if (Math.hypot(...slack) < 4e-4) slack = [0, 0];
    }
    if (!flight && !orbitDrag && !still) {
      const decay = Math.exp(-5.5 * dt);
      yawTgt += yawVel * dt * 0.25;
      pitchTgt = clamp(pitchTgt + pitchVel * dt * 0.22, MIN_PITCH, MAX_PITCH);
      yawVel *= decay;
      pitchVel *= decay;
      if (Math.abs(yawVel) < 0.004) yawVel = 0;
      if (Math.abs(pitchVel) < 0.004) pitchVel = 0;
    }
    const camK = still ? 1.0 : 1 - Math.exp(-9.0 * dt);
    yaw += (yawTgt - yaw) * camK;
    pitch += (pitchTgt - pitch) * camK;
    zoom += (zoomTgt - zoom) * camK;
    panX += (panXT - panX) * camK * 0.8;
    panY += (panYT - panY) * camK * 0.8;
    panZ += (panZT - panZ) * camK * 0.8;
    checkCameraDeviation();

    const inside = root.classList.contains('inside');
    const activeMotion = !stopped && !inside;
    if (activeMotion) simTime += dt;
    if (!inside) {
      stepSpots(dt, activeMotion);
      stepSecrets(dt);
    }
    if (scene3d && !still) stepBeast(dt, now, activeMotion);
    else beast = null;

    // Railway motion: easy pace on the front viaduct, brisker behind the mountain
    const waits = (i) => i >= 0 && i < 5; // a wagon holds still to be read; the engine and coal car keep going
    const trainRolling = activeMotion && !waits(hoverIdx) && !waits(focusIdx) && openCar < 0 && !(intro && intro.t < OPENING.train);
    if (trainRolling && scene3d) {
      const p = scene3d.track.pos(trainS + scene3d.TRAIN_MID);
      const want = p[2] > 0 ? 1.35 : 2.3;
      trainV += (want - trainV) * (1 - Math.exp(-1.6 * dt));
    } else {
      trainV *= Math.exp(-4.0 * dt);
      if (trainV < 0.01) trainV = 0;
    }
    if (activeMotion && scene3d) {
      trainS = (trainS + trainV * dt) % scene3d.track.len;
      roll += trainV * dt;
    }

    if (scene3d && (needsFrame || isContinuous())) {
      needsFrame = false;
      if (sizeDue) {
        sizeDue = false;
        scene3d.resize(viewW || sceneEl.clientWidth, viewH || sceneEl.clientHeight);
      } // in the frame that redraws it, so it is never seen empty
      const tint = ease((phase - 0.08) / 0.84);
      const dusk = Math.pow(Math.sin(phase * Math.PI), 3) * 0.8;
      const tw = ease((phase - 0.15) / 0.2) * (1 - ease((phase - 0.61) / 0.2));
      const nf = ease((phase - 0.32) / 0.14);
      const asp = (viewW || sceneEl.clientWidth) / Math.max(1, viewH || sceneEl.clientHeight);
      const dist = scene3d.heroDist(asp) * zoom;
      const [shiftX, shift] = screenOffset();
      const proj = scene3d.render({
        palA: palFrom,
        palB: palTo,
        palBlend: ease(palBlend),
        rawPhase: phase,
        tintPhase: tint,
        dusk,
        veil: tw * nf,
        time: simTime,
        motion: activeMotion ? 1.0 : 0.0,
        dt: activeMotion ? dt : 0,
        realDt: still ? 0 : dt,
        stop: stopAmt,
        whistle: blast(whistleT),
        flee: fleeT < 0 ? 0 : ease(fleeT / 0.9) * (1 - ease((fleeT - 3) / (FLEE_S - 3))),
        yaw,
        pitch,
        dist,
        panX,
        panY,
        panZ,
        act: [...act.map((v, i) => (i === CINEMA ? v : ease(v))), ...secretAct()],
        findT: secretT.map((t) => (still ? -1 : t)),
        held: secretHeld,
        show: ease(show),
        hot: [...hot, ...secretHot],
        beam,
        trainS,
        trainV,
        roll,
        shift,
        shiftX,
        hoverCar: orbitDrag?.moved ? -1 : focusIdx >= 0 ? focusIdx : hoverIdx,
        fest: festW,
        flop: flopT < 0 ? null : flopPose(flopT),
        markGlow,
        markAnimTime,
        film: ease(filmAmt),
        intro: intro && intro.ink ? introView() : null,
        showTrain: !inside,
        showBirds: !inside,
        air: !inside && !still,
        beast: beast && !inside ? beastPose() : null,
      });
      if (!inside) {
        updateDomOverlays(proj);
        updateAim();
        syncVeil();
      }
    }

    if (isContinuous() || needsFrame) {
      rafId = requestAnimationFrame(tick);
    }
  }

  addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleRender();
  });

  // --- Sections. The page itself is put in place by lib/page.js; this turns the island to match ---
  function route(first, back = null) {
    const key = location.pathname.split('/')[1],
      full = key !== '' && root.classList.contains('no-gl');
    if (key && !docked && !full) homeView = flight ? { ...flight.to } : { ...viewNow(), dock: 0 };
    docked = key !== '' && !full;
    returnFocus = !docked && back?.isConnected && document.activeElement !== back && sceneEl.contains(back) ? back : null;
    openCar = docked ? cars.findIndex((c) => c.hash === location.hash) : -1;
    openSpot = docked ? SPOTS.findIndex((s) => s.key === key) : -1;
    hotSpot = -1;
    if (key) cars.forEach((c) => c.classList.remove('show'));
    setAimed(null);
    focusIdx = -1;
    hoverIdx = -1;
    if (key && intro) endIntro();
    if (docked) frameSubject(first);
    else if (homeView) {
      flyTo({ ...homeView, dock: 0 });
      homeView = null;
    }
    syncCover();
    scheduleRender();
  }
  if (PREVIEW)
    document.addEventListener(
      'keydown',
      (e) => {
        // Escape puts the seasons away before it closes a section
        if (
          e.key !== 'Escape' ||
          root.classList.contains('browsing') ||
          seasonBox.classList.contains('shut') ||
          getComputedStyle(seasonRow).visibility !== 'visible'
        )
          return;
        e.preventDefault();
        if (seasonRow.contains(document.activeElement)) seasonBtn.focus(); // a hidden button would drop the focus, and that reopens the row
        seasonBox.classList.add('shut');
      },
      { capture: true },
    );

  // Resize observer + Boot
  /* While the window is being dragged every frame is drawn for the size the window has in that frame, into the buffers already
   there. New buffers wait until the dragging stops: making them on every step is what flickered. */
  let viewW = 0,
    viewH = 0,
    sizeTimer = 0,
    wasSheet = isSheet();
  const REST_MS = 160;
  function syncSize() {
    const w = sceneEl.clientWidth,
      h = sceneEl.clientHeight;
    if (w === viewW && h === viewH) return;
    const first = !viewW;
    viewW = w;
    viewH = h;
    tagSizes = null;
    syncCover();
    const atHome = Math.abs(pitchTgt - HERO_PITCH) < 0.002;
    HERO_PITCH = (11.5 + 1.5 * portrait()) * DEG;
    if (atHome) pitch = pitchTgt = HERO_PITCH;
    if (scene3d) {
      scene3d.setView(w, h);
      clearTimeout(sizeTimer);
      sizeTimer = setTimeout(() => {
        sizeDue = true;
        scheduleRender();
      }, REST_MS);
    }
    {
      const was = wasSheet;
      wasSheet = isSheet();
      if (docked) frameSubject(first || was === wasSheet);
    } // the panel changing sides is a move, not a cut
    needsFrame = true;
  }
  new ResizeObserver(() => {
    syncSize();
    scheduleRender();
  }).observe(sceneEl);
  addEventListener('resize', () => {
    syncSize();
    scheduleRender();
  });

  syncSize();
  setFilm(film);
  setLight(phase, true);
  setPaused(stopped);
  if (gl) {
    route(true);
    loadWorld();
  } else {
    if (earlyWorker?.worker) {
      earlyWorker.worker.terminate();
      earlyWorker.worker = null;
    }
    goPlain();
  }
  return { route, ready };
}
