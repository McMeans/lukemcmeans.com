'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import IslandScene from './IslandScene';
import { NavContext } from './NavContext';
import RouteLink from './RouteLink';
import SiteHeader from './SiteHeader';
import { CloseIcon, GitHubIcon, LinkedInIcon } from './Icon';
import { PROFILES } from '../content/contact';
import { SECTIONS } from '../content/home';
import { openGL } from '../lib/island/gl';
import { placePage, showPage, showPlain } from '../lib/page';

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

let starting = null; // the island is started once and stays for as long as the page is open
let hasGL = null;
let earlyWorker = null;
function primeWorker() {
  if (hasGL !== null) return earlyWorker;
  const canvas = document.getElementById('gl');
  if (!canvas) return null;
  hasGL = !document.documentElement.classList.contains('no-gl') && !!openGL(canvas);
  if (!hasGL) {
    // No hardware WebGL2: lift the opening on <html> immediately; #scene inert and #lamp wire after hydration
    const root = document.documentElement;
    root.classList.remove('intro', 'late', 'docked', 'sheet');
    root.classList.add('no-gl');
    root.classList.toggle('inside', location.pathname !== '/');
    return null;
  }
  try {
    const worker = new Worker(new URL('../lib/island/worldWorker.js', import.meta.url));
    const slot = { worker, failed: false };
    worker.onerror = (e) => {
      e.preventDefault();
      slot.failed = true;
      worker.terminate();
      slot.worker = null;
    };
    earlyWorker = slot;
  } catch {
    earlyWorker = { worker: null, failed: true };
  }
  return earlyWorker;
}
if (typeof window !== 'undefined') {
  // Start downloading the worker and shaping terrain in parallel with React hydration once #gl passes the WebGL2 check
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', primeWorker, { once: true });
  else primeWorker();
}
const startIsland = () => {
  const worker = primeWorker();
  if (hasGL === false) return null;
  return (starting ??= import('../lib/island/island').then((m) => m.startIsland(worker)));
};

/* Everything around the page: header, island and controls. It stays put while sections come and go. */
export default function SiteShell({ children, standalone = false }) {
  const pathname = usePathname();
  const router = useRouter();
  const home = pathname === '/';
  const [menuOpen, setMenuOpen] = useState(false);
  const island = useRef(null);
  const shown = useRef(null); // the path on show, null before the first
  const origin = useRef(null); // what opened the section, to give focus back to when it closes

  const show = useCallback((path) => {
    const first = shown.current === null;
    showPage({ path, was: shown.current, origin: origin.current });
    shown.current = path;
    island.current?.route(first, path === '/' ? origin.current : null);
  }, []);

  const go = useCallback(
    (href, from) => {
      setMenuOpen(false);
      const to = new URL(href, location.href);
      if (location.pathname === '/' && from) origin.current = from.closest('.compact nav') ? document.getElementById('menuBtn') : from;
      if (to.pathname !== location.pathname) {
        if (standalone) location.assign(href);
        else router.push(href, { scroll: false });
        return;
      }
      if (to.hash !== location.hash) history.pushState(null, '', to);
      show(to.pathname);
    },
    [router, show, standalone]
  );

  // A new page is in the document: put it in its place before it is seen
  useBeforePaint(() => {
    if (shown.current !== pathname) show(pathname);
  }, [pathname, show]);

  // The words come first; the island loads once they are up, then routes prefetch for instant clicks
  useEffect(() => {
    let alive = true;
    const warm = () => {
      if (!alive || standalone) return;
      for (const { key } of SECTIONS) router.prefetch(`/${key}`);
      router.prefetch('/');
    };
    const boot = startIsland();
    if (!boot) {
      showPlain(true); // wire #lamp after React hydration so SSR markup never mismatches
      warm();
      return () => {
        alive = false;
      };
    }
    boot.then(
      (it) => {
        if (!alive) return;
        island.current = it;
        it.route(true);
        it.ready.then(warm);
      },
      () => {
        if (!alive) return;
        if (earlyWorker?.worker) {
          earlyWorker.worker.terminate();
          earlyWorker.worker = null;
        }
        showPlain();
        warm();
      },
    );
    return () => {
      alive = false;
    };
  }, [router, standalone]);

  useEffect(() => {
    // Back and Forward between projects change only the hash
    const onPop = () => {
      if (location.pathname === shown.current && (!location.hash || location.hash.startsWith('#proj-'))) show(shown.current);
    };
    const onResize = () => placePage(shown.current !== '/');
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && shown.current !== '/') go('/');
    };
    addEventListener('popstate', onPop);
    addEventListener('resize', onResize);
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('popstate', onPop);
      removeEventListener('resize', onResize);
      removeEventListener('keydown', onKey);
    };
  }, [go, show]);

  // Moves without a new address: Next ignores Back to an address the browser added by itself
  const skip = (e) => {
    e.preventDefault();
    const to = document.getElementById(home ? 'main-content' : 'content');
    to.scrollIntoView();
    to.focus({ preventScroll: true });
  };

  return (
    <NavContext.Provider value={go}>
      <a className="skip-link" href={home ? '#main-content' : '#content'} onClick={skip}>
        Skip to content
      </a>
      <div id="intro" aria-hidden="true">
        <svg viewBox="0 0 274 144">
          <path pathLength="1" d="M1 11A30.5 30.5 0 0 1 31.5 41.5V102.5A30.5 30.5 0 0 0 62 133H75" />
          <path pathLength="1" d="M93 133A30 30 0 0 0 123 103V40.5A29.5 29.5 0 0 1 182 40.5V144" />
          <path pathLength="1" d="M182 40.5A29.75 29.75 0 0 1 241.5 40.5V103A30 30 0 0 0 271.5 133H273" />
        </svg>
      </div>
      <div id="scene-load" role="status" aria-live="polite">
        <span>Loading island</span>
        <span className="load-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
      <SiteHeader pathname={pathname} open={menuOpen} setOpen={setMenuOpen} />
      <main id="main-content" tabIndex={-1}>
        <section id="home" hidden={!home}>
          {home && children}
        </section>
        <IslandScene />
        <div id="content" tabIndex={-1} hidden={home}>
          {!home && (
            <>
              <RouteLink href="/" className="icon panel-close" title="Close" aria-label="Close section">
                <CloseIcon />
              </RouteLink>
              {children}
            </>
          )}
        </div>
      </main>
      <div className="hud-left">
        <div className="hud-pill">
          <button type="button" className="icon" id="motion" aria-label="Pause animation" title="Pause animation" />
          <button type="button" className="icon" id="film" aria-pressed="true" aria-label="Film look" />
          <button type="button" className="hud-btn" id="resetView" aria-label="Reset camera view" title="Reset camera view" hidden />
        </div>
        <span className="hud-hint" id="orbitHint">
          <span className="hint-desk">Drag to orbit &middot; Scroll to zoom</span>
          <span className="hint-touch">Drag to orbit &middot; Pinch to zoom</span>
        </span>
      </div>
      <footer className="hud-right">
        <div className="hud-pill">
          <a className="icon" href={PROFILES.github.href} target="_blank" rel="noopener" aria-label="GitHub" title="GitHub">
            <GitHubIcon />
          </a>
          <a className="icon" href={PROFILES.linkedin.href} target="_blank" rel="noopener" aria-label="LinkedIn" title="LinkedIn">
            <LinkedInIcon />
          </a>
        </div>
      </footer>
    </NavContext.Provider>
  );
}
