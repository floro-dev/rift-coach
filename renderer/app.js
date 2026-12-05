// Oberfläche. Der Hauptprozess liefert fertige Ansichten (window.coach). Hier wird nur gezeichnet:
// Karten werden per Schlüssel wiederverwendet (kein Flackern, keine neu geladenen Bilder),
// Tabs sind vorab gerendert und schalten sofort, Reihenfolge-Wechsel gleiten (FLIP).
const $ = (id) => document.getElementById(id);
const api = window.coach;

// ---------- Akzentfarbe ----------
const DEFAULT_ACCENT = '#ff5f8f';
const hexOk = (h) => /^#[0-9a-f]{6}$/i.test(String(h || ''));
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbToHex(r, g, b) { return `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`; }
function hsvToRgb(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}
// Schrift auf Akzentflächen: dunkel auf hellen Farben, weiß auf dunklen
function onAccent(hex) {
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.22 ? '#1a0f14' : '#ffffff';
}
function applyAccent(hex) {
  if (!hexOk(hex)) hex = DEFAULT_ACCENT;
  const root = document.documentElement.style;
  root.setProperty('--accent', hex);
  root.setProperty('--on-accent', onAccent(hex));
  try { localStorage.setItem('accent', hex); } catch {}
}
try { const a = localStorage.getItem('accent'); if (hexOk(a)) applyAccent(a); } catch {}
api.getSettings().then((s) => applyAccent(s.accent));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const POS_SHORT = { top: 'Top', jungle: 'Jgl', middle: 'Mid', bottom: 'Bot', utility: 'Sup' };
const POS_NAME = { top: 'Top', jungle: 'Jungle', middle: 'Mid', bottom: 'Bot', utility: 'Support' };

