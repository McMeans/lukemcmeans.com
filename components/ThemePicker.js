'use client';

import { useEffect, useRef, useState } from 'react';
import { useAppearance } from './AppearanceProvider';
import { ShuffleIcon, SkipIcon, SwatchFanIcon } from './Icon';
import { OPTIONS_META, availableKeys, eligiblePool, getOptionMeta, isAvailable } from '../lib/theme';

export default function ThemePicker() {
  const a = useAppearance();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const { option, prefs, unlocked, unlockTag } = a;
  const meta = getOptionMeta(option);
  const isKeep = prefs.refreshMode === 'keep';
  const pool = eligiblePool(prefs.hidden, unlocked);
  const total = availableKeys(unlocked).length;
  const hasFx = option === 'wii' || option === 'mac';
  const showReset = !isKeep && prefs.hidden.length > 0;
  const summary = isKeep
    ? `Always ${meta.label}`
    : prefs.hidden.length > 0
      ? `${pool.length} of ${total}`
      : `All ${total}`;

  // Opening the panel moves focus into it, onto the current theme.
  useEffect(() => {
    if (!open) return;
    const panel = rootRef.current?.querySelector('#picker-panel');
    (panel?.querySelector('.picker-tile[aria-pressed="true"]') || panel)?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    a.ensureSpecimenFonts();
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('click', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, a]);

  return (
    <aside className="theme-picker" id="theme-picker" aria-label="Appearance settings" ref={rootRef}>
      <button
        type="button"
        className="picker-trigger"
        id="picker-trigger"
        ref={triggerRef}
        aria-label={a.ready ? `Appearance settings, currently ${meta.label}` : 'Appearance settings'}
        title={a.ready ? `Appearance (${meta.label})` : 'Appearance'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="picker-panel"
        onPointerEnter={a.ensureSpecimenFonts}
        onFocus={a.ensureSpecimenFonts}
        onClick={() => setOpen((v) => !v)}
      >
        <SwatchFanIcon />
      </button>
      <p
        className={`unlock-tag${unlockTag.on ? ' on' : ''}`}
        id="unlock-tag"
        role="status"
        aria-live="polite"
        hidden={!unlockTag.shown}
      >
        {unlockTag.text}
      </p>
      <div className="picker-panel" id="picker-panel" role="dialog" aria-label="Appearance and theme rotation" tabIndex={-1} hidden={!open}>
        <div className="picker-head">
          <h2 className="picker-title">Appearance</h2>
          <button type="button" className="picker-shuffle" id="picker-shuffle" aria-label="Shuffle to another aesthetic" onClick={a.shuffle}>
            <ShuffleIcon />
            <span>Shuffle</span>
          </button>
        </div>
        <div className="picker-seg" role="group" aria-label="Color mode">
          {[
            ['light', 'Light'],
            ['dark', 'Dark'],
            ['system', 'System'],
          ].map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className="picker-mode-btn"
              aria-pressed={prefs.themeMode === mode}
              onClick={() => a.setThemeMode(mode)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="picker-subhead">
          <strong>Themes</strong>
          <span id="picker-grid-hint">{isKeep ? 'Skips paused' : 'Skip on refresh'}</span>
        </p>
        <div className="picker-grid" id="picker-grid" data-refresh-mode={prefs.refreshMode}>
          {OPTIONS_META.filter((opt) => isAvailable(opt.key, unlocked)).map((opt) => {
            const isCurrent = opt.key === option;
            const isHidden = prefs.hidden.includes(opt.key);
            const skipTitle = isHidden ? `Include ${opt.label} on refresh` : `Never show ${opt.label} on refresh`;
            return (
              <div
                key={opt.key}
                className="picker-card"
                data-opt-card={opt.key}
                data-active={String(isCurrent)}
                data-skipped={String(!isKeep && isHidden)}
              >
                <button type="button" className="picker-tile" aria-pressed={isCurrent} onClick={() => a.setOption(opt.key)}>
                  <span
                    className="picker-tile-name"
                    style={{ '--specimen-font': opt.font, '--specimen-weight': String(opt.weight) }}
                  >
                    {opt.label}
                  </span>
                </button>
                <button
                  type="button"
                  className="picker-skip-btn"
                  aria-pressed={isHidden}
                  aria-label={skipTitle}
                  title={skipTitle}
                  tabIndex={isKeep ? -1 : undefined}
                  aria-disabled={isKeep ? 'true' : undefined}
                  onClick={() => a.toggleHidden(opt.key)}
                >
                  <SkipIcon />
                </button>
              </div>
            );
          })}
        </div>
        <div className="picker-fx-row" id="picker-fx-row" hidden={!hasFx}>
          <p className="picker-subhead">
            <strong id="picker-fx-label">{option === 'wii' ? 'TV blur' : 'CRT effect'}</strong>
          </p>
          <div className="picker-seg picker-seg--2 picker-fx-seg" role="group" aria-label="Screen effect">
            {[
              [true, 'On'],
              [false, 'Off'],
            ].map(([on, label]) => (
              <button
                key={label}
                type="button"
                className="picker-mode-btn"
                aria-pressed={prefs.fx === on}
                onClick={() => a.setFx(on)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <footer className="picker-foot" id="picker-foot">
          <div className="picker-foot-head">
            <p className="picker-subhead">
              <strong>On refresh</strong>
            </p>
            <div className="picker-foot-meta">
              <span id="picker-summary-text">{summary}</span>
              <button type="button" className="picker-reset" id="picker-reset" hidden={!showReset} onClick={a.resetRotation}>
                Reset
              </button>
            </div>
          </div>
          <div className="picker-seg picker-seg--2" role="group" aria-label="Theme on page refresh">
            {[
              ['random', 'Random'],
              ['keep', 'Keep current'],
            ].map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className="picker-mode-btn"
                aria-pressed={prefs.refreshMode === mode}
                onClick={() => a.setRefreshMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </footer>
      </div>
    </aside>
  );
}
