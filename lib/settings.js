/* What a visitor has chosen, kept between visits: season, day or night, and the film look.
   Storage can be blocked, so every read and write may fail quietly. */
const key = (name) => `lm-${name}`;

export function saved(name) {
  try {
    return localStorage.getItem(key(name));
  } catch {
    return null;
  }
}

export function save(name, value) {
  try {
    localStorage.setItem(key(name), value);
  } catch {}
}