const num = (v, d = 1) => (v == null ? '–' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const int = (v) => (v == null ? '–' : Math.round(v).toLocaleString('en-US'));
const signed = (v, d = 1) => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), d)}`);
const tone = (v) => (v > 0.05 ? 'pos' : v < -0.05 ? 'neg' : '');
const SURE = { sicher: 'significant', tendenz: 'trend', offen: 'open' };
const SURE_SHORT = { sicher: 'sure', tendenz: 'trend', offen: 'open' };

const ui = {
  view: null,
  tab: 'auto',
  autoKey: null,
  open: new Set(),      // aufgeklappte Karten
  variant: {},          // gewählte Runen-Variante je Champion
  select: null,
  data: null,
  counts: new Map(),    // letzter angezeigter Wert je Zahl (für das Hochzählen)
  timerMax: { key: null, max: 0 },
  orderOpen: new Set(),  // aufgeklappte Build-Schritte
  orderAll: false,
  basicsOpen: false,
  stack: [],            // offene Seiten über der Basisansicht (Spielerprofil, Rückblick)
  ppQueue: (() => { try { return localStorage.getItem('ppQueue') || 'solo'; } catch { return 'solo'; } })(),
  overlay: null,
  sort: loadSort(),     // Sortierung der Tier-Liste
  buildMode: (() => { try { return localStorage.getItem('planBuildMode') === 'deeper' ? 'deeper' : 'meta'; } catch { return 'meta'; } })(), // Build-Zeile: Meta oder Deeper
  idle: null,
};
function loadSort() {
  // dir 1 = bester zuerst (höchster Wert, beim Tier S+ oben), -1 = umgekehrt
  try { return JSON.parse(localStorage.getItem('tierSort2')) || { key: 'grade', dir: 1 }; } catch { return { key: 'grade', dir: 1 }; }
}

// ---------- Bewegung ----------

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Lichtwelle am Klickpunkt
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.press');
  if (!el || reduced) return;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2.2;
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.style.width = dot.style.height = `${size}px`;
  dot.style.left = `${e.clientX - r.left}px`;
  dot.style.top = `${e.clientY - r.top}px`;
  el.appendChild(dot);
  dot.addEventListener('animationend', () => dot.remove(), { once: true });
});

// Gleitender Daumen in Segment-Schaltern
function syncThumb(seg, animate = true) {
  const active = seg.querySelector('button.active');
  const thumb = seg.querySelector('.thumb');
  if (!thumb) return;
  if (!active || !active.offsetWidth) { thumb.style.opacity = active ? '' : '0'; return; }
  if (!animate) seg.classList.add('no-anim');
  thumb.style.opacity = '1';
  seg.style.setProperty('--x', `${active.offsetLeft - 3}px`);
  seg.style.setProperty('--w', `${active.offsetWidth}px`);
  if (!animate) requestAnimationFrame(() => seg.classList.remove('no-anim'));
}
addEventListener('resize', () => document.querySelectorAll('.seg').forEach((s) => syncThumb(s, false)));

// Zahlen weich hochzählen
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
function countUp(el) {
  const key = el.dataset.ckey;
  const to = Number(el.dataset.count);
  const fmt = el.dataset.fmt === 'signed' ? signed : (v) => num(v, Number(el.dataset.d ?? 1));
  // erstes Erscheinen: Scores zählen von 0, Prozentwerte nur das letzte Stück (wirkt ruhiger)
  const from = ui.counts.has(key) ? ui.counts.get(key) : reduced ? to : el.dataset.fmt === 'signed' ? 0 : to - Math.min(Math.abs(to), 4);
  ui.counts.set(key, to);
  if (from === to || reduced) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 650);
    el.textContent = fmt(from + (to - from) * easeOut(k));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Nach dem Einfügen: Balken von 0 auf ihren Wert wachsen lassen, Zahlen hochzählen.
function animateIn(root) {
  const bars = root.querySelectorAll('[data-w]');
  if (bars.length) requestAnimationFrame(() => requestAnimationFrame(() => bars.forEach((n) => { n.style.width = `${n.dataset.w}%`; })));
  root.querySelectorAll('[data-count]').forEach(countUp);
}

// innerHTML nur ersetzen, wenn sich der Inhalt geändert hat.
function paint(el, html) {
  if (el.__html === html) return false;
  el.__html = html;
  el.innerHTML = html;
  animateIn(el);
  return true;
}

// Liste mit Schlüsseln: vorhandene Elemente bleiben, neue gleiten herein, Umsortierungen gleiten.
function keyed(container, items, getKey, render) {
  const old = new Map();
  const before = new Map();
  for (const n of [...container.children]) {
    if (n.dataset.key) {
      old.set(n.dataset.key, n);
      before.set(n.dataset.key, n.getBoundingClientRect().top);
    } else n.remove();
  }
  const seen = new Set();
  let prev = null;
  items.forEach((item, i) => {
    const key = String(getKey(item));
    seen.add(key);
    const { html, cls } = render(item, i);
    let el = old.get(key);
    if (!el) {
      el = document.createElement('article');
      el.dataset.key = key;
      el.className = `${cls} enter`;
      el.style.setProperty('--i', i);
      el.addEventListener('animationend', () => el.classList.remove('enter'), { once: true });
      el.__html = html;
      el.innerHTML = html;
      animateIn(el);
    } else {
      const entering = el.classList.contains('enter');
      el.className = `${cls}${entering ? ' enter' : ''}`;
      if (el.__html !== html) {
        el.__html = html;
        el.innerHTML = html;
        el.querySelectorAll('[data-w]').forEach((n) => { n.style.width = `${n.dataset.w}%`; });
        el.querySelectorAll('[data-count]').forEach(countUp);
      }
    }
    const ref = prev ? prev.nextSibling : container.firstChild;
    if (el !== ref) container.insertBefore(el, ref);
    prev = el;
  });
  for (const [key, n] of old) if (!seen.has(key)) n.remove();
  if (reduced) return;
  for (const [key, n] of old) {
    if (!seen.has(key)) continue;
    const dy = before.get(key) - n.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 550, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}

function setEmpty(container, html) {
  for (const n of [...container.children]) if (n.dataset.key) n.remove();
  paint(container, html);
}

const portrait = (c, size) =>
  c ? `<img class="portrait p-${size}" src="${esc(c.icon)}" alt="" title="${esc(c.name)} – open details" data-champ="${c.id}">` : `<span class="portrait empty p-${size}"></span>`;

// Basisansicht (Startseite oder Champ Select). Die Champion-Seite liegt bei Bedarf darüber.
function show(view) {
  // Champ Select beginnt: Profil und Rückblick schließen, damit Picks sofort sichtbar sind
  if (view === 'select' && ui.base !== 'select' && ui.overlay) closeOverlays();
  ui.base = view;
  const shown = ui.champOpen ? 'champ' : ui.overlay || view;
  if (ui.view === shown) return;
  ui.view = shown;
  for (const name of ['idle', 'select', 'champ', 'player', 'recap', 'pool', 'coach']) $(`view-${name}`).classList.toggle('hidden', shown !== name);
  requestAnimationFrame(() => document.querySelectorAll('.seg').forEach((s) => syncThumb(s, false)));
}

// ---------- Kopfzeile ----------

function relTime(at) {
  if (!at) return null;
  const min = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function renderData() {
  const d = ui.data;
  if (!d) return;
  const badge = $('data-badge');
  const when = d.updatedAt ? relTime(d.updatedAt) : d.loading ? 'loading' : 'no data';
  $('data-text').textContent = `${d.patch}, ${when}`;
  $('data-badge').title = `Patch ${d.patch}, ${d.tier}, updated ${when}. Click to refresh now.`;
  badge.classList.toggle('loading', d.loading > 0);
  badge.classList.toggle('warn', d.warnings.length > 0 || d.stale);
  badge.title = d.updatedAt
    ? `Oldest data in use: ${new Date(d.updatedAt).toLocaleString('en-US')}\nClick to refresh now`
    : 'Click to refresh now';
  paint($('warnings'), d.warnings.map((w) => `<div>${esc(w)}</div>`).join(''));
}
setInterval(renderData, 30_000);

function renderRoles(role, effective) {
  const seg = $('roles');
  let changed = false;
  for (const b of seg.querySelectorAll('button')) {
    const on = b.dataset.role === role;
    if (b.classList.contains('active') !== on) changed = true;
    b.classList.toggle('active', on);
    b.classList.toggle('effective', (role === 'auto' || role === 'all') && b.dataset.role === effective && ui.base === 'select');
  }
  if (changed || !seg.style.getPropertyValue('--w')) syncThumb(seg);
}

$('roles').addEventListener('click', (e) => {
  const role = e.target.closest('button')?.dataset.role;
  if (!role) return;
  renderRoles(role, null); // sofort sichtbar, die neuen Empfehlungen folgen direkt
  api.setRole(role);
  if (ui.overlay || ui.champOpen) {
    if (ui.champOpen) { ui.champOpen = false; ui.champ = null; api.closeChampion(); }
    if (ui.overlay) closeOverlays();
    ui.view = null;
    show(ui.base || 'idle');
  }
});

// ---------- Rang-Auswahl ----------

const TIER_GROUPS = [
  { label: 'Rank and above', ids: ['all', 'gold_plus', 'platinum_plus', 'emerald_plus', 'diamond_plus', 'd2_plus', 'master_plus', 'grandmaster_plus', 'challenger'] },
  { label: 'Single rank', ids: ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster'] },
];
let tiers = [];
function renderTierMenu(current) {
  const label = (id) => tiers.find((t) => t.id === id)?.label || id;
  $('tier-label').textContent = label(current);
  paint($('tier-menu'), TIER_GROUPS.map((g) => `<div class="grp">${g.label}</div>${g.ids.map((id) => `<button class="press ${id === current ? 'active' : ''}" data-tier="${id}">${esc(label(id))}</button>`).join('')}`).join(''));
}
api.getSettings().then((s) => { tiers = s.tiers || []; renderTierMenu(s.tier); });
$('filter-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  $('filter-pick').classList.toggle('open');
});
$('tier-menu').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.tier;
  if (!id) return;
  renderTierMenu(id);
  setTimeout(() => $('filter-pick').classList.remove('open'), 160); // kurz die Auswahl zeigen, dann schließen
  ui.counts.clear();
  api.setTier(id);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#filter-pick')) $('filter-pick').classList.remove('open');
});

// ---------- Region-Auswahl (gilt wie der Rang für alle Statistiken) ----------
let regions = [];
function renderRegionMenu(current) {
  const r = regions.find((x) => x.id === current) || { short: current };
  $('region-label').textContent = r.short;
  $('region-label').classList.toggle('world', current === 'all');
  paint($('region-menu'), regions.map((x) => `<button class="press ${x.id === current ? 'active' : ''}" data-region-id="${x.id}" title="${esc(x.label)}">${esc(x.short)}</button>`).join(''));
}
api.getSettings().then((s) => { regions = s.regions || []; renderRegionMenu(s.region || 'all'); });
$('region-menu').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.regionId;
  if (!id) return;
  renderRegionMenu(id);
  setTimeout(() => $('filter-pick').classList.remove('open'), 160);
  ui.counts.clear();
  api.setRegion(id);
});

$('data-badge').addEventListener('click', () => {
  $('data-badge').classList.add('loading');
  api.refreshData();
});

api.onStatus((s) => {
  $('status').className = `status ${s.kind || ''}`;
  $('status-text').textContent = s.text + (s.mock ? ' · Mock' : '');
});

// ---------- Startseite ----------

const GRADE_CLASS = { 'S+': 'g-gold', S: 'g-rose', 'S-': 'g-violet', 'A+': 'g-blue', A: 'g-blue', 'A-': 'g-blue' };
// best(a, b) < 0, wenn a besser ist: hohe Werte zuerst, beim Tier die kleine Zahl (1 = S+)
const SORTS = [
  { key: 'grade', label: 'Tier', best: (a, b) => (a.grade || 99) - (b.grade || 99) },
  { key: 'wr', label: 'Win rate', best: (a, b) => (b.wr ?? -1e9) - (a.wr ?? -1e9) },
  { key: 'pr', label: 'Pick', best: (a, b) => (b.pr ?? -1e9) - (a.pr ?? -1e9) },
  { key: 'br', label: 'Ban', best: (a, b) => (b.br ?? -1e9) - (a.br ?? -1e9) },
  { key: 'games', label: 'Games', best: (a, b) => (b.games ?? -1e9) - (a.games ?? -1e9) },
];
// Arena: Tier = op.gg-Rang, dazu Durchschnittsplatz (klein ist gut) und Anteil 1. Plätze
const ARENA_SORTS = [
  { key: 'grade', label: 'Tier', best: (a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) },
  SORTS[1],
  { key: 'avgPlace', label: 'Avg. place', best: (a, b) => (a.avgPlace ?? 1e9) - (b.avgPlace ?? 1e9) },
  { key: 'firstRate', label: '1st', best: (a, b) => (b.firstRate ?? -1e9) - (a.firstRate ?? -1e9) },
  ...SORTS.slice(2),
];

// Ladebildschirm-Bild eines Champions (gleiches Artwork wie im Ladebildschirm des Spiels)
const loadingArt = (c) => {
  const key = (c?.icon || '').match(/champion\/([^/.]+)\.png/)?.[1];
  return key ? `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${key}_0.jpg` : null;
};
// Angaben nebeneinander, getrennt durch Abstand statt Mittelpunkten
const metaList = (parts) => `<span class="ml">${parts.filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</span>`;

const SORT_WORD = { grade: 'Highest rated', wr: 'Highest win rate', pr: 'Most picked', br: 'Most banned', games: 'Most played', avgPlace: 'Best average place', firstRate: 'Most 1st places' };
const SORT_WORD_LOW = { grade: 'Lowest rated', wr: 'Lowest win rate', pr: 'Least picked', br: 'Least banned', games: 'Least played', avgPlace: 'Worst average place', firstRate: 'Fewest 1st places' };
// Klick öffnet die Champion-Seite: Summoner's Rift mit Lane, Arena im Arena-Modus
const champTarget = (v, r) => (v.mode === 'arena' || v.mode === 'aram' ? `data-mode="${v.mode}"` : `data-pos="${r.pos}"`);
// ARAM: wie Summoner's Rift, aber ohne Bann-Spalte (in ARAM wird nicht gebannt)
const ARAM_SORTS = SORTS.filter((x) => x.key !== 'br');
function renderPodium(v, rows, sortKey, dir = 1) {
  if (v.metaState !== 'ok' || rows.length < 3) return paint($('podium'), '');
  const arena = v.mode === 'arena';
  const key = `${v.role}|${sortKey}|${dir}|${rows.slice(0, 3).map((r) => r.champ.id).join(',')}`;
  const top = rows.slice(0, 3);
  paint($('podium'), `<div class="pod-cap">${esc((dir > 0 ? SORT_WORD : SORT_WORD_LOW)[sortKey] || 'Top')}${arena ? ' in Arena' : v.mode === 'aram' ? ' in ARAM' : v.all ? '' : ` in ${esc(v.positionName)}`} right now</div>
    <div class="pod-row" data-k="${esc(key)}">${top.map((r, i) => `<button class="pod ${GRADE_CLASS[r.gradeLabel] || ''} press" data-champ="${r.champ.id}" ${champTarget(v, r)} style="--i:${i}">
      <img src="${esc(loadingArt(r.champ) || r.champ.icon)}" alt="" loading="lazy">
      <span class="pod-place">${i + 1}</span>
      <span class="pod-info"><b>${esc(r.champ.name)}</b><small>${arena ? `Avg. place ${num(r.avgPlace, 2)}` : v.mode === 'aram' ? `${int(r.games)} games` : esc(r.posName)}</small>
        <span class="pod-stats"><span class="grade ${GRADE_CLASS[r.gradeLabel] || ''}">${esc(r.gradeLabel || '–')}</span><span>${num(r.wr)}% win rate</span></span></span>
    </button>`).join('')}</div>`);
}

// Gewinner/Verlierer: größte Siegquote-Änderung zum Vorpatch (nur Summoner's Rift)
function renderMovers(v) {
  const m = v.mode !== 'arena' && v.metaState === 'ok' ? v.movers : null;
  if (!m) return paint($('movers'), '');
  const col = (title, list) => `<div class="mv-col"><h3>${title}</h3>${list.length ? list.map((r) => `<button class="mv press" data-champ="${r.champ.id}" ${champTarget(v, r)}><img src="${esc(r.champ.icon)}" alt="" loading="lazy"><span><b>${esc(r.champ.name)}</b>${v.mode === 'aram' ? '' : `<small>${esc(r.posName)}</small>`}</span><span class="r ${tone(r.trend)}" title="Win rate change since the previous patch">${signed(r.trend)}</span></button>`).join('') : '<div class="muted">–</div>'}</div>`;
  paint($('movers'), col('Winners this patch', m.up) + col('Losers this patch', m.down));
}

function renderTierList(v) {
  const arena = v.mode === 'arena';
  renderMovers(v);
  $('meta-table').classList.toggle('arena', arena);
  $('meta-table').classList.toggle('aram', v.mode === 'aram');
  if (v.metaState === 'loading') { paint($('podium'), ''); return paint($('meta-table'), '<div class="skeleton"></div><div class="skeleton"></div>'); }
  if (v.metaState !== 'ok' || !v.rows.length) {
    paint($('podium'), '');
    return paint($('meta-table'), arena || v.mode === 'aram'
      ? `<div class="empty-state"><strong>No ${arena ? 'Arena' : 'ARAM'} statistics right now</strong>Rift Coach tries again in a few minutes.</div>`
      : '<div class="empty-state"><strong>No statistics for this role yet</strong>Pick another role or rank at the top, or press the refresh button.</div>');
  }
  const aram = v.mode === 'aram';
  const sorts = arena ? ARENA_SORTS : aram ? ARAM_SORTS : SORTS;
  const sort = sorts.find((x) => x.key === ui.sort.key) || sorts[0];
  const dir = ui.sort.dir === -1 ? -1 : 1;
  const rows = [...v.rows].sort((a, b) => sort.best(a, b) * dir || (arena || aram ? (a.rank ?? 1e9) - (b.rank ?? 1e9) : b.strength - a.strength));
  renderPodium(v, rows, sort.key, dir);
  const wrs = v.rows.map((r) => r.wr);
  const max = Math.max(...wrs);
  const min = Math.min(...wrs, v.avgWr ?? Infinity) - 0.5;
  if (arena) return renderArenaTierRows(v, rows, sort, dir, min, max);
  if (aram) return renderAramTierRows(v, rows, sort, dir, min, max);
  const th = (key, label, cls = 'r') => {
    const on = sort.key === key;
    const title = on ? (dir > 0 ? 'Best first · click for the reverse order' : 'Lowest first · click for best first') : 'Sort, best first';
    return `<button class="${cls} th ${on ? 'on' : ''}" data-sort="${key}" title="${title}">${label}${on ? `<i>${dir > 0 ? '▼' : '▲'}</i>` : ''}</button>`;
  };
  const head = `<div class="meta-row head"><span></span><span></span><span>Champion</span>${th('grade', 'Tier', 'c')}${th('wr', 'Win rate')}${th('pr', 'Pick')}${th('br', 'Ban')}${th('games', 'Games')}<span class="r">Trend</span></div>`;
  paint($('meta-table'), head + rows.map((r, i) => `<div class="meta-row ${GRADE_CLASS[r.gradeLabel] || ''}" data-champ="${r.champ.id}" data-pos="${r.pos}">
      <span class="idx">${i + 1}</span>${portrait(r.champ, 28)}<span class="nm">${esc(r.champ.name)}${r.inPool ? '<span class="pool-star" title="In your champion pool">★</span>' : ''}${v.all ? `<small class="lane">${esc(r.posName)}</small>` : ''}</span>
      <span class="c"><span class="grade ${GRADE_CLASS[r.gradeLabel] || ''}">${esc(r.gradeLabel || '–')}</span></span>
      <span class="wrbar"><span class="track"><i data-w="${(((r.wr - min) / (max - min)) * 100).toFixed(1)}"></i></span><b>${num(r.wr)}%</b></span>
      <span class="r muted">${num(r.pr)}%</span><span class="r muted">${num(r.br)}%</span>
      <span class="r muted">${int(r.games)}</span>
      <span class="r ${tone(r.trend)}" title="Win rate change since the previous patch">${r.trend == null ? '–' : signed(r.trend)}</span>
    </div>`).join(''));
}

function sortHead(sort, dir) {
  return (key, label, cls = 'r') => {
    const on = sort.key === key;
    const title = on ? (dir > 0 ? 'Best first · click for the reverse order' : 'Lowest first · click for best first') : 'Sort, best first';
    return `<button class="${cls} th ${on ? 'on' : ''}" data-sort="${key}" title="${title}">${label}${on ? `<i>${dir > 0 ? '▼' : '▲'}</i>` : ''}</button>`;
  };
}

// Arena-Tierliste: op.gg-Werte, ohne Lane und Trend
function renderArenaTierRows(v, rows, sort, dir, min, max) {
  const th = sortHead(sort, dir);
  const head = `<div class="meta-row head"><span></span><span></span><span>Champion</span>${th('grade', 'Tier', 'c')}${th('wr', 'Win rate')}${th('avgPlace', 'Avg. place')}${th('firstRate', '1st')}${th('pr', 'Pick')}${th('br', 'Ban')}${th('games', 'Games')}</div>`;
  paint($('meta-table'), head + rows.map((r, i) => `<div class="meta-row ${GRADE_CLASS[r.gradeLabel] || ''}" data-champ="${r.champ.id}" data-mode="arena">
      <span class="idx">${i + 1}</span>${portrait(r.champ, 28)}<span class="nm">${esc(r.champ.name)}${r.inPool ? '<span class="pool-star" title="In your champion pool">★</span>' : ''}</span>
      <span class="c" title="${r.rank ? `Rank ${r.rank}` : ''}"><span class="grade ${GRADE_CLASS[r.gradeLabel] || ''}">${esc(r.gradeLabel || '–')}</span></span>
      <span class="wrbar"><span class="track"><i data-w="${(((r.wr - min) / (max - min || 1)) * 100).toFixed(1)}"></i></span><b>${num(r.wr)}%</b></span>
      <span class="r">${r.avgPlace == null ? '–' : num(r.avgPlace, 2)}</span><span class="r muted">${r.firstRate == null ? '–' : `${num(r.firstRate)}%`}</span>
      <span class="r muted">${r.pr == null ? '–' : `${num(r.pr)}%`}</span><span class="r muted">${r.br == null ? '–' : `${num(r.br)}%`}</span>
      <span class="r muted">${int(r.games)}</span>
    </div>`).join(''));
}

// ARAM-Tierliste: lolalytics-Werte ohne Lane und ohne Bann
function renderAramTierRows(v, rows, sort, dir, min, max) {
  const th = sortHead(sort, dir);
  const head = `<div class="meta-row head"><span></span><span></span><span>Champion</span>${th('grade', 'Tier', 'c')}${th('wr', 'Win rate')}${th('pr', 'Pick')}${th('games', 'Games')}<span class="r">Trend</span></div>`;
  paint($('meta-table'), head + rows.map((r, i) => `<div class="meta-row ${GRADE_CLASS[r.gradeLabel] || ''}" data-champ="${r.champ.id}" data-mode="aram">
      <span class="idx">${i + 1}</span>${portrait(r.champ, 28)}<span class="nm">${esc(r.champ.name)}${r.inPool ? '<span class="pool-star" title="In your champion pool">★</span>' : ''}</span>
      <span class="c" title="Rank ${int(r.rank)}"><span class="grade ${GRADE_CLASS[r.gradeLabel] || ''}">${esc(r.gradeLabel || '–')}</span></span>
      <span class="wrbar"><span class="track"><i data-w="${(((r.wr - min) / (max - min || 1)) * 100).toFixed(1)}"></i></span><b>${num(r.wr)}%</b></span>
      <span class="r muted">${num(r.pr)}%</span>
      <span class="r muted">${int(r.games)}</span>
      <span class="r ${tone(r.trend)}" title="Win rate change since the previous patch">${r.trend == null ? '–' : signed(r.trend)}</span>
    </div>`).join(''));
}

$('meta-table').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sort]');
  if (!b) return;
  const def = [...SORTS, ...ARENA_SORTS, ...ARAM_SORTS].find((x) => x.key === b.dataset.sort);
  // neue Spalte: immer zuerst die Besten (höchste Winrate, Pickrate …); nochmal klicken dreht um
  ui.sort = ui.sort.key === def.key ? { key: def.key, dir: ui.sort.dir === -1 ? 1 : -1 } : { key: def.key, dir: 1 };
  try { localStorage.setItem('tierSort2', JSON.stringify(ui.sort)); } catch {}
  $('meta-table').__html = null;
  if (ui.idle) renderTierList(ui.idle);
});

function renderLastGame(g) {
  if (!g || !g.champ) return paint($('last-game'), '');
  paint($('last-game'), `<button class="last-game press ${g.win ? 'win' : 'loss'}" data-recap="${esc(g.gameId)}">
      ${portrait(g.champ, 36).replace('data-champ', 'data-x')}
      <span class="lg-txt"><b>${g.win ? 'Victory' : 'Defeat'}</b>${lpBadge(g.lp)} · ${esc(g.champ.name)} ${esc(g.kda || '')}<small>${esc([g.queue, g.duration ? `${Math.round(g.duration / 60)} min` : null, g.at ? relTime(g.at) : null].filter(Boolean).join(' · '))}</small></span>
      <span class="lg-go">Open recap</span>
    </button>`);
}

// ---------- Hover-Fenster mit offiziellen Beschreibungen ----------
// Gefunden über die Bild-Adresse: jedes Item-, Runen-, Zauber- oder Fähigkeiten-Icon bekommt so sein Fenster.

const lpBadge = (lp) => (lp == null ? '' : `<span class="lp-d ${lp > 0 ? 'pos' : lp < 0 ? 'neg' : ''}" title="League points from this game (tracked by Rift Coach)">${lp > 0 ? '+' : lp < 0 ? '−' : '±'}${Math.abs(lp)} LP</span>`);

const TIPS = new Map();
const DEEP_NOTES = new Map(); // Icon -> Mini-Zeile aus Deeper Item Thinking ("vs Blackfire Torch: +28% poke, …")
function addTip(icon, tip) { if (icon) TIPS.set(icon, tip); }
function loadTips(t) { if (t) for (const [k, v] of Object.entries(t)) if (!TIPS.has(k) || !TIPS.get(k).kind?.startsWith('Ability')) TIPS.set(k, v); }
api.onTips(loadTips);
api.getTips().then(loadTips).catch(() => {});

const tipEl = document.createElement('div');
tipEl.className = 'gtip';
tipEl.setAttribute('role', 'tooltip');
document.body.appendChild(tipEl);
let tipFor = null;

function tipHtml(t) {
  const meta = [t.gold ? `<span class="gold">${t.gold} gold</span>` : '', t.cd ? `<span>Cooldown ${esc(t.cd)}s</span>` : '', t.cost ? `<span>Cost ${esc(t.cost)}</span>` : '', t.range ? `<span>Range ${esc(t.range)}</span>` : ''].filter(Boolean).join('');
  // text/stats sind in der App aus Riots HTML bereinigt (nur <b>, <i>, <br>, <span class>)
  return `<div class="gt-head"><img src="${esc(tipFor.currentSrc || tipFor.src)}" alt=""><div><div class="gt-name">${esc(t.name)}</div><div class="gt-kind">${esc(t.kind)}</div></div></div>
    ${meta ? `<div class="gt-meta">${meta}</div>` : ''}
    ${t.stats?.length ? `<div class="gt-stats">${t.stats.map((x) => `<div>${x}</div>`).join('')}</div>` : ''}
    ${t.text ? `<div class="gt-text">${t.text}</div>` : ''}`;
}
function placeTip() {
  const r = tipFor.getBoundingClientRect();
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight, pad = 8;
  let x = r.left + r.width / 2 - w / 2;
  let y = r.top - h - 10;
  if (y < pad) y = r.bottom + 10;
  x = Math.max(pad, Math.min(x, innerWidth - w - pad));
  y = Math.max(pad, Math.min(y, innerHeight - h - pad));
  tipEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function hideTip() { tipFor = null; tipEl.classList.remove('on'); }
document.addEventListener('mouseover', (e) => {
  const img = e.target.closest?.('img');
  if (img === tipFor) return;
  const t = img && TIPS.get(img.getAttribute('src'));
  if (!t) return hideTip();
  // eingebauten Browser-Tooltip abschalten, sonst erscheinen zwei
  if (img.title) { img.dataset.title = img.title; img.removeAttribute('title'); }
  const holder = img.closest('[title]');
  if (holder && holder !== document.body && holder.title.startsWith(t.name)) { holder.dataset.title = holder.title; holder.removeAttribute('title'); }
  tipFor = img;
  // was vorher im Browser-Tooltip stand (z. B. Siegquote), bleibt als Zeile erhalten
  const note = [img.dataset.title, holder?.dataset.title].find((x) => x && x !== t.name && !/^[QWER]: |^Passive: /.test(x));
  // nur im Spielplan und im Runen-Panel der Champ Select: dort geht es um denselben Champion und dieselben Gegner
  const deep = img.closest('#plan, #rune-panel') ? DEEP_NOTES.get(img.getAttribute('src')) : null;
  tipEl.innerHTML = tipHtml(t) + (deep ? `<div class="gt-deep"><span>Deeper</span>${esc(deep)}</div>` : '') + (note ? `<div class="gt-note">${esc(note)}</div>` : '');
  tipEl.classList.add('on');
  placeTip();
});
addEventListener('scroll', hideTip, true);
addEventListener('blur', hideTip);

api.onIdle((v) => {
  show('idle');
  ui.idle = v;
  ui.data = v.data;
  if (tiers.length && v.tier) renderTierMenu(v.tier);
  renderData();
  renderRoles(v.role, v.position);
  const arena = v.mode === 'arena';
  const aram = v.mode === 'aram';
  if (!arena && !aram) ui.riftRole = v.role; // dorthin führt der Umschalter zurück
  renderTlMode(v.mode || 'rift');
  $('idle-hint').textContent = arena ? 'Lock in a champion in Arena and its Arena page opens here.'
    : aram ? 'In ARAM champ select, your champion\x27s ARAM page and your bench open here.'
    : 'Picks, bans, runes and your game plan open here when champ select starts.';
  $('meta-title').textContent = arena ? 'Arena tier list' : aram ? 'ARAM tier list' : v.all ? 'Tier list' : `${v.positionName} tier list`;
  $('meta-sub').innerHTML = v.metaState !== 'ok' ? ''
    : arena ? metaList([v.patch ? `Patch ${v.patch}` : null, 'All regions and ranks', `${v.rows.length} champions`])
    : aram ? metaList([`Patch ${v.data.patch}`, v.data.tier, `${v.rows.length} champions`, v.avgWr != null ? `average win rate ${num(v.avgWr)}%` : null])
    : metaList([`Patch ${v.data.patch}`, v.data.tier, `${v.rows.length} champions${v.all ? ', each on its main role' : ''}`, `average win rate ${num(v.avgWr)}%`]);
  renderTierList(v);
  renderLastGame(v.lastGame);
});

// Umschalter Summoner's Rift | ARAM | Arena über der Tierliste (gleich wie die Einträge links)
function renderTlMode(mode) {
  const seg = $('tl-mode');
  let changed = false;
  for (const b of seg.querySelectorAll('button')) {
    const on = b.dataset.tl === (mode === 'arena' || mode === 'aram' ? mode : 'rift');
    if (b.classList.contains('active') !== on) changed = true;
    b.classList.toggle('active', on);
  }
  if (changed || !seg.style.getPropertyValue('--w')) syncThumb(seg);
}
$('tl-mode').addEventListener('click', (e) => {
  const m = e.target.closest('button')?.dataset.tl;
  if (!m) return;
  const role = m === 'arena' || m === 'aram' ? m : ui.riftRole || 'all';
  renderTlMode(m);
  renderRoles(role, null);
  ui.counts.clear();
  api.setRole(role);
});

// ---------- Champ Select: Draft ----------

function slotRow(m, { pos, isMe = false, hover = false, guess = false }) {
  const cls = ['slot', isMe && 'me', hover && 'hover', !m.champ && 'empty'].filter(Boolean).join(' ');
  return `<div class="${cls}"><span class="where ${guess && pos ? 'guess' : ''}"${guess && pos ? ' title="Position estimated (from the champion\'s lane distribution)"' : ''}>${esc(POS_SHORT[pos] || '')}</span>${portrait(m.champ, 28)}
    <span class="name">${m.champ ? esc(m.champ.name) : '–'}</span></div>`;
}

function renderDraft(v) {
  paint($('allies'), v.allies.map((a) => slotRow(a, { pos: a.pos, isMe: a.isMe, hover: Boolean(a.champ) && !a.locked, guess: a.posGuessed })).join(''));
  paint($('needs'), v.needs.length ? `<div class="label">Your team lacks</div>${v.needs.map((n) => `<span class="chip accent">${esc(n)}</span>`).join('')}` : '');
  const opp = v.laneOpponent;
  paint($('enemies'), v.enemies.map((e) => {
    const row = slotRow(e, { pos: e.pos, guess: Boolean(e.champ) && !(opp?.manual && e.champ?.id === opp.id) });
    if (!e.champ || !v.position) return row;
    const isOpp = opp?.id === e.champ.id;
    const title = isOpp ? (opp.manual ? 'You set this as your lane opponent. Click to estimate automatically again.' : `Estimated lane opponent in ${v.positionName}`) : `Set ${e.champ.name} as your lane opponent`;
    return row.replace(/<\/div>$/, `<button class="opp-btn ${isOpp ? 'on' : ''} ${isOpp && opp.manual ? 'manual' : ''}" data-opp="${isOpp && opp.manual ? '' : e.champ.id}" title="${esc(title)}">${isOpp ? (opp.manual ? 'Lane ✓' : 'Lane') : 'vs me?'}</button></div>`);
  }).join(''));

  const d = v.enemyDamage;
  paint($('enemy-damage'), d ? `<div class="dmg">
      <div class="label"><span>Enemy damage</span><span>${d.count} champions</span></div>
      <div class="dmg-bar"><i class="phys" data-w="${(d.physical * 100).toFixed(1)}"></i><i class="magic" data-w="${(d.magic * 100).toFixed(1)}"></i><i class="true" data-w="${(d.true * 100).toFixed(1)}"></i></div>
      <div class="dmg-legend"><span><i class="phys"></i><b>${int(d.physical * 100)}%</b> physical</span><span><i class="magic"></i><b>${int(d.magic * 100)}%</b> magic</span></div>
    </div>` : '');

  const bans = [...v.bans.mine.map((c) => portrait(c, 28)), v.bans.mine.length && v.bans.theirs.length ? '<span class="sep"></span>' : '', ...v.bans.theirs.map((c) => portrait(c, 28))];
  $('bans-panel').classList.toggle('hidden', !(v.bans.mine.length + v.bans.theirs.length));
  paint($('ban-icons'), bans.join(''));
}

function renderPhase(v) {
  $('phase').className = `phase ${v.inGame ? 'ingame' : v.myAction || ''}`;
  const phases = { PLANNING: 'Planning', BAN_PICK: 'Bans & picks', FINALIZATION: 'Final preparation', GAME_STARTING: 'Game starting', IN_GAME: 'In game' };
  $('phase-title').textContent = v.inGame && v.loadingScreen ? 'Loading screen' : v.inGame && v.playersFirst ? 'Game starting' : v.myAction === 'ban' ? 'Your ban' : v.myAction === 'pick' ? 'Your pick' : phases[v.phase] || 'Champ Select';
  const src = { manual: 'set manually', client: 'from champ select', champion: 'from your champion' }[v.positionSource];
  $('phase-sub').textContent = v.inGame
    ? (v.playersFirst ? 'Who you play with and against – the game plan follows after 20 seconds' : 'Your game plan from champ select – no live game data')
    : v.position ? `Recommendations for ${v.positionName} · ${src}` : 'No role detected – pick a role at the top';

  // Timer-Ring: läuft von voll nach leer
  const key = `${v.phase}|${v.myAction}`;
  if (ui.timerMax.key !== key) ui.timerMax = { key, max: 0 };
  ui.timerMax.max = Math.max(ui.timerMax.max, v.timeLeft || 0);
  const t = $('timer');
  t.classList.toggle('idle', !v.timeLeft);
  t.classList.toggle('low', v.timeLeft > 0 && v.timeLeft <= 10 && Boolean(v.myAction));
  $('timer-text').textContent = v.timeLeft || '';
  const frac = ui.timerMax.max ? v.timeLeft / ui.timerMax.max : 0;
  $('timer-ring').style.strokeDashoffset = `${(100.5 * (1 - frac)).toFixed(1)}`;
}

// ---------- Picks ----------

function meter(v) {
  const w = Math.min(Math.abs(v) / 4, 1) * 50;
  return `<div class="meter"><i class="${v >= 0 ? 'pos' : 'neg'}" data-w="${w.toFixed(1)}"></i></div>`;
}

function factor(label, v, primary, title) {
  return `<div class="factor ${primary ? 'primary' : ''}" title="${esc(title)}">
    <div class="f-head"><span>${label}</span><span class="f-val ${tone(v)}">${signed(v)}</span></div>${meter(v)}</div>`;
}

function why(p) {
  if (p.timing?.headline) return p.timing.headline;
  const out = [];
  const best = [...p.details.counter].sort((a, b) => b.value - a.value)[0];
  const worst = [...p.details.counter].sort((a, b) => a.value - b.value)[0];
  const syn = [...p.details.synergy].sort((a, b) => b.value - a.value)[0];
  if (best && best.value >= 0.5) out.push(`strong vs ${best.champ.name}`);
  if (worst && worst.value <= -0.5) out.push(`weak vs ${worst.champ.name}`);
  if (syn && syn.value >= 0.4) out.push(`pairs well with ${syn.champ.name}`);
  if (p.details.balance[0] && p.details.balance[0].value > 0) out.push(p.details.balance[0].text);
  if (!out.length && p.parts.meta >= 0.5) out.push('strong this patch');
  return out.slice(0, 3).join(' · ');
}

function detailLines(items, kind) {
  if (!items.length) return `<div class="muted">${kind === 'counter' ? 'No enemies picked yet.' : 'No allies picked yet.'}</div>`;
  return items.map((x) => x.missing
    ? `<div class="line">${portrait(x.champ, 28)}<span class="who muted">${esc(x.champ.name)}</span><span class="n">no data</span><span class="v muted">–</span></div>`
    : `<div class="line" title="${kind === 'counter' ? 'Win rate against this enemy' : 'Win rate on the same team'} · ${int(x.n)} games">${portrait(x.champ, 28)}
        <span class="who">${esc(x.champ.name)}</span>${x.sure ? `<span class="sure ${x.sure}" title="Statistically ${SURE[x.sure]} (test against 50%)">${SURE_SHORT[x.sure]}</span>` : ''}<span>${num(x.wr)}%</span><span class="n">${int(x.n)}</span><span class="v ${tone(x.value)}">${signed(x.value)}</span></div>`).join('');
}

function timingRow(t) {
  if (!t) return '';
  if (t.loading) return '<div class="timing">Loading timeline against the lane opponent …</div>';
  const label = { pos: 'strong', neg: 'weak', even: 'open' };
  const ph = t.phases.map((p, i) => {
    const side = i === 0 ? t.early : p.side;
    return `<span class="${side}" title="${esc(p.range)}: ${num(p.wr)}% in ${int(p.n)} games (${SURE[p.sure]})">${esc(p.label)} ${label[side]}</span>`;
  }).join('');
  return `<div class="timing">vs ${esc(t.opp.name)}<span class="seg3">${ph}</span></div>`;
}

function pickCard(p, i) {
  const relText = ['', 'low', 'medium', 'high'][p.reliability.level];
  const s = p.stats;
  const t = p.timing;
  const reasons = t?.reasons?.length
    ? `<div class="why-list"><div class="head">Why – vs ${esc(t.opp.name)}</div>${t.reasons.map((r) => `<div>${esc(r.text)}</div>`).join('')}</div>`
    : '';
  const html = `
    <div class="card-top">
      ${portrait(p.champ, 56)}
      <div class="card-main">
        <div class="card-name">${esc(p.champ.name)}${i === 0 ? `<span class="tag">${p.poolScope ? 'Best from your pool' : 'Best pick'}</span>` : ''}${p.current ? '<span class="tag plain">Your pick</span>' : ''}${p.showPool ? '<span class="tag plain pool-tag" title="In your champion pool">★ Pool</span>' : ''}</div>
        <div class="card-why">${esc(why(p)) || '&nbsp;'}</div>
        <div class="card-stats">
          <span><b>${num(s.wr)}%</b> win rate${s.trend ? ` <span class="${tone(s.trend)}" title="Change since the previous patch">${signed(s.trend)}</span>` : ''}</span>
          <span><b>${num(s.pr)}%</b> pick</span><span><b>${num(s.br)}%</b> ban</span>
          <span title="How well the draft values are backed by enough games (${p.reliability.coverage}%)">Data ${relText} <span class="rel l${p.reliability.level}"><i></i><i></i><i></i></span></span>
          ${p.form ? `<span class="mchip form ${p.parts.form > 0 ? 'on' : p.parts.form < 0 ? 'neg' : ''}" title="Your record on ${esc(p.champ.name)} in your last Summoner's Rift games${p.parts.form != null ? ` (${signed(p.parts.form)} in the score)` : ''}">You ${p.form.wins}W ${p.form.games - p.form.wins}L${p.parts.form ? ` · ${signed(p.parts.form)}` : ''}</span>` : ''}
          ${p.mastery ? `<span class="mchip ${p.parts.comfort > 0 ? 'on' : ''}" title="${p.mastery.capped ? 'Bonus reduced: this pick does not fit the draft well' : 'Your mastery on this champion'}">M${p.mastery.level} · ${p.mastery.points >= 1000 ? `${Math.round(p.mastery.points / 1000)}k` : p.mastery.points}${p.parts.comfort != null ? ` · ${signed(p.parts.comfort)}` : ''}</span>` : ''}
        </div>
      </div>
      <div class="score"><div class="score-num ${tone(p.score)}" data-count="${p.score}" data-fmt="signed" data-ckey="pick-${p.champ.id}">${signed(p.score)}</div><div class="score-label">Score</div></div>
    </div>
    <div class="factors">
      ${factor('Counter', p.parts.counter, true, 'How well the champion does against the picked enemies (adjusted matchup win rates)')}
      ${factor('Synergy', p.parts.synergy, true, 'How well the champion fits your team (adjusted win rates on the same team)')}
      ${factor('Meta', p.parts.meta, false, 'Strength this patch in this lane')}
      ${factor('Balance', p.parts.balance, false, 'Fills gaps in your team: damage type, frontline, crowd control (rule-based)')}
    </div>
    ${timingRow(t)}
    <div class="expand"><div><div class="details">
      ${reasons}
      <div><h3>Against</h3>${detailLines(p.details.counter, 'counter')}</div>
      <div><h3>With</h3>${detailLines(p.details.synergy, 'synergy')}</div>
      ${p.details.balance.length ? `<div class="wide">${p.details.balance.map((b) => `${esc(b.text)} (${signed(b.value)})`).join(' · ')}</div>` : ''}
      <div class="wide">${int(s.games)} games in this lane · columns: certainty, win rate, games, contribution to score</div>
    </div></div></div>`;
  const cls = ['card', 'press', i === 0 && 'best', p.current && 'mine', ui.open.has(p.champ.id) && 'open'].filter(Boolean).join(' ');
  return { html, cls };
}

function banCard(b, i) {
  const s = b.stats;
  const html = `
    ${portrait(b.champ, 44)}
    <div class="card-main">
      <div class="card-name">${esc(b.champ.name)}<span class="tag plain">${esc(POS_NAME[b.pos])}</span></div>
      <div class="card-why">${esc(b.reasons.join(' · '))}</div>
      <div class="card-stats"><span><b>${num(s.wr)}%</b> win rate</span><span><b>${num(s.pr)}%</b> pick</span><span><b>${num(s.br)}%</b> ban</span></div>
    </div>
    <div class="score"><div class="score-num" data-count="${b.score}" data-ckey="ban-${b.champ.id}">${num(b.score)}</div><div class="score-label">Ban value</div></div>`;
  return { html, cls: `card ban-row ${i === 0 ? 'best' : ''}` };
}

const STATE_HTML = {
  'no-position': '<div class="empty-state"><strong>Pick a role</strong>Champ select did not assign you a position. Pick your role at the top to see recommendations.</div>',
  loading: '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>',
  'no-data': '<div class="empty-state"><strong>No statistics available</strong>There is no reliable data for this role right now. Nothing is guessed.</div>',
};

function renderPicks(v) {
  const list = $('pick-list');
  if (v.pickState !== 'ok') {
    setEmpty(list, STATE_HTML[v.pickState]);
    paint($('mine'), '');
    $('pick-note').textContent = '';
    return;
  }
  list.__html = null;
  // Mit Champion-Pool: zuerst die eigenen Champions (umschaltbar auf alle)
  const hasPool = v.poolSize > 0 && v.poolPicks?.length;
  const scope = hasPool ? ui.pickScope : 'all';
  paint($('pick-scope'), v.poolSize > 0
    ? `<div class="pick-scope"><nav class="seg" id="pick-scope-seg"><span class="thumb"></span><button class="press ${scope === 'pool' ? 'active' : ''}" data-scope="pool">Your pool <small>${v.poolPicks?.length || 0}</small></button><button class="press ${scope === 'all' ? 'active' : ''}" data-scope="all">All picks</button></nav>
        ${scope === 'pool' && v.picks[0] && !v.picks[0].inPool && v.picks[0].score - (v.poolPicks[0]?.score ?? -99) >= 1.5 ? `<span class="ps-note">Best outside your pool: <b>${esc(v.picks[0].champ.name)}</b> <b class="${tone(v.picks[0].score)}">${signed(v.picks[0].score)}</b></span>` : ''}
        <button class="mini-btn press" data-open-pool>Edit pool</button></div>`
    : `<div class="pick-scope hint"><span class="muted small">Tip: add the champions you play to your pool. They are then rated first.</span><button class="mini-btn press" data-open-pool>Build pool</button></div>`);
  requestAnimationFrame(() => { const sg = $('pick-scope-seg'); if (sg) syncThumb(sg, false); });
  const source = scope === 'pool' ? v.poolPicks : v.picks;
  const top = source.slice(0, 5).map((p) => ({ ...p, showPool: scope === 'all' && p.inPool, poolScope: scope === 'pool' }));
  keyed(list, top, (p) => p.champ.id, pickCard);
  paint($('mine'), v.mine && !top.some((p) => p.current)
    ? `<div class="mine-bar">${portrait(v.mine.champ, 28)}<span><b>${esc(v.mine.champ.name)}</b> ${v.myLocked ? 'is locked in' : 'is your current pick'} · rank ${v.mine.rank} of ${v.totalCandidates}</span><span class="spacer"></span><b class="${tone(v.mine.score)}">${signed(v.mine.score)}</b></div>`
    : '');
  $('pick-note').textContent = `${v.totalCandidates} champions rated${v.loading ? ' · matchup data still loading' : ''}. Score = counter + synergy + meta + balance${v.picks.some((p) => p.parts.comfort != null) ? ' + mastery (max +1.5, only for picks that fit)' : ''}${v.picks.some((p) => p.parts.form != null) ? ' + your results (max ±1.5)' : ''}, in win rate points. Weights can be changed in the settings. Click a card for details and reasons.`;
}

function renderBans(v) {
  const list = $('ban-list');
  if (v.pickState !== 'ok') { setEmpty(list, STATE_HTML[v.pickState]); $('ban-note').textContent = ''; return; }
  if (!v.banSuggestions.length) {
    setEmpty(list, '<div class="empty-state"><strong>No clear bans</strong>No champion clearly stands out in the data.</div>');
  } else {
    list.__html = null;
    keyed(list, v.banSuggestions.slice(0, 5), (b) => b.champ.id, banCard);
  }
  $('ban-note').textContent = v.myChampion
    ? `Ban value = chance the champion gets picked × harm to ${v.myChampion.name} and your team.`
    : 'Ban value = chance the champion gets picked × strength this patch. Hover a champion to include its counters.';
}

// Lane-Gegner selbst festlegen (leere ID = wieder automatisch)
$('enemies').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-opp]');
  if (!b) return;
  b.classList.add('busy');
  api.setLaneOpponent(b.dataset.opp ? Number(b.dataset.opp) : null);
});

try { ui.pickScope = localStorage.getItem('pickScope') === 'all' ? 'all' : 'pool'; } catch { ui.pickScope = 'pool'; }
$('pick-scope').addEventListener('click', (e) => {
  if (e.target.closest('[data-open-pool]')) return pushOverlay({ kind: 'pool', pos: ui.select?.position || null });
  const b = e.target.closest('[data-scope]');
  if (!b || b.dataset.scope === ui.pickScope) return;
  ui.pickScope = b.dataset.scope;
  try { localStorage.setItem('pickScope', ui.pickScope); } catch {}
  if (ui.select) renderPicks(ui.select);
});

// "Import runes" im Spielplan: derselbe Import wie im Runen-Panel rechts
$('plan').addEventListener('click', (e) => {
  // Meta | Deeper in der Build-Zeile
  const mode = e.target.closest('[data-pb-mode]');
  if (mode) {
    ui.buildMode = mode.dataset.pbMode === 'deeper' ? 'deeper' : 'meta';
    try { localStorage.setItem('planBuildMode', ui.buildMode); } catch {}
    if (ui.select) renderPlan(ui.select);
    return;
  }
  // Deeper-Zeile: Champion-Seite mit diesem Vergleich öffnen
  const row = e.target.closest('[data-deep-open]');
  if (row) {
    const d = ui.select?.deepMatch;
    const r = d?.rows?.find((x) => x.slot === Number(row.dataset.deepOpen));
    if (!r) return;
    openChampion(d.champId, d.pos);
    api.deepSelect({ slot: r.slot, a: r.a.id, b: r.b.id, level: r.level });
    setTimeout(() => $('cp-deep')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 400);
    return;
  }
  if (!e.target.closest('[data-plan-import]')) return;
  const btn = $('rune-panel').querySelector('button[data-import]');
  if (btn) btn.click();
});

$('pick-list').addEventListener('click', (e) => {
  if (e.target.closest('[data-champ]')) return; // Porträt: öffnet die Champion-Seite
  const card = e.target.closest('.card[data-key]');
  if (!card) return;
  const id = Number(card.dataset.key);
  if (ui.open.has(id)) ui.open.delete(id); else ui.open.add(id);
  card.classList.toggle('open', ui.open.has(id)); // direkt am Element: kein Neuzeichnen, keine Verzögerung
});

// ---------- Spielplan ----------

const SIDE_WORD = { pos: 'advantage', neg: 'disadvantage', even: 'open' };

function phaseTile(p, i, early) {
  const side = p.key === 'early' ? early : p.side;
  const dev = p.wr == null ? 0 : Math.min(Math.abs(p.wr - 50) / 10, 1) * 50;
  return `<div class="ph" style="--i:${i}">
    <div class="t"><b>${esc(p.label)}</b><span>${esc(p.range)}</span></div>
    <div class="wr ${side === 'even' ? '' : side}">${p.wr == null ? '–' : `${num(p.wr)}%`}</div>
    <div class="bar"><i class="${side}" data-w="${side === 'even' ? 0 : dev.toFixed(1)}"></i></div>
    <div class="foot">${int(p.n)} games · ${SURE[p.sure]}</div>
  </div>`;
}

function laneRows(lanes, myPos) {
  if (!lanes.length) return '<div class="muted">Each lane appears here once champions on both sides are known.</div>';
  const chip = (l) => {
    if (l.loading) return '<span class="chip">loading</span>';
    if (!l.early) return '<span class="chip" title="Not enough games in this matchup">no data</span>';
    if (l.early === 'pos') return '<span class="chip pos">strong early</span>';
    if (l.early === 'neg') return '<span class="chip neg">weak early</span>';
    return '<span class="chip">early open</span>';
  };
  return lanes.map((l) => `<div class="lane ${l.isMe ? 'me' : ''}">
    <span class="p">${esc(POS_SHORT[l.pos])}</span>${portrait(l.ally, 28)}<span class="n">${esc(l.ally.name)}</span>
    <span class="x">vs</span>${portrait(l.enemy, 28)}<span class="n muted">${esc(l.enemy.name)}</span>${chip(l)}
  </div>`).join('');
}

// Deeper-Zeilen im Spielplan: pro Build-Schritt eine Zeile gegen die echten Gegner, Klick öffnet den ganzen Vergleich
function deepRowsHtml(d) {
  if (d.state === 'loading') return '<div class="pb-deep"><div class="pb-dhead muted small">Calculating item maths for this match …</div><div class="skeleton"></div></div>';
  const head = d.enemiesKnown
    ? `vs ${esc(d.team)} · calculated from their base stats and estimated items`
    : 'Enemies not known yet: standard fight scenarios';
  const img = (o, win) => `<img class="item ${win ? 'win' : ''}" src="${esc(o.icon)}" alt="${esc(o.name)}">`;
  const rows = d.rows.map((x) => {
    const pick = x.pick ? x[x.pick] : null;
    const partial = [x.a, x.b].filter((o) => o.model === 'partial').map((o) => o.name);
    const warn = partial.length ? ` <span class="pb-dwarn" title="The item's passive is not in the calculation yet, only its stats">${esc(partial.join(', '))}: passive not counted</span>` : '';
    return `<button class="pb-drow press" data-deep-open="${x.slot}" title="Open the full comparison">
      <span class="lbl">${esc(x.label)}</span>
      <span class="pb-dpair">${img(x.a, x.pick === 'a')}<span class="vs">vs</span>${img(x.b, x.pick === 'b')}</span>
      <span class="pb-dtext"><b class="${pick ? '' : 'muted'}">${pick ? esc(pick.name) : 'Both are fine'}</b> <span>${esc(x.text)}</span>${warn}</span>
    </button>`;
  }).join('');
  return `<div class="pb-deep"><div class="pb-dhead small"><span class="dt-badge">calculated</span><span class="muted">${head}</span></div>${rows}</div>`;
}

// Kompakte Build-Zeile oben im Spielplan: Runen, Zauber, Start, Core, Skills – ohne die Champion-Seite zu öffnen.
// Gleiche Quelle und Variante wie das Runen-Panel rechts.
function planBuildHtml(v) {
  const r = v.runes;
  if (!r || r.state !== 'ok' || !r.variants?.length) return '';
  const source = r.source || 'stats';
  const idx = Math.min(ui.variant[`${source}-${r.champ.id}`] ?? 0, r.variants.length - 1);
  const x = r.variants[idx];
  const t = x.tree;
  const sel = t ? [...t.primary.rows, ...t.secondary.rows].map((row) => row.find((p) => p.selected)).filter(Boolean) : [];
  const runeImg = (p, big) => `<img class="pb-rune ${big ? 'key' : ''}" src="${esc(p.icon)}" alt="${esc(p.name)}" title="${esc(p.name)}">`;
  const cols = [];
  if (sel.length) {
    cols.push(`<div class="pb-col"><span class="lbl">Runes</span><div class="pb-runes">${runeImg(sel[0], true)}<span class="pb-small">${sel.slice(1).map((p) => runeImg(p)).join('')}</span></div></div>`);
  }
  const sp = r.spells?.[0]?.spells;
  if (sp?.length) cols.push(`<div class="pb-col"><span class="lbl">Spells</span><div class="pb-items">${sp.map((s) => `<img class="spell" src="${esc(s.icon)}" alt="${esc(s.name)}" title="${esc(s.name)}">`).join('')}</div></div>`);
  const b = x.build;
  if (b?.start) cols.push(`<div class="pb-col"><span class="lbl">Start</span><div class="pb-items">${b.start.items.map(item).join('')}</div></div>`);
  // Deeper Item Thinking gegen die echten Gegner: ersetzt im Modus "Deeper" die Core-Spalte
  const d = v.deepMatch && v.deepMatch.champId === r.champ.id ? v.deepMatch : null;
  const deepOn = d && ['ok', 'loading'].includes(d.state);
  const deeper = deepOn && ui.buildMode === 'deeper';
  DEEP_NOTES.clear();
  if (d?.state === 'ok') for (const row of d.rows) { DEEP_NOTES.set(row.a.icon, row.tips.a); DEEP_NOTES.set(row.b.icon, row.tips.b); }
  if (deeper) { /* Core steht unten als Deeper-Zeilen */ }
  else if (b?.core) cols.push(`<div class="pb-col"><span class="lbl">Core</span><div class="pb-items">${b.core.items.map((it, i) => `${i ? '<span class="arrow">›</span>' : ''}${item(it, i)}`).join('')}</div></div>`);
  else if (source === 'pro' && r.popularItems?.length) cols.push(`<div class="pb-col"><span class="lbl">Popular items</span><div class="pb-items">${r.popularItems.slice(0, 5).map(item).join('')}</div></div>`);
  const sk = v.skills;
  if (sk?.priority?.length) {
    for (const s of sk.spells || []) if (s.icon && s.tip) addTip(s.icon, { kind: `Ability · ${s.key}`, name: s.name, ...s.tip });
    cols.push(`<div class="pb-col"><span class="lbl">Skills</span><div class="pb-items pb-skills">${sk.priority.map((p, i) => `${i ? '<span class="arrow">›</span>' : ''}${p.icon ? `<img src="${esc(p.icon)}" alt="${esc(p.key)}" title="${esc(p.key)}: ${esc(p.name)}"><b>${esc(p.key)}</b>` : `<b>${esc(p.key)}</b>`}`).join('')}</div></div>`);
  }
  if (!cols.length) return '';
  const meta = source === 'pro' ? 'pro players' : `${esc(x.label)} · ${num(x.wr)}% win rate`;
  const toggle = deepOn ? `<span class="pb-mode" title="Meta: most built items. Deeper: item maths against this enemy team.">${['meta', 'deeper'].map((m) => `<button class="press ${ui.buildMode === m ? 'on' : ''}" data-pb-mode="${m}">${m === 'meta' ? 'Meta' : 'Deeper'}</button>`).join('')}</span>` : '';
  return `<div class="plan-build">
      <div class="pb-head"><b>Your build</b><span class="muted small">${esc(r.champ.name)} · ${meta}</span>
        <span class="pb-tools">${toggle}${x.page && !v.inGame ? `<button class="mini-btn press" data-plan-import title="Imports the rune page (and summoner spells) shown on the right">Import runes</button>` : ''}</span></div>
      <div class="pb-grid">${cols.join('')}</div>
      ${deeper ? deepRowsHtml(d) : ''}
    </div>`;
}

// ---------- Arena: kompakte Build-Karte (Augments, Prismatic-Items, Kern-Build, Skills, Partner) ----------
const ARENA_TIERS = [['silver', 'Silver'], ['gold', 'Gold'], ['prismatic', 'Prismatic']];
// Fähigkeiten: Priorität mit Icons und Raster Level 1–18 (Champion-Seite für Summoner's Rift und Arena)
// sk: { priority: [Fähigkeit], priorityWr, priorityN, order: ['Q', …], orderWr, orderN, spells: [Q, W, E, R] }
function skillGridHtml(sk) {
  const levels = sk.order.slice(0, 18);
  const prioStats = sk.priorityWr != null ? `<span class="muted small" style="margin-left:auto">Priority · ${num(sk.priorityWr)}% · ${int(sk.priorityN)} games</span>` : '';
  return `<div class="prio">${sk.priority.map((p, i) => `${i ? '<span class="gt">›</span>' : ''}${p.icon ? `<img src="${esc(p.icon)}" title="${esc(p.key)}: ${esc(p.name)}" alt="">` : `<b>${esc(p.key)}</b>`}`).join('')}
      ${prioStats}</div>
    <div class="skill-grid"><span></span>${Array.from({ length: 18 }, (_, i) => `<span class="lv">${i + 1}</span>`).join('')}
      ${sk.spells.map((sp) => `<span class="k">${sp.icon ? `<img src="${esc(sp.icon)}" title="${esc(sp.key)}: ${esc(sp.name)}" alt="">` : `<b>${sp.key}</b>`}</span>${Array.from({ length: 18 }, (_, i) => `<span class="c ${levels[i] === sp.key ? 'on' : ''}" style="--i:${i}">${levels[i] === sp.key ? sp.key : ''}</span>`).join('')}`).join('')}</div>
    ${sk.orderWr != null ? `<div class="muted small" style="margin-top:8px">Most common order: ${num(sk.orderWr)}% win rate in ${int(sk.orderN)} games</div>` : ''}`;
}

// Arena-Fähigkeiten im selben Format wie auf der Summoner's-Rift-Seite (Icons aus Data Dragon, falls geladen)
function arenaSkills(a) {
  const spell = (k) => a.abilities?.find((s) => s.key === k) || { key: k, name: k, icon: null };
  for (const s of a.abilities || []) if (s.icon && s.tip) addTip(s.icon, { kind: `Ability · ${s.key}`, name: s.name, ...s.tip });
  return { ...a.skills, priority: a.skills.priority.map(spell), spells: ['Q', 'W', 'E', 'R'].map(spell) };
}

function arenaHtml(a) {
  if (!a) return '<div class="empty-state"><strong>No champion yet</strong>Hover or pick a champion to see its Arena build.</div>';
  const head = `<div class="panel-head"><h2>Arena build</h2><span class="dt-badge">All regions</span></div>`;
  if (a.state === 'loading') return `${head}<div class="skeleton"></div><div class="skeleton"></div>`;
  if (a.state !== 'ok') return `${head}<p class="muted small">No Arena data for ${esc(a.champ?.name || 'this champion')} right now.</p>`;
  const s = a.summary;
  const pct = (x) => `${num(x)}%`;
  const row = (x, kind) => {
    if (x.icon) addTip(x.icon, kind === 'aug' ? { kind: `Augment · ${x.rarity}`, name: x.name, text: esc(x.desc || '') } : { kind: 'Item', name: x.name, ...(x.tip || {}) });
    return `<div class="ar-row"><img src="${esc(x.icon || '')}" alt=""><span class="ar-n">${esc(x.name)}</span><span class="ar-wr">${pct(x.winRate)}</span><span class="ar-g">${int(x.games)}</span></div>`;
  };
  const tiers = ARENA_TIERS.map(([k, label]) => `<div class="ar-tier ${k}"><div class="ar-h">${label}</div>${a.augments[k].length ? a.augments[k].map((x) => row(x, 'aug')).join('') : '<div class="muted small">Not enough games</div>'}</div>`).join('');
  const item = (x) => { if (x.icon) addTip(x.icon, { kind: 'Item', name: x.name, ...(x.tip || {}) }); return `<img class="item" src="${esc(x.icon || '')}" alt="${esc(x.name)}">`; };
  const core = a.core ? `<div class="pb-items">${a.core.items.map((x, i) => `${i ? '<span class="arrow">›</span>' : ''}${item(x)}`).join('')}${a.boots ? `<span class="arrow">+</span>${item(a.boots)}` : ''}</div><div class="muted small">${pct(a.core.winRate)} win rate · ${int(a.core.games)} games</div>` : '<div class="muted small">No core build yet.</div>';
  const skills = a.skills.priority.length ? skillGridHtml(arenaSkills(a)) : '';
  const partnerList = [...a.partners, ...a.synergies.filter((x) => !a.partners.some((p) => p.champ.id === x.champ.id))].slice(0, 4);
  const partners = partnerList.length ? partnerList.map((p) => `<span class="ar-partner ${p.teammate ? 'mate' : ''}" title="${esc(p.champ.name)}: ${pct(p.winRate)} win rate in ${int(p.games)} games${p.teammate ? ' (your teammate)' : ''}"><img src="${esc(p.champ.icon)}" alt="">${pct(p.winRate)}</span>`).join('') : '<span class="muted small">No partner data.</span>';
  return `${head}
    <div class="ar-stats">
      <div class="stat"><div class="k">Avg. place</div><div class="v">${num(s.avgPlace, 2)}</div></div>
      <div class="stat"><div class="k">1st place</div><div class="v">${pct(s.firstRate)}</div></div>
      <div class="stat"><div class="k">Win rate</div><div class="v">${pct(s.winRate)}</div></div>
      <div class="stat"><div class="k">Games</div><div class="v">${int(s.games)}</div></div>
    </div>
    ${skills ? `<div class="ar-sec">Abilities</div>${skills}` : ''}
    <div class="ar-sec">Best augments <span class="muted small">win rate · games</span></div>
    <div class="ar-tiers">${tiers}</div>
    <div class="ar-bottom">
      <div><div class="ar-sec">Prismatic items</div>
        <div class="ar-tier">${a.prismatic.length ? a.prismatic.map((x) => row(x, 'item')).join('') : '<div class="muted small">Not enough games</div>'}</div></div>
      <div><div class="ar-sec">Core build</div>${core}</div>
      <div><div class="ar-sec">Good partners</div><div class="ar-partners">${partners}</div></div>
    </div>
    <p class="footnote">Sorted by win rate, only with at least ${int(a.minGames)} games. All regions.</p>`;
}

// Jungle: Gank-Bewertung pro Lane (ganks.js) – Urteil, Icons der wichtigen Fähigkeiten, ein Satz mit dem Warum
const GANK_LABEL = { good: 'worth it', okay: 'okay', skip: 'rather not', unknown: 'unknown' };
function ganksHtml(g) {
  if (!g) return '';
  if (g.state === 'loading') return '<div class="block ganks"><h3>Ganks</h3><div class="skeleton"></div></div>';
  if (g.state !== 'ok' || !g.rows?.length) return '';
  const rows = g.rows.map((r) => {
    for (const i of r.icons) if (i.icon && i.tip) addTip(i.icon, { kind: `Ability · ${i.key}`, name: i.name, ...i.tip });
    return `<div class="gank-row ${r.verdict}"><span class="gank-pos">${esc(POS_SHORT[r.pos] || r.pos)}</span><span class="gank-v">${GANK_LABEL[r.verdict]}</span>
      <span class="lane-ic">${r.icons.slice(0, 4).map((i) => `<img src="${esc(i.icon)}" alt="${esc(i.key)}">`).join('')}</span><span class="gank-t">${esc(r.text)}</span></div>`;
  }).join('');
  return `<div class="block ganks"><h3>Ganks</h3>${rows}</div>`;
}

function renderPlan(v) {
  const el = $('plan');
  const plan = v.plan || { analysis: { state: 'none' }, laneOverview: [] };
  const a = plan.analysis;
  const lanes = `<div class="block"><h3>Lanes – who is strong early?</h3><div class="lanes">${laneRows(plan.laneOverview, v.position)}</div>
    ${v.position === 'jungle' ? '<p class="footnote">As jungler: ganks pay off where your lane is strong early. Where it is weak early, expect enemy ganks.</p>' : ''}</div>`;

  if (a.state === 'none') return paint(el, `<div class="empty-state"><strong>No champion yet</strong>Hover or pick a champion to build your game plan.</div>`);
  const pb = planBuildHtml(v);
  if (a.state === 'no-opponent') return paint(el, `${pb}${ganksHtml(a.ganks)}<div class="empty-state"><strong>Lane opponent unknown</strong>The game plan for ${esc(a.me.name)} appears once your opponent in ${esc(v.positionName || 'your lane')} is known. You can also set it yourself: hover an enemy and click "vs me?".</div>${lanes}`);
  if (a.state === 'loading') return paint(el, `${pb}${ganksHtml(a.ganks)}<div class="skeleton"></div><div class="skeleton"></div>${lanes}`);
  if (a.state === 'no-data') return paint(el, `${pb}${ganksHtml(a.ganks)}<div class="empty-state"><strong>Not enough games</strong>${esc(a.me.name)} vs ${esc(a.opp.name)} was only played ${int(a.games)} times in ${esc(v.data.tier)} this patch. That is not enough for a reliable game plan.</div>${lanes}`);

  const o = a.overall;
  const objectives = [a.objectives.firstBlood, a.objectives.firstTower].filter(Boolean)
    .map((x) => `<span class="chip ${x.sure === 'offen' ? '' : x.side}" title="Win rate when secured: ${num(x.winWith)}%">${esc(x.label)}: ${num(x.rate)}%</span>`).join('');
  const icon = { pos: '+', neg: '−', even: '·' };

  paint(el, `<div class="plan">
    ${pb}
    ${ganksHtml(a.ganks)}
    <div class="vs-hero">
      <div class="side">${portrait(a.me, 72)}<span>${esc(a.me.name)}</span></div>
      <div class="vs-mid">
        <div class="big ${o.sure === 'offen' ? '' : o.side}"><span data-count="${o.wr}" data-ckey="plan-${a.me.id}-${a.opp.id}">${num(o.wr)}</span>%</div>
        <div class="sub">Win rate in ${int(o.n)} games · ${SURE[o.sure]}</div>
        <div class="headline">${esc(a.headline)}</div>
      </div>
      <div class="side">${portrait(a.opp, 72)}<span class="muted">${esc(a.opp.name)}</span></div>
    </div>

    <div class="phases">${a.phases.map((p, i) => phaseTile(p, i, a.early)).join('')}</div>

    ${a.reasons.length ? `<div class="block"><h3>Why</h3>${a.reasons.map((r) => `<div class="reason"><span class="ic ${r.side}">${icon[r.side]}</span><span>${esc(r.text)}</span></div>`).join('')}</div>` : ''}

    <div class="block"><h3>How to play it</h3><div class="steps">
      ${a.plan.map((s) => `<div class="step ${s.side}"><span class="node"></span>
        <div class="st">${esc(s.title)} <small>${esc(s.range)} · ${SIDE_WORD[s.side]}</small></div>
        <ul>${s.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')}
    </div>${objectives ? `<div style="margin-top:12px">${objectives}</div>` : ''}</div>

    ${lanes}
    <p class="footnote">Early = games that end before 20 minutes, together with first blood and first tower. Whoever wins short games is almost always ahead early. "open" means: with this many games the difference cannot be told apart from chance.</p>
  </div>`);
}

// ---------- Spieler ----------

const POS_LONG = { top: 'Top', jungle: 'Jungle', middle: 'Mid', bottom: 'Bot', utility: 'Support' };

function proLine(pro) {
  const bits = [pro.team ? `${pro.team.former ? 'ex ' : ''}${pro.team.tag || pro.team.name}` : null, pro.position, pro.rank].filter(Boolean);
  return bits.join(' · ');
}

function playerCard(p, i) {
  const cls = ['pcard', p.isMe && 'me', p.pro?.name && 'pro'].filter(Boolean).join(' ');
  const name = p.riotId ? esc(p.riotId) : 'Hidden player';
  const head = `<div class="pc-top">${portrait(p.champ, 44)}
    <div class="pc-id"><div class="pc-name">${name}${p.isMe ? ' <small>(you)</small>' : ''}${p.pro?.name ? `<span class="pro-badge" title="${esc(proLine(p.pro))}">PRO</span>` : ''}</div>
      <div class="pc-sub">${[p.champ?.name, p.pos ? POS_LONG[p.pos] : null, p.level ? `level ${p.level}` : null].filter(Boolean).map(esc).join(' · ')}</div></div>`;
  if (p.state === 'loading') return `<div class="${cls}" style="--i:${i}">${head}<span class="pc-rank muted">loading …</span></div></div>`;
  if (p.state !== 'ok') return `<div class="${cls}" style="--i:${i}">${head}<span class="pc-rank muted">no data</span></div></div>`;
  const r = p.rank || {};
  const h = p.history;
  const rankHtml = r.current
    ? `<span class="pc-rank">${esc(r.current.label)}<small>${r.current.wr != null ? `${num(r.current.wr)}% · ${r.current.wins}W ${r.current.losses}L` : `${r.current.wins}W · losses hidden`}</small></span>`
    : '<span class="pc-rank muted">Unranked<small>Solo/Duo</small></span>';
  const tags = [];
  if (p.pro?.name) tags.push(`<span class="chip warn">${esc(p.pro.name)}${proLine(p.pro) ? ` · ${esc(proLine(p.pro))}` : ''}</span>`);
  for (const t of p.tags || []) tags.push(`<span class="chip ${t.tone}">${esc(t.text)}</span>`);
  if (r.peak) tags.push(`<span class="chip ${r.peak.allTime ? 'warn' : ''}" title="Highest rank, ${esc(r.peak.when)}">${r.peak.allTime ? 'All-time peak' : 'Peak'} ${esc(r.peak.label)}</span>`);
  if (h && (h.today.wins || h.today.losses)) tags.push(`<span class="chip ${h.today.wins > h.today.losses ? 'good' : h.today.wins < h.today.losses ? 'neg' : ''}">Today ${h.today.wins}W ${h.today.losses}L</span>`);
  if (h?.solo?.games) tags.push(`<span class="chip" title="Ranked Solo/Duo games in the recent match history">Solo/Duo last ${h.solo.games}: ${h.solo.wr}% (${h.solo.wins}W ${h.solo.games - h.solo.wins}L)</span>`);
  else if (h?.games) tags.push(`<span class="chip" title="No Ranked Solo/Duo in the recent match history: all Summoner's Rift games">Last ${h.games} SR: ${h.wr}% (${h.wins}W ${h.games - h.wins}L)</span>`);
  if (p.historyFailed) tags.push('<span class="chip" title="The League client did not answer in time. Retrying every 15 seconds.">Match history loading …</span>');
  else if (p.historyHidden) tags.push('<span class="chip">No match history</span>');
  if (p.champ && h?.onChamp) tags.push(`<span class="chip" title="Games on this champion in the last ${h.games} games, and mastery">${esc(p.champ.name)}: ${h.onChamp.games} games${p.mastery ? ` · M${p.mastery.level} ${p.mastery.points >= 1000 ? `${Math.round(p.mastery.points / 1000)}k` : p.mastery.points}` : ''}</span>`);
  const mains = h?.mains?.length
    ? `<div class="pc-mains"><span>Mains</span>${h.mains.map((m) => `<span class="m" title="${esc(m.champ.name)}: ${m.games} games, ${m.wr}% win rate">${portrait(m.champ, 22)}${m.games} · ${m.wr}%</span>`).join('')}</div>`
    : '';
  return `<div class="${cls} link" style="--i:${i}" data-puuid="${esc(p.puuid || '')}" data-label="${esc(p.riotId || '')}" title="Open profile">${head}${rankHtml}</div><div class="pc-tags">${tags.join('')}</div>${mains}</div>`;
}

function renderPlayers(v) {
  const pl = v.players;
  if (!pl) return paint($('players'), '<div class="pl-note">Player data is not available.</div>');
  const enemyHtml = pl.enemies.length
    ? pl.enemies.map(playerCard).join('')
    : `<div class="pl-note">${pl.inGame ? 'Enemy players are not known yet.' : 'Ranked champ select is anonymous. Enemy players appear here as soon as the game starts.'}</div>`;
  const allyNote = pl.hiddenAllies ? `<div class="pl-note">${pl.hiddenAllies} teammate${pl.hiddenAllies > 1 ? 's are' : ' is'} hidden in champ select. They appear once the game starts.</div>` : '';
  paint($('players'), `<div class="pl-cols">
      <div><h3>Your team</h3><div class="pl-list">${pl.allies.map(playerCard).join('')}${allyNote}</div></div>
      <div><h3>Enemies</h3><div class="pl-list">${enemyHtml}</div></div>
    </div>
    <p class="footnote">From the League client (same data as player profiles): Solo/Duo rank and peak, last ${50} games, mastery. Pro players via lolpros.gg (mainly EU servers), matched by exact Riot ID.</p>`);

  const banner = (pl.pros || []).map((pro) => `<div class="pro-banner"><span class="star">★</span>
      <span>${pro.isMe ? 'You are listed on lolpros' : `Pro player in your game${pro.side === 'enemy' ? ' (enemy)' : ' (your team)'}`}: <b>${esc(pro.name)}</b>${proLine(pro) ? ` · ${esc(proLine(pro))}` : ''}${pro.champ ? ` · ${esc(pro.champ.name)}` : ''}</span>
      <a href="${esc(pro.url)}" target="_blank" rel="noreferrer">Open on lolpros</a></div>`).join('');
  paint($('pro-banner'), banner);
}

// ---------- Tabs ----------

function currentTab(v) {
  const auto = v.inGame ? (v.playersFirst ? 'players' : 'plan') : v.myAction === 'ban' ? 'bans' : v.myAction === 'pick' ? 'picks' : v.myLocked || v.phase === 'FINALIZATION' ? 'plan' : 'picks';
  const key = `${v.inGame}|${v.playersFirst}|${v.myAction}|${v.myLocked}|${v.phase === 'FINALIZATION'}`;
  if (key !== ui.autoKey) { ui.autoKey = key; ui.tab = 'auto'; }
  return ui.tab === 'auto' ? auto : ui.tab;
}

function applyTab(tab) {
  const seg = $('tabs');
  let changed = false;
  for (const b of seg.querySelectorAll('button')) {
    const on = b.dataset.tab === tab;
    if (b.classList.contains('active') !== on) changed = true;
    b.classList.toggle('active', on);
  }
  for (const p of document.querySelectorAll('.pane')) p.classList.toggle('active', p.dataset.pane === tab);
  if (changed || !seg.style.getPropertyValue('--w')) syncThumb(seg);
}

$('tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('button')?.dataset.tab;
  if (!tab) return;
  ui.tab = tab;
  applyTab(tab); // alle Tabs sind schon gezeichnet: Umschalten ist sofort
});

