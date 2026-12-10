/* Theme registry + persistence helpers shared by the inline boot script and
   the client AppearanceProvider. Mirrors docs/v3-concepts.html exactly. */

export const OPTIONS_META = [
  { key: 'glass', label: 'Glass', font: '"Public Sans", system-ui, sans-serif', weight: 600 },
  { key: 'slate', label: 'Slate', font: '"Hanken Grotesk", system-ui, sans-serif', weight: 500 },
  { key: 'mac', label: 'Retro', font: '"Pixelify Sans", "IBM Plex Sans", monospace', weight: 600 },
  { key: 'wii', label: 'Channel', font: '"M PLUS 1p", system-ui, sans-serif', weight: 700 },
  { key: 'aero', label: 'Aero', font: '"Orbitron", system-ui, sans-serif', weight: 700 },
  { key: 'brutalv2', label: 'Brutalist', font: '"Space Grotesk", system-ui, sans-serif', weight: 700 },
  { key: 'afterthought', label: 'AFTERTHOUGHT', font: '"Inter Tight", "Helvetica Neue", Arial, sans-serif', weight: 800 },
];

export const ALL_OPTION_KEYS = OPTIONS_META.map((o) => o.key);

/* Secret themes: hidden from the picker, Shuffle and the refresh roll until
   unlocked. Unlock is permanent per browser (localStorage), no accounts.
     1. Click the lm logo once on each regular theme (in any order, one page session).
     2. Open any page with ?unlock=afterthought (any number of times). */
export const SECRET_OPTIONS = ['afterthought'];
export const UNLOCK_KEY = 'lm-v3-unlocked';
export const SHUFFLE_SEEN_KEY = 'lm-v3-shuffle-seen';
export const UNLOCK_PARAM = 'unlock';
export const REGULAR_OPTION_KEYS = ALL_OPTION_KEYS.filter((k) => !SECRET_OPTIONS.includes(k));

export function isAvailable(key, unlocked) {
  return ALL_OPTION_KEYS.includes(key) && (!SECRET_OPTIONS.includes(key) || unlocked.includes(key));
}

export function availableKeys(unlocked) {
  return ALL_OPTION_KEYS.filter((k) => isAvailable(k, unlocked));
}

export function readUnlocked() {
  try {
    const list = JSON.parse(localStorage.getItem(UNLOCK_KEY) || '[]');
    return Array.isArray(list) ? list.filter((k) => SECRET_OPTIONS.includes(k)) : [];
  } catch (e) {
    return [];
  }
}

export function saveUnlocked(list) {
  try { localStorage.setItem(UNLOCK_KEY, JSON.stringify(list)); } catch (e) {}
}

