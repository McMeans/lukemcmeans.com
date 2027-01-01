'use client';

import { useEffect, useRef } from 'react';
import RouteLink from './RouteLink';
import { IDENTITY, SECTIONS } from '../content/home';
import { isCompact } from '../lib/page';
import { PREVIEW } from '../lib/preview';

/* Name, section links and the light button, plus the season button outside production. Where the links do not fit they go behind Menu. */
export default function SiteHeader({ pathname, open, setOpen }) {
  const header = useRef(null);
  const nav = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    const fit = () => {
      const root = document.documentElement;
      if (isCompact() !== root.classList.contains('compact')) setOpen(false);
      root.classList.toggle('compact', isCompact());
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [setOpen]);

  useEffect(() => {
    if (!open) return undefined;
    document.documentElement.classList.add('browsing');
    (nav.current.querySelector('[aria-current]') || nav.current.querySelector('a')).focus({ preventScroll: true });
    const onElsewhere = (e) => {
      if (!header.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      button.current.focus();
    };
    document.addEventListener('focusin', onElsewhere);
    document.addEventListener('pointerdown', onElsewhere);
    document.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.classList.remove('browsing');
      document.removeEventListener('focusin', onElsewhere);
      document.removeEventListener('pointerdown', onElsewhere);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);

  return (
    <header className="bar" ref={header}>
      <RouteLink className="name" href="/">
        <b>{IDENTITY.name}</b>
        <span>{IDENTITY.role}</span>
      </RouteLink>
      <div className="menu">
        <button type="button" id="menuBtn" ref={button} aria-expanded={open} aria-controls="sections" onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Menu'}
        </button>
        <nav id="sections" aria-label="Sections" className={open ? 'open' : undefined} ref={nav}>
          {SECTIONS.map(({ key, label }) => (
            <RouteLink key={key} href={`/${key}`} aria-current={pathname === `/${key}` ? 'page' : undefined}>
              {label}
            </RouteLink>
          ))}
        </nav>
        {/* The island fills these in and answers them */}
        <div className="tools">
          <button type="button" id="lamp" className="icon" aria-label="Switch to nighttime" />
          {PREVIEW && (
            <div className="season">
              <button type="button" id="season" className="icon" aria-label="Season">
                <span id="seasonIcon" />
              </button>
              <div className="season-row" role="group" aria-label="Choose a season" />
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