// ---------- Runen und Build ----------

const SOURCES = [
  { id: 'stats', label: 'Stats' },
  { id: 'otp', label: 'One-Tricks' },
  { id: 'pro', label: 'Pros' },
];
const item = (it, i = 0) => (it ? `<img class="item" style="--i:${i}" src="${esc(it.icon)}" alt="${esc(it.name)}" title="${esc(it.name)}">` : '');

function buildHtml(b) {
  if (!b) return '';
  const rows = [];
  if (b.start) rows.push(`<div class="build-row"><span class="lbl">Start</span><div class="items">${b.start.items.map(item).join('')}</div><span class="meta">${num(b.start.wr)}% · ${int(b.start.n)}</span></div>`);
  if (b.core) rows.push(`<div class="build-row"><span class="lbl">Core</span><div class="items">${b.core.items.map((x, i) => `${i ? '<span class="arrow">›</span>' : ''}${item(x, i)}`).join('')}</div><span class="meta">${num(b.core.wr)}% · ${int(b.core.n)}</span></div>`);
  for (const o of b.options) {
    rows.push(`<div class="opt-slot"><span class="lbl">Item ${o.slot}</span><div class="opt-group">${o.items.map((x, i) => `<span class="opt" title="${esc(x.name)}: ${num(x.wr)}% in ${int(x.n)} games">${item(x, i)}${num(x.wr, 0)}%</span>`).join('')}</div></div>`);
  }
  return rows.length ? `<div class="build"><h3>Build</h3>${rows.join('')}</div>` : '';
}