export function readShuffleSeen() {
  try {
    const list = JSON.parse(localStorage.getItem(SHUFFLE_SEEN_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

export function noteShuffle(from, to) {
  const seen = new Set(readShuffleSeen());
  seen.add(from);
  seen.add(to);
  try { localStorage.setItem(SHUFFLE_SEEN_KEY, JSON.stringify([...seen])); } catch (e) {}
}

export function shuffledThroughAll() {
  const seen = readShuffleSeen();
  return REGULAR_OPTION_KEYS.every((k) => seen.includes(k));
}

export const OPTION_FONTS = {
  slate: 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500&family=Spline+Sans+Mono:wght@400;500&display=swap',
  glass: null,
  mac: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Pixelify+Sans:wght@400;600;700&display=swap',
  wii: 'https://fonts.googleapis.com/css2?family=M+PLUS+1p:wght@400;500;700;800&display=swap',
  aero: 'https://fonts.googleapis.com/css2?family=Arimo:wght@400;500;600;700&family=Orbitron:wght@600;700&display=swap',
  brutalv2: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400..700&family=Space+Mono:wght@400;700&display=swap',
  afterthought: 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@800&family=Tinos:ital,wght@0,400;0,700;1,400&display=swap',
};

export const PICKER_SPECIMEN_FONTS =
  'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@500&family=M+PLUS+1p:wght@700&family=Orbitron:wght@700&family=Pixelify+Sans:wght@600&family=Space+Grotesk:wght@700&family=Inter+Tight:wght@800&display=swap';

export const LEGACY_OPTION_MAP = { aqua: 'wii', aerov2: 'aero', film: 'slate', brutal: 'brutalv2', broadcast: 'slate' };
export const PREFS_KEY = 'lm-v3-prefs';
export const LAST_OPT_KEY = 'lm-v3-last-opt';
export const DEFAULT_PREFS = { themeMode: 'system', refreshMode: 'random', pinned: null, hidden: [], fx: true };

export function getOptionMeta(key) {
  return OPTIONS_META.find((o) => o.key === key) || OPTIONS_META[0];
}

export function eligiblePool(hidden, unlocked) {
  const all = availableKeys(unlocked);
  const pool = all.filter((k) => !hidden.includes(k));
  return pool.length ? pool : all;
}

export function pickRandomOption(hidden, unlocked, excludeKey) {
  const pool = eligiblePool(hidden, unlocked);
  const candidates = pool.length > 1 && excludeKey ? pool.filter((k) => k !== excludeKey) : pool;
  return candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
}

export function savePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
}

export function recordLastOption(opt) {
  try { sessionStorage.setItem(LAST_OPT_KEY, opt); } catch (e) {}
  try { localStorage.setItem(LAST_OPT_KEY, opt); } catch (e) {}
}

/* Blocking pre-paint boot script: resolves data-option / data-theme, loads the
   active theme's font sheet, and hands the resolved state to React via
   window.__LM_BOOT. Runs once per full page load (never on client routing),
   which is what makes "Random" re-roll only on refresh. */
export const BOOT_SCRIPT = `(function(){
var ALL=${JSON.stringify(ALL_OPTION_KEYS)};
var SECRET=${JSON.stringify(SECRET_OPTIONS)};
var LEGACY=${JSON.stringify(LEGACY_OPTION_MAP)};
var FONTS=${JSON.stringify(OPTION_FONTS)};
var unlocked=[];
try{var u=JSON.parse(localStorage.getItem(${JSON.stringify(UNLOCK_KEY)})||"[]");if(Array.isArray(u))unlocked=u.filter(function(k){return SECRET.indexOf(k)>-1;});}catch(e){}
var viaUrl=null;
try{
  var url=new URL(location.href);var q=(url.searchParams.get(${JSON.stringify(UNLOCK_PARAM)})||"").trim().toLowerCase();
  if(q){
    url.searchParams.delete(${JSON.stringify(UNLOCK_PARAM)});
    history.replaceState(history.state,"",url.pathname+url.search+url.hash);
    if(SECRET.indexOf(q)>-1){viaUrl=q;if(unlocked.indexOf(q)<0)unlocked.push(q);localStorage.setItem(${JSON.stringify(UNLOCK_KEY)},JSON.stringify(unlocked));}
  }
}catch(e){}
var KEYS=ALL.filter(function(k){return SECRET.indexOf(k)<0||unlocked.indexOf(k)>-1;});
var valid=function(k){return KEYS.indexOf(k)>-1;};
var prefs={themeMode:"system",refreshMode:"random",pinned:null,hidden:[],fx:true};
try{
  var raw=localStorage.getItem(${JSON.stringify(PREFS_KEY)});
  var p=raw?JSON.parse(raw):null;
  if(p&&typeof p==="object"){
    prefs.themeMode=(p.themeMode==="light"||p.themeMode==="dark"||p.themeMode==="system")?p.themeMode:"system";
    var pin=LEGACY[p.pinned]||p.pinned;
    prefs.pinned=valid(pin)?pin:null;
    prefs.refreshMode=(p.refreshMode==="keep"||(!p.refreshMode&&prefs.pinned))?"keep":"random";
    prefs.fx=p.fx!==false;
    var h=Array.isArray(p.hidden)?p.hidden:[];var seen={};
    for(var i=0;i<h.length;i++){var k=LEGACY[h[i]]||h[i];if(valid(k)&&!seen[k]){seen[k]=1;prefs.hidden.push(k);}}
    if(prefs.hidden.length>=KEYS.length)prefs.hidden=[];
  }else{
    var old=localStorage.getItem("lm-v3-theme");
    if(old==="light"||old==="dark")prefs.themeMode=old;
  }
}catch(e){}
var last=null;
try{var s=sessionStorage.getItem(${JSON.stringify(LAST_OPT_KEY)})||localStorage.getItem(${JSON.stringify(LAST_OPT_KEY)});s=LEGACY[s]||s;last=valid(s)?s:null;}catch(e){}
var opt=null;
if(viaUrl){opt=viaUrl;var hv=prefs.hidden.indexOf(viaUrl);if(hv>-1)prefs.hidden.splice(hv,1);if(prefs.refreshMode==="keep")prefs.pinned=viaUrl;try{localStorage.setItem(${JSON.stringify(PREFS_KEY)},JSON.stringify(prefs));}catch(e){}}
if(!opt&&prefs.refreshMode==="keep"){var kept=prefs.pinned||last;if(kept&&valid(kept))opt=kept;}
if(!opt){
  var pool=KEYS.filter(function(k){return prefs.hidden.indexOf(k)<0;});if(!pool.length)pool=KEYS.slice();
  var c=(pool.length>1&&last)?pool.filter(function(k){return k!==last;}):pool;
  opt=c[Math.floor(Math.random()*c.length)]||pool[0];
}
var dark=false;try{dark=matchMedia("(prefers-color-scheme: dark)").matches;}catch(e){}
var theme=prefs.themeMode==="system"?(dark?"dark":"light"):prefs.themeMode;
var d=document.documentElement;d.setAttribute("data-option",opt);d.setAttribute("data-theme",theme);d.setAttribute("data-fx",prefs.fx?"on":"off");
try{sessionStorage.setItem(${JSON.stringify(LAST_OPT_KEY)},opt);}catch(e){}
try{localStorage.setItem(${JSON.stringify(LAST_OPT_KEY)},opt);}catch(e){}
var href=FONTS[opt];
if(href){var l=document.createElement("link");l.id="theme-font-sheet";l.rel="stylesheet";l.href=href;document.head.appendChild(l);}
window.__LM_BOOT={option:opt,theme:theme,prefs:prefs,unlocked:unlocked,unlockedViaUrl:viaUrl};
})();`;
