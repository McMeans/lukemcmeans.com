/* Theme registry + persistence helpers shared by the inline boot script and
   the client AppearanceProvider. Mirrors docs/v3-concepts.html exactly. */

export const OPTIONS_META = [
  { key: 'glass', label: 'Glass', font: '"Public Sans", system-ui, sans-serif', weight: 600 },
  { key: 'slate', label: 'Slate', font: '"Hanken Grotesk", system-ui, sans-serif', weight: 500 },
  { key: 'mac', label: 'Retro', font: '"Pixelify Sans", "IBM Plex Sans", monospace', weight: 600 },
  { key: 'wii', label: 'Channel', font: '"M PLUS 1p", system-ui, sans-serif', weight: 700 },
  { key: 'aero', label: 'Aero', font: '"Orbitron", system-ui, sans-serif', weight: 700 },
  { key: 'brutalv2', label: 'Brutalist', font: '"Syne", system-ui, sans-serif', weight: 700 },
];

export const ALL_OPTION_KEYS = OPTIONS_META.map((o) => o.key);

export const OPTION_FONTS = {
  slate: 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500&family=Spline+Sans+Mono:wght@400;500&display=swap',
  glass: null,
  mac: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Pixelify+Sans:wght@400;600;700&display=swap',
  wii: 'https://fonts.googleapis.com/css2?family=M+PLUS+1p:wght@400;500;700;800&display=swap',
  aero: 'https://fonts.googleapis.com/css2?family=Arimo:wght@400;500;600;700&family=Orbitron:wght@600;700&display=swap',
  brutalv2: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=Syne:wght@700;800&display=swap',
};

export const PICKER_SPECIMEN_FONTS =
  'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@500&family=M+PLUS+1p:wght@700&family=Orbitron:wght@700&family=Pixelify+Sans:wght@600&family=Syne:wght@700&display=swap';

export const LEGACY_OPTION_MAP = { aqua: 'wii', aerov2: 'aero', film: 'slate', brutal: 'brutalv2' };
export const PREFS_KEY = 'lm-v3-prefs';
export const LAST_OPT_KEY = 'lm-v3-last-opt';
export const DEFAULT_PREFS = { themeMode: 'system', refreshMode: 'random', pinned: null, hidden: [] };

export function getOptionMeta(key) {
  return OPTIONS_META.find((o) => o.key === key) || OPTIONS_META[0];
}

export function eligiblePool(hidden) {
  const pool = ALL_OPTION_KEYS.filter((k) => !hidden.includes(k));
  return pool.length ? pool : [...ALL_OPTION_KEYS];
}

export function pickRandomOption(hidden, excludeKey) {
  const pool = eligiblePool(hidden);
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
var KEYS=${JSON.stringify(ALL_OPTION_KEYS)};
var LEGACY=${JSON.stringify(LEGACY_OPTION_MAP)};
var FONTS=${JSON.stringify(OPTION_FONTS)};
var valid=function(k){return KEYS.indexOf(k)>-1;};
var prefs={themeMode:"system",refreshMode:"random",pinned:null,hidden:[]};
try{
  var raw=localStorage.getItem(${JSON.stringify(PREFS_KEY)});
  var p=raw?JSON.parse(raw):null;
  if(p&&typeof p==="object"){
    prefs.themeMode=(p.themeMode==="light"||p.themeMode==="dark"||p.themeMode==="system")?p.themeMode:"system";
    var pin=LEGACY[p.pinned]||p.pinned;
    prefs.pinned=valid(pin)?pin:null;
    prefs.refreshMode=(p.refreshMode==="keep"||(!p.refreshMode&&prefs.pinned))?"keep":"random";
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
if(prefs.refreshMode==="keep"){var kept=prefs.pinned||last;if(kept&&valid(kept))opt=kept;}
if(!opt){
  var pool=KEYS.filter(function(k){return prefs.hidden.indexOf(k)<0;});if(!pool.length)pool=KEYS.slice();
  var c=(pool.length>1&&last)?pool.filter(function(k){return k!==last;}):pool;
  opt=c[Math.floor(Math.random()*c.length)]||pool[0];
}
var dark=false;try{dark=matchMedia("(prefers-color-scheme: dark)").matches;}catch(e){}
var theme=prefs.themeMode==="system"?(dark?"dark":"light"):prefs.themeMode;
var d=document.documentElement;d.setAttribute("data-option",opt);d.setAttribute("data-theme",theme);
try{sessionStorage.setItem(${JSON.stringify(LAST_OPT_KEY)},opt);}catch(e){}
try{localStorage.setItem(${JSON.stringify(LAST_OPT_KEY)},opt);}catch(e){}
var href=FONTS[opt];
if(href){var l=document.createElement("link");l.id="theme-font-sheet";l.rel="stylesheet";l.href=href;document.head.appendChild(l);}
window.__LM_BOOT={option:opt,theme:theme,prefs:prefs};
})();`;