function treeHtml(t) {
  let order = 0;
  const runeImg = (p) => `<img class="rune ${p.selected ? 'on' : ''}" ${p.selected ? `style="--i:${order++}"` : ''} src="${esc(p.icon)}" alt="${esc(p.name)}" title="${esc(p.name)}${p.desc ? ` – ${esc(p.desc)}` : ''}">`;
  const runeRow = (row, cls = '') => `<div class="rune-row ${cls}">${row.map(runeImg).join('')}</div>`;
  const sel = [...t.primary.rows, ...t.secondary.rows].map((row) => row.filter((p) => p.selected)).flat();
  const shardSel = t.shards.map((s) => s.perks.find((p) => p.selected));
  return `<div class="tree">
      <div>
        <div class="path-head"><img src="${esc(t.primary.icon)}" alt=""><div><small>Primary</small>${esc(t.primary.name)}</div></div>
        ${t.primary.rows.map((row, i) => runeRow(row, i === 0 ? 'keystone' : '')).join('')}
      </div>
      <div>
        <div class="path-head"><img src="${esc(t.secondary.icon)}" alt=""><div><small>Secondary</small>${esc(t.secondary.name)}</div></div>
        ${t.secondary.rows.map((row) => runeRow(row)).join('')}
        <div class="shards">${t.shards.map((s) => runeRow(s.perks)).join('')}</div>
      </div>
    </div>
    <div class="picked"><b>${esc(sel[0].name)}</b> · ${sel.slice(1).map((p) => esc(p.name)).join(' · ')}<br>Shards: ${shardSel.map((p) => esc(p.name)).join(' · ')}</div>`;
}

function proGames(r) {
  const ago = (at) => (at ? relTime(at) : '');
  return `<div class="pro-games"><h3>Recent pro games</h3>${r.matches.map((m) => `<div class="game">
      <span class="res ${m.win ? 'w' : ''}"></span>
      <div>
        <div class="who"><b>${esc(m.pro)}</b><span class="team">${esc([m.team, m.league].filter(Boolean).join(' · '))}</span></div>
        <div class="line2">
          ${m.keystone ? `<img class="mini" src="${esc(m.keystone.icon)}" title="${esc(m.keystone.name)}" alt="">` : ''}
          ${m.secondary ? `<img class="mini" src="${esc(m.secondary.icon)}" title="${esc(m.secondary.name)}" alt="">` : ''}
          ${m.spells.map((sp) => `<img class="spell" src="${esc(sp.icon)}" title="${esc(sp.name)}" alt="">`).join('')}
          ${m.items.slice(0, 6).map((x) => item(x)).join('')}
        </div>
      </div>
      <div class="kda">${m.k}/${m.d}/${m.a}<small>${m.vs ? `vs ${esc(m.vs.name)} · ` : ''}${esc(ago(m.at) || '')}</small></div>
    </div>`).join('')}</div>`;
}

function renderRunes(r, data, el = $('rune-panel')) {
  const source = r?.source || 'stats';
  const sourceSeg = r?.aram ? '' : `<nav class="seg sources" id="sources"><span class="thumb"></span>${SOURCES.map((s) => `<button class="press ${s.id === source ? 'active' : ''}" data-src="${s.id}">${s.label}</button>`).join('')}</nav>`;
  const head = (r) => `<div class="rune-head">${portrait(r.champ, 44)}<div class="who"><div class="n">${esc(r.champ.name)}</div>
      <div class="muted small">${esc(r.positionName || '')}${r.totalGames ? ` · ${int(r.totalGames)} games` : ''}</div></div></div>`;
  const srcText = { stats: `${r?.aram ? 'ARAM · ' : ''}${data.tier} · Patch ${data.patch} · lolalytics`, otp: `One-Tricks · Patch ${data.patch} · lolalytics`, pro: 'Pro players in solo queue · pros.lol' }[source];

  let body;
  if (!r || r.state === 'none') body = '<div class="empty-state"><strong>No champion yet</strong>Select a champion to see runes and build here.</div>';
  else if (r.state === 'loading') body = `${head(r)}<div class="skeleton" style="margin-top:14px"></div>`;
  else if (r.state !== 'ok') {
    const why = source === 'pro'
      ? `There are no recent pro games with ${esc(r.champ.name)}${r.positionName ? ` in ${esc(r.positionName)}` : ''}.`
      : `Not enough games for ${esc(r.champ.name)} in ${esc(r.positionName || 'this role')} this patch (${source === 'otp' ? 'One-Tricks' : esc(data.tier)}) for a reliable recommendation.`;
    body = `${head(r)}<div class="rune-note warn">${why}</div>`;
  } else {
    const idx = Math.min(ui.variant[`${r.aram ? 'aram' : source}-${r.champ.id}`] ?? 0, r.variants.length - 1); // ARAM merkt sich die Wahl getrennt
    const v = r.variants[idx];
    const notes = [];
    if (r.laneNote) notes.push(`<div class="rune-note warn">${esc(r.laneNote)}</div>`);
    if (data.stale && source !== 'pro') notes.push('<div class="rune-note warn">This data could not be updated and may be outdated.</div>');
    if (v.matchup) notes.push(`<div class="rune-note">Also the most played page vs ${esc(v.matchup.opponent.name)}: ${num(v.matchup.wr)}% win rate in ${int(v.matchup.games)} games.</div>`);
    if (v.matchupOnly) notes.push('<div class="rune-note">Most played in exactly this matchup. The numbers only cover games against this opponent.</div>');

    const stats = source === 'pro'
      ? `<div class="rune-stats">
          <div class="stat"><div class="k">Games</div><div class="v">${v.games} / ${r.totalGames}</div></div>
          <div class="stat"><div class="k">Share</div><div class="v">${v.share}%</div></div>
          <div class="stat"><div class="k">Wins</div><div class="v">${v.wins}</div></div>
        </div>
        <div class="pro-head">${v.players.map((p) => `<span class="chip">${esc(p)}</span>`).join('')}</div>`
      : `<div class="rune-stats">
          <div class="stat"><div class="k">Win rate</div><div class="v"><span data-count="${v.wr}" data-ckey="rwr-${source}-${r.champ.id}">${num(v.wr)}</span>%</div></div>
          <div class="stat"><div class="k">Pick rate</div><div class="v"><span data-count="${v.pickRate}" data-ckey="rpr-${source}-${r.champ.id}">${num(v.pickRate)}</span>%</div></div>
          <div class="stat"><div class="k">Games</div><div class="v">${int(v.games)}</div></div>
        </div>`;

    const proItems = source === 'pro' && r.popularItems.length
      ? `<div class="build"><h3>Most popular items${r.statsCount ? ` · last ${r.statsCount} games` : ''}</h3><div class="items">${r.popularItems.map((x, i) => `<span class="opt" title="${esc(x.name)}">${item(x, i)}${x.pct}%</span>`).join('')}</div></div>`
      : '';

    const spellSets = r.spells || [];
    const spellHtml = spellSets.length ? `<div class="spell-row"><span class="lbl">Spells</span>${spellSets.map((x, i) => `<span class="spell-set ${i === 0 ? 'top' : ''}" title="${esc(x.spells.map((sp) => sp.name).join(' + '))}">${x.spells.map((sp, j) => `<img class="spell" style="--i:${i * 2 + j}" src="${esc(sp.icon)}" alt="${esc(sp.name)}">`).join('')}<small>${x.wr != null ? `${num(x.wr)}% · ${int(x.n)}` : `${x.n} games`}</small></span>`).join('')}</div>` : '';
    // Zauber nur in der Champ Select: normal im Runen-Panel, in ARAM auf der Champion-Seite (solange die Bank zu sehen ist)
    const canSpells = ((el.id === 'rune-panel' && !ui.select?.inGame) || (r.aram && ui.champ?.bench)) && spellSets.length;
    const importHtml = v.page ? `<div class="import-row"><button class="import-btn press" data-import="${idx}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13.2h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Import runes${canSpells ? ' & spells' : ''}</span></button>${source !== 'pro' && v.build?.core?.items?.length ? `<button class="import-btn press" data-import-items="${idx}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13.2h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Import items</span></button>` : ''}<span class="import-msg" id="${el.id}-msg"></span></div>` : '';
    body = `${head(r)}
      ${importHtml}
      <nav class="seg variants" id="variants"><span class="thumb"></span>${r.variants.map((x, i) => `<button class="press ${i === idx ? 'active' : ''}" data-v="${i}" title="${esc(x.label)}">${esc(x.label)}</button>`).join('')}</nav>
      ${stats}
      ${notes.join('')}
      ${treeHtml(v.tree)}
      ${spellHtml}
      ${source === 'pro' ? proItems + proGames(r) : buildHtml(v.build)}`;
  }

  const changed = paint(el, `<div class="panel-head"><h2>Runes & build</h2></div>${sourceSeg}${body}
    <div class="rune-foot">${esc(srcText)}${r?.matchupPending ? ' · loading matchup data …' : ''}</div>`);
  if (changed) {
    for (const id of ['sources', 'variants']) {
      const seg = $(id);
      if (!seg) continue;
      const prev = el[`__${id}`];
      if (prev) { seg.classList.add('no-anim'); seg.style.setProperty('--x', prev.x); seg.style.setProperty('--w', prev.w); }
      requestAnimationFrame(() => {
        seg.classList.remove('no-anim');
        syncThumb(seg);
        el[`__${id}`] = { x: seg.style.getPropertyValue('--x'), w: seg.style.getPropertyValue('--w') };
      });
    }
  }
}

// Gilt für beide Runen-Bereiche (Champ Select und Champion-Seite).
document.addEventListener('click', (e) => {
  const host = e.target.closest('.rune-host');
  if (!host) return;
  const key = host.id === 'cp-runes' ? 'champ' : 'select';
  const view = ui[key];
  if (!view) return;
  const src = e.target.closest('button[data-src]');
  if (src) {
    const id = src.dataset.src;
    ui[key] = { ...view, runeSource: id, runes: { ...view.runes, source: id, state: view.runes?.champ ? 'loading' : 'none' } };
    renderRunes(ui[key].runes, ui[key].data, host); // sofort umschalten, Daten folgen
    api.setRuneSource(id);
    return;
  }
  const impItems = e.target.closest('button[data-import-items]');
  if (impItems && view.runes?.variants) {
    const r = view.runes;
    const variant = r.variants[Number(impItems.dataset.importItems)] || r.variants[0];
    const msg = $(`${host.id}-msg`);
    if (impItems.classList.contains('busy')) return; // kein Doppel-Import
    impItems.classList.add('busy');
    api.importItems({ champId: r.champ.id, champName: r.champ.name, posName: r.positionName || null, build: variant.build, map: r.aram ? 'aram' : 'sr' }).then((res) => {
      impItems.classList.remove('busy');
      impItems.classList.toggle('done', res.ok);
      if (msg) { msg.textContent = res.message; msg.className = `import-msg show ${res.ok ? 'ok' : 'err'}`; }
      setTimeout(() => { impItems.classList.remove('done'); msg?.classList.remove('show'); }, 3500);
    });
    return;
  }
  const imp = e.target.closest('button[data-import]');
  if (imp && view.runes?.variants) {
    const r = view.runes;
    const variant = r.variants[Number(imp.dataset.import)] || r.variants[0];
    const withSpells = ((key === 'select' && !view.inGame) || (r.aram && view.bench)) && r.spells?.length;
    const msg = $(`${host.id}-msg`);
    imp.classList.add('busy');
    api.importRunes({ champName: r.champ.name, page: variant.page, spells: withSpells ? r.spells[0].ids : null }).then((res) => {
      imp.classList.remove('busy');
      imp.classList.toggle('done', res.ok);
      if (msg) { msg.textContent = res.message; msg.className = `import-msg show ${res.ok ? 'ok' : 'err'}`; }
      setTimeout(() => { imp.classList.remove('done'); msg?.classList.remove('show'); }, 3500);
    });
    return;
  }
  const b = e.target.closest('button[data-v]');
  if (!b || !view.runes?.champ) return;
  ui.variant[`${view.runes.aram ? 'aram' : view.runes.source || 'stats'}-${view.runes.champ.id}`] = Number(b.dataset.v);
  renderRunes(view.runes, view.data, host);
  if (key === 'select' && ui.select) renderPlan(ui.select); // Build-Zeile im Spielplan folgt der Variante
});

// ---------- Champion-Seite ----------

