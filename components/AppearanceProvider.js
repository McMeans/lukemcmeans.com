'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getBackdropEngines } from '../lib/backdrops';
import {
  DEFAULT_PREFS,
  OPTION_FONTS,
  PICKER_SPECIMEN_FONTS,
  SECRET_OPTIONS,
  availableKeys,
  eligiblePool,
  getOptionMeta,
  isAvailable,
  pickRandomOption,
  recordLastOption,
  saveUnlocked,
  savePrefs,
  REGULAR_OPTION_KEYS,
} from '../lib/theme';

const LM_DRAW_MS = 760;
const UNLOCK_TAG_MS = 5000;

const AppearanceContext = createContext(null);

export function useAppearance() {
  return useContext(AppearanceContext);
}

function resolveTheme(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyFontSheet(opt) {
  const href = OPTION_FONTS[opt];
  if (!href) return;
  let link = document.getElementById('theme-font-sheet');
  if (!link) {
    link = document.createElement('link');
    link.id = 'theme-font-sheet';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  if (link.href !== href) link.href = href;
}

export default function AppearanceProvider({ children }) {
  // Server + first client render use neutral defaults; the boot script has
  // already painted the real theme on <html>, and we adopt it after mount.
  const [ready, setReady] = useState(false);
  const [option, setOptionState] = useState('glass');
  const [theme, setTheme] = useState('light');
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [toast, setToast] = useState({ msg: '', on: false });
  const [unlocked, setUnlocked] = useState([]);
  const [unlockTag, setUnlockTag] = useState({ text: '', shown: false, on: false });
  const toastTimer = useRef(0);
  const unlockTagTimer = useRef(0);
  const unlockedRef = useRef(unlocked);
  unlockedRef.current = unlocked;
  const optionRef = useRef(option);
  optionRef.current = option;
  // Regular themes whose lm logo was clicked this page session (no storage: a refresh resets it).
  const logoClicked = useRef(new Set());
  const specimenLoaded = useRef(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const say = useCallback((msg, duration = 2200) => {
    setToast({ msg, on: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((t) => ({ ...t, on: false })), duration);
  }, []);

  const updatePrefs = useCallback((next) => {
    prefsRef.current = next;
    setPrefs(next);
    savePrefs(next);
  }, []);

  // "AFTERTHOUGHT UNLOCKED": fades in beside the Appearance button, holds, fades out.
  const showUnlockTag = useCallback((key) => {
    clearTimeout(unlockTagTimer.current);
    setUnlockTag({ text: `${getOptionMeta(key).label} unlocked`, shown: true, on: false });
    requestAnimationFrame(() => requestAnimationFrame(() => setUnlockTag((t) => ({ ...t, on: true }))));
    unlockTagTimer.current = setTimeout(() => {
      setUnlockTag((t) => ({ ...t, on: false }));
      unlockTagTimer.current = setTimeout(() => setUnlockTag((t) => ({ ...t, shown: false })), 600);
    }, UNLOCK_TAG_MS);
  }, []);

  // Adopt boot-resolved state once.
  useEffect(() => {
    const boot = window.__LM_BOOT;
    const root = document.documentElement;
    setOptionState(boot?.option || root.getAttribute('data-option') || 'glass');
    setTheme(boot?.theme || root.getAttribute('data-theme') || 'light');
    if (boot?.prefs) {
      prefsRef.current = { ...DEFAULT_PREFS, ...boot.prefs };
      setPrefs(prefsRef.current);
    }
    if (Array.isArray(boot?.unlocked)) {
      unlockedRef.current = boot.unlocked;
      setUnlocked(boot.unlocked);
    }
    setReduceMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setReady(true);
    if (boot?.unlockedViaUrl) showUnlockTag(boot.unlockedViaUrl);
  }, [showUnlockTag]);

  // Reflect option/theme on <html> after state changes.
  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    // Safari: switching into or out of the blurred themes (Retro/Channel) while
    // colour transitions run makes animating pieces flash outside the blur, so
    // the switch looks choppy. Snap that one switch instead.
    const prev = root.getAttribute('data-option');
    const blurred = (o) => o === 'mac' || o === 'wii';
    if (
      prev !== option &&
      (blurred(prev) || blurred(option)) &&
      CSS.supports('font', '-apple-system-body')
    ) {
      root.setAttribute('data-switching', '');
      requestAnimationFrame(() =>
        requestAnimationFrame(() => root.removeAttribute('data-switching'))
      );
    }
    root.setAttribute('data-option', option);
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-fx', prefs.fx ? 'on' : 'off');
    applyFontSheet(option);
  }, [ready, option, theme, prefs.fx]);

  // Drive procedural backdrops.
  useEffect(() => {
    if (!ready) return undefined;
    const engines = getBackdropEngines();
    if (!engines) return undefined;
    const sync = () => {
      engines.ambientWaveEngine.sync(option === 'glass', theme, !reduceMotion);
      engines.aeroScenicEngine.sync(option === 'aero', theme, !reduceMotion);
      engines.surfaceTextureEngine.sync(option, theme);
      engines.crtOverlayEngine.sync(option === 'mac' && prefs.fx, theme);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [ready, option, theme, reduceMotion, prefs.fx]);

  // Live system color scheme + reduced motion.
  useEffect(() => {
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onScheme = () => {
      if (prefsRef.current.themeMode === 'system') setTheme(resolveTheme('system'));
    };
    const onMotion = (e) => setReduceMotion(e.matches);
    scheme.addEventListener('change', onScheme);
    motion.addEventListener('change', onMotion);
    return () => {
      scheme.removeEventListener('change', onScheme);
      motion.removeEventListener('change', onMotion);
    };
  }, []);

  const setOption = useCallback(
    (opt) => {
      if (!isAvailable(opt, unlockedRef.current)) return;
      optionRef.current = opt;
      setOptionState(opt);
      recordLastOption(opt);
      const p = prefsRef.current;
      if (p.refreshMode === 'keep' && p.pinned !== opt) updatePrefs({ ...p, pinned: opt });
    },
    [updatePrefs]
  );

  const lockedSecret = useCallback(
    () => SECRET_OPTIONS.find((k) => !unlockedRef.current.includes(k)) || null,
    []
  );

  // While a secret is locked, Shuffle prefers themes whose logo hasn't been
  // clicked yet, so the hunt takes one press per remaining theme.
  const shuffle = useCallback(() => {
    const prev = optionRef.current;
    const { hidden } = prefsRef.current;
    let next = null;
    if (lockedSecret()) {
      const seen = logoClicked.current;
      const fresh = eligiblePool(hidden, unlockedRef.current).filter((k) => k !== prev && !seen.has(k));
      if (fresh.length) next = fresh[Math.floor(Math.random() * fresh.length)];
    }
    if (!next) next = pickRandomOption(hidden, unlockedRef.current, prev);
    setOption(next);
    say(`Switched to ${getOptionMeta(next).label}`);
  }, [lockedSecret, setOption, say]);

  const unlockOption = useCallback(
    (key, { open = true } = {}) => {
      if (!SECRET_OPTIONS.includes(key)) return;
      const list = unlockedRef.current.includes(key) ? unlockedRef.current : [...unlockedRef.current, key];
      unlockedRef.current = list;
      setUnlocked(list);
      saveUnlocked(list);
      const p = prefsRef.current;
      if (p.hidden.includes(key)) updatePrefs({ ...p, hidden: p.hidden.filter((k) => k !== key) });
      if (open) setOption(key);
    },
    [setOption, updatePrefs]
  );

  // Logo click: clicking the lm logo once on each regular theme unlocks the secret.
  const onLogoClick = useCallback(() => {
    const secret = lockedSecret();
    if (!secret) return;
    const current = optionRef.current;
    if (REGULAR_OPTION_KEYS.includes(current)) logoClicked.current.add(current);
    if (!REGULAR_OPTION_KEYS.every((k) => logoClicked.current.has(k))) return;
    // Let the lm draw-on finish, then show the sticker; stay on the current theme.
    clearTimeout(unlockTagTimer.current);
    unlockTagTimer.current = setTimeout(() => {
      unlockOption(secret, { open: false });
      showUnlockTag(secret);
    }, LM_DRAW_MS);
  }, [lockedSecret, unlockOption, showUnlockTag]);

  const setFx = useCallback(
    (on) => {
      const p = prefsRef.current;
      if (p.fx === on) return;
      updatePrefs({ ...p, fx: on });
      const label = optionRef.current === 'wii' ? 'TV blur' : 'CRT effect';
      say(`${label} ${on ? 'on' : 'off'}`);
    },
    [updatePrefs, say]
  );

  const setThemeMode = useCallback(
    (mode) => {
      if (!['light', 'dark', 'system'].includes(mode)) return;
      updatePrefs({ ...prefsRef.current, themeMode: mode });
      setTheme(resolveTheme(mode));
    },
    [updatePrefs]
  );

  const setRefreshMode = useCallback(
    (mode) => {
      if (mode !== 'random' && mode !== 'keep') return;
      const p = prefsRef.current;
      if (mode === 'keep') {
        updatePrefs({ ...p, refreshMode: 'keep', pinned: option });
        say(`Always showing ${getOptionMeta(option).label} on refresh`);
      } else {
        updatePrefs({ ...p, refreshMode: 'random', pinned: null });
        const len = eligiblePool(p.hidden, unlockedRef.current).length;
        const total = availableKeys(unlockedRef.current).length;
        say(len === total ? `Random across all ${len} themes` : `Random across ${len} of ${total} themes`);
      }
    },
    [option, updatePrefs, say]
  );

  const toggleHidden = useCallback(
    (opt) => {
      const p = prefsRef.current;
      if (!isAvailable(opt, unlockedRef.current) || p.refreshMode === 'keep') return;
      const label = getOptionMeta(opt).label;
      if (p.hidden.includes(opt)) {
        updatePrefs({ ...p, hidden: p.hidden.filter((k) => k !== opt) });
        say(`${label} back in rotation`);
        return;
      }
      const remaining = availableKeys(unlockedRef.current).filter((k) => k !== opt && !p.hidden.includes(k));
      if (!remaining.length) {
        say('Keep at least one theme in rotation');
        return;
      }
      const hidden = [...p.hidden, opt];
      updatePrefs({ ...p, hidden });
      if (option === opt) setOption(pickRandomOption(hidden, unlockedRef.current, opt));
      say(`Skipping ${label} on refresh`);
    },
    [option, setOption, updatePrefs, say]
  );

  const resetRotation = useCallback(() => {
    updatePrefs({ ...prefsRef.current, refreshMode: 'random', pinned: null, hidden: [] });
    say(`Rotation reset to all ${availableKeys(unlockedRef.current).length} themes`);
  }, [updatePrefs, say]);

  const ensureSpecimenFonts = useCallback(() => {
    if (specimenLoaded.current) return;
    specimenLoaded.current = true;
    const link = document.createElement('link');
    link.id = 'picker-specimen-fonts';
    link.rel = 'stylesheet';
    link.href = PICKER_SPECIMEN_FONTS;
    document.head.appendChild(link);
  }, []);

  const value = {
    ready,
    option,
    theme,
    prefs,
    reduceMotion,
    unlocked,
    unlockTag,
    onLogoClick,
    setFx,
    say,
    setOption,
    shuffle,
    setThemeMode,
    setRefreshMode,
    toggleHidden,
    resetRotation,
    ensureSpecimenFonts,
  };

  return (
    <AppearanceContext.Provider value={value}>
      {children}
      <div className={`toast${toast.on ? ' on' : ''}`} id="toast" role="status" aria-live="polite">
        {toast.msg}
      </div>
    </AppearanceContext.Provider>
  );
}
