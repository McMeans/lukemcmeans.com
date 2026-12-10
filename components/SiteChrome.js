'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import AgentNote from './AgentNote';
import Backdrop from './Backdrop';
import ThemePicker from './ThemePicker';
import LmMark, { drawAllLm } from './LmMark';
import RouteLink from './RouteLink';
import { ArrowRight, ChevronUp } from './Icon';
import { IDENTITY, MORE_KEYS, NAV_ITEMS } from '../content/home';

const NavContext = createContext(null);
export function useNav() {
  return useContext(NavContext);
}

function keyForPath(pathname) {
  if (pathname === '/') return 'home';
  const seg = pathname.split('/')[1];
  return NAV_ITEMS.some((n) => n.key === seg) ? seg : '404';
}

function reduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function SiteChrome({ children, notFound = false }) {
  const pathname = usePathname();
  const router = useRouter();
  const activeKey = notFound ? '404' : keyForPath(pathname);
  const moreActive = MORE_KEYS.includes(activeKey);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetShown, setSheetShown] = useState(false);
  const [status, setStatus] = useState('');
  const moreBtnRef = useRef(null);
  const closeTimer = useRef(0);
  const pendingResolve = useRef(null);
  const navigatedRef = useRef(false);

  const setMobileOpen = useCallback((open, { returnFocus = false } = {}) => {
    clearTimeout(closeTimer.current);
    if (open) {
      setSheetShown(true);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setSheetOpen(true);
          // Move focus into the sheet: its links sit before the bar in the DOM,
          // so Tab from More would otherwise skip them.
          document.querySelector('#mob-bottom-sheet .mobile-nav-row')?.focus();
        })
      );
    } else {
      setSheetOpen(false);
      if (reduced()) setSheetShown(false);
      else closeTimer.current = setTimeout(() => setSheetShown(false), 180);
      if (returnFocus) moreBtnRef.current?.focus();
    }
  }, []);

  const navigate = useCallback(
    (href) => {
      setMobileOpen(false);
      navigatedRef.current = true;
      const [path] = href.split('#');
      if ((path || '/') === pathname) {
        router.push(href);
        return;
      }
      // Safari's view-transition snapshots drop the Retro/Channel SVG blur, so the
      // page flashes sharp and re-blurs on every route change. Skip the fade there.
      const root = document.documentElement;
      const safariFx =
        CSS.supports('font', '-apple-system-body') &&
        root.getAttribute('data-fx') !== 'off' &&
        ['mac', 'wii'].includes(root.getAttribute('data-option'));
      if (reduced() || safariFx || typeof document.startViewTransition !== 'function') {
        router.push(href);
        return;
      }
      try {
        const vt = document.startViewTransition(
          () =>
            new Promise((resolve) => {
              pendingResolve.current = resolve;
              router.push(href);
              setTimeout(resolve, 800);
            })
        );
        vt.ready?.catch(() => {});
        vt.finished?.catch(() => {});
      } catch (err) {
        router.push(href);
      }
    },
    [pathname, router, setMobileOpen]
  );

  // Route committed: finish view transition, announce, focus heading.
  useEffect(() => {
    if (pendingResolve.current) {
      pendingResolve.current();
      pendingResolve.current = null;
    }
    if (!navigatedRef.current) return;
    navigatedRef.current = false;
    setStatus(`Showing ${document.title}`);
    const h1 = document.querySelector('.folio-stage h1');
    (h1 || document.getElementById('main-content'))?.focus({ preventScroll: true });
  }, [pathname]);

  // Initial lm draw on full load.
  useEffect(() => {
    drawAllLm(!reduced());
  }, []);

  // Escape closes the sheet; going desktop closes it.
  useEffect(() => {
    if (!sheetShown) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.querySelector('#picker-panel:not([hidden])')) {
        e.preventDefault();
        setMobileOpen(false, { returnFocus: true });
      }
    };
    const mq = window.matchMedia('(min-width: 768px)');
    const onMq = (e) => e.matches && setMobileOpen(false);
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onMq);
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onMq);
    };
  }, [sheetShown, setMobileOpen]);

  const current = (key) => (key === activeKey ? 'page' : undefined);

  return (
    <NavContext.Provider value={{ navigate }}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Backdrop />
      <ThemePicker />
      <div id="app-root">
        <div className="opt-b-shell">
          <aside className="folio-spine" aria-label="Identity and navigation">
            {/* Layout-neutral wrappers (display: contents) except in retina Safari,
               where they carry the soft-focus blur; see "Safari blur" in globals.css. */}
            <div className="spine-fx">
              <div className="spine-fx-in">
                <div className="folio-spine-top">
                  <RouteLink className="brand-link" href="/">
                    <span className="brand-name">{IDENTITY.name}</span>
                    <span className="brand-role">{IDENTITY.role}</span>
                  </RouteLink>
                </div>
                <div className="spine-center">
                  <LmMark />
                  <p className="tagline">{IDENTITY.tagline}</p>
                </div>
                <nav className="spine-nav" aria-label="Primary">
                  {NAV_ITEMS.map((item) => (
                    <RouteLink key={item.key} className="spine-nav-link" href={item.href} aria-current={current(item.key)}>
                      <span className="spine-nav-label">
                        <span className="spine-nav-rule" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      <span className="spine-nav-arrow" aria-hidden="true">
                        <ArrowRight />
                      </span>
                    </RouteLink>
                  ))}
                </nav>
              </div>
            </div>
          </aside>
          <main className="folio-stage" id="main-content" tabIndex={-1}>
            <div className="folio-stage-inner">{children}</div>
          </main>

          <div
            className="mobile-nav-backdrop"
            id="mobile-nav-backdrop"
            hidden={!sheetShown}
            data-open={sheetOpen ? 'true' : undefined}
            onClick={() => setMobileOpen(false, { returnFocus: true })}
          />
          <nav
            className="mob-bottom-sheet"
            id="mob-bottom-sheet"
            aria-label="More pages"
            hidden={!sheetShown}
            data-open={sheetOpen ? 'true' : undefined}
          >
            {NAV_ITEMS.filter((n) => MORE_KEYS.includes(n.key)).map((item) => (
              <RouteLink key={item.key} className="mobile-nav-row" href={item.href} aria-current={current(item.key)}>
                <span>{item.label}</span>
                <span className="mobile-nav-arrow" aria-hidden="true">
                  <ArrowRight />
                </span>
              </RouteLink>
            ))}
          </nav>
          <nav className="mob-bottom-bar" aria-label="Primary mobile bar">
            {NAV_ITEMS.filter((n) => !MORE_KEYS.includes(n.key)).map((item) => (
              <RouteLink key={item.key} className="mob-bar-link" href={item.href} aria-current={current(item.key)}>
                {item.label}
              </RouteLink>
            ))}
            <button
              type="button"
              className="mob-bar-btn"
              ref={moreBtnRef}
              data-active={String(moreActive)}
              aria-expanded={sheetOpen || sheetShown}
              aria-controls="mob-bottom-sheet"
              onClick={() => setMobileOpen(!sheetShown)}
            >
              <span>More</span>
              <ChevronUp />
            </button>
          </nav>
        </div>
      </div>
      <div className="sr-only" id="route-status" aria-live="polite">
        {status}
      </div>
      <AgentNote />
    </NavContext.Provider>
  );
}