function openChampion(id, pos, mode) {
  ui.champOpen = true;
  ui.champId = Number(id);
  show(ui.base || 'idle');
  $('view-champ').scrollTop = 0;
  document.querySelector('.cp-main').scrollTop = 0;
  api.openChampion(Number(id), pos || null, mode || ui.champMode || 'rift');
}

function closeChampion() {
  ui.champOpen = false;
  ui.champ = null;
  api.closeChampion();
  show(ui.base || 'idle');
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-champ]');
  if (!el || el.closest('.results')) return;
  e.stopPropagation();
  // Porträt in einer Zeile: Lane und Modus stehen an der Zeile (gleicher Champion), nicht am Bild
  const row = el.parentElement?.closest(`[data-champ="${el.dataset.champ}"]`);
  openChampion(el.dataset.champ, el.dataset.pos || row?.dataset.pos || null, el.dataset.mode || row?.dataset.mode);
}, true);

// ---------- Deeper Item Thinking (Champion-Seite) ----------
// Zwei Items eines Build-Schritts rechnerisch vergleichen: Szenario-Karten, Kill-Schwellen, Gold, "Wins when".

const DT_SHORT = {
  poke: 'Poke', instance_r: 'Ultimate alone', combo_1t: 'Full combo', rot1_2t: '1 rotation · 2 targets',
  rot3_2t_break0: '3 rotations · no break', rot3_2t_break6: '3 rotations · 6 s breaks', rot3_2t_break12: '3 rotations · 12 s breaks',
  rot1_4t: '1 rotation · 4 targets', rot2_4t: '2 rotations · 4 targets',
};
let deepView = null;

function dtItem(o, side) {
  if (!o) return '';
  return `<span class="dt-item ${side}">${o.icon ? `<img src="${esc(o.icon)}" alt="">` : ''}<span><b>${esc(o.name)}</b><small>${o.gold ? `${int(o.gold)} gold` : ''}${o.minute ? ` · ~min ${Math.round(o.minute)}` : ''}</small></span></span>`;
}

