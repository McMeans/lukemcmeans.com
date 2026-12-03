'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getBackdropEngines } from '../lib/backdrops';
import {
  ALL_OPTION_KEYS,
  DEFAULT_PREFS,
  OPTION_FONTS,
  PICKER_SPECIMEN_FONTS,
  eligiblePool,
  getOptionMeta,
  pickRandomOption,
  recordLastOption,
  savePrefs,
} from '../lib/theme';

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
  const toastTimer = useRef(0);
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

  // Adopt boot-resolved state once.
  useEffect(() => {
    const boot = window.__LM_BOOT;
    const root = document.documentElement;
    setOptionState(boot?.option || root.getAttribute('data-option') || 'glass');
    setTheme(boot?.theme || root.getAttribute('data-theme') || 'light');
    if (boot?.prefs) {
      prefsRef.current = boot.prefs;
      setPrefs(boot.prefs);
    }
    setReduceMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setReady(true);
  }, []);

  // Reflect option/theme on <html> after state changes.
  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    root.setAttribute('data-option', option);
    root.setAttribute('data-theme', theme);
    applyFontSheet(option);
  }, [ready, option, theme]);

  // Drive procedural backdrops.
  useEffect(() => {
    if (!ready) return undefined;
    const engines = getBackdropEngines();
    if (!engines) return undefined;
    const sync = () => {
      engines.ambientWaveEngine.sync(option === 'glass', theme, !reduceMotion);
      engines.aeroScenicEngine.sync(option === 'aero', theme, !reduceMotion);
      engines.surfaceTextureEngine.sync(option, theme);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [ready, option, theme, reduceMotion]);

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
      if (!ALL_OPTION_KEYS.includes(opt)) return;
      setOptionState(opt);
      recordLastOption(opt);
      const p = prefsRef.current;
      if (p.refreshMode === 'keep' && p.pinned !== opt) updatePrefs({ ...p, pinned: opt });
    },
    [updatePrefs]
  );

  const shuffle = useCallback(() => {
    const next = pickRandomOption(prefsRef.current.hidden, option);
    setOption(next);
    say(`Switched to ${getOptionMeta(next).label}`);
  }, [option, setOption, say]);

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
        const len = eligiblePool(p.hidden).length;
        say(
          len === ALL_OPTION_KEYS.length
            ? `Random across all ${len} themes`
            : `Random across ${len} of ${ALL_OPTION_KEYS.length} themes`
        );
      }
    },
    [option, updatePrefs, say]
  );

  const toggleHidden = useCallback(
    (opt) => {
      const p = prefsRef.current;
      if (!ALL_OPTION_KEYS.includes(opt) || p.refreshMode === 'keep') return;
      const label = getOptionMeta(opt).label;
      if (p.hidden.includes(opt)) {
        updatePrefs({ ...p, hidden: p.hidden.filter((k) => k !== opt) });
        say(`${label} back in rotation`);
        return;
      }
      const remaining = ALL_OPTION_KEYS.filter((k) => k !== opt && !p.hidden.includes(k));
      if (!remaining.length) {
        say('Keep at least one theme in rotation');
        return;
      }
      const hidden = [...p.hidden, opt];
      updatePrefs({ ...p, hidden });
      if (option === opt) setOption(pickRandomOption(hidden, opt));
      say(`Skipping ${label} on refresh`);
    },
    [option, setOption, updatePrefs, say]
  );

  const resetRotation = useCallback(() => {
    updatePrefs({ ...prefsRef.current, refreshMode: 'random', pinned: null, hidden: [] });
    say(`Rotation reset to all ${ALL_OPTION_KEYS.length} themes`);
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
