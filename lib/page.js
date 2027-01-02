/* Puts a section where it goes: beside the island, over it on small screens, or on a page of its own where there is no 3D.
   Works from the first click, whether or not the island has arrived yet. */
import { MOON, SUN } from './island/icons';
import { save, saved } from './settings';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const panel = () => document.getElementById('content');

export const isSheet = () => innerWidth < 900 || innerHeight < 480;
export const isCompact = () => innerWidth < 1140;

/** Class names for the page as it stands. `open`: a section is showing, not the home view. */
export function placePage(open) {
  const root = document.documentElement;
  const plain = root.classList.contains('no-gl');
  const sheet = open && !plain && isSheet();
  root.classList.toggle('inside', open && plain);
  root.classList.toggle('docked', open && !plain);
  root.classList.toggle('sheet', sheet);
  document.getElementById('scene').inert = sheet || (open && plain);
}

let plainLightWired = false;
function wirePlainLight() {
  if (plainLightWired) return;
  const lamp = document.getElementById('lamp');
  if (!lamp) return;
  plainLightWired = true;
  const root = document.documentElement;
  const apply = (night) => {
    root.classList.toggle('night', night);
    root.classList.toggle('sky-dark', night);
    const label = night ? 'Switch to daytime' : 'Switch to nighttime';
    lamp.setAttribute('aria-label', label);
    lamp.title = label;
    lamp.innerHTML = night ? SUN : MOON;
  };
  apply(root.classList.contains('night'));
  lamp.onclick = () => {
    const night = !root.classList.contains('night');
    apply(night);
    save('light', night ? 'night' : 'day');
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    if (!['day', 'night'].includes(saved('light'))) apply(e.matches);
  });
}

/** Where the island cannot be shown, sections are plain pages and home lists the projects. */
export function showPlain(withLight = false) {
  document.documentElement.classList.remove('intro', 'late');
  document.documentElement.classList.add('no-gl');
  placePage(location.pathname !== '/');
  if (withLight) wirePlainLight();
}

let scrollTimer = 0;
/** Brings a project into view where it stands in the list and lights it up for a moment. */
function goToProject(el, wait, instant) {
  const box = panel();
  const beside = document.documentElement.classList.contains('docked') && !isSheet();
  const scroller = beside ? box : document.scrollingElement;
  const from = scroller.scrollTop;
  box.querySelectorAll('.picked').forEach((e) => e.classList.remove('picked', 'arrive'));
  const go = () => {
    const first = !el || el === box.querySelector('.clay-section');
    const header = document.querySelector('header.bar').offsetHeight;
    const top = first ? 0 : el.offsetTop + (beside ? -92 : box.offsetTop - header - 12);
    // Leave the page alone if the visitor has scrolled in the meantime
    if (scroller.scrollTop === from) scroller.scrollTo({ top, behavior: instant || still() ? 'instant' : 'smooth' });
    el?.classList.add('picked', 'arrive');
  };
  clearTimeout(scrollTimer);
  if (wait) scrollTimer = setTimeout(go, wait);
  else go();
}

const focus = (el) => el?.focus({ preventScroll: true });
const RISE = { easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', duration: 460, delay: 380, fill: 'backwards' };

/** Shows the page at the current address. `was`: path before it, null on the first load. `origin`: what opened it. */
export function showPage({ path, was, origin }) {
  const open = path !== '/';
  const first = was === null;
  const box = panel();
  const slug = open && location.hash.startsWith('#proj-') ? location.hash.slice(1) : '';
  const project = slug ? document.getElementById(slug) : null;
  if (project) project.tabIndex = -1;
  clearTimeout(scrollTimer);

  if (path === was) {
    focus(project || (open ? box.querySelector('h1') : null));
    if (open) goToProject(project, 0, false);
    return;
  }
  placePage(open);
  if (first) {
    if (project) goToProject(project, 0, true);
    return;
  }
  document.documentElement.classList.remove('intro', 'late');
  scrollTo(0, 0);
  if (!open) {
    if (origin?.isConnected) {
      focus(origin);
      if (document.activeElement === origin) return;
    }
    focus(document.querySelector('#home h1'));
    return;
  }
  box.scrollTop = 0;
  focus(project || box.querySelector('h1'));
  if (project) goToProject(project, still() ? 0 : 620, false); // once the panel has faded in, so the move down the list can be followed
  if (still()) return;
  const docked = document.documentElement.classList.contains('docked');
  if (docked && was === '/')
    box.animate(
      [
        { opacity: 0, translate: isSheet() ? '0 60px' : '40px 0' },
        { opacity: 1, translate: '0 0' },
      ],
      RISE,
    );
  else
    box.animate(
      [
        { opacity: 0, translate: '0 10px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 240, easing: 'ease-out' },
    );
}