function renderDeep(d) {
  deepView = d;
  const el = $('cp-deep');
  const head = '<div class="panel-head"><h2>Deeper Item Thinking</h2><span class="dt-badge" title="Damage calculated from game data in fight scenarios, not from win rates">calculated</span></div>';
  // Nur für modellierte Champions: sonst fällt das ganze Widget weg (kein "kommt später"-Hinweis)
  const off = !d || d.state === 'unsupported';
  el.closest('.widget')?.classList.toggle('hidden', off);
  if (off) return paint(el, '');
  if (d.state === 'no-options') return paint(el, `${head}<p class="muted small">No item choice with enough games in this lane to compare.</p>`);
  if (d.state === 'error') return paint(el, `${head}<p class="muted small">Could not calculate this comparison. (${esc(d.message || '')})</p>`);
  const slot = d.slots?.find((s) => s.index === d.selection?.slot);
  const controls = d.slots ? `<div class="dt-controls">
      <nav class="seg" id="dt-slots"><span class="thumb"></span>${d.slots.map((s) => `<button class="press ${s.index === d.selection.slot ? 'active' : ''}" data-dt-slot="${s.index}">${esc(s.label)}</button>`).join('')}</nav>
      <span class="dt-levels"><span class="muted small">Level</span>${d.levels.map((lv) => `<button class="press ${lv === d.selection.level ? 'on' : ''}" data-dt-level="${lv}">${lv}</button>`).join('')}</span>
    </div>` : '';
  if (d.state === 'loading') return paint(el, `${head}${controls}<div class="skeleton"></div><p class="muted small">Loading game data for this patch …</p>`);
  if (d.state !== 'ok') return paint(el, `${head}${controls}<p class="muted small">Game data for this comparison is not available right now.</p>`);

  const r = d.result;
  const ex = d.explanation;
  const opt = (id) => slot.options.find((o) => o.id === id);
  const A = opt(d.selection.a);
  const B = opt(d.selection.b);
  const others = slot.options.filter((o) => o.id !== A.id && o.id !== B.id);
  const pick = `<div class="dt-pick">${dtItem(A, 'a')}<button class="dt-swap press" data-dt-swap title="Swap">⇄</button>${dtItem(B, 'b')}
      ${others.length ? `<span class="dt-others"><span class="muted small">compare with</span>${others.map((o) => `<button class="press" data-dt-b="${o.id}" title="${esc(o.name)}">${o.icon ? `<img src="${esc(o.icon)}" alt="">` : esc(o.name)}</button>`).join('')}</span>` : ''}</div>`;
  // AD-Champions: Rüstung statt Magieresistenz anzeigen
  const resOf = (x) => (r.damageProfile === 'physical' ? `${x.armor} armor` : `${x.mr} MR`);
  const cards = r.scenarios.map((s, i) => {
    const max = Math.max(s.damage.a, s.damage.b, 1);
    const killMark = (k) => (k ? '<span class="dt-kill" title="Kills the target">✓</span>' : '');
    return `<div class="dt-card ${s.winner === 'tie' ? 'tie' : `win-${s.winner}`}" style="--i:${i}" title="${esc(s.label)}${s.target?.hp ? ` · target ${s.target.hp} HP, ${resOf(s.target)}` : ` · training dummy, ${resOf(s.target)}`}">
      <div class="dt-top"><div class="dt-l">${esc(DT_SHORT[s.key] || s.label)}</div><div class="dt-w">${s.winner === 'tie' ? 'even' : `+${num(s.damage.diffPct, s.damage.diffPct >= 10 ? 0 : 1)}%`}</div></div>
      <div class="dt-bars"><i class="a" data-w="${((s.damage.a / max) * 100).toFixed(1)}"></i><i class="b" data-w="${((s.damage.b / max) * 100).toFixed(1)}"></i></div>
      <div class="dt-n"><b class="a">${int(s.damage.a)}${s.kill ? killMark(s.kill.a) : ''}</b><b class="b">${int(s.damage.b)}${s.kill ? killMark(s.kill.b) : ''}</b></div>
    </div>`;
  }).join('');
  const bp = r.breakpoints.map((b) => `<span class="dt-bp ${b.comboKillsA && b.comboKillsB ? 'both' : b.comboKillsA || b.comboKillsB ? 'one' : 'none'}" title="${esc(ex.breakpoints.find((x) => x.profile === b.profile)?.text || '')}">
      <b>${esc(b.label)}</b><small>${int(b.hp)} HP · ${resOf(b)}</small>
      <span class="dt-ks"><i class="a ${b.comboKillsA ? 'on' : ''}">${b.comboKillsA ? '✓' : '✗'}</i><i class="b ${b.comboKillsB ? 'on' : ''}">${b.comboKillsB ? '✓' : '✗'}</i></span></span>`).join('');
  const wins = (side, list) => `<div class="dt-win ${side}"><div class="dt-wh">${esc(side === 'a' ? A.name : B.name)} wins when …</div>${list.length ? list.map((t) => `<div>${esc(t)}</div>`).join('') : '<div class="muted">no scenario here</div>'}</div>`;
  const runes = d.runes
    ? [d.runes.keystoneInfo ? d.runes.keystoneInfo.name : null, d.runes.shards ? `${d.runes.shards}× Adaptive Force` : null, d.runes.secondary?.length ? 'Scorch' : null].filter(Boolean).join(', ')
    : '';
  const before = d.baseItemsInfo?.length ? `items before: ${d.baseItemsInfo.map((x) => x.name).join(', ')}` : 'no items before';
  paint($('cp-deep'), `${head}${controls}${pick}
    <div class="dt-head">${esc(ex.headline)}</div>
    <div class="dt-grid">${cards}</div>
    <div class="dt-sec">Kill thresholds · full combo</div>
    <div class="dt-bps">${bp}</div>
    ${ex.gold.length ? `<div class="dt-gold">${ex.gold.map((g) => `<span>${esc(g)}</span>`).join('')}</div>` : ''}
    <div class="dt-wins">${wins('a', ex.winsWhen.a)}${wins('b', ex.winsWhen.b)}</div>
    ${ex.warnings.length ? `<div class="dt-warn">${ex.warnings.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}
    <p class="footnote">Level ${d.selection.level}, ${esc(before)}${runes ? `, runes: ${esc(runes)}` : ''}. Patch ${esc(r.patch || '')} game data. Assumes ${esc(r.context.assumptions.join(', '))}.</p>`);
  requestAnimationFrame(() => { const sg = $('dt-slots'); if (sg) syncThumb(sg, false); });
}

$('cp-deep').addEventListener('click', (e) => {
  const d = deepView;
  if (!d?.selection) return;
  const sel = { ...d.selection };
  const slotBtn = e.target.closest('[data-dt-slot]');
  const lvBtn = e.target.closest('[data-dt-level]');
  const bBtn = e.target.closest('[data-dt-b]');
  if (slotBtn) { sel.slot = Number(slotBtn.dataset.dtSlot); delete sel.a; delete sel.b; delete sel.level; }
  else if (lvBtn) sel.level = Number(lvBtn.dataset.dtLevel);
  else if (bBtn) sel.b = Number(bBtn.dataset.dtB);
  else if (e.target.closest('[data-dt-swap]')) [sel.a, sel.b] = [sel.b, sel.a];
  else return;
  api.deepSelect(sel);
});

$('cp-back').addEventListener('click', closeChampion);
$('cp-mode').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (!b || !ui.champId) return;
  ui.champMode = ['arena', 'aram'].includes(b.dataset.mode) ? b.dataset.mode : 'rift';
  api.openChampion(ui.champId, null, ui.champMode);
});

$('cp-hero').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pool-toggle]');
  if (!b || b.disabled) return;
  const on = !b.classList.contains('on');
  b.classList.toggle('on', on);
  api.poolToggle(b.dataset.poolPos, Number(b.dataset.poolToggle), on);
});

// Build-Schritte und Grundlagen-Tipps auf- und zuklappen (direkt am Element, ohne Neuzeichnen)
document.addEventListener('click', (e) => {
  if (e.target.closest('#order-all')) {
    ui.orderAll = !ui.orderAll;
    ui.orderOpen.clear();
    document.querySelectorAll('#cp-build .order-step').forEach((el) => el.classList.toggle('open', ui.orderAll));
    e.target.closest('#order-all').textContent = ui.orderAll ? 'Collapse all' : 'Expand all';
    $('cp-build').__html = null;
    return;
  }
  const head = e.target.closest('.order-step .os-head');
  if (head) {
    const step = head.closest('.order-step');
    const key = step.dataset.step;
    const open = !step.classList.contains('open');
    step.classList.toggle('open', open);
    if (ui.orderAll && !open) { ui.orderAll = false; document.querySelectorAll('#cp-build .order-step.open').forEach((el) => ui.orderOpen.add(el.dataset.step)); }
    if (open) ui.orderOpen.add(key); else ui.orderOpen.delete(key);
    $('cp-build').__html = null;
    return;
  }
  const bh = e.target.closest('.basics-head');
  if (bh) {
    ui.basicsOpen = !ui.basicsOpen;
    bh.closest('.basics').classList.toggle('open', ui.basicsOpen);
    $('cp-tips').__html = null;
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.champOpen && document.activeElement !== $('search')) closeChampion();
});

$('cp-lanes').addEventListener('click', (e) => {
  const pos = e.target.closest('button')?.dataset.pos;
  if (!pos || !ui.champ) return;
  for (const b of $('cp-lanes').querySelectorAll('button')) b.classList.toggle('active', b.dataset.pos === pos);
  syncThumb($('cp-lanes'));
  api.openChampion(ui.champ.champ.id, pos);
});

// Suche
let champList = [];
const searchBox = $('search-box');
const searchInput = $('search');
let hl = 0;
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
let sugg = { q: '', list: [] };
let suggTimer = null;
function askSuggestions(raw) {
  clearTimeout(suggTimer);
  if (norm(raw.split('#')[0]).length < 2) { sugg = { q: raw, list: [] }; return; }
  suggTimer = setTimeout(async () => {
    const list = await api.suggestPlayers(raw).catch(() => []);
    if (searchInput.value.trim() !== raw) return; // inzwischen weitergetippt
    sugg = { q: raw, list };
    renderResults();
  }, 120);
}
function renderResults() {
  const raw = searchInput.value.trim();
  const q = norm(raw);
  const riot = /^[^#]{2,}#[^#\s]{2,5}$/.test(raw) ? raw : null;
  const champHits = q && !raw.includes('#') ? champList.filter((c) => norm(c.name).includes(q)).sort((a, b) => norm(a.name).indexOf(q) - norm(b.name).indexOf(q)).slice(0, raw.length > 2 ? 5 : 7) : [];
  const people = sugg.q && norm(raw).startsWith(norm(sugg.q.split('#')[0]).slice(0, 2)) ? sugg.list : [];
  const exact = riot && people.find((p) => p.riotId.toLowerCase() === riot.toLowerCase());
  const playerHits = people.slice(0, champHits.length ? 4 : 6).map((p) => ({ person: p }));
  const lookup = riot && !exact ? [{ player: riot }] : [];
  const hits = raw.includes('#') ? [...playerHits, ...lookup] : [...champHits, ...playerHits];
  hl = Math.min(hl, Math.max(0, hits.length - 1));
  let shownPeople = false;
  $('search-results').innerHTML = hits.length
    ? hits.map((c, i) => {
      const cls = i === hl ? 'hl' : '';
      if (c.player) return `<button class="${cls} player-hit" data-player="${esc(c.player)}"><span class="ph-ico">👤</span>Look up player <b>${esc(c.player)}</b></button>`;
      if (c.person) {
        const p = c.person;
        const [n, t] = p.riotId.split('#');
        const head = !shownPeople && champHits.length ? '<div class="res-h">Players</div>' : '';
        shownPeople = true;
        return `${head}<button class="${cls} person-hit" data-puuid="${esc(p.puuid || '')}" data-player="${esc(p.riotId)}">${p.icon ? `<img class="pi" src="${esc(p.icon)}" alt="">` : '<span class="pi"></span>'}<span class="pn">${esc(n)}<small>#${esc(t)}</small></span><span class="ps">${esc(p.note)}</span></button>`;
      }
      return `<button class="${cls}" data-id="${c.id}"><img class="portrait p-28" src="${esc(c.icon)}" alt="">${esc(c.name)}</button>`;
    }).join('')
    : raw.includes('#') ? '<div class="none">Type the full Riot ID, e.g. Name#EUW</div>' : '<div class="none">No champion or known player found. For any player type Name#Tag</div>';
  searchBox.classList.toggle('open', Boolean(q));
  return hits;
}
searchInput.addEventListener('focus', async () => { if (!champList.length) champList = await api.getChampions(); });
searchInput.addEventListener('input', () => { hl = 0; askSuggestions(searchInput.value.trim()); renderResults(); });
searchInput.addEventListener('keydown', (e) => {
  const hits = renderResults();
  if (e.key === 'ArrowDown') { hl = Math.min(hl + 1, hits.length - 1); renderResults(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { hl = Math.max(hl - 1, 0); renderResults(); e.preventDefault(); }
  if (e.key === 'Enter' && hits[hl]) {
    const h = hits[hl];
    if (h.person) pickPerson(h.person.puuid, h.person.riotId);
    else if (h.player) pickPlayer(h.player);
    else pickResult(h.id);
  }
  if (e.key === 'Escape') { searchInput.value = ''; searchBox.classList.remove('open'); searchInput.blur(); }
});
function pickResult(id) {
  searchInput.value = '';
  searchBox.classList.remove('open');
  searchInput.blur();
  openChampion(id);
}
function pickPerson(puuid, riotId) {
  if (!puuid) return pickPlayer(riotId);
  searchInput.value = '';
  searchBox.classList.remove('open');
  searchInput.blur();
  pushOverlay({ kind: 'player', puuid, label: riotId });
}
function pickPlayer(riotId) {
  searchInput.value = '';
  searchBox.classList.remove('open');
  searchInput.blur();
  pushOverlay({ kind: 'player', query: riotId });
}
$('search-results').addEventListener('mousedown', (e) => {
  const pl = e.target.closest('button[data-player]');
  if (pl) { e.preventDefault(); if (pl.dataset.puuid) pickPerson(pl.dataset.puuid, pl.dataset.player); else pickPlayer(pl.dataset.player); return; }
  const b = e.target.closest('button[data-id]');
  if (b) { e.preventDefault(); pickResult(b.dataset.id); }
});
searchInput.addEventListener('blur', () => setTimeout(() => searchBox.classList.remove('open'), 120));

// Eigenes Profil
$('btn-me').addEventListener('click', async () => {
  const me = await api.getMe();
  if (!me) return pushOverlay({ kind: 'player', query: 'My profile' }); // zeigt "Client muss laufen"
  pushOverlay({ kind: 'player', puuid: me.puuid, label: me.label });
});

// Winrate-Verlauf als Linie mit Fläche, Durchschnittslinie und Hover.
// Die SVG-Fläche wird frei gestreckt (passt sich jeder Fensterbreite an). Schrift, Punkt und Tooltip sind
// deshalb normales HTML darüber, damit nichts verzerrt wird; Linien behalten mit non-scaling-stroke ihre Dicke.
function graphSvg(g, avgWr) {
  const W = 600, H = 150, padT = 8, padB = 8;
  const vals = g.wr;
  const lo = Math.floor(Math.min(...vals, avgWr ?? 100) - 0.5);
  const hi = Math.ceil(Math.max(...vals, avgWr ?? 0) + 0.5);
  const x = (i) => (i / (vals.length - 1)) * W;
  const y = (v) => padT + (1 - (v - lo) / (hi - lo || 1)) * (H - padT - padB);
  const pct = (v) => ((y(v) / H) * 100).toFixed(2);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const ticks = [hi, (lo + hi) / 2, lo];
  const fmtDate = (d) => new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  return `<div class="cap"><span>Win rate history (${esc(g.label)}${g.exact ? '' : ', closest available group'})</span><span>${fmtDate(g.dates[0])} – ${fmtDate(g.dates[g.dates.length - 1])}</span></div>
    <div class="plot">
      <div class="ylab">${ticks.map((t) => `<span style="top:${pct(t)}%">${num(t, 1)}%</span>`).join('')}</div>
      <div class="pa" data-graph='${esc(JSON.stringify({ wr: vals, pr: g.pr, dates: g.dates, y: vals.map((v) => +pct(v)) }))}'>
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
          <defs>
            <linearGradient id="wrline" x1="0" x2="1"><stop offset="0" style="stop-color: var(--accent)"/><stop offset="1" style="stop-color: color-mix(in srgb, var(--accent) 55%, #fff)"/></linearGradient>
            <linearGradient id="wrarea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color: var(--accent)" stop-opacity="0.28"/><stop offset="1" style="stop-color: var(--accent)" stop-opacity="0"/></linearGradient>
          </defs>
          ${ticks.map((t) => `<line class="gl" vector-effect="non-scaling-stroke" x1="0" x2="${W}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}
          ${avgWr != null ? `<line class="avg" vector-effect="non-scaling-stroke" x1="0" x2="${W}" y1="${y(avgWr)}" y2="${y(avgWr)}"/>` : ''}
          <polygon class="area" points="0,${H} ${pts.join(' ')} ${W},${H}"/>
          <polyline class="line" vector-effect="non-scaling-stroke" points="${pts.join(' ')}"/>
        </svg>
        <span class="gdot"></span><div class="tip"></div>
      </div>
    </div>`;
}

document.addEventListener('mousemove', (e) => {
  const box = document.querySelector('.cp-graph');
  if (!box) return;
  const pa = e.target.closest?.('.cp-graph .pa');
  if (!pa) { box.classList.remove('hover'); return; }
  const g = JSON.parse(pa.dataset.graph);
  const r = pa.getBoundingClientRect();
  const i = Math.max(0, Math.min(g.wr.length - 1, Math.round(((e.clientX - r.left) / r.width) * (g.wr.length - 1))));
  const left = (i / (g.wr.length - 1)) * 100;
  const dot = pa.querySelector('.gdot');
  dot.style.left = `${left}%`;
  dot.style.top = `${g.y[i]}%`;
  const tip = pa.querySelector('.tip');
  tip.style.left = `${Math.min(Math.max(left, 12), 88)}%`;
  tip.style.top = `${g.y[i]}%`;
  tip.innerHTML = `${new Date(g.dates[i]).toLocaleDateString('en-US', { day: 'numeric', month: 'long' })} · <b>${num(g.wr[i])}%</b>${g.pr[i] != null ? ` · pick ${num(g.pr[i])}%` : ''}`;
  box.classList.add('hover');
});

const itemImg = (x, i = 0, cls = 'item') => `<img class="${cls}" style="--i:${i}" src="${esc(x.icon)}" alt="" title="${esc(x.name)}${x.gold ? ` · ${x.gold} Gold` : ''}">`;

function renderChampPage(v) {
  ui.champ = v;
  const c = v.champ;
  // Modus: Summoner's Rift oder Arena (eigene Karte über die ganze Breite)
  const arenaMode = v.mode === 'arena';
  const aramMode = v.mode === 'aram';
  $('view-champ').classList.toggle('arena', arenaMode);
  $('view-champ').classList.toggle('aram', aramMode);
  const modeSeg = $('cp-mode');
  for (const b of modeSeg.querySelectorAll('button')) b.classList.toggle('active', b.dataset.mode === (v.mode || 'rift'));
  renderBench(aramMode ? v.bench : null);
  requestAnimationFrame(() => syncThumb(modeSeg, false));
  if (arenaMode) {
    const as = v.arena?.state === 'ok' ? v.arena.summary : null;
    // Tier rechts im Kopf, wie in der Arena-Tierliste
    const tier = as?.grade ? `<div class="cp-tier"><span class="k">Arena tier</span><span class="grade ${GRADE_CLASS[as.grade] || ''}">${esc(as.grade)}</span>${as.rank ? `<span class="muted small">Rank ${int(as.rank)}</span>` : ''}</div>` : '';
    paint($('cp-hero'), `<div class="cp-id"><img src="${esc(c.icon)}" alt=""><div><div class="cp-name">${esc(c.name)}</div><div class="cp-title">Arena</div></div></div>${tier}`);
    paint($('cp-arena'), arenaHtml(v.arena));
    return;
  }
  // Lanes
  const lanesSeg = $('cp-lanes');
  const lanesHtml = `<span class="thumb"></span>${(v.lanes || []).map((l) => `<button class="press ${l.pos === v.pos ? 'active' : ''}" data-pos="${l.pos}" title="${num(l.share)}% of games">${esc(l.posName)}<span class="muted small"> ${num(l.share, 0)}%</span></button>`).join('')}`;
  if (paint(lanesSeg, lanesHtml)) requestAnimationFrame(() => syncThumb(lanesSeg, false));
  lanesSeg.classList.toggle('hidden', !(v.lanes || []).length); // ARAM: keine Lanes

  const s = v.stats;
  paint($('cp-hero'), `
    <div class="cp-id">${`<img src="${esc(c.icon)}" alt="">`}
      <div><div class="cp-name">${esc(c.name)}</div><div class="cp-title">${esc(c.title || '')}</div>
        <div class="cp-chips">${s?.grade ? `<span class="grade ${GRADE_CLASS[s.grade] || ""}">${esc(s.grade)}</span>` : ''}${s?.rank ? `<span class="chip">Rank ${s.rank} of ${s.rankTotal} in ${esc(v.posName)}</span>` : ''}<span class="chip">${esc(v.data.tier)} · Patch ${esc(v.data.patch)}</span>${v.pos ? `<button class="pool-btn press ${v.inPool ? 'on' : ''}" data-pool-toggle="${c.id}" data-pool-pos="${esc(v.pos)}" ${!v.inPool && v.poolFull ? 'disabled' : ''}>${v.inPool ? `★ In your ${esc(v.posName)} pool` : `☆ Add to ${esc(v.posName)} pool`}</button>` : ''}</div>
      </div>
    </div>
    ${v.state === 'ok' ? `<div class="cp-stats">
      <div class="stat main"><div class="k">Win rate</div><div class="v ${s.wr >= (s.avgWr ?? 50) ? 'pos' : 'neg'}"><span data-count="${s.wr}" data-ckey="cp-wr-${c.id}-${v.pos}">${num(s.wr)}</span>%</div></div>
      <div class="stat"><div class="k">Pick rate</div><div class="v"><span data-count="${s.pr}" data-ckey="cp-pr-${c.id}-${v.pos}">${num(s.pr)}</span>%</div></div>
      ${aramMode ? '' : `<div class="stat"><div class="k">Ban rate</div><div class="v"><span data-count="${s.br}" data-ckey="cp-br-${c.id}-${v.pos}">${num(s.br)}</span>%</div></div>`}
      <div class="stat"><div class="k">Games</div><div class="v">${int(s.n)}</div></div>
    </div>` : v.state === 'loading' ? '<div class="skeleton"></div>' : `<div class="rune-note warn">Not enough games for ${esc(c.name)} in ${esc(v.posName || 'this lane')}${aramMode ? ' this patch' : ' at the selected rank'}.</div>`}
    ${v.graph ? `<div class="cp-graph">${graphSvg(v.graph, s?.avgWr)}</div>` : ''}`);

  // Build-Reihenfolge: jeder Schritt einklappbar, eingeklappt nur die Hauptwahl als Icon
  const o = v.order;
  let build = `<div class="panel-head"><h2>Build order</h2>${o ? `<button class="mini-btn press" id="order-all">${ui.orderAll ? 'Collapse all' : 'Expand all'}</button>` : ''}</div>`;
  if (v.state === 'loading') build += '<div class="skeleton"></div>';
  else if (!o) build += '<div class="muted">No build data.</div>';
  else {
    const steps = [];
    if (o.start.length) steps.push({
      key: 'start', t: 'Start', sub: `${num(o.start[0].wr)}% · ${int(o.start[0].n)} games`,
      peek: o.start[0].items.map((x, i) => itemImg(x, i, 'item sm')).join(''),
      html: o.start.map((st, k) => `<div class="choice"><div class="items">${st.items.map((x, i) => `${itemImg(x, i)}${x.count > 1 ? `<span class="count">×${x.count}</span>` : ''}`).join('')}</div><span class="nm">${k ? '<small>Alternative</small>' : ''}</span><span class="num">${num(st.wr)}%<small>${num(st.pr)}% play this</small></span></div>`).join(''),
    });
    if (o.early.length) steps.push({
      key: 'early', t: 'Early buys', sub: 'up to minute 10',
      peek: o.early.slice(0, 4).map((x, i) => itemImg(x, i, 'item sm')).join(''),
      html: `<div class="items">${o.early.map((x, i) => `<span class="opt" title="${esc(x.name)}: bought in ${num(x.pr, 0)} of 100 games">${itemImg(x, i)}${num(Math.min(x.pr, 100), 0)}%</span>`).join('')}</div>`,
    });
    for (const st of o.steps) {
      const first = st.options[0];
      steps.push({
        key: st.key, t: st.label, sub: first.min ? `~ minute ${num(first.min, 0)}` : '',
        peek: `${itemImg(first, 0, 'item sm')}<span class="peek-name">${esc(first.name)}</span>`,
        html: st.options.map((x, i) => `<div class="choice">${itemImg(x, i)}<span class="nm">${esc(x.name)}<small>${i ? 'Alternative' : `${num(x.pr, 0)}% pick this`}</small></span><span class="num">${num(x.wr)}%<small>${int(x.n)} games</small></span></div>
          ${x.components?.length ? `<div class="parts"><div class="row" style="margin-bottom:3px">Build these components first:</div>${x.components.map((p) => `<div class="row">${itemImg(p)}<span>${esc(p.name)}${p.gold ? ` · ${p.gold} G` : ''}</span>${p.parts?.length ? `<span class="sub">from ${p.parts.map((q) => itemImg(q)).join('')}</span>` : ''}</div>`).join('')}</div>` : ''}`).join(''),
      });
    }
    if (o.boots.length) steps.push({
      key: 'boots', t: 'Boots', sub: o.boots[0].min ? `~ minute ${num(o.boots[0].min, 0)}` : '',
      peek: `${itemImg(o.boots[0], 0, 'item sm')}<span class="peek-name">${esc(o.boots[0].name)}</span>`,
      html: o.boots.map((x, i) => `<div class="choice">${itemImg(x, i)}<span class="nm">${esc(x.name)}<small>${num(x.pr, 0)}% pick this</small></span><span class="num">${num(x.wr)}%<small>${int(x.n)} games</small></span></div>`).join(''),
    });
    build += steps.map((st) => {
      const open = ui.orderAll || ui.orderOpen.has(st.key);
      return `<div class="order-step ${open ? 'open' : ''}" data-step="${st.key}"><span class="node"></span>
        <button class="os-head"><span class="st-t">${esc(st.t)}</span><span class="peek">${st.peek}</span><small>${esc(st.sub)}</small><svg class="chev" viewBox="0 0 12 12"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="expand"><div><div class="os-body">${st.html}</div></div></div></div>`;
    }).join('');
  }
  paint($('cp-build'), build);
  renderDeep(v.deep);

  // Skills und Zauber
  const sk = v.skills;
  let skills = '<div class="panel-head"><h2>Abilities</h2></div>';
  if (!sk) skills += v.state === 'loading' ? '<div class="skeleton"></div>' : '<div class="muted">No data.</div>';
  else skills += skillGridHtml(sk);
  if (v.spells?.length) skills += `<div class="spells-row">${v.spells.map((sp, i) => `${i ? '<span class="muted">or</span>' : ''}${sp.spells.map((x) => `<img src="${esc(x.icon)}" title="${esc(x.name)}" alt="">`).join('')}<span><b>${num(sp.wr)}%</b> · ${num(sp.pr, 0)}%</span>`).join('')}</div>`;
  paint($('cp-skills'), skills);

  // Tipps: fortgeschrittene Erkenntnisse aus den Zahlen; Riots Grundlagen-Tipps eingeklappt
  const d = v.detail;
  if (d?.spells) {
    if (d.passive?.tip) addTip(d.passive.icon, { kind: 'Passive', name: d.passive.name, ...d.passive.tip });
    for (const sp of d.spells) if (sp.tip) addTip(sp.icon, { kind: `Ability · ${sp.key}`, name: sp.name, ...sp.tip });
  }
  let tips = '<div class="panel-head"><h2>Advanced tips</h2></div><div class="tips">';
  if (d?.spells) tips += `<div class="abil">${[d.passive, ...d.spells].map((sp) => `<img src="${esc(sp.icon)}" title="${esc(sp.key ? `${sp.key}: ` : 'Passive: ')}${esc(sp.name)}${sp.desc ? ` – ${esc(sp.desc)}` : ''}" alt="">`).join('')}</div>`;
  if (v.dataTips?.length) tips += v.dataTips.map((t) => `<div class="tip-item adv"><span class="cat">${esc(t.cat)}</span><span>${esc(t.text)}</span></div>`).join('');
  else if (v.state === 'loading') tips += '<div class="skeleton"></div>';
  else tips += `<div class="muted small">No clear patterns in the data for this champion${aramMode ? ' in ARAM' : ' and rank'}.</div>`;
  const basics = [...(d?.allyTips || []).map((t) => ['+', '', t]), ...(d?.enemyTips || []).map((t) => ['!', 'enemy', t])];
  if (basics.length) {
    tips += `<div class="basics ${ui.basicsOpen ? 'open' : ''}"><button class="os-head basics-head">Basics by Riot (${basics.length})<svg class="chev" viewBox="0 0 12 12"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="expand"><div>${basics.map(([ic, cls, t]) => `<div class="tip-item"><span class="ic ${cls}">${ic}</span><span>${esc(t)}</span></div>`).join('')}</div></div></div>`;
  }
  tips += `<p class="footnote">From the statistics of ${aramMode ? 'ARAM games (all ranks) this patch' : 'the selected rank and patch'}. Comparisons are only shown when the difference is statistically significant (95%). Item and spell win rates show correlation, not guaranteed cause: players who are ahead buy differently.</p></div>`;
  paint($('cp-tips'), tips);

  // Konter
  const ct = v.counters;
  const ctrRow = (x) => `<div class="row">${portrait(x.champ, 28)}<span class="nm">${esc(x.champ.name)}</span><span class="${x.d2 >= 0 ? 'pos' : 'neg'}">${num(x.wr)}%</span><span class="n">${int(x.n)}</span></div>`;
  $('cp-counters').closest('.widget')?.classList.toggle('hidden', aramMode); // ARAM: keine Matchup-Daten
  if (aramMode) paint($('cp-counters'), '');
  else paint($('cp-counters'), `<div class="panel-head"><h2>Matchups in ${esc(v.posName)}</h2></div>${ct ? `<div class="ctr">
      <div><h3>Strong against</h3>${ct.strong.length ? ct.strong.map(ctrRow).join('') : '<div class="muted small">No clear advantages.</div>'}</div>
      <div><h3>Weak against</h3>${ct.weak.length ? ct.weak.map(ctrRow).join('') : '<div class="muted small">No clear disadvantages.</div>'}</div>
    </div><p class="footnote">Adjusted for the overall strength of both champions (Δ2), at least 300 games. Win rate from ${esc(c.name)}'s side.</p>` : '<div class="skeleton"></div>'}`);

  renderRunes(v.runes, v.data, $('cp-runes'));
}

// ARAM-Champ-Select: eigener Champion und Bank nach ARAM-Winrate. Nur Anzeige, getauscht wird im Client.
function renderBench(b) {
  const el = $('cp-bench');
  if (!b?.rows?.length) return paint(el, '');
  const mine = b.rows.find((r) => r.mine);
  const best = b.rows.find((r) => r.best);
  const hint = !best ? 'No ARAM statistics yet.'
    : best.mine ? 'Your champion has the best ARAM win rate here.'
    : `${best.champ.name} wins ${num(best.wr)}% in ARAM${mine?.wr != null ? `, ${signed(Math.round(best.wr * 10) / 10 - Math.round(mine.wr * 10) / 10)} pts vs your ${mine.champ.name}` : ''}.`; // Differenz der angezeigten (gerundeten) Werte
  paint(el, `<div class="panel-head"><h2>Your bench</h2><span class="muted small">${esc(hint)}</span></div>
    <div class="bench-row">${b.rows.map((r) => `<button class="bench-c press ${r.mine ? 'mine' : ''} ${r.best ? 'best' : ''}" data-champ="${r.champ.id}" data-mode="aram" title="${esc(r.champ.name)}${r.games ? ` · ${int(r.games)} games` : ''}">
      <img class="bench-img" src="${esc(r.champ.icon)}" alt="">
      <span class="bn"><b>${esc(r.champ.name)}</b><small>${r.mine ? 'You' : r.best ? 'Best pick' : 'Bench'}</small></span>
      <span class="bs">${r.gradeLabel ? `<span class="grade ${GRADE_CLASS[r.gradeLabel] || ''}">${esc(r.gradeLabel)}</span>` : ''}<b>${r.wr == null ? '–' : `${num(r.wr)}%`}</b></span>
    </button>`).join('')}</div>`);
}

api.onChamp((v) => {
  if (!ui.champOpen || v.champ?.id !== ui.champId) return;
  ui.data = v.data;
  renderData();
  renderChampPage(v);
});

// ---------- Champ Select: alles zusammen ----------

api.onSelect((v) => {
  show('select');
  ui.select = v;
  ui.data = v.data;
  if (tiers.length && v.tier) renderTierMenu(v.tier);
  renderData();
  renderRoles(v.role, v.position);
  ui.champMode = 'rift'; // Champion-Seite öffnet im selben Modus
  renderDraft(v);
  renderPhase(v);
  renderPicks(v);
  renderBans(v);
  renderPlan(v);
  renderPlayers(v);
  applyTab(currentTab(v));
  renderRunes(v.runes, v.data);
});

// ARAM: keine Live-Ansicht. Die ARAM-Seite des eigenen Champions öffnet sich und folgt jedem Tausch.
api.onAramOpen((id) => {
  if (ui.overlay) closeOverlays();
  ui.champMode = 'aram';
  openChampion(id, null, 'aram');
});

// Arena: keine Live-Ansicht. Sobald der eigene Champion eingelockt ist, öffnet sich seine Arena-Seite.
api.onArenaLock((id) => {
  if (ui.overlay) closeOverlays();
  ui.champMode = 'arena';
  openChampion(id, null, 'arena');
});

// Neue Version auf GitHub: Hinweis oben, pro Version einmal wegklickbar
api.onUpdate(({ version, url }) => {
  let dismissed = null;
  try { dismissed = localStorage.getItem('updateDismissed'); } catch {}
  const el = $('update-note');
  if (!el || dismissed === version) return;
  el.innerHTML = `<span>Rift Coach ${esc(version)} is available.</span><a href="${esc(url)}" target="_blank" rel="noopener">Download</a><button class="x press" aria-label="Dismiss">✕</button>`;
  el.classList.remove('hidden');
  el.querySelector('.x').addEventListener('click', () => {
    el.classList.add('hidden');
    try { localStorage.setItem('updateDismissed', version); } catch {}
  });
});

// ---------- Seiten über der Basisansicht: Spielerprofil und Rückblick ----------
// Kleiner Verlauf: Profil -> Spiel -> Profil eines Mitspielers … "Back" geht jeweils einen Schritt zurück.

const overlayTop = () => ui.stack[ui.stack.length - 1] || null;
const sameEntry = (a, b) => a && b && a.kind === b.kind && String(a.puuid || a.gameId || a.query) === String(b.puuid || b.gameId || b.query);

function enterOverlay(e) {
  ui.overlay = e.kind;
  $('btn-me').classList.remove('on');
  $('btn-pool').classList.toggle('on', e.kind === 'pool');
  $('btn-coach').classList.toggle('on', e.kind === 'coach');
  if (e.kind !== 'pool') api.closePool();
  if (e.kind !== 'coach') api.closeCoach();
  if (e.kind === 'coach') {
    api.closePlayer();
    api.closeRecap();
    if (!$('coach').__html) paint($('coach'), '<div class="skeleton"></div><div class="skeleton"></div>');
    api.openCoach();
  } else if (e.kind === 'pool') {
    api.closePlayer();
    api.closeRecap();
    if (!$('pool').__html) paint($('pool'), '<div class="skeleton"></div><div class="skeleton"></div>');
    api.openPool(e.pos || ui.poolPos || null).then((pos) => { ui.poolPos = pos; syncPoolRoles(); });
  } else if (e.kind === 'player') {
    api.closeRecap();
    paint($('pp'), '<div class="skeleton"></div><div class="skeleton"></div>');
    if (e.puuid) api.openPlayer(e.puuid, e.label || e.query || '');
    else api.lookupPlayer(e.query);
  } else {
    api.closePlayer();
    paint($('rc'), '<div class="skeleton"></div><div class="skeleton"></div>');
    api.openRecap(e.gameId);
  }
  ui.view = null;
  show(ui.base || 'idle');
  $(`view-${e.kind}`).scrollTop = 0;
}

function pushOverlay(entry) {
  if (ui.champOpen) { ui.champOpen = false; ui.champ = null; api.closeChampion(); }
  if (!sameEntry(overlayTop(), entry)) ui.stack.push(entry);
  enterOverlay(overlayTop());
}

function closeOverlays() {
  const top = overlayTop();
  if (top?.kind === 'recap') ui.recapClosedFor = top.gameId;
  ui.stack = [];
  ui.overlay = null;
  $('btn-me').classList.remove('on');
  $('btn-pool').classList.remove('on');
  $('btn-coach').classList.remove('on');
  api.closePlayer();
  api.closeRecap();
  api.closePool();
  api.closeCoach();
}

function backOverlay() {
  const cur = ui.stack.pop();
  if (cur?.kind === 'recap') ui.recapClosedFor = cur.gameId;
  const prev = overlayTop();
  if (prev) return enterOverlay(prev);
  ui.overlay = null;
  $('btn-pool').classList.remove('on');
  $('btn-coach').classList.remove('on');
  api.closePlayer();
  api.closeRecap();
  api.closePool();
  api.closeCoach();
  show(ui.base || 'idle');
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-back]')) return backOverlay();
  if (e.target.closest('[data-champ]')) return;
  const rc = e.target.closest('[data-recap]');
  if (rc && rc.dataset.recap) return pushOverlay({ kind: 'recap', gameId: rc.dataset.recap });
  const pl = e.target.closest('[data-puuid]');
  if (pl && pl.dataset.puuid) pushOverlay({ kind: 'player', puuid: pl.dataset.puuid, label: pl.dataset.label || '' });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !ui.champOpen && ui.overlay && document.activeElement !== $('search') && document.activeElement !== $('pool-add')) backOverlay();
});

// ---------- Coach ----------

const RATING_WORD = { good: 'Strength', ok: 'Okay', bad: 'Work on' };
function metricValue(m) {
  if (m.value == null) return '–';
  if (m.unit === 'gold') return `${m.value > 0 ? '+' : m.value < 0 ? '−' : '±'}${int(Math.abs(m.value))}`;
  if (m.signed) return signed(m.value);
  if (m.unit === '%') return `${int(m.value)}%`;
  return num(m.value);
}
function coachCard(m, i) {
  return `<div class="cc-card ${m.rating}" style="--i:${i}">
    <div class="cc-top"><span class="cc-label">${esc(m.label)}</span><b class="cc-val">${metricValue(m)}${m.unit === 'gold' ? '<small> gold</small>' : m.unit === 'CS' ? '<small> CS</small>' : ''}</b></div>
    <div class="cc-detail">${esc(m.detail || '')} · ${m.games} games</div>
    ${m.text ? `<p>${esc(m.text)}</p>` : ''}
  </div>`;
}
let coachData = null;
try { ui.coachRole = localStorage.getItem('coachRole') || null; } catch { ui.coachRole = null; }
function renderCoach(data) {
  if (!data) return;
  coachData = data;
  if (data.state !== 'ok') return renderCoachView(data, null);
  // gewählte Lane, sonst die Hauptrolle (die meisten Spiele)
  const key = data.views[ui.coachRole] ? ui.coachRole : data.views[data.mainRole] ? data.mainRole : 'all';
  renderCoachView({ ...data.views[key], progress: data.progress }, data, key);
}
function renderCoachView(v, data, roleKey) {
  const el = $('coach');
  if (v.state === 'no-client') return paint(el, '<div class="empty-state"><strong>League client not connected</strong>Start the League client: the coach reads your last games from it.</div>');
  if (v.state === 'loading') {
    return paint(el, `<div class="coach-head"><h1>Coach</h1><p class="lead">Reading your last games from the League client …</p></div>
      <div class="coach-progress"><span class="track"><i data-w="${v.total ? Math.round((v.done / v.total) * 100) : 5}"></i></span><small>${v.done || 0} of ${v.total || '…'} games</small></div>
      <div class="skeleton"></div><div class="skeleton"></div>`);
  }
  if (v.state === 'empty') return paint(el, '<div class="empty-state"><strong>No ranked games yet</strong>The coach uses Ranked Solo/Duo and Flex games only. Play a few and it can show your strengths and weaknesses.</div>');
  const t = v.tiles;
  const goldTxt = t.gold15 == null ? '–' : `${t.gold15 > 0 ? '+' : t.gold15 < 0 ? '−' : '±'}${int(Math.abs(t.gold15))}`;
  const pending = v.progress && v.progress.done < v.progress.total;
  const roleSeg = data && data.roles.length > 1
    ? `<nav class="seg coach-roles" id="coach-roles"><span class="thumb"></span>${data.roles.map((r) => `<button class="press ${r.key === roleKey ? 'active' : ''}" data-coach-role="${r.key}">${esc(r.name)} <small>${r.games}</small></button>`).join('')}</nav>`
    : '';
  const head = `<div class="coach-head"><h1>Coach${v.roleName ? ` · ${esc(v.roleName)}` : ''}</h1>
      <p class="lead">${v.roleName ? `Your last ${v.games} ranked games as ${esc(v.roleName)}` : `Your last ${v.games} ranked games`} (Solo/Duo and Flex), compared with your lane opponents. They play at your rank, so there is no need for outside averages.${!v.roleName && v.mainRoleName ? ` Main role: <b>${esc(v.mainRoleName)}</b>.` : ''}</p>
      ${roleSeg}
      ${pending ? `<div class="coach-progress"><span class="track"><i data-w="${Math.round((v.progress.done / v.progress.total) * 100)}"></i></span><small>analyzing ${v.progress.done} of ${v.progress.total} games …</small></div>` : ''}</div>`;
  const tiles = `<div class="coach-tiles">
      <div class="ct"><span class="k">Record</span><b class="${v.wr >= 50 ? 'pos' : 'neg'}">${v.wr}%</b><small>${v.wins}W ${v.games - v.wins}L</small></div>
      <div class="ct"><span class="k">KDA</span><b>${num(t.kda)}</b><small>average</small></div>
      <div class="ct"><span class="k">CS per minute</span><b>${num(t.csm)}</b><small>without support games</small></div>
      <div class="ct"><span class="k">Gold vs opponent at 15</span><b class="${tone(t.gold15)}">${goldTxt}</b><small>average</small></div>
      <div class="ct"><span class="k">Deaths before 15</span><b>${num(t.deaths15)}</b><small>per game</small></div>
      <div class="ct"><span class="k">Kill participation</span><b>${t.kp == null ? '–' : `${int(t.kp)}%`}</b><small>average</small></div>
    </div>`;
  const cols = `<div class="coach-cols">
      <div class="panel"><div class="panel-head"><h2><span class="dot pos"></span>Strengths</h2></div>
        ${v.strengths.length ? v.strengths.map(coachCard).join('') : '<p class="muted small">No clear strength yet. Keep playing, the picture gets sharper with more games.</p>'}</div>
      <div class="panel"><div class="panel-head"><h2><span class="dot neg"></span>Work on</h2></div>
        ${v.weaknesses.length ? v.weaknesses.map(coachCard).join('') : '<p class="muted small">No clear weakness in these games. Nice.</p>'}</div>
    </div>`;
  const all = `<div class="panel"><div class="panel-head"><h2>All values</h2><span class="muted small">lane values compare you with the enemy on your position</span></div>
      ${v.metrics.map((m) => `<div class="cm-row"><span>${esc(m.label)}</span><b>${metricValue(m)}${m.unit === 'gold' ? ' gold' : ''}</b><small class="muted">${esc(m.detail || '')}</small><span class="cm-chip ${m.rating}">${RATING_WORD[m.rating]}</span></div>`).join('')}</div>`;
  const champs = v.champions.length ? `<div class="panel"><div class="panel-head"><h2>Champions</h2></div>
      <div class="pp-best head"><span></span><span>Champion</span><span class="r">Games</span><span class="r">Win rate</span><span class="r">KDA</span><span class="r">Gold @15</span></div>
      ${v.champions.map((c) => `<div class="pp-best">${portrait(c.champ, 28)}<span class="nm">${esc(c.champ.name)}</span><span class="r">${c.games}</span><span class="r ${c.wr >= 55 ? 'pos' : c.wr <= 45 ? 'neg' : ''}">${c.wr}%</span><span class="r">${num(c.kda)}</span><span class="r ${tone(c.gold15)}">${c.gold15 == null ? '–' : `${c.gold15 > 0 ? '+' : c.gold15 < 0 ? '−' : '±'}${int(Math.abs(c.gold15))}`}</span></div>`).join('')}</div>` : '';
  const recent = `<div class="panel"><div class="panel-head"><h2>Games</h2><span class="muted small">click a game for the recap</span></div>
      ${v.recent.map((g, i) => `<div class="cg-row ${g.win ? 'win' : 'loss'} link" data-recap="${esc(g.gameId)}" style="--i:${i}">
        <span class="res"></span>${portrait(g.champ, 28)}<span class="cg-vs">vs</span>${portrait(g.opp, 28)}
        <span class="cg-k">${g.k}/<span class="neg">${g.d}</span>/${g.a}</span>
        <span class="cg-g ${tone(g.gold15)}" title="Gold vs lane opponent at 15 min">${g.gold15 == null ? '–' : `${g.gold15 > 0 ? '+' : g.gold15 < 0 ? '−' : '±'}${int(Math.abs(g.gold15))}`}</span>
        <span class="cg-t">${esc(relTime(g.at) || '')}</span>
      </div>`).join('')}</div>`;
  paint(el, `${head}${tiles}${cols}<div class="coach-grid"><div>${all}${champs}</div><div>${recent}</div></div>
    <p class="footnote">From the League client: match data and timelines of your last ranked games (Solo/Duo and Flex), remakes not counted. Ratings need at least 4 games with data. Targets for kill participation and damage share depend on the role of each game.</p>`);
  requestAnimationFrame(() => { const sg = $('coach-roles'); if (sg) syncThumb(sg, false); });
}
$('coach').addEventListener('click', (e) => {
  const b = e.target.closest('[data-coach-role]');
  if (!b || !coachData) return;
  ui.coachRole = b.dataset.coachRole;
  try { localStorage.setItem('coachRole', ui.coachRole); } catch {}
  renderCoach(coachData);
});
api.onCoach(renderCoach);
$('btn-coach').addEventListener('click', () => {
  if (ui.overlay === 'coach') return;
  pushOverlay({ kind: 'coach' });
});

// ---------- Champion-Pool ----------

const POOL_STATE = { good: 'Good answer', even: 'Even', bad: 'No good answer', unknown: 'loading …', none: '' };
let poolView = null;

function syncPoolRoles() {
  for (const b of $('pool-roles').querySelectorAll('button')) b.classList.toggle('active', b.dataset.poolPos === ui.poolPos);
  syncThumb($('pool-roles'));
}

function poolChamp(c, size, pos) {
  return portrait(c, size).replace('data-champ=', `data-pos="${esc(pos)}" data-champ=`);
}
const masteryChip = (m) => (m ? `<span class="mchip on" title="Your mastery">M${m.level} · ${m.points >= 1000 ? `${Math.round(m.points / 1000)}k` : m.points}</span>` : '');
const miniList = (list, pos) => list.map((x) => `<span class="pv" title="${esc(x.champ.name)}: ${num(x.wr)}%">${poolChamp(x.champ, 28, pos)}<small>${num(x.wr, 0)}%</small></span>`).join('');

function renderPool(v) {
  if (!v) return;
  poolView = v;
  ui.poolPos = v.pos;
  for (const el of $('pool-roles').querySelectorAll('[data-count-for]')) el.textContent = v.counts?.[el.dataset.countFor] || '';
  syncPoolRoles();
  const full = (v.poolIds || []).length >= (v.maxPool || 8);
  $('pool-add').disabled = full;
  $('pool-add').placeholder = full ? `Pool full (${v.maxPool} champions)` : `Add a ${v.posName} champion`;
  if (v.state === 'loading') return paint($('pool'), '<div class="skeleton"></div><div class="skeleton"></div>');
  if (v.state === 'no-data') return paint($('pool'), `<div class="empty-state"><strong>No statistics for ${esc(v.posName)} yet</strong>Pick another rank or region, or press the refresh button at the top.</div>`);
  const pos = v.pos;

  const members = v.members.length
    ? `<div class="pm-grid">${v.members.map((m, i) => `<div class="pm-card ${GRADE_CLASS[m.gradeLabel] || ''}" style="--i:${i}">
        <button class="pm-rm press" data-pool-rm="${m.id}" title="Remove from pool" aria-label="Remove ${esc(m.champ.name)}">×</button>
        <div class="pm-top">${poolChamp(m.champ, 44, pos)}<div class="pm-id"><b>${esc(m.champ.name)}</b>
          <span class="ml">${m.gradeLabel ? `<span class="grade ${GRADE_CLASS[m.gradeLabel] || ''}">${esc(m.gradeLabel)}</span>` : ''}<span>${num(m.wr)}% win rate</span>${masteryChip(m.mastery)}${m.ranked ? '' : '<span class="warn-t">rarely played here</span>'}</span></div></div>
        <div class="pm-safe" title="Average result against the ${v.threats.length} most common ${esc(v.posName)} picks, weighted by pick rate (adjusted win rate points)">Blind safety <b class="${tone(m.safety)}">${signed(m.safety)}</b>${m.worst ? `<span class="muted"> · weakest vs ${esc(m.worst.champ.name)} ${num(m.worst.wr)}%</span>` : ''}</div>
        ${m.strongVs.length ? `<div class="pm-vs"><span class="k pos">Strong vs</span>${miniList(m.strongVs, pos)}</div>` : ''}
        ${m.weakVs.length ? `<div class="pm-vs"><span class="k neg">Weak vs</span>${miniList(m.weakVs, pos)}</div>` : ''}
      </div>`).join('')}</div>`
    : `<div class="empty-state pool-empty"><strong>No ${esc(v.posName)} champions yet</strong>Add the champions you play with the field above, or start with one of the suggestions below. Three to five per role is plenty.</div>`;

  const cov = v.coverage;
  const threats = `<div class="panel"><div class="panel-head"><h2>Common ${esc(v.posName)} picks</h2>
      <span class="muted small">${v.members.length && cov.share != null ? `${cov.good} of ${cov.total} with a good answer · ${cov.share}% of games` : `the ${v.threats.length} most picked`}</span></div>
      <div class="cov-list">${v.threats.map((t, i) => `<div class="cov-row ${t.state}" style="--i:${i}">
        ${poolChamp(t.champ, 36, pos)}<span class="cv-n"><b>${esc(t.champ.name)}</b><small>${num(t.pr)}% pick</small></span>
        ${t.state === 'none' ? '' : t.answer
          ? `<span class="cv-a">${poolChamp(t.answer.champ, 28, pos)}<span>${esc(t.answer.champ.name)}${t.answer.mirror ? ' (mirror)' : ''}</span><b class="${t.answer.wr > 50 ? 'pos' : t.answer.wr < 50 ? 'neg' : 'muted'}">${num(t.answer.wr)}%</b></span><span class="cv-s">${POOL_STATE[t.state]}</span>`
          : `<span class="cv-a muted">${t.loading ? 'loading …' : 'no matchup data'}</span>`}
      </div>`).join('')}</div>
      ${v.members.length ? '' : '<p class="footnote">Add champions to see which of these picks your pool can answer.</p>'}</div>`;

  const groups = v.groups.length
    ? v.groups.map((g) => `<div class="panel"><div class="panel-head"><h2>${esc(g.title)}</h2></div><p class="muted small pg-text">${esc(g.text)}</p>
        <div class="ps-grid">${g.items.map((x, i) => `<div class="ps-card" style="--i:${i}">${poolChamp(x.champ, 44, pos)}
          <div class="ps-main"><b>${esc(x.champ.name)}</b><span class="ml">${x.gradeLabel ? `<span class="grade ${GRADE_CLASS[x.gradeLabel] || ''}">${esc(x.gradeLabel)}</span>` : ''}<span>${num(x.wr)}%</span>${masteryChip(x.mastery)}</span>
            <small>${esc(x.reason || '')}</small>${x.covers?.length ? `<span class="ps-covers">${x.covers.slice(0, 4).map((c) => poolChamp(c.champ, 28, pos)).join('')}</span>` : ''}</div>
          <button class="ps-add press" data-pool-add="${x.id}" ${full ? 'disabled' : ''} title="Add ${esc(x.champ.name)} to your ${esc(v.posName)} pool">+ Add</button>
        </div>`).join('')}</div></div>`).join('')
    : v.members.length ? `<div class="panel"><div class="panel-head"><h2>Suggestions</h2></div><p class="muted small">${v.loading ? 'Matchup data is still loading …' : `Your pool has an answer to the common ${esc(v.posName)} picks. Nothing to add right now.`}</p></div>` : '';

  paint($('pool'), `${members}<div class="pool-grid"><div>${groups}</div><div>${threats}</div></div>
    <p class="footnote">${esc(v.data.tier)} · Patch ${esc(v.data.patch)}. Matchup win rates are adjusted toward 50% when there are few games, like in the pick rating. "Good answer" = at least ${num(50.8)}% after adjustment.${v.usesMastery ? ' Suggestions include a small bonus for your champion mastery (setting "Factor in my champion mastery").' : ''}${v.loading ? ' Some matchup data is still loading.' : ''}</p>`);
}
api.onPool(renderPool);

function poolToggle(id, on, pos = ui.poolPos) {
  if (!pos) return;
  api.poolToggle(pos, Number(id), on);
}
$('btn-pool').addEventListener('click', () => {
  if (ui.overlay === 'pool') return;
  pushOverlay({ kind: 'pool' });
});
$('pool-roles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pool-pos]');
  if (!b || b.dataset.poolPos === ui.poolPos) return;
  ui.poolPos = b.dataset.poolPos;
  syncPoolRoles();
  $('pool').__html = null;
  paint($('pool'), '<div class="skeleton"></div><div class="skeleton"></div>');
  api.openPool(ui.poolPos);
});
$('pool').addEventListener('click', (e) => {
  const rm = e.target.closest('[data-pool-rm]');
  if (rm) { rm.closest('.pm-card')?.classList.add('leaving'); return poolToggle(rm.dataset.poolRm, false); }
  const add = e.target.closest('[data-pool-add]');
  if (add && !add.disabled) { add.classList.add('busy'); return poolToggle(add.dataset.poolAdd, true); }
});
// Champion hinzufügen: Suchfeld mit Vorschlägen (alle Champions, im Pool befindliche ausgeblendet)
{
  const input = $('pool-add');
  const box = $('pool-add-box');
  let hlp = 0;
  const hits = () => {
    const q = norm(input.value.trim());
    if (!q) return [];
    const inPool = new Set(poolView?.poolIds || []);
    return champList.filter((c) => !inPool.has(c.id) && norm(c.name).includes(q))
      .sort((a, b) => norm(a.name).indexOf(q) - norm(b.name).indexOf(q)).slice(0, 6);
  };
  const draw = () => {
    const h = hits();
    hlp = Math.min(hlp, Math.max(0, h.length - 1));
    $('pool-add-results').innerHTML = h.length
      ? h.map((c, i) => `<button class="${i === hlp ? 'hl' : ''}" data-add-id="${c.id}"><img class="portrait p-28" src="${esc(c.icon)}" alt="">${esc(c.name)}</button>`).join('')
      : '<div class="none">No champion found</div>';
    box.classList.toggle('open', Boolean(input.value.trim()));
    return h;
  };
  const pick = (id) => { poolToggle(id, true); input.value = ''; box.classList.remove('open'); };
  input.addEventListener('focus', async () => { if (!champList.length) champList = await api.getChampions(); });
  input.addEventListener('input', () => { hlp = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    const h = draw();
    if (e.key === 'ArrowDown') { hlp = Math.min(hlp + 1, h.length - 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { hlp = Math.max(hlp - 1, 0); draw(); e.preventDefault(); }
    if (e.key === 'Enter' && h[hlp]) pick(h[hlp].id);
    if (e.key === 'Escape') { input.value = ''; box.classList.remove('open'); input.blur(); }
  });
  $('pool-add-results').addEventListener('mousedown', (e) => {
    const b = e.target.closest('[data-add-id]');
    if (b) { e.preventDefault(); pick(b.dataset.addId); }
  });
  input.addEventListener('blur', () => setTimeout(() => box.classList.remove('open'), 120));
}

const fmtDur = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}` : '–');
const kfmt = (v) => (v == null ? '–' : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
const diffHtml = (v, unit = '') => (v == null ? '<span class="muted">–</span>' : `<span class="${v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted'}">${v > 0 ? '+' : v < 0 ? '−' : '±'}${kfmt(Math.abs(v))}${unit}</span>`);

// ----- Profil -----

function rankTile(label, r, extra = '') {
  const sub = !r ? '' : r.wr != null ? `${num(r.wr)}% · ${r.wins}W ${r.losses}L${r.source ? ` · ${r.source}` : ''}` : r.wins != null ? `${r.wins}W · losses hidden by the client` : esc(r.when || '');
  return `<div class="pp-rank" ${r?.when ? `title="${esc(r.when)}"` : ''}><div class="k">${label}</div>${r ? `<div class="v">${esc(r.label)}</div><div class="s">${sub}</div>` : '<div class="v muted">Unranked</div>'}${extra}</div>`;
}

const REGION_NAMES = { EUW: 'EU West', EUNE: 'EU Nordic & East', NA: 'North America', KR: 'Korea', BR: 'Brazil', LAN: 'LAN', LAS: 'LAS', OCE: 'Oceania', TR: 'Turkey', RU: 'Russia', JP: 'Japan', PH: 'Philippines', SG: 'Singapore', TH: 'Thailand', TW: 'Taiwan', VN: 'Vietnam', ME: 'Middle East' };
const rankText = (r) => (r ? `${r.tier[0]}${r.tier.slice(1).toLowerCase()}${['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(r.tier) ? (r.lp != null ? ` ${r.lp.toLocaleString('en-US')} LP` : '') : ` ${r.division}`}` : '–');

function renderGlobalPlayer(v) {
  const regionBtns = `<div class="gp-regions">${v.ownRegion ? `<button class="press region-btn" data-region="LOCAL">Your server (${esc(v.ownRegion)})</button>` : ''}${v.regions.filter((r) => r !== v.ownRegion).map((r) => `<button class="press region-btn ${r === v.region ? 'on' : ''}" data-region="${r}" title="${esc(REGION_NAMES[r] || r)}">${r}</button>`).join('')}</div>`;
  const why = v.reason === 'not-found' ? `Not found on your server${v.ownRegion ? ` (${esc(v.ownRegion)})` : ''}. Pick the player's server:` : v.reason === 'tag' ? `The tag points to ${esc(REGION_NAMES[v.region] || v.region)}. Showing that server – or pick another:` : 'Server:';
  const head = `<div class="pp-head panel"><span class="pp-icon gp-globe">🌐</span><div class="pp-id"><div class="pp-name">${esc(v.query)}</div><div class="muted small">${v.region ? `${esc(REGION_NAMES[v.region] || v.region)} · via op.gg` : 'Worldwide search'}</div>${v.pro?.name ? `<a class="pp-pro" href="${esc(v.pro.url)}" target="_blank" rel="noreferrer"><span class="pro-badge">PRO</span>${esc(v.pro.name)}${proLine(v.pro) ? ` · ${esc(proLine(v.pro))}` : ''}</a>` : ''}</div>
      ${v.data ? `<div class="pp-ranks">${rankTile('Solo/Duo', v.data.rank.current)}${rankTile(v.data.rank.peak?.allTime ? 'All-time peak' : 'Peak', v.data.rank.peak && { ...v.data.rank.peak, wr: null, wins: null })}${rankTile('Flex', v.data.rank.flex)}</div>` : ''}</div>`;
  if (v.disabled) {
    return paint($('pp'), `<div class="empty-state"><strong>${esc(v.query)} is not on your server${v.ownRegion ? ` (${esc(v.ownRegion)})` : ''}</strong>Players on other servers can only be looked up through op.gg. Turn on "Use op.gg for peak ranks" in the settings to search worldwide.</div>`);
  }
  let body = '';
  if (!v.region) body = '';
  else if (v.loading) body = '<div class="skeleton"></div>';
  else if (v.notFound || !v.data) body = `<div class="empty-state"><strong>Not found on ${esc(v.region)}</strong>op.gg has no player "${esc(v.query)}" on this server. Check the Riot ID or pick another server.</div>`;
  else {
    const seasons = v.data.seasons;
    body = `<div class="panel"><div class="panel-head"><h2>Ranked Solo/Duo by season</h2><a class="muted small" href="${esc(v.data.url)}" target="_blank" rel="noreferrer">Open on op.gg</a></div>
      ${seasons.length ? `<div class="gp-season head"><span>Season</span><span>Highest</span><span>End</span></div>${seasons.map((s, i) => `<div class="gp-season" style="--i:${i}"><span>${esc(s.season)}</span><b>${esc(rankText(s.high))}</b><span>${esc(rankText(s.end))}</span></div>`).join('')}` : '<div class="muted small">No ranked seasons recorded.</div>'}</div>
      <div class="rune-note">Match history, champions and today's games are only available for players on your own server: the League client only serves your region, and Riot's official API would need a personal key that expires every day.</div>`;
  }
  paint($('pp'), `${head}<div class="panel gp-pick"><div class="small muted">${why}</div>${regionBtns}</div>${body}`);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('.region-btn');
  if (!b) return;
  for (const x of document.querySelectorAll('.region-btn')) x.classList.toggle('on', x === b);
  api.playerRegion(b.dataset.region);
});

function renderPlayer(v) {
  $('btn-me').classList.toggle('on', Boolean(v.isMe));
  if (v.state === 'global') return renderGlobalPlayer(v);
  if (v.state === 'loading') return paint($('pp'), `<div class="pp-head"><div class="pp-name">${esc(v.query || 'Player')}</div><span class="muted small">loading profile …</span></div><div class="skeleton"></div><div class="skeleton"></div>`);
  if (v.state === 'error' || v.state === 'no-data') return paint($('pp'), `<div class="empty-state"><strong>${esc(v.query || 'Player')}</strong>${esc(v.message || 'No data available for this player.')}</div>`);
  const top = overlayTop();
  if (top?.kind === 'player' && !top.puuid) top.puuid = v.puuid;
  ui.ppLast = v;
  const q = v.queues.find((x) => x.key === ui.ppQueue) || v.queues[0];
  const st = q.stats;
  const r = v.rank || {};
  const qSeg = `<nav class="seg pp-queues" id="pp-queues"><span class="thumb"></span>${v.queues.map((x) => `<button class="press ${x.key === q.key ? 'active' : ''}" data-q="${x.key}">${esc(x.label)}<small>${x.count}</small></button>`).join('')}</nav>`;
  const pro = v.pro?.name ? `<a class="pp-pro" href="${esc(v.pro.url)}" target="_blank" rel="noreferrer"><span class="pro-badge">PRO</span>${esc(v.pro.name)}${proLine(v.pro) ? ` · ${esc(proLine(v.pro))}` : ''}</a>` : '';
  const head = `<div class="pp-head panel">
      ${v.icon ? `<img class="pp-icon" src="${esc(v.icon)}" alt="">` : '<span class="pp-icon"></span>'}
      <div class="pp-id"><div class="pp-name">${esc(v.riotId || v.query)}${v.isMe ? ' <small>(you)</small>' : ''}</div>
        <div class="muted small">${[v.level ? `Level ${v.level}` : null, v.region].filter(Boolean).map(esc).join(' · ')}</div>${pro}</div>
      <div class="pp-ranks">${rankTile('Solo/Duo', r.current)}${rankTile(r.peak?.allTime ? 'All-time peak' : 'Peak', r.peak && { ...r.peak, wr: null, wins: null })}${rankTile('Flex', r.flex)}</div>
    </div>`;
  if (v.historyFailed) {
    return paint($('pp'), `${head}<div class="empty-state"><strong>Loading match history …</strong>The League client is busy. Retrying every 15 seconds.</div>`);
  }
  if (v.historyHidden || !v.totalGames) {
    return paint($('pp'), `${head}<div class="empty-state"><strong>No recent games</strong>The client returned no match history for this player.</div>`);
  }
  if (!st.games) {
    paint($('pp'), `${head}${qSeg}<div class="empty-state"><strong>No ${esc(q.label)} games</strong>None in the last ${v.totalGames} games the client returned. Pick another queue above.</div>`);
    return syncPpSeg();
  }
  const streak = st.streak >= 2 ? `<span class="pos">${st.streak}W streak</span>` : st.streak <= -2 ? `<span class="neg">${-st.streak}L streak</span>` : '–';
  const tiles = `<div class="pp-tiles">
      <div class="stat"><div class="k">${esc(q.label)} · last ${st.games}</div><div class="v"><span data-count="${st.wr}" data-ckey="pp-wr">${st.wr}</span>%</div><div class="s">${st.wins}W ${st.games - st.wins}L</div></div>
      <div class="stat"><div class="k">KDA</div><div class="v">${num(st.kda, 2)}</div><div class="s">${num(st.k)} / ${num(st.d)} / ${num(st.a)}</div></div>
      <div class="stat"><div class="k">CS / min</div><div class="v">${st.csm == null ? '–' : num(st.csm)}</div><div class="s">${st.csm == null ? 'not on Summoner\'s Rift' : 'Summoner\'s Rift'}</div></div>
      <div class="stat"><div class="k">Today</div><div class="v">${st.today.wins}W ${st.today.losses}L</div><div class="s">${streak}</div></div>
    </div>`;
  const roles = st.roles.length ? `<div class="panel"><div class="panel-head"><h2>Roles</h2></div>${st.roles.map((x) => `<div class="pp-role"><span>${POS_LONG[x.pos]}</span><span class="track"><i data-w="${x.share}"></i></span><b>${x.share}%</b><small>${x.games}</small></div>`).join('')}</div>` : '';
  const best = st.best.length ? `<div class="panel"><div class="panel-head"><h2>Best champions</h2><span class="muted small">${esc(q.label)} · last ${st.games} games</span></div>
      <div class="pp-best head"><span></span><span>Champion</span><span class="r">Games</span><span class="r">Win rate</span><span class="r">KDA</span><span class="r">CS/min</span></div>
      ${st.best.map((b) => `<div class="pp-best">${portrait(b.champ, 28)}<span class="nm">${esc(b.champ.name)}</span><span class="r">${b.games}</span><span class="r ${b.wr >= 55 ? 'pos' : b.wr <= 45 ? 'neg' : ''}">${b.wr}%</span><span class="r">${num(b.kda, 2)}</span><span class="r muted">${b.csm == null ? '–' : num(b.csm)}</span></div>`).join('')}</div>` : '';
  const mastery = v.masteryTop.length ? `<div class="panel"><div class="panel-head"><h2>Highest mastery</h2></div><div class="pp-mastery">${v.masteryTop.map((m) => `<div class="pm">${portrait(m.champ, 44)}<b>${kfmt(m.points)}</b><small>M${m.level}</small></div>`).join('')}</div></div>` : '';
  const games = `<div class="panel"><div class="panel-head"><h2>Recent games · ${esc(q.label)}</h2><span class="muted small">click a game for the recap</span></div>
      ${q.recent.map((g, i) => `<div class="pp-game ${g.remake ? 'remake' : g.win ? 'win' : 'loss'} link" data-recap="${esc(g.gameId)}" style="--i:${i}">
        <span class="res"></span>${portrait(g.champ, 36)}
        <div class="pg-a"><b>${g.remake ? 'Remake' : g.win ? 'Victory' : 'Defeat'}${lpBadge(g.lp)}</b><small>${esc(g.queue)}${g.pos ? ` · ${POS_LONG[g.pos]}` : ''}</small></div>
        <div class="pg-k"><b>${g.k ?? '–'} / <span class="neg">${g.d ?? '–'}</span> / ${g.a ?? '–'}</b><small>${g.cs != null ? `${g.cs} CS (${num(g.csm)})` : ''}</small></div>
        <div class="items">${g.items.slice(0, 7).map((x, j) => item(x, j)).join('')}</div>
        <div class="pg-t">${esc(relTime(g.at))}<small>${fmtDur(g.duration)}</small></div>
      </div>`).join('')}</div>`;
  paint($('pp'), `${head}${qSeg}${tiles}<div class="pp-grid"><div class="pp-col">${best}${games}</div><div class="pp-col">${roles}${mastery}</div></div>
    <p class="footnote">From the League client: the last ${v.totalGames} games of all queues, remakes not counted. Lookups only work for players on your own server.${v.isMe ? ' LP +/− is tracked by Rift Coach for ranked games played while the app was running (the client does not store it).' : ''}</p>`);
  syncPpSeg();
}

function syncPpSeg() {
  const seg = $('pp-queues');
  if (seg) requestAnimationFrame(() => syncThumb(seg, false));
}

// Queue-Filter der Profilseite: sofort umschalten (alle Queues sind schon ausgewertet)
document.addEventListener('click', (e) => {
  const b = e.target.closest('#pp-queues button[data-q]');
  if (!b || !ui.ppLast) return;
  ui.ppQueue = b.dataset.q;
  try { localStorage.setItem('ppQueue', ui.ppQueue); } catch {}
  $('pp').__html = null;
  renderPlayer(ui.ppLast);
});

api.onPlayer((v) => {
  if (!v || ui.overlay !== 'player') return;
  renderPlayer(v);
});

// ----- Rückblick -----

// Eindeutige ids je Grafik: Rückblick zeigt Team- und Lane-Kurve auf einer Seite
let ggSeq = 0;
function goldGraph(curve) {
  const id = `gg${++ggSeq}`;
  const n = curve.length - 1;
  const max = Math.max(1000, ...curve.map((p) => Math.abs(p.v)));
  const x = (i) => (i / n) * 100;
  const y = (v) => 20 - (v / max) * 19;
  const line = curve.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(p.v).toFixed(2)}`).join('');
  const area = `${line}L100,20L0,20Z`;
  const ticks = curve.filter((p) => p.t > 0 && p.t % 5 === 0).map((p) => `<span style="left:${x(curve.indexOf(p))}%">${p.t}'</span>`).join('');
  return `<div class="gg" data-curve='${esc(JSON.stringify(curve))}'>
      <div class="gg-y"><span>+${kfmt(max)}</span><span>0</span><span>−${kfmt(max)}</span></div>
      <div class="gg-plot">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none">
          <defs><clipPath id="${id}-up"><rect x="0" y="0" width="100" height="20"/></clipPath><clipPath id="${id}-down"><rect x="0" y="20" width="100" height="20"/></clipPath>
          <clipPath id="${id}-reveal"><rect class="gg-rev" x="0" y="0" width="100" height="40"/></clipPath></defs>
          <g clip-path="url(#${id}-reveal)">
            <path d="${area}" class="gg-a up" clip-path="url(#${id}-up)"/><path d="${area}" class="gg-a down" clip-path="url(#${id}-down)"/>
            <path d="${line}" class="gg-l"/>
          </g>
          <line x1="0" x2="100" y1="20" y2="20" class="gg-zero"/>
        </svg>
        <div class="gg-dot"></div><div class="gg-tip"></div>
        <div class="gg-x">${ticks}</div>
      </div>
    </div>`;
}

document.addEventListener('mousemove', (e) => {
  const plot = e.target.closest?.('.gg-plot');
  if (!plot) return;
  const gg = plot.closest('.gg');
  const curve = gg.__curve || (gg.__curve = JSON.parse(gg.dataset.curve));
  const rect = plot.getBoundingClientRect();
  const i = Math.max(0, Math.min(curve.length - 1, Math.round(((e.clientX - rect.left) / rect.width) * (curve.length - 1))));
  const p = curve[i];
  const max = Math.max(1000, ...curve.map((c) => Math.abs(c.v)));
  const left = (i / (curve.length - 1)) * 100;
  const top = ((20 - (p.v / max) * 19) / 40) * 100;
  const dot = plot.querySelector('.gg-dot');
  const tip = plot.querySelector('.gg-tip');
  dot.style.cssText = `left:${left}%;top:${top}%;opacity:1`;
  tip.style.cssText = `left:${left}%;opacity:1`;
  tip.innerHTML = `${p.t} min · <b class="${p.v > 0 ? 'pos' : p.v < 0 ? 'neg' : ''}">${p.v >= 0 ? '+' : '−'}${kfmt(Math.abs(p.v))}</b>`;
});
document.addEventListener('mouseout', (e) => {
  const plot = e.target.closest?.('.gg-plot');
  if (!plot || plot.contains(e.relatedTarget)) return;
  plot.querySelector('.gg-dot').style.opacity = 0;
  plot.querySelector('.gg-tip').style.opacity = 0;
});

function recapRow(p, i, maxDmg) {
  const vs = p.vs;
  const vsHtml = vs ? `<div class="rr-vs">vs ${vs.champ ? `<img src="${esc(vs.champ.icon)}" alt="">${esc(vs.champ.name)}` : '?'}
      ${vs.gold10 != null ? `<span>@10 ${diffHtml(vs.gold10, 'g')} ${diffHtml(vs.cs10, ' CS')}</span>` : ''}${vs.gold15 != null ? `<span>@15 ${diffHtml(vs.gold15, 'g')}</span>` : ''}<span>End ${diffHtml(vs.goldEnd, 'g')} · ${diffHtml(vs.dmgEnd, ' dmg')}</span></div>` : '';
  return `<div class="rr ${p.isMe ? 'me' : ''}" style="--i:${i}">
      <span class="rr-pos">${p.pos ? POS_SHORT[p.pos] : ''}</span>
      ${portrait(p.champ, 36)}
      <div class="rr-id ${p.puuid ? 'link' : ''}" ${p.puuid ? `data-puuid="${esc(p.puuid)}" data-label="${esc(p.riotId || '')}" title="Open profile"` : ''}><b>${esc(p.riotId || 'Player')}${p.isMe ? ' <span class="you">you</span>' : ''}</b><small>Level ${p.level ?? '–'}${p.spells?.length ? ' · ' + p.spells.map((sp) => `<img class="sp" src="${esc(sp.icon)}" title="${esc(sp.name)}" alt="">`).join('') : ''}</small></div>
      <div class="rr-kda"><b>${p.k} / <span class="neg">${p.d}</span> / ${p.a}</b><small>${num(p.kda)} KDA · ${p.kp}% KP</small></div>
      <div class="rr-cs"><b>${p.cs}</b><small>${num(p.csm)}/min</small></div>
      <div class="rr-gold"><b>${kfmt(p.gold)}</b><small>gold</small></div>
      <div class="rr-dmg"><b>${kfmt(p.dmg)}</b><span class="track"><i data-w="${maxDmg ? ((p.dmg / maxDmg) * 100).toFixed(1) : 0}"></i></span><small>${p.dmgShare}% of team</small></div>
      <div class="rr-vis"><b>${p.vision}</b><small>vision</small></div>
      <div class="items">${p.items.map((x, j) => item(x, j)).join('')}</div>
      ${vsHtml}
    </div>`;
}

// Coach für dieses Spiel: Zeugnis gegen den eigenen Schnitt, Tode, Lane-Phase (nur Summoner's Rift mit Timeline)
function gameCoachHtml(c) {
  if (!c) return '';
  // erst runden, dann das Vorzeichen wählen (kein −0)
  const val = (x, v) => { if (v == null) return '–'; const r = x.signed ? Math.round(v) : v; return `${x.signed ? (r > 0 ? '+' : r < 0 ? '−' : '±') : ''}${x.signed ? int(Math.abs(r)) : num(v, Number.isInteger(v) ? 0 : 1)}${x.unit === '%' ? '%' : x.unit ? ` ${x.unit}` : ''}`; };
  const list = (title, items, cls) => `<div class="gc-col ${cls}"><h3>${title}</h3>${items.length ? items.map((x) => `<div class="gc-pt"><b>${esc(x.label)}</b>${x.text ? `<span>${esc(x.text)}</span>` : ''}</div>`).join('') : '<div class="muted small">Nothing stood out.</div>'}</div>`;
  const avgGames = c.scorecard.some((x) => x.avg != null) ? Math.max(0, ...c.scorecard.map((x) => x.avgGames || 0)) : 0;
  const card = c.scorecard.length ? `<div class="gc-card"><div class="gc-row head"><span></span><span>This game</span><span>Your average</span></div>${c.scorecard.map((x) => `<div class="gc-row ${x.rating}"><span>${esc(x.label)}</span><b>${val(x, x.value)}</b><span class="muted">${val(x, x.avg)}</span></div>`).join('')}</div>` : '';
  const lane = c.lane ? `<div class="gc-sec"><h3>Lane vs ${esc(c.lane.opp?.name || 'opponent')} <span class="muted small">gold difference, minute 0–${c.lane.curve[c.lane.curve.length - 1].t}</span></h3>
      ${goldGraph(c.lane.curve.map((p) => ({ t: p.t, v: p.gold })))}
      ${c.lane.swings.map((x) => `<div class="gc-swing ${x.tone}">${esc(x.text)}</div>`).join('')}</div>` : '';
  const deaths = `<div class="gc-sec"><h3>Your deaths <span class="muted small">${c.deaths.length}</span></h3>${c.deaths.length ? c.deaths.map((d) => `<div class="gc-death">
      <span class="gc-t">${esc(d.t)}</span>${d.killer ? `<img src="${esc(d.killer.icon)}" alt="" title="${esc(d.killer.name)}">` : '<span class="gc-noimg"></span>'}
      <span class="gc-who">${d.killer ? esc(d.killer.name) : 'Not killed by a champion'}${d.enemies - (d.killer ? 1 : 0) > 0 ? ` <small>+${d.enemies - (d.killer ? 1 : 0)} more</small>` : ''}</span>
      <span class="gc-flags">${d.flags.map((x) => `<span class="chip neg">${esc(x.text)}</span>`).join('')}</span></div>`).join('') : '<div class="muted small">You did not die this game.</div>'}</div>`;
  return `<div class="panel gc"><div class="panel-head"><h2>Your game</h2><span class="muted small">${avgGames ? `compared with your ${avgGames} saved ranked games in this role` : 'your average appears after a few saved games'}</span></div>
    <div class="gc-top">${list('Done well', c.good, 'pos')}${list('Work on', c.work, 'neg')}</div>
    ${card}
    <div class="gc-bottom">${lane}${deaths}</div></div>`;
}

function renderRecap(v) {
  if (v.state === 'loading') return paint($('rc'), '<div class="rc-hero"><h1>Game recap</h1><p class="muted">Loading match data from the client …</p></div><div class="skeleton"></div><div class="skeleton"></div>');
  if (v.state !== 'ok') return paint($('rc'), '<div class="empty-state"><strong>No recap available</strong>The client has no data for this game (yet). It usually appears within a minute after the game.</div>');
  const [ally, enemy] = v.teams;
  const title = v.hasMe ? (v.win ? 'Victory' : 'Defeat') : `${ally.win ? 'Blue' : 'Red'} side won`;
  const me = ally.players.find((p) => p.isMe);
  const maxDmg = Math.max(...v.teams.flatMap((t) => t.players.map((p) => p.dmg)));
  const teamStat = (t) => `<div class="rc-team ${t.side}"><b>${t.side === 'ally' ? (v.hasMe ? 'Your team' : 'Team 1') : (v.hasMe ? 'Enemies' : 'Team 2')}</b>
      <span>${t.kills} kills</span><span>${kfmt(t.gold)} gold</span>${t.towers != null ? `<span>${t.towers} towers</span>` : ''}${t.dragons != null ? `<span>${t.dragons} dragons</span>` : ''}${t.barons != null ? `<span>${t.barons} barons</span>` : ''}</div>`;
  const graph = v.goldCurve ? `<div class="panel"><div class="panel-head"><h2>Gold lead</h2><span class="muted small">${v.hasMe ? 'your team minus enemies' : 'team 1 minus team 2'}</span></div>${goldGraph(v.goldCurve)}</div>`
    : `<div class="panel"><div class="panel-head"><h2>Gold lead</h2></div><div class="rune-note">${v.timelinePending ? 'The gold timeline is not available from the client yet. It is loaded automatically as soon as it is.' : 'The client has no timeline for this game.'}</div></div>`;
  const team = (t) => `<div class="panel rc-list ${t.side}"><div class="panel-head"><h2>${t.side === 'ally' ? (v.hasMe ? 'Your team' : 'Team 1') : (v.hasMe ? 'Enemies' : 'Team 2')}</h2><span class="chip ${t.win ? 'pos' : 'neg'}">${t.win ? 'Victory' : 'Defeat'}</span></div>
      ${t.players.map((p, i) => recapRow(p, i, maxDmg)).join('')}</div>`;
  paint($('rc'), `<div class="rc-hero ${v.hasMe ? (v.win ? 'win' : 'loss') : ''}">
      <h1>${title}</h1>
      <p class="muted">${esc([v.queue, fmtDur(v.duration), v.at ? relTime(v.at) : null].filter(Boolean).join(' · '))}${me ? ` · ${esc(me.champ?.name || '')} ${me.k}/${me.d}/${me.a}` : ''}</p>
      <div class="rc-hl">${v.highlights.map((h) => `<span class="chip ${h.tone}">${esc(h.text)}</span>`).join('')}${me?.vs ? `<span class="chip ${tone(me.vs.goldEnd)}">Your lane vs ${esc(me.vs.champ?.name || '?')}: ${me.vs.gold10 == null ? '' : `@10 ${me.vs.gold10 >= 0 ? '+' : '−'}${kfmt(Math.abs(me.vs.gold10))}g · `}end ${me.vs.goldEnd >= 0 ? '+' : '−'}${kfmt(Math.abs(me.vs.goldEnd))}g</span>` : ''}</div>
      <div class="rc-teams">${teamStat(ally)}${teamStat(enemy)}</div>
    </div>
    ${gameCoachHtml(v.coach)}
    ${graph}
    ${team(ally)}
    ${team(enemy)}
    <p class="footnote">From the League client${v.source === 'eog' ? ' (end-of-game screen; full match data follows automatically)' : ''}. "vs" compares each player with the enemy on the same position: gold and CS at 10 and 15 minutes, gold and damage at the end.</p>`);
}

api.onRecap((v) => {
  if (!v) return;
  if (ui.overlay !== 'recap' || String(overlayTop()?.gameId) !== String(v.gameId)) {
    // Spiel gerade vorbei: Rückblick automatisch öffnen (nicht erneut, wenn schon geschlossen)
    if (ui.overlay === 'recap' || ui.overlay === 'player' || String(ui.recapClosedFor) === String(v.gameId)) return;
    if (ui.champOpen) { ui.champOpen = false; ui.champ = null; api.closeChampion(); }
    ui.stack.push({ kind: 'recap', gameId: v.gameId });
    ui.overlay = 'recap';
    ui.view = null;
    show(ui.base || 'idle');
  }
  renderRecap(v);
});

// ---------- Einstellungen ----------

// Fenster im Vordergrund: Pin-Knopf oben und Schalter in den Einstellungen, wirkt sofort
function showPin(on) {
  $('btn-pin').classList.toggle('on', on);
  $('btn-pin').title = on ? 'Always on top: on (click to turn off)' : 'Always on top: off (click to turn on)';
}
async function setPin(on) {
  showPin(on);
  const cfg = await api.saveSettings({ alwaysOnTop: on });
  showPin(cfg.alwaysOnTop);
}
$('btn-pin').addEventListener('click', () => setPin(!$('btn-pin').classList.contains('on')));
api.getSettings().then((s) => showPin(s.alwaysOnTop !== false));

// Farbrad: Farbton = Winkel, Sättigung = Abstand zur Mitte, Helligkeit = Regler. Vorschau sofort, gespeichert mit "Save".
const PRESETS = [['#ff5f8f', 'Rose'], ['#3d8bff', 'Blue'], ['#9b7bff', 'Violet'], ['#2ec5e8', 'Cyan'], ['#3ddc97', 'Mint'], ['#b6e34a', 'Lime'], ['#ff8a3d', 'Orange'], ['#ff4d5e', 'Red']];
const wheel = { h: 340, s: 0.63, v: 1, saved: DEFAULT_ACCENT, drawnV: null };
function drawWheel() {
  const cv = $('accent-wheel').querySelector('canvas');
  if (wheel.drawnV === wheel.v) return;
  wheel.drawnV = wheel.v;
  const ctx = cv.getContext('2d');
  const W = cv.width, R = W / 2;
  const img = ctx.createImageData(W, W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - R, dy = y + 0.5 - R;
      const r = Math.hypot(dx, dy);
      if (r > R) continue;
      const [cr, cg, cb] = hsvToRgb((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, Math.min(1, r / (R - 1)), wheel.v);
      const i = (y * W + x) * 4;
      img.data[i] = cr; img.data[i + 1] = cg; img.data[i + 2] = cb;
      img.data[i + 3] = Math.max(0, Math.min(1, R - r)) * 255; // weicher Rand
    }
  }
  ctx.putImageData(img, 0, 0);
}
function wheelHex() { return rgbToHex(...hsvToRgb(wheel.h, wheel.s, wheel.v)); }
function syncWheel(fromHex) {
  if (fromHex) [wheel.h, wheel.s, wheel.v] = rgbToHsv(...hexToRgb(fromHex));
  const dark = wheel.v < 0.45; // zu dunkle Akzente wären auf dem dunklen Hintergrund unlesbar
  if (dark) wheel.v = 0.45;
  const hex = fromHex && !dark ? fromHex : wheelHex();
  drawWheel();
  const a = wheel.h * Math.PI / 180;
  const knob = $('accent-knob');
  knob.style.left = `${50 + Math.cos(a) * wheel.s * 50}%`;
  knob.style.top = `${50 + Math.sin(a) * wheel.s * 50}%`;
  knob.style.background = hex;
  $('accent-value').value = Math.round(wheel.v * 100);
  $('accent-value').style.setProperty('--hue', rgbToHex(...hsvToRgb(wheel.h, wheel.s, 1)));
  if (document.activeElement !== $('accent-hex')) $('accent-hex').value = hex;
  $('accent-prev').style.background = hex;
  for (const b of $('accent-swatches').children) b.classList.toggle('on', b.dataset.color === hex.toLowerCase());
  applyAccent(hex);
}
paint($('accent-swatches'), PRESETS.map(([c, n]) => `<button type="button" class="press" data-color="${c}" title="${n}" style="background:${c}"></button>`).join(''));
$('accent-swatches').addEventListener('click', (e) => { const b = e.target.closest('[data-color]'); if (b) syncWheel(b.dataset.color); });
$('accent-reset').addEventListener('click', () => syncWheel(DEFAULT_ACCENT));
$('accent-value').addEventListener('input', (e) => { wheel.v = Number(e.target.value) / 100; syncWheel(); });
$('accent-hex').addEventListener('input', (e) => { let v = e.target.value.trim(); if (!v.startsWith('#')) v = `#${v}`; if (hexOk(v)) syncWheel(v.toLowerCase()); });
$('accent-hex').addEventListener('blur', () => syncWheel());
{
  const el = $('accent-wheel');
  const pick = (e) => {
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    wheel.h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    wheel.s = Math.min(1, Math.hypot(dx, dy) / (r.width / 2));
    syncWheel();
  };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); el.classList.add('drag'); pick(e); });
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) pick(e); });
  el.addEventListener('pointerup', () => el.classList.remove('drag'));
  el.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 3;
    if (e.key === 'ArrowLeft') wheel.h = (wheel.h - step + 360) % 360;
    else if (e.key === 'ArrowRight') wheel.h = (wheel.h + step) % 360;
    else if (e.key === 'ArrowUp') wheel.s = Math.min(1, wheel.s + step / 100);
    else if (e.key === 'ArrowDown') wheel.s = Math.max(0, wheel.s - step / 100);
    else return;
    e.preventDefault();
    syncWheel();
  });
}

// Gewichte der Pick-Bewertung: Regler 0–200 %, gespeichert als Faktor (1 = Standard)
function setWeights(w) {
  for (const el of document.querySelectorAll('[data-weight]')) {
    const v = Number.isFinite(Number(w[el.dataset.weight])) ? Math.round(Number(w[el.dataset.weight]) * 100) : 100;
    el.value = v;
    showWeight(el);
  }
}
function showWeight(el) {
  document.querySelector(`[data-weight-val="${el.dataset.weight}"]`).textContent = `${el.value}%`;
  el.style.setProperty('--p', `${el.value / 2}%`);
  el.closest('.wt-row').classList.toggle('changed', Number(el.value) !== 100);
}
function readWeights() {
  const out = {};
  for (const el of document.querySelectorAll('[data-weight]')) if (Number(el.value) !== 100) out[el.dataset.weight] = Number(el.value) / 100;
  return out;
}
document.querySelectorAll('[data-weight]').forEach((el) => el.addEventListener('input', () => showWeight(el)));
$('weights-reset').addEventListener('click', () => setWeights({}));

const dialog = $('settings');
const form = $('settings-form');
let accentSaved = false;
dialog.addEventListener('close', () => { if (!accentSaved) applyAccent(wheel.saved); }); // Abbrechen / Esc: alte Farbe zurück
$('btn-settings').addEventListener('click', async () => {
  const s = await api.getSettings();
  wheel.saved = hexOk(s.accent) ? s.accent : DEFAULT_ACCENT;
  accentSaved = false;
  syncWheel(wheel.saved);
  form.elements.leaguePath.value = s.leaguePath;
  form.elements.alwaysOnTop.checked = s.alwaysOnTop;
  form.elements.alwaysOnTop.onchange = () => setPin(form.elements.alwaysOnTop.checked); // wirkt sofort
  form.elements.useMastery.checked = s.useMastery !== false;
  form.elements.useOpgg.checked = Boolean(s.useOpgg);
  form.elements.useHistory.checked = s.useHistory !== false;
  setWeights(s.weights || {});
  dialog.showModal();
});
$('btn-cancel').addEventListener('click', () => dialog.close());
form.addEventListener('submit', () => {
  accentSaved = true;
  wheel.saved = wheelHex();
  applyAccent(wheel.saved);
  api.saveSettings({ leaguePath: form.elements.leaguePath.value.trim(), alwaysOnTop: form.elements.alwaysOnTop.checked, useMastery: form.elements.useMastery.checked, useOpgg: form.elements.useOpgg.checked, accent: wheel.saved, useHistory: form.elements.useHistory.checked, weights: readWeights() });
});
